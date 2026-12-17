/**
 * ⭐ O EXPLORADOR DE MODALIDADES do torneio (flag `tournament_modality_finder`,
 * docs/63): busca, filtros com contagem, agrupamento, ordem e "serve para você".
 *
 * Fonte única de tudo o que a lista decide. A tela só desenha.
 *  - Os filtros só oferecem o que EXISTE no torneio (valores das modalidades),
 *    nunca uma lista fixa — faixa etária própria do torneio entra sozinha.
 *  - "E" entre filtros diferentes, "OU" dentro do mesmo filtro (Baymard).
 *  - A contagem de cada opção já considera os OUTROS filtros ligados; opção
 *    que daria zero aparece apagada, nunca some.
 *  - "Serve para você" usa a MESMA régua da inscrição
 *    (`evaluatePlayerEligibility`): idade, categoria e nível ABAIXO barram; nível acima só avisa.
 *    A lista nunca diz "serve" para algo que a inscrição vai recusar.
 *
 * Lógica pura (sem React nem Firebase).
 */
import { isDefaultSport, sportLabel, sportLevelsOf, sportOf } from '@/core/domain/sports';
import { LEVEL_BRACKETS } from '@/core/domain/levelBrackets';
import { t, tk, fmtData } from '@/core/i18n';
import { GENDER_CATEGORY, GENDER_CATEGORY_LABELS, MODALITY_FORMAT } from './constants.js';
import { evaluateMixedDoublesEligibility, evaluatePlayerEligibility } from './eligibility.js';
import { modalityLevelLabel } from './modalityLevel.js';
import { ageCategoryKey, ageCategoryOf } from './tournamentLists.js';
import { countOccupiedRegistrations, hasUnlimitedEntries, isRegistrationCapacityReached } from './capacity.js';
import { modalityPriceView } from './bag.js';
import { registrationIncludesUid } from './teamFormat.js';

/** O valor da modalidade para ordenar (a da sacola pela contagem vale 0). */
const centsOf = (m, ctx) => { const p = modalityPriceView(ctx.sacola, m); return p.kind === 'fee' ? p.cents : 0; };

/**
 * A partir de quantas modalidades a lista ganha filtros, agrupamento e, nas
 * abas Jogos e Ranking, a escolha de UMA modalidade. Abaixo disso a lista
 * cabe na tela como sempre coube.
 */
export const FINDER_MIN_MODALITIES = 6;

/**
 * Os números de cada modalidade para o explorador (inscrições do torneio
 * numa consulta só). Inscrições que falharam ⇒ `{}`: a lista não afirma
 * "com vaga", "lotada" nem "sua" (docs/27).
 * @returns {Record<string, { mine: boolean, occupied: number, max: number, unlimited: boolean, full: boolean }>}
 */
export function finderStatsFrom(modalities = [], registrations = [], uid = null, failed = false) {
  if (failed) return {};
  return Object.fromEntries(modalities.map((m) => {
    const regs = registrations.filter((r) => r.modality_id === m.id);
    const occupied = countOccupiedRegistrations(regs);
    return [m.id, {
      mine: Boolean(uid) && regs.some((r) => registrationIncludesUid(r, uid)),
      occupied,
      max: Number(m.max_entries || 0),
      unlimited: hasUnlimitedEntries(m.max_entries),
      full: isRegistrationCapacityReached(occupied, m.max_entries),
    }];
  }));
}

/* --------------------------------- filtros --------------------------------- */

/** Os filtros, na ordem da tela. O id é o parâmetro do endereço (contrato de link). */
export const FINDER_FACETS = Object.freeze(['categoria', 'idade', 'nivel', 'tipo', 'esporte', 'dia', 'situacao', 'valor']);

export const FINDER_FACET_LABEL = Object.freeze({
  categoria: tk('Categoria'),
  idade: tk('Faixa etária'),
  nivel: tk('Nível'),
  tipo: tk('Simples, duplas ou equipes'),
  esporte: tk('Esporte'),
  dia: tk('Dia'),
  situacao: tk('Situação'),
  valor: tk('Valor'),
});

const TIPO_LABEL = Object.freeze({ singles: tk('Simples'), doubles: tk('Duplas'), teams: tk('Equipes') });
const SITUACAO_LABEL = Object.freeze({ minhas: tk('Minhas inscrições'), vaga: tk('Com vaga'), lotada: tk('Lotada') });
const VALOR_LABEL = Object.freeze({ gratuita: tk('Gratuita'), paga: tk('Paga') });
const CATEGORIA_ORDEM = [GENDER_CATEGORY.MALE, GENDER_CATEGORY.FEMALE, GENDER_CATEGORY.MIXED, GENDER_CATEGORY.OPEN];

