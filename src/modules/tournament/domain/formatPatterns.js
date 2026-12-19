/**
 * PADRÕES DE FORMATO por número de inscritos (docs/26 §21, flag
 * `tournament_format_patterns`).
 *
 * Um padrão diz, para cada faixa de inscritos, como a modalidade é jogada —
 * as MESMAS fases (`stages[]`) que a modalidade usa hoje, sem campo novo de
 * fase. Exemplo: "até 3: juntar com outra modalidade; 4 a 5: todos contra
 * todos; 6 a 7: dois grupos, passam 2…". Existem em dois lugares:
 *  - os do TORNEIO, em `tournaments.format_patterns` (até 20);
 *  - os da PLATAFORMA, em `platform_settings/tournament_formats.patterns`
 *    (documento ausente ⇒ os padrões de fábrica `FACTORY_PATTERNS`).
 *
 * A modalidade que escolhe um padrão guarda uma FOTOGRAFIA dele
 * (`format_rule`, `buildFormatRule`): mudar o padrão depois não muda a
 * modalidade já criada. O que o padrão não diz (faixa fora das faixas, campos
 * em aberto) fica para a própria modalidade.
 *
 * Puro — sem React, sem Firebase.
 */

import {
  MODALITY_FORMAT,
  TOURNAMENT_STAGE_TYPE as T,
  PHASE_DIVISION_MODE,
  PHASE_BRACKET_SEEDING,
  TOURNAMENT_STAGE_TYPE_LABELS,
} from './constants.js';
import { normalizePhases, validatePhases, plannedGroupCount } from './phases.js';
import { DIRECT_ENTRY_MODE } from './directEntry.js';
import { KNOCKOUT_ROUND, SOURCE_KIND, isStageBuilt } from './stageBuilderConfig.js';
import { validateStageLinks } from './stageBuilder.js';
import { toStageBuilt } from './stageBuilderEdit.js';
import { americanoComplementOf, stagesWithComplement } from './americanoExceptions.js';
import { americanoFecha, americanoGroupSizes } from '@/core/domain/americanoGroups.js';
import { sportOf } from '@/core/domain/sports.js';
import { t, tk } from '@/core/i18n';

/** Para que tipo de modalidade o padrão serve (equipes = `team_config` preenchido). */
export const PATTERN_KIND = Object.freeze({
  SINGLES: 'singles',
  DOUBLES: 'doubles',
  TEAM: 'team',
});

export const PATTERN_KIND_LABELS = Object.freeze({
  [PATTERN_KIND.SINGLES]: tk('Simples'),
  [PATTERN_KIND.DOUBLES]: tk('Duplas'),
  [PATTERN_KIND.TEAM]: tk('Equipes'),
});

/** O que fazer quando a modalidade não chega ao mínimo de inscritos. */
export const MINIMUM_ACTION = Object.freeze({
  ASK: 'ask', // a organização decide, caso a caso
  CANCEL: 'cancel', // cancelar a modalidade (com devolução)
  MERGE: 'merge', // juntar com outra modalidade compatível
  KEEP: 'keep', // jogar assim mesmo
});

export const MINIMUM_ACTION_LABELS = Object.freeze({
  [MINIMUM_ACTION.ASK]: tk('A organização decide'),
  [MINIMUM_ACTION.CANCEL]: tk('Cancelar a modalidade'),
  [MINIMUM_ACTION.MERGE]: tk('Juntar com outra modalidade'),
  [MINIMUM_ACTION.KEEP]: tk('Jogar assim mesmo'),
});

export const PATTERN_LIMITS = Object.freeze({
  patterns: 20,
  bands: 15,
  name: 80,
  description: 500,
  note: 300,
  /** Até onde a validação confere uma faixa sem teto. */
  openEndCheck: 64,
});

const KINDS = Object.values(PATTERN_KIND);
const ACTIONS = Object.values(MINIMUM_ACTION);

const inteiro = (v, min, padrao = null) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n >= min ? n : padrao;
};
const texto = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** O tipo da modalidade para os padrões. */
export function modalityKind(modality) {
  if (modality?.team_config) return PATTERN_KIND.TEAM;
  return modality?.format === MODALITY_FORMAT.SINGLES ? PATTERN_KIND.SINGLES : PATTERN_KIND.DOUBLES;
}