/** Simples, duplas ou equipes. */
export function modalityKind(m) {
  if (m?.team_config) return 'teams';
  return m?.format === MODALITY_FORMAT.SINGLES ? 'singles' : 'doubles';
}

/** A categoria (masculino, feminino, misto, aberto); sem valor = aberto. */
export const modalityCategory = (m) => m?.gender_category || GENDER_CATEGORY.OPEN;

function diaLabel(iso) {
  if (!iso) return t('Data a definir');
  const d = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return String(iso);
  return fmtData(d, { weekday: 'short', day: '2-digit', month: '2-digit' });
}

function nivelOrdem(m) {
  const i = LEVEL_BRACKETS.indexOf(m?.skill_level);
  return i < 0 ? 500 : i;
}

function idadeOrdem(m) {
  const { id, min, max } = ageCategoryOf(m);
  if (id === 'open' || (min == null && max == null)) return 0;
  if (max != null) return 100 + max; // Sub-X: do mais novo ao mais velho
  return 300 + (min ?? 0); // X+: do mais novo ao mais velho
}

/**
 * Os valores de uma modalidade num filtro: `[{ key, label, order }]`. Lista
 * porque a situação pode ter mais de um (minha inscrição E lotada).
 *
 * @param {object} ctx `{ stats: { [modalityId]: { mine, full } }, multiSport, sacola }`
 *   (`sacola` = `bagOf(torneio)`: cobrando pela contagem, a modalidade não entra no filtro de valor)
 */
export function facetValues(facet, m, ctx = {}) {
  switch (facet) {
    case 'categoria': {
      const c = modalityCategory(m);
      const o = CATEGORIA_ORDEM.indexOf(c);
      return [{ key: c, label: GENDER_CATEGORY_LABELS[c] || String(c), order: o < 0 ? 99 : o }];
    }
    case 'idade': {
      const a = ageCategoryOf(m);
      // Faixas próprias diferentes não se juntam: a chave leva o nome.
      return [{ key: ageCategoryKey(m), label: a.label, order: idadeOrdem(m) }];
    }
    case 'nivel': {
      if (!m?.skill_level) return [{ key: 'sem', label: t('Sem nível definido'), order: 999 }];
      const esporte = sportOf(m);
      const nome = modalityLevelLabel(m);
      return [{
        // Categorias próprias diferentes (aba Listas) não se juntam: a chave leva o nome.
        key: `${esporte}:${m.skill_level}${m.skill_level === 'other' && m.level_label ? `:${m.level_label}` : ''}`,
        label: ctx.multiSport && !isDefaultSport(m) ? `${nome} (${sportLabel(esporte)})` : nome,
        order: nivelOrdem(m),
      }];
    }
    case 'tipo': {
      const k = modalityKind(m);
      return [{ key: k, label: t(TIPO_LABEL[k]), order: ['singles', 'doubles', 'teams'].indexOf(k) }];
    }
    case 'esporte': {
      const s = sportOf(m);
      return [{ key: s, label: sportLabel(s), order: isDefaultSport(m) ? 0 : 1 }];
    }
    case 'dia': {
      const d = m?.play_date || '';
      return [{ key: d || 'sem-data', label: diaLabel(d), order: d ? Number(d.replace(/-/g, '')) : 99999999 }];
    }
    case 'situacao': {
      const s = ctx.stats?.[m?.id];
      if (!s) return [];
      const out = [];
      if (s.mine) out.push({ key: 'minhas', label: t(SITUACAO_LABEL.minhas), order: 0 });
      out.push(s.full
        ? { key: 'lotada', label: t(SITUACAO_LABEL.lotada), order: 2 }
        : { key: 'vaga', label: t(SITUACAO_LABEL.vaga), order: 1 });
      return out;
    }
    case 'valor': {
      const preco = modalityPriceView(ctx.sacola, m);
      if (preco.kind === 'bag') return [];
      const k = preco.kind === 'fee' ? 'paga' : 'gratuita';
      return [{ key: k, label: t(VALOR_LABEL[k]), order: k === 'gratuita' ? 0 : 1 }];
    }
    default:
      return [];
  }
}

/* ---------------------------------- busca ---------------------------------- */

/** Minúsculas e sem acento: "Mistas 50+" e "mistas 50" se encontram. */
export function normalizeSearch(texto) {
  return String(texto || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

/** Tudo o que a busca enxerga numa modalidade: o nome e os nomes dos filtros. */
function haystack(m, ctx) {
  const partes = [m?.name || ''];
  for (const f of ['categoria', 'idade', 'nivel', 'tipo', 'esporte', 'dia']) {
    for (const v of facetValues(f, m, ctx)) partes.push(v.label);
  }
  if (m?.adapted_class_label) partes.push(m.adapted_class_label);
  return normalizeSearch(partes.join(' '));
}

/** Cada palavra da busca tem de aparecer em algum lugar. */
export function matchesSearch(m, busca, ctx = {}) {
  const palavras = normalizeSearch(busca).split(/\s+/).filter(Boolean);
  if (palavras.length === 0) return true;
  const texto = haystack(m, ctx);
  return palavras.every((p) => texto.includes(p));
}

/* ---------------------------- "serve para você" ---------------------------- */

export const FIT = Object.freeze({ FITS: 'fits', WARN: 'warn', BLOCKED: 'blocked', UNKNOWN: 'unknown' });

/**
 * A modalidade serve para a pessoa? `{ status, reasons }` ou `null` sem perfil.
 *  - `fits`: pode se inscrever sem aviso;
 *  - `warn`: pode, com aviso de nível (categoria acima do nível registrado);
 *  - `blocked`: a inscrição vai recusar (idade, categoria);
 *  - `unknown`: falta dado no perfil (data de nascimento, categoria) para saber.
 *
 * @param {object} modality
 * @param {object|null} profile
 * @param {{ tournament?: object }} [opts] repassado à régua da inscrição
 */
export function modalityFit(modality, profile, opts = {}) {
  if (!modality || !profile) return null;
  const { errors, warnings } = evaluatePlayerEligibility(modality, profile, opts);
  const { min, max } = ageCategoryOf(modality);
  const precisaIdade = min != null || max != null;
  const cat = modalityCategory(modality);
  const precisaCategoria = cat === GENDER_CATEGORY.MALE || cat === GENDER_CATEGORY.FEMALE;
  // Dado que falta vira um erro "informe…" na régua da inscrição; ele não é
  // recusa: é não saber. Recusa é o erro que sobra além dos que faltam.
  const semIdade = !profile.birth_date && !Number.isFinite(profile.age);
  const faltando = (precisaIdade && semIdade ? 1 : 0) + (precisaCategoria && !profile.competition_gender ? 1 : 0);
  if (errors.length > faltando) return { status: FIT.BLOCKED, reasons: errors };
  if (faltando > 0) return { status: FIT.UNKNOWN, reasons: errors };
  if (warnings.length > 0) return { status: FIT.WARN, reasons: warnings };
  return { status: FIT.FITS, reasons: [] };
}

const PESO = { [FIT.FITS]: 0, [FIT.WARN]: 1, [FIT.UNKNOWN]: 2, [FIT.BLOCKED]: 3 };

/**
 * "Para mim e minha dupla": onde os DOIS podem jogar JUNTOS. Cada um passa pela
 * régua da inscrição (idade e categoria de cada um, nível acima só avisa); simples
 * não é "juntos"; misto em duplas exige um homem e uma mulher
 * (`evaluateMixedDoublesEligibility`). Vale o pior dos dois. Só MOSTRA: quem
 * decide na inscrição continua sendo a régua de lá.
 */
export function pairFit(modality, profileA, profileB, opts = {}) {
  if (!modality || !profileA || !profileB) return null;
  if (modality.format === MODALITY_FORMAT.SINGLES) {
    return { status: FIT.BLOCKED, reasons: [t('Modalidade de simples: cada um joga sozinho.')] };
  }
  const fits = [modalityFit(modality, profileA, opts), modalityFit(modality, profileB, opts)];
  const misto = evaluateMixedDoublesEligibility(modality, profileA, profileB);
  if (misto.errors.length > 0) {
    // Categoria que falta é "não sei"; dois do mesmo lado é recusa.
    const falta = !profileA.competition_gender || !profileB.competition_gender;
    fits.push({ status: falta ? FIT.UNKNOWN : FIT.BLOCKED, reasons: misto.errors });
  }
  const pior = fits.reduce((a, b) => (PESO[b.status] > PESO[a.status] ? b : a));
  return { status: pior.status, reasons: [...new Set(fits.filter((f) => f.status === pior.status).flatMap((f) => f.reasons))] };
}

/**
 * O que o cadastro PÚBLICO de outra pessoa (`athlete_profiles`) tem para a
 * régua: idade (já calculada), categoria e níveis. Nenhum dado privado.
 */
export function profileFromPublic(pub) {
  if (!pub) return null;
  return {
    age: Number.isFinite(pub.age) ? pub.age : null,
    competition_gender: pub.competition_gender || null,
    gender: pub.gender || null,
    dupr_rating: pub.dupr_rating ?? null,
    level: pub.level || null,
    leveling_level: pub.leveling_level || null,
    ...(pub.sports ? { sports: pub.sports, sport_levels: sportLevelsOf(pub) } : {}),
  };
}

/** "Para você" mostra o que a pessoa pode se inscrever (e o que ainda não dá para saber). */
export const fitsForPerson = (fit) => !fit || fit.status !== FIT.BLOCKED;

/* ------------------------------- a lista toda ------------------------------- */

const vazio = (filtros) => !filtros || Object.values(filtros).every((v) => !v || v.length === 0);

function passaFiltros(m, filtros, ctx, ignorar = null) {
  for (const f of FINDER_FACETS) {
    if (f === ignorar) continue;
    const escolhidos = filtros?.[f];
    if (!escolhidos || escolhidos.length === 0) continue;
    const valores = facetValues(f, m, ctx).map((v) => v.key);
    if (!escolhidos.some((k) => valores.includes(k))) return false;
  }
  return true;
}

/**
 * As modalidades que passam por tudo: busca, filtros e "para quem".
 *
 * @param {object[]} modalities
 * @param {{ q?: string, filters?: object, forPerson?: boolean }} state
 * @param {{ stats?: object, multiSport?: boolean, fitOf?: (m) => object|null }} ctx
 */
export function applyFinder(modalities = [], state = {}, ctx = {}) {
  return modalities.filter((m) => {
    if (!matchesSearch(m, state.q, ctx)) return false;
    if (!passaFiltros(m, state.filters, ctx)) return false;
    if (state.forPerson && ctx.fitOf && !fitsForPerson(ctx.fitOf(m))) return false;
    return true;
  });
}

/**
 * Os filtros que valem a pena mostrar, com as opções e a contagem de cada uma.
 * Filtro com um valor só (todas as modalidades iguais) não aparece — a menos
 * que esteja ligado (senão não daria para desligar).
 *
 * @returns {Array<{ id, label, options: Array<{ key, label, count, selected }> }>}
 */
export function buildFacets(modalities = [], state = {}, ctx = {}) {
  const out = [];
  for (const f of FINDER_FACETS) {
    const escolhidos = state.filters?.[f] || [];
    const opcoes = new Map();
    for (const m of modalities) {
      for (const v of facetValues(f, m, ctx)) {
        if (!opcoes.has(v.key)) opcoes.set(v.key, { key: v.key, label: v.label, order: v.order, count: 0 });
      }
    }
    if (opcoes.size === 0) continue;
    // A contagem considera a busca, o "para quem" e os OUTROS filtros.
    const base = applyFinder(modalities, { ...state, filters: { ...state.filters, [f]: [] } }, ctx);
    for (const m of base) {
      for (const v of facetValues(f, m, ctx)) opcoes.get(v.key).count += 1;
    }
    const lista = [...opcoes.values()]
      .sort((a, b) => a.order - b.order || a.label.localeCompare(b.label))
      .map(({ key, label, count }) => ({ key, label, count, selected: escolhidos.includes(key) }));
    const variaDeVerdade = f === 'situacao' ? lista.length >= 1 : lista.length >= 2;
    if (!variaDeVerdade && escolhidos.length === 0) continue;
    out.push({ id: f, label: t(FINDER_FACET_LABEL[f]), options: lista });
  }
  return out;
}

/** Quantos filtros estão ligados (para o "Filtros (3)"). */
export const activeFilterCount = (filters) => (vazio(filters) ? 0 : Object.values(filters).reduce((n, v) => n + (v?.length || 0), 0));

/* ---------------------------- agrupar e ordenar ---------------------------- */

export const FINDER_GROUPS = Object.freeze(['categoria', 'dia', 'idade', 'nivel', 'nenhum']);
export const FINDER_GROUP_LABEL = Object.freeze({
  categoria: tk('Categoria'), dia: tk('Dia'), idade: tk('Faixa etária'), nivel: tk('Nível'), nenhum: tk('Sem grupos'),
});
export const FINDER_SORTS = Object.freeze(['organizacao', 'nome', 'vagas', 'data', 'valor']);
export const FINDER_SORT_LABEL = Object.freeze({
  organizacao: tk('Ordem da organização'), nome: tk('Nome'), vagas: tk('Mais vagas'), data: tk('Data de jogo'), valor: tk('Menor valor'),
});

/** Vagas que sobram; sem limite = infinitas; sem números = desconhecido (vai para o fim). */
function vagasLivres(m, ctx) {
  const s = ctx.stats?.[m.id];
  if (!s) return -1;
  if (s.unlimited) return Number.POSITIVE_INFINITY;
  return Math.max((s.max || 0) - (s.occupied || 0), 0);
}

/** Ordena sem mexer na lista recebida. "organizacao" mantém a ordem de criação. */
export function sortModalities(list = [], sort = 'organizacao', ctx = {}) {
  const com = list.map((m, i) => ({ m, i }));
  const porIndice = (a, b) => a.i - b.i;
  const cmp = {
    nome: (a, b) => (a.m.name || '').localeCompare(b.m.name || '', undefined, { numeric: true }) || porIndice(a, b),
    vagas: (a, b) => vagasLivres(b.m, ctx) - vagasLivres(a.m, ctx) || porIndice(a, b),
    data: (a, b) => `${a.m.play_date || '9999'}${a.m.play_start_time || ''}`.localeCompare(`${b.m.play_date || '9999'}${b.m.play_start_time || ''}`) || porIndice(a, b),
    valor: (a, b) => centsOf(a.m, ctx) - centsOf(b.m, ctx) || porIndice(a, b),
  }[sort] || porIndice;
  return com.sort(cmp).map((x) => x.m);
}

/**
 * Os grupos da lista: `[{ key, label, items }]`, na ordem natural do critério.
 * Com mais de um esporte no torneio, o esporte vem antes ("Padel · Feminino").
 */
export function groupModalities(list = [], by = 'categoria', ctx = {}) {
  if (by === 'nenhum' || !FINDER_GROUPS.includes(by)) return [{ key: 'todas', label: '', items: list }];
  const grupos = new Map();
  for (const m of list) {
    const v = facetValues(by, m, ctx)[0] || { key: 'outros', label: t('Outras'), order: 9999 };
    const esporte = ctx.multiSport ? sportOf(m) : '';
    const key = `${esporte}|${v.key}`;
    if (!grupos.has(key)) {
      grupos.set(key, {
        key,
        label: esporte ? `${sportLabel(esporte)} · ${v.label}` : v.label,
        order: [isDefaultSport(m) ? 0 : 1, esporte, v.order],
        items: [],
      });
    }
    grupos.get(key).items.push(m);
  }
  return [...grupos.values()]
    .sort((a, b) => a.order[0] - b.order[0] || a.order[1].localeCompare(b.order[1]) || a.order[2] - b.order[2] || a.label.localeCompare(b.label))
    .map(({ key, label, items }) => ({ key, label, items }));
}

/* ------------------------------ o endereço (URL) ------------------------------ */

/** Lê busca, filtros e "para quem" do endereço (`?q=…&categoria=female,mixed&para=eu`). */
export function finderStateFromParams(params) {
  const get = (k) => (params?.get ? params.get(k) : null);
  const filters = {};
  for (const f of FINDER_FACETS) {
    const raw = get(f);
    if (raw) filters[f] = raw.split(',').map((s) => s.trim()).filter(Boolean);
  }
  const para = get('para') || '';
  const person = parsePara(para);
  return { q: get('q') || '', filters, forPerson: para === 'eu' || Boolean(person), ...(person ? { person } : {}) };
}

/**
 * `para=eu` (eu), `para=<uid>` (outra pessoa) ou `para=dupla-<uid>` (eu e a
 * minha dupla). Contrato de link: indicar a alguém é mandar o endereço.
 * @returns {{ kind: 'other'|'pair', uid: string }|null}
 */
function parsePara(para) {
  if (!para || para === 'eu') return null;
  if (para.startsWith('dupla-')) return para.length > 6 ? { kind: 'pair', uid: para.slice(6) } : null;
  return /^[A-Za-z0-9_]+$/.test(para) ? { kind: 'other', uid: para } : null;
}

function paraDe(state) {
  if (!state.forPerson) return null;
  if (state.person?.kind === 'pair') return `dupla-${state.person.uid}`;
  if (state.person?.kind === 'other') return state.person.uid;
  return 'eu';
}

/** Grava o estado no endereço, sem tocar nos outros parâmetros. */
export function finderStateToParams(state, current) {
  const next = new URLSearchParams(current ? current.toString() : '');
  for (const f of FINDER_FACETS) {
    const v = state.filters?.[f];
    if (v && v.length) next.set(f, v.join(','));
    else next.delete(f);
  }
  if (state.q) next.set('q', state.q); else next.delete('q');
  const para = paraDe(state);
  if (para) next.set('para', para); else next.delete('para');
  return next;
}