/** As fases de equipe seguem as de duplas (o confronto é o "jogo" da fase). */
export function stageFormatForKind(kind) {
  return kind === PATTERN_KIND.SINGLES ? MODALITY_FORMAT.SINGLES : MODALITY_FORMAT.DOUBLES;
}

export function newPatternId() {
  return `p_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

/** Uma faixa: de `from` a `to` inscritos (`to: null` = sem teto). */
export function normalizeBand(raw = {}) {
  const from = inteiro(raw.from, 2, 2);
  const to = raw.to == null || raw.to === '' ? null : Math.max(from, inteiro(raw.to, 2, from));
  return {
    from,
    to,
    stages: normalizePhases(raw.stages),
    match_duration_minutes: inteiro(raw.match_duration_minutes, 5),
    note: texto(raw.note, PATTERN_LIMITS.note),
  };
}

/**
 * Valores da modalidade que o padrão pode trazer prontos. Ausente (`null`) =
 * em aberto: fica para a modalidade.
 */
function normalizeDefaults(raw = {}) {
  return {
    max_entries: inteiro(raw.max_entries, 2),
    // Em centavos, como `tournament_modalities.entry_fee_cents`.
    entry_fee_cents: raw.entry_fee_cents === '' ? null : inteiro(raw.entry_fee_cents, 0),
    court_count: inteiro(raw.court_count, 1),
    dupr_submit: typeof raw.dupr_submit === 'boolean' ? raw.dupr_submit : null,
    notes: raw.notes == null ? null : (texto(raw.notes, PATTERN_LIMITS.description) || null),
  };
}

export function normalizePattern(raw = {}) {
  const kinds = Array.isArray(raw.applies?.kinds)
    ? KINDS.filter((k) => raw.applies.kinds.includes(k))
    : [];
  const bands = (Array.isArray(raw.bands) ? raw.bands : [])
    .slice(0, PATTERN_LIMITS.bands)
    .map((b) => normalizeBand(b))
    .sort((a, b) => a.from - b.from);
  const action = ACTIONS.includes(raw.minimum?.action) ? raw.minimum.action : MINIMUM_ACTION.ASK;
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id.slice(0, 40) : '',
    name: texto(raw.name, PATTERN_LIMITS.name),
    description: texto(raw.description, PATTERN_LIMITS.description),
    applies: {
      kinds: kinds.length > 0 ? kinds : [PATTERN_KIND.DOUBLES],
      sport: texto(raw.applies?.sport, 40) || null,
    },
    minimum: {
      count: inteiro(raw.minimum?.count, 2, 2),
      action,
      // "Fazer sozinho": só quando há o que fazer (cancelar ou juntar).
      auto: Boolean(raw.minimum?.auto) && (action === MINIMUM_ACTION.CANCEL || action === MINIMUM_ACTION.MERGE),
    },
    bands,
    defaults: normalizeDefaults(raw.defaults || {}),
    public: Boolean(raw.public),
    version: inteiro(raw.version, 1, 1),
  };
}

/** A lista de padrões gravada (até 20, ids únicos). */
export function normalizePatterns(list) {
  const vistos = new Set();
  return (Array.isArray(list) ? list : [])
    .map((p) => normalizePattern(p))
    .filter((p) => {
      if (!p.id || vistos.has(p.id)) return false;
      vistos.add(p.id);
      return true;
    })
    .slice(0, PATTERN_LIMITS.patterns);
}

/** A faixa que vale para `n` inscritos, ou `null`. */
export function bandFor(pattern, n) {
  const k = Math.floor(Number(n));
  if (!Number.isFinite(k)) return null;
  return (pattern?.bands || []).find((b) => k >= b.from && (b.to == null || k <= b.to)) || null;
}

/**
 * O que o padrão diz para `n` inscritos:
 *  - `below`: abaixo do mínimo — vale `minimum.action`;
 *  - `band`: há faixa — `stages` são as fases dela;
 *  - `open`: nenhuma faixa cobre `n` — fica para a modalidade.
 */
export function patternOutcome(pattern, n) {
  const k = Math.max(0, Math.floor(Number(n)) || 0);
  if (k < (pattern?.minimum?.count ?? 2)) return { kind: 'below', count: k, action: pattern?.minimum?.action ?? MINIMUM_ACTION.ASK };
  const band = bandFor(pattern, k);
  if (!band) return { kind: 'open', count: k };
  return { kind: 'band', count: k, band, index: pattern.bands.indexOf(band), stages: band.stages };
}

/** Um quadro de `from` a `to` inscritos — o simulador das telas. */
export function simulatePattern(pattern, { from = 2, to = 32 } = {}) {
  const out = [];
  for (let n = from; n <= to; n += 1) out.push(patternOutcome(pattern, n));
  return out;
}

const ehAmericano = (s) => s?.type === T.AMERICANO || s?.type === T.AMERICANO_ETAPAS;

/**
 * Os números que ficam SEM faixa num padrão de Americano (6, 7, 11…): os
 * buracos entre a primeira e a última faixa, vizinhos de uma faixa que
 * começa no Americano. É o que "Cobrir com o jogo de complemento" resolve.
 */
export function americanoGaps(pattern) {
  const p = normalizePattern(pattern);
  if (!p.bands.some((b) => ehAmericano(b.stages[0]))) return [];
  const ultimo = p.bands[p.bands.length - 1];
  const fim = ultimo ? (ultimo.to ?? ultimo.from) : 0;
  const out = [];
  for (let n = Math.max(4, p.minimum.count); n <= fim; n += 1) {
    if (patternOutcome(p, n).kind === 'open') out.push(n);
  }
  return out;
}

/**
 * O padrão com os buracos do Americano cobertos (docs/61, docs/26 §21): cada
 * sequência de números sem faixa vira uma faixa com as fases da faixa de
 * baixo (ou a de cima, se não houver) e a exceção do jogo de complemento na
 * primeira fase — que só vale quando o número não fecha. Nada é gravado.
 */
export function withAmericanoGapsCovered(pattern, exception = { kind: 'americano_complement' }) {
  const p = normalizePattern(pattern);
  const buracos = americanoGaps(p);
  if (buracos.length === 0) return p;
  const novas = [];
  buracos.forEach((n) => {
    const ult = novas[novas.length - 1];
    if (ult && ult.to === n - 1) { ult.to = n; return; }
    const baixo = [...p.bands].reverse().find((b) => (b.to ?? b.from) < n);
    const modelo = baixo && ehAmericano(baixo.stages[0]) ? baixo : p.bands.find((b) => b.from > n);
    if (!modelo || !ehAmericano(modelo.stages[0])) return;
    novas.push({
      from: n,
      to: n,
      note: '',
      match_duration_minutes: modelo.match_duration_minutes ?? null,
      stages: stagesWithComplement(modelo.stages, 0, exception),
    });
  });
  return normalizePattern({ ...p, bands: [...p.bands, ...novas] });
}

/** O padrão serve para esta modalidade (tipo e esporte)? */
export function patternApplies(pattern, modality) {
  if (!pattern?.applies?.kinds?.includes(modalityKind(modality))) return false;
  const sport = pattern.applies.sport;
  return !sport || sportOf(modality) === sport;
}

/** Os padrões de uma lista que servem para a modalidade. */
export function patternsFor(patterns, modality) {
  return (patterns || []).filter((p) => patternApplies(p, modality));
}

/** O nome da faixa na tela: "Faixa 6 a 7", "Faixa 8", "Faixa 25 ou mais". */
export function bandLabel(band) {
  if (band.to == null) return t('Faixa {from} ou mais', { from: band.from });
  if (band.from === band.to) return t('Faixa {from}', { from: band.from });
  return t('Faixa {from} a {to}', { from: band.from, to: band.to });
}

/**
 * As fases numa linha, para `n` inscritos: "Fase de grupos (2 grupos, passam
 * 2 por grupo) → Chaves (mata-mata)". O número de grupos só aparece na 1ª
 * fase, onde ele depende de `n`.
 */
export function describeStages(stages, n) {
  const fases = normalizePhases(stages);
  return fases.map((s, i) => {
    const partes = [];
    if (i === 0 && Number(n) > 0) {
      const g = plannedGroupCount(s, Number(n));
      if (g > 1) partes.push(t('{g} grupos', { g }));
    }
    if (i < fases.length - 1 && s.qualifiers_per_group > 0 && s.type !== T.KNOCKOUT && s.type !== T.DOUBLE_KNOCKOUT
      && s.type !== KNOCKOUT_ROUND && fases[i + 1].type !== KNOCKOUT_ROUND) {
      partes.push(t('passam {q} por grupo', { q: s.qualifiers_per_group }));
    }
    if (s.round_robin_legs === 2) partes.push(t('ida e volta'));
    // Rodada de mata-mata montada à mão (docs/26 §32): o nome dela diz mais
    // ("Semifinal") que o tipo, e "passam N por grupo" não se aplica.
    const nome = s.type === KNOCKOUT_ROUND && s.name ? s.name : t(TOURNAMENT_STAGE_TYPE_LABELS[s.type] || s.type);
    return partes.length ? `${nome} (${partes.join(', ')})` : nome;
  }).join(' → ');
}

/** O que o padrão diz para `n` inscritos, numa frase (o simulador). */
export function outcomeLine(pattern, n) {
  const o = patternOutcome(pattern, n);
  if (o.kind === 'below') return t('Abaixo do mínimo: {acao}', { acao: t(MINIMUM_ACTION_LABELS[o.action]) });
  if (o.kind === 'open') return t('Nenhuma faixa: a modalidade decide');
  return describeStages(o.stages, n);
}

/**
 * A versão do padrão depois de uma edição: sobe quando algo mudou (a
 * modalidade guarda a versão que fotografou).
 */
export function withNextVersion(antes, depois) {
  const a = normalizePattern(antes);
  const d = normalizePattern({ ...depois, version: a.version });
  return JSON.stringify(a) === JSON.stringify(d) ? a : { ...d, version: a.version + 1 };
}

/** Os tamanhos dos grupos da 1ª fase com `n` inscritos, ou `null` se não divide. */
function firstPhaseProblem(phase, n) {
  if (phase.type === T.AMERICANO && phase.division_mode === PHASE_DIVISION_MODE.SINGLE) {
    if (!americanoFecha(n) && !americanoComplementOf(phase)) {
      return t('com {n}, o Americano em grupo único não fecha (fecha com 4, 5, 8, 9…).', { n });
    }
    return null;
  }
  if (phase.type === T.AMERICANO_ETAPAS) {
    if (!americanoGroupSizes(n, phase.max_per_group) && !americanoComplementOf(phase)) {
      return t('com {n}, os grupos do Americano em etapas não fecham.', { n });
    }
    return null;
  }
  const grupos = plannedGroupCount(phase, n);
  if (grupos > 1 && Math.floor(n / grupos) < 3) {
    return t('com {n}, {grupos} grupos deixam grupo com menos de 3.', { n, grupos });
  }
  return null;
}

/**
 * Confere um padrão. Erros impedem salvar; avisos só informam (faixa sem
 * cobertura é aviso: aquele número fica para a modalidade).
 *
 * @returns {{ valid: boolean, errors: string[], warnings: string[] }}
 */
export function validatePattern(pattern) {
  const p = normalizePattern(pattern);
  const errors = [];
  const warnings = [];
  if (!p.name) errors.push(t('Dê um nome ao padrão.'));
  if (p.bands.length === 0) warnings.push(t('Sem faixas: o formato fica todo para a modalidade.'));

  p.bands.forEach((b, i) => {
    const nome = bandLabel(b);
    const anterior = p.bands[i - 1];
    if (anterior && (anterior.to == null || b.from <= anterior.to)) {
      errors.push(t('{nome}: sobrepõe a faixa anterior.', { nome }));
    } else if (anterior && b.from > anterior.to + 1) {
      warnings.push(t('De {a} a {b} inscritos nenhuma faixa vale: fica para a modalidade.', { a: anterior.to + 1, b: b.from - 1 }));
    }
    if (b.from < p.minimum.count) {
      warnings.push(t('{nome}: começa abaixo do mínimo ({min}); abaixo dele vale a regra do mínimo.', { nome, min: p.minimum.count }));
    }
    p.applies.kinds.forEach((kind) => {
      validatePhases(b.stages, stageFormatForKind(kind)).errors
        .forEach((e) => errors.push(`${nome} (${t(PATTERN_KIND_LABELS[kind])}): ${e}`));
    });
    // Montagem por etapas (docs/26 §32): as ligações entre etapas valem igual.
    validateStageLinks(b.stages).errors.forEach((e) => errors.push(`${nome}: ${e}`));
    b.stages.forEach((s) => {
      if ((s.slots || []).some((sl) => sl.a?.kind === SOURCE_KIND.PICK || sl.b?.kind === SOURCE_KIND.PICK)) {
        errors.push(t('{nome}: lado escolhido a dedo não serve num padrão — ligue a uma colocação, um vencedor ou um cabeça de chave.', { nome }));
      }
      if (s.direct_entry?.mode === DIRECT_ENTRY_MODE.MANUAL) {
        errors.push(t('{nome}: entrada direta por lista de nomes não serve num padrão — use "os melhores cabeças".', { nome }));
      }
      const exatos = s.custom_group_sizes.length > 0 || s.qualifiers_by_group.length > 0;
      if (exatos && b.from !== b.to) {
        errors.push(t('{nome}: tamanhos de grupo escritos à mão só servem numa faixa de um número só.', { nome }));
      } else if (s.custom_group_sizes.length > 0 && s === b.stages[0]
        && s.custom_group_sizes.reduce((a, v) => a + v, 0) !== b.from) {
        errors.push(t('{nome}: os grupos escritos à mão somam diferente de {n}.', { nome, n: b.from }));
      }
    });
    const ate = b.to ?? Math.max(b.from, PATTERN_LIMITS.openEndCheck);
    const primeira = b.stages[0];
    for (let n = Math.max(b.from, p.minimum.count); n <= ate; n += 1) {
      const problema = firstPhaseProblem(primeira, n);
      if (problema) {
        errors.push(`${nome}: ${problema}`);
        break;
      }
    }
  });

  return { valid: errors.length === 0, errors, warnings };
}

/**
 * Os padrões da plataforma a partir do documento gravado. Sem documento (ou
 * sem a lista) valem os de fábrica; lista gravada vazia é escolha do admin.
 */
export function platformPatterns(doc, { stageBuilder = false } = {}) {
  if (!doc || !Array.isArray(doc.patterns)) return stageBuilder ? factoryPatternsByStages() : FACTORY_PATTERNS;
  return normalizePatterns(doc.patterns);
}

/**
 * A fotografia que a modalidade guarda ao escolher um padrão. `origin`:
 * `tournament` | `platform`.
 */
export function buildFormatRule({ origin, pattern }) {
  const p = normalizePattern(pattern);
  return {
    origin: origin === 'platform' ? 'platform' : 'tournament',
    pattern_id: p.id,
    version: p.version,
    name: p.name,
    snapshot: p,
  };
}

/** O que a fotografia de uma modalidade diz para `n` inscritos. */
export function formatRuleOutcome(rule, n) {
  if (!rule?.snapshot) return { kind: 'open', count: Math.max(0, Math.floor(Number(n)) || 0) };
  return patternOutcome(normalizePattern(rule.snapshot), n);
}

// Comparação que não depende da ordem das chaves (o Firestore devolve os mapas
// na ordem dele, não na em que foram gravados).
const emOrdem = (v) => {
  if (Array.isArray(v)) return v.map(emOrdem);
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map((k) => [k, emOrdem(v[k])]));
  return v;
};
const mesmo = (a, b) => JSON.stringify(emOrdem(a)) === JSON.stringify(emOrdem(b));

/**
 * O que a modalidade que SEGUE um padrão tem de mudar com `n` inscritos
 * ativos: as fases e a duração da faixa (docs/26 §21). `null` = nada a mudar
 * (sem padrão, abaixo do mínimo, nenhuma faixa cobre `n`, ou já está igual).
 * Só vale ANTES do sorteio: depois, o formato é o que foi sorteado — quem
 * chama confere. A cópia do servidor é `ajusteDoPadrao`
 * (functions/tournamentFormatsPolicy.js), com teste de paridade.
 */
export function followPatch(modality, n) {
  const out = formatRuleOutcome(modality?.format_rule, n);
  if (out.kind !== 'band') return null;
  const patch = {};
  if (!mesmo(modality.stages || [], out.band.stages)) patch.stages = out.band.stages;
  const dur = out.band.match_duration_minutes;
  if (dur && dur !== modality.match_duration_minutes) patch.match_duration_minutes = dur;
  return Object.keys(patch).length > 0 ? patch : null;
}

/**
 * As fases com que a modalidade passa a seguir o padrão: as da faixa de `n`
 * inscritos ou, abaixo do mínimo (modalidade nova), as da primeira faixa — o
 * formato provisório até chegarem os inscritos. `null` quando nenhuma faixa
 * cobre `n`: fica o formato que a modalidade já tem.
 */
export function followedBand(pattern, n) {
  const p = normalizePattern(pattern);
  const out = patternOutcome(p, n);
  if (out.kind === 'band') return out.band;
  if (out.kind === 'below') return p.bands[0] || null;
  return null;
}

// ── Padrões de fábrica ──────────────────────────────────────────────────────
// O ponto de partida da plataforma (docs/26 §21.4). O admin os troca em
// Painel admin → Torneios → Formatos padrão; aqui nada é lido do banco.

const rr = (extra = {}) => ({ type: T.ROUND_ROBIN, division_mode: PHASE_DIVISION_MODE.SINGLE, ...extra });
const grupos = (extra) => ({ type: T.GROUPS, qualifiers_per_group: 2, ...extra });
/** O jogo de complemento, no padrão de fábrica: contra os dois últimos, descartando o pior jogo deles. */
const COMPLEMENTO = { kind: 'americano_complement', opponents: 'worst', count: 'drop_worst' };
const chave = (extra = {}) => ({ type: T.KNOCKOUT, bracket_seeding: PHASE_BRACKET_SEEDING.STANDARD, third_place: true, ...extra });

const FACTORY_RAW = [
  {
    id: 'pr_padrao',
    name: tk('Padrão PickleRush'),
    description: tk('Todos contra todos até 6; grupos de 4 ou 5 com mata-mata a partir de 7; dupla eliminação a partir de 25. Abaixo de 4 inscritos, a organização decide entre juntar e cancelar.'),
    applies: { kinds: [PATTERN_KIND.SINGLES, PATTERN_KIND.DOUBLES] },
    minimum: { count: 4, action: MINIMUM_ACTION.ASK },
    bands: [
      { from: 4, to: 4, stages: [rr({ round_robin_legs: 2 })], note: tk('Com 4, ida e volta: cada um joga 6 vezes.') },
      { from: 5, to: 6, stages: [rr()] },
      { from: 7, to: 10, stages: [grupos({ division_mode: PHASE_DIVISION_MODE.GROUP_COUNT, group_count: 2 }), chave()] },
      { from: 11, to: 12, stages: [grupos({ division_mode: PHASE_DIVISION_MODE.GROUP_COUNT, group_count: 3, wildcard_slots: 2 }), chave()], note: tk('Passam 2 de cada grupo e os 2 melhores terceiros.') },
      { from: 13, to: 16, stages: [grupos({ division_mode: PHASE_DIVISION_MODE.GROUP_COUNT, group_count: 4 }), chave()] },
      { from: 17, to: 24, stages: [grupos({ division_mode: PHASE_DIVISION_MODE.MAX_PER_GROUP, max_per_group: 5 }), chave()] },
      { from: 25, to: null, stages: [{ type: T.DOUBLE_KNOCKOUT }] },
    ],
    version: 1,
  },
  {
    id: 'pr_americano',
    name: tk('Americano PickleRush'),
    description: tk('Americano em grupo único com 4 a 7; Americano em etapas (grupos refeitos a cada etapa) a partir de 8. Com 6, 7 ou 11 o Americano não fecha: vale a exceção do jogo de complemento (a dupla que sobra joga contra os dois últimos, e o pior jogo deles é descartado).'),
    applies: { kinds: [PATTERN_KIND.SINGLES] },
    minimum: { count: 4, action: MINIMUM_ACTION.ASK },
    bands: [
      { from: 4, to: 5, stages: [{ type: T.AMERICANO, division_mode: PHASE_DIVISION_MODE.SINGLE }] },
      { from: 6, to: 7, stages: [{ type: T.AMERICANO, division_mode: PHASE_DIVISION_MODE.SINGLE, exceptions: [COMPLEMENTO] }], note: tk('Exceção à regra: com 6 ou 7 sobra uma dupla, que faz o jogo de complemento.') },
      { from: 8, to: 10, stages: [{ type: T.AMERICANO_ETAPAS, max_per_group: 4, etapa_count: 3 }] },
      { from: 11, to: 11, stages: [{ type: T.AMERICANO_ETAPAS, max_per_group: 4, etapa_count: 3, exceptions: [COMPLEMENTO] }], note: tk('Exceção à regra: com 11, um grupo de 6 por etapa; a dupla que sobra nele faz o jogo de complemento.') },
      { from: 12, to: null, stages: [{ type: T.AMERICANO_ETAPAS, max_per_group: 4, etapa_count: 3 }] },
    ],
    version: 2,
  },
  {
    id: 'pr_equipes',
    name: tk('Equipes PickleRush'),
    description: tk('Todos contra todos de 3 a 5 equipes; dois grupos e mata-mata de 6 a 8; grupos de até 4 e mata-mata a partir de 9.'),
    applies: { kinds: [PATTERN_KIND.TEAM] },
    minimum: { count: 3, action: MINIMUM_ACTION.ASK },
    bands: [
      { from: 3, to: 5, stages: [rr()] },
      { from: 6, to: 8, stages: [grupos({ division_mode: PHASE_DIVISION_MODE.GROUP_COUNT, group_count: 2 }), chave({ third_place: false })] },
      { from: 9, to: null, stages: [grupos({ division_mode: PHASE_DIVISION_MODE.MAX_PER_GROUP, max_per_group: 4 }), chave({ third_place: false })] },
    ],
    version: 1,
  },
];

/** Os padrões de fábrica, já normalizados (nomes e textos traduzidos na tela por `t()`). */
export const FACTORY_PATTERNS = Object.freeze(FACTORY_RAW.map((p) => Object.freeze(normalizePattern(p))));

/**
 * Os padrões de fábrica MONTADOS POR ETAPAS (docs/26 §32, parte 5), usados
 * com a flag `tournament_stage_builder` ligada: a faixa que termina numa chave
 * vira as rodadas de mata-mata ligadas aos grupos (1º de um grupo contra o 2º
 * de outro), refeitas no sorteio pelo número REAL de grupos. Os ids e as
 * faixas são os mesmos; TODA faixa vira fase com etapas (a que não tem chave
 * ganha só a fase). Os padrões que o admin gravou nunca são trocados no banco.
 */
export function factoryPatternsByStages() {
  return FACTORY_PATTERNS.map(patternByStages);
}

/**
 * O padrão com TODAS as faixas na montagem por etapas (docs/26 §32): cada
 * fase antiga vira uma fase com a sua etapa, e a chave vira as rodadas
 * ligadas. Faixa já montada fica como está. Nada é gravado aqui: o editor
 * abre o padrão assim com a flag ligada, e só "Salvar" grava.
 */
export function patternByStages(pattern) {
  const p = normalizePattern(pattern);
  return normalizePattern({
    ...p,
    bands: p.bands.map((b) => (b.stages.length === 0 || isStageBuilt(b.stages)
      ? b
      : { ...b, stages: toStageBuilt(b.stages, { expected: b.to ?? b.from }) })),
  });
}

/**
 * Os padrões que a página pública mostra ("Regras do torneio", docs/26 §21
 * Parte 5): os do torneio marcados públicos e os que uma modalidade segue
 * com a fotografia pública (inclusive os da plataforma), cada um com as
 * modalidades que o seguem. "Não público" só não é mostrado (D8).
 */
export function publicPatternsOf(tournament, modalities = [], { includeUsed = false } = {}) {
  const out = new Map();
  const add = (chave, pattern) => {
    if (!out.has(chave)) out.set(chave, { key: chave, pattern: normalizePattern(pattern), modalities: [] });
    return out.get(chave);
  };
  normalizePatterns(tournament?.format_patterns).filter((p) => p.public).forEach((p) => add(`tournament:${p.id}`, p));
  (modalities || []).forEach((m) => {
    const r = m?.format_rule;
    if (!r?.snapshot) return;
    const chave = `${r.origin === 'platform' ? 'platform' : 'tournament'}:${r.pattern_id}`;
    // O regulamento (`includeUsed`) mostra todo padrão que uma modalidade
    // segue: é o formato dela, público ou não o padrão.
    if (!out.has(chave) && !r.snapshot.public && !includeUsed) return;
    add(chave, r.snapshot).modalities.push(m.name || '');
  });
  return [...out.values()];
}

/**
 * O PADRÃO DO TORNEIO (docs/26 §21.8): `tournaments.format_default =
 * { origin, pattern_id }` diz qual padrão vale para as modalidades do torneio.
 * Quem o segue leva `format_rule.from_tournament: true` e não monta formato
 * próprio; as outras têm formato específico (à mão ou outro padrão). Devolve
 * `{ origin, pattern }` ou `null` (sem padrão, ou ele não existe mais / a
 * lista da plataforma não carregou — quem chama não aplica nada).
 */
export function defaultPatternOf(tournament, platformList = null) {
  const d = tournament?.format_default;
  if (!d?.pattern_id) return null;
  const daPlataforma = d.origin === 'platform';
  const lista = daPlataforma ? platformList : normalizePatterns(tournament.format_patterns);
  const pattern = (lista || []).find((p) => p.id === d.pattern_id);
  return pattern ? { origin: daPlataforma ? 'platform' : 'tournament', pattern: normalizePattern(pattern) } : null;
}

/** A modalidade segue o padrão do torneio (não tem formato específico). */
export const followsTournamentDefault = (modality) => Boolean(modality?.format_rule?.from_tournament);

/** A fotografia do padrão do torneio para esta modalidade; `null` se ele não serve para ela. */
export function defaultRuleFor(def, modality) {
  if (!def || !patternApplies(def.pattern, modality)) return null;
  return { ...buildFormatRule(def), from_tournament: true };
}

/**
 * O que gravar na modalidade para seguir o padrão do torneio (`follow`) ou
 * passar a ter formato específico, com `n` inscrições ativas. Seguir traz as
 * fases da faixa de `n` (como escolher o padrão no formulário); deixar de
 * seguir mantém as fases que ela tem, agora editáveis. `null` = nada muda
 * (já segue a mesma versão; não segue e continua sem seguir; o padrão não
 * serve para ela e ela não o seguia). Só antes do sorteio — quem chama confere.
 */
export function defaultFollowPatch(modality, def, follow, n) {
  if (!follow) return followsTournamentDefault(modality) ? { format_rule: null } : null;
  const rule = defaultRuleFor(def, modality);
  // O padrão do torneio mudou para um que não serve a ela: passa a formato específico.
  if (!rule) return followsTournamentDefault(modality) ? { format_rule: null } : null;
  const atual = modality?.format_rule;
  if (atual?.from_tournament && atual.origin === rule.origin && atual.pattern_id === rule.pattern_id && atual.version === rule.version) return null;
  const band = followedBand(rule.snapshot, n);
  return {
    format_rule: rule,
    ...(band ? { stages: band.stages } : {}),
    ...(band?.match_duration_minutes ? { match_duration_minutes: band.match_duration_minutes } : {}),
  };
}

/** Quem segue o padrão do torneio e quem tem formato próprio (nomes), para o regulamento e a gestão. */
export function defaultCoverage(modalities = []) {
  const following = [];
  const own = [];
  (modalities || []).forEach((m) => (followsTournamentDefault(m) ? following : own).push(m.name || ''));
  return { following, own };
}
