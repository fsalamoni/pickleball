/**
 * ⭐ As LISTAS do torneio (docs/26 §22): a fonte única do que a faixa etária
 * de uma modalidade QUER DIZER — o nome, a regra de idade e a data em que a
 * idade é contada.
 *
 * Três camadas, como no plano aprovado pelo Flavio (2026-12-16):
 *  1. o CATÁLOGO da plataforma (`AGE_BRACKETS`, ids gravados, nunca renomeie),
 *     cada faixa com a sua regra (`AGE_RULE`);
 *  2. a lista PADRÃO (`AGE_CATEGORY`, a de sempre: Open, Sub-19, 35+, 50+,
 *     60+, 70+);
 *  3. a lista do TORNEIO (aba Listas, `tournaments.lists`), que pode ter
 *     faixas do catálogo e linhas PRÓPRIAS. A linha própria é FOTOGRAFADA na modalidade
 *     (`age_category: 'custom'` + `age_label`/`age_min`/`age_max`): a
 *     modalidade explica a si mesma, e mudar a lista depois não muda
 *     inscrição nem resultado.
 *
 * "Sub-N" quer dizer ATÉ N−1 anos (o Sub-19 de sempre é "18 anos ou menos";
 * é também a convenção das confederações brasileiras). "N+" quer dizer N anos
 * ou mais.
 *
 * Toda tela que MOSTRA a faixa de uma modalidade usa `ageCategoryText`, e toda
 * conta de idade passa por `ageCategoryOf` (guarda em
 * `src/core/guards/listasDoTorneio.test.js`). Lógica pura.
 */
import { t, tk, fmtData } from '@/core/i18n';
import { AGE_CATEGORY, AGE_CATEGORY_LABELS } from './constants.js';
import { diaLocal } from '../../home/domain/freshness.js';

/** Marca da linha própria do torneio (gravada em `age_category`). */
export const CUSTOM_AGE = 'custom';

/** O catálogo completo, na ordem do seletor. Ids GRAVADOS. */
export const AGE_BRACKETS = Object.freeze([
  'open', 'u10', 'u12', 'u14', 'u16', 'u18', 'u19',
  '19plus', '30plus', '35plus', '40plus', '45plus', '50plus', '55plus',
  '60plus', '65plus', '70plus', '75plus', '80plus', '85plus', '90plus',
]);

/** A regra de cada faixa do catálogo: idade mínima e/ou máxima (`null` = sem limite). */
export const AGE_RULE = Object.freeze(Object.fromEntries(AGE_BRACKETS.map((id) => {
  if (id === 'open') return [id, Object.freeze({ min: null, max: null })];
  const sub = id.match(/^u(\d+)$/);
  if (sub) return [id, Object.freeze({ min: null, max: Number(sub[1]) - 1 })];
  return [id, Object.freeze({ min: Number(id.replace('plus', '')), max: null })];
})));

/** A lista padrão da plataforma (a de sempre). */
export const DEFAULT_AGE_LIST = Object.freeze(Object.values(AGE_CATEGORY));

/** Limites de uma linha própria. */
export const AGE_LIMITS = Object.freeze({ label: 40, minAge: 0, maxAge: 120 });

/**
 * Como a idade é contada no torneio (`tournaments.age_ref`, escolhido na aba
 * Geral e válido para TODAS as modalidades com faixa etária — pedido do
 * Flavio, 2026-12-16):
 *  - `today`: a idade na inscrição — o de sempre; é o que vale quando o
 *    torneio não diz nada;
 *  - `dec31`: a idade no ano, em 31/12 do ano do torneio (regra da USA
 *    Pickleball e das confederações brasileiras).
 */
export const AGE_REF = Object.freeze({ TODAY: 'today', DEC31: 'dec31' });

const inteiro = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < AGE_LIMITS.minAge || n > AGE_LIMITS.maxAge) return null;
  return n;
};

/** É uma faixa do catálogo? */
export const isCatalogAge = (id) => AGE_BRACKETS.includes(id);

/** A modalidade usa uma linha PRÓPRIA do torneio? */
export const isCustomAge = (modality) => modality?.age_category === CUSTOM_AGE;

/** O nome de uma faixa do CATÁLOGO pelo id (classes da federação, Carreira). Id desconhecido aparece como foi gravado. */
export function ageCategoryLabel(id) {
  if (!id) return '';
  return AGE_CATEGORY_LABELS[id] || String(id);
}

/**
 * A faixa etária da modalidade: `{ id, label, min, max, custom }`. Sem faixa
 * gravada é Open. Linha própria sem nome ou com regra inválida vale como
 * "sem limite" — nunca barra ninguém por um dado que não se entende.
 */
export function ageCategoryOf(modality) {
  const id = modality?.age_category || AGE_CATEGORY.OPEN;
  if (id === CUSTOM_AGE) {
    let min = inteiro(modality?.age_min);
    let max = inteiro(modality?.age_max);
    if (min != null && max != null && min > max) { min = null; max = null; }
    const label = String(modality?.age_label || '').trim().slice(0, AGE_LIMITS.label) || t('Faixa própria');
    return { id, label, min, max, custom: true };
  }
  const regra = AGE_RULE[id] || { min: null, max: null };
  return { id, label: ageCategoryLabel(id), min: regra.min, max: regra.max, custom: false };
}

/** O nome da faixa da modalidade, para qualquer tela. */
export const ageCategoryText = (modality) => ageCategoryOf(modality).label;

/** A chave para agrupar modalidades pela faixa (filtros): o id, ou `custom:<nome>`. */
export function ageCategoryKey(modality) {
  const f = ageCategoryOf(modality);
  return f.custom ? `${CUSTOM_AGE}:${f.label.toLowerCase()}` : f.id;
}

/** A faixa é "qualquer idade"? */
export const isOpenAge = (modality) => {
  const f = ageCategoryOf(modality);
  return f.min == null && f.max == null;
};

/** A regra em palavras: "até 11 anos", "50 anos ou mais", "de 19 a 29 anos", "qualquer idade". */
export function ageRuleText({ min = null, max = null } = {}) {
  if (min != null && max != null) return t('de {min} a {max} anos', { min, max });
  if (max != null) return t('até {max} anos', { max });
  if (min != null) return t('{min} anos ou mais', { min });
  return t('qualquer idade');
}

/** A forma de contar a idade no torneio (ausente = na inscrição, como sempre). */
export function ageRefOf(tournament) {
  const ref = tournament?.age_ref;
  return Object.values(AGE_REF).includes(ref) ? ref : AGE_REF.TODAY;
}

/** O ano do torneio (o do início; sem data, o de agora). */
function anoDoTorneio(tournament, now) {
  const dia = diaLocal(tournament?.starts_at);
  return dia ? Number(dia.slice(0, 4)) : now.getFullYear();
}

/** A data em que a idade é contada: hoje, ou 31/12 do ano do torneio. */
export function ageReferenceDate(tournament, now = new Date()) {
  if (ageRefOf(tournament) === AGE_REF.DEC31) return new Date(anoDoTorneio(tournament, now), 11, 31);
  return now;
}

const DIA = { day: '2-digit', month: '2-digit', year: 'numeric' };

/** "em 31/12/2027" ou '' (na inscrição) — para as mensagens. */
export function ageReferenceText(tournament, now = new Date()) {
  if (ageRefOf(tournament) !== AGE_REF.DEC31) return '';
  return t('em {data}', { data: fmtData(ageReferenceDate(tournament, now), DIA) });
}

export const AGE_REF_LABELS = Object.freeze({
  [AGE_REF.TODAY]: tk('Idade na inscrição'),
  [AGE_REF.DEC31]: tk('Idade no ano (em 31/12 do ano do torneio)'),
});

export const AGE_REF_HINTS = Object.freeze({
  [AGE_REF.TODAY]: tk('Vale a idade que a pessoa tem no dia em que se inscreve.'),
  [AGE_REF.DEC31]: tk('Vale a idade que a pessoa completa até 31/12 do ano do torneio — a regra da USA Pickleball e das confederações brasileiras.'),
});

/** Normaliza o valor gravado em `tournaments.age_ref`. */
export const normalizeAgeRef = (v) => (v === AGE_REF.DEC31 ? AGE_REF.DEC31 : AGE_REF.TODAY);

/**
 * Os campos que a modalidade GRAVA para a faixa. Faixa do catálogo grava só o
 * id; linha própria grava a fotografia (nome + regra). Linha própria sem nome
 * ou sem nenhuma regra não é aceita (vira Open) — o serviço chama isto antes
 * de gravar, a tela confere antes de oferecer.
 */
export function ageCategoryFields(data = {}) {
  const id = data.age_category || AGE_CATEGORY.OPEN;
  if (id !== CUSTOM_AGE) return { age_category: id };
  const label = String(data.age_label || '').trim().slice(0, AGE_LIMITS.label);
  const min = inteiro(data.age_min);
  const max = inteiro(data.age_max);
  if (!label || (min == null && max == null) || (min != null && max != null && min > max)) {
    return { age_category: AGE_CATEGORY.OPEN };
  }
  return { age_category: CUSTOM_AGE, age_label: label, age_min: min, age_max: max };
}

/* ------------------------- a lista do torneio (aba Listas) ------------------------- */

/**
 * O que fica gravado em `tournaments.lists` (opcional, docs/26 §22.4):
 * `{ v: 1, age: { items }, level: { <esporte>: { items } }, gender: { items }, format: { items } }`.
 * Lista ausente (ou vazia) = o padrão: o do admin da plataforma
 * (`platform_settings/tournament_lists`, mesmo formato só com `age` e `level`)
 * e, sem ele, o de sempre.
 *
 * Itens de faixa etária: o id do catálogo (`'u12'`) ou a linha própria
 * `{ key, label, min, max }`. A `key` só liga a linha à opção do seletor; a
 * modalidade grava a FOTOGRAFIA (nome e regra), nunca a key.
 */
export const LISTS_VERSION = 1;
export const LIST_MAX_ITEMS = 30;
export const FORMAT_TEAM = 'team';
export const GENDER_ITEMS = Object.freeze(['male', 'female', 'mixed', 'open']);
export const FORMAT_ITEMS = Object.freeze(['singles', 'doubles', FORMAT_TEAM]);

/** Atalhos da faixa etária. */
export const AGE_PRESETS = Object.freeze({
  padrao: Object.freeze([...DEFAULT_AGE_LIST]),
  juniores: Object.freeze(['u10', 'u12', 'u14', 'u16', 'u18']),
  seniores5: Object.freeze(['35plus', '40plus', '45plus', '50plus', '55plus', '60plus', '65plus', '70plus', '75plus', '80plus', '85plus', '90plus']),
});
export const AGE_PRESET_LABELS = Object.freeze({
  padrao: tk('Restaurar o padrão'),
  juniores: tk('Juniores (Sub-10 a Sub-18)'),
  seniores5: tk('Seniores de 5 em 5 anos (35+ a 90+)'),
});

const textoCurto = (v) => String(v || '').trim().slice(0, AGE_LIMITS.label);
const chaveDe = (v, i) => {
  const k = String(v || '').replace(/[^a-z0-9_-]/gi, '').slice(0, 20);
  return k || `l${i + 1}`;
};

/** Uma linha própria de faixa etária válida, ou `null` (sem nome, sem regra ou mínima > máxima). */
export function normalizeAgeRow(row, i = 0) {
  const label = textoCurto(row?.label);
  const min = inteiro(row?.min);
  const max = inteiro(row?.max);
  if (!label || (min == null && max == null) || (min != null && max != null && min > max)) return null;
  return { key: chaveDe(row?.key, i), label, min, max };
}

/** Os itens de uma lista de faixa etária: ids do catálogo e linhas próprias, sem repetir. */
export function normalizeAgeItems(items) {
  if (!Array.isArray(items)) return [];
  const out = [];
  const vistos = new Set();
  items.forEach((it, i) => {
    if (out.length >= LIST_MAX_ITEMS) return;
    if (typeof it === 'string') {
      if (isCatalogAge(it) && !vistos.has(it)) { vistos.add(it); out.push(it); }
      return;
    }
    const row = normalizeAgeRow(it, i);
    if (!row) return;
    let { key } = row;
    while (vistos.has(`custom:${key}`)) key = `${key}x`;
    vistos.add(`custom:${key}`);
    out.push({ ...row, key });
  });
  return out;
}

/** Subconjunto, na ordem dada, de uma lista fechada. */
export function normalizeSubset(items, allowed) {
  if (!Array.isArray(items)) return [];
  return [...new Set(items.filter((x) => allowed.includes(x)))];
}

/** Itens da lista de NÍVEL de um esporte: valores da categoria e linhas `{ key, label }`. */
export function normalizeLevelItems(items, allowed = null) {
  if (!Array.isArray(items)) return [];
  const out = [];
  const vistos = new Set();
  items.forEach((it, i) => {
    if (out.length >= LIST_MAX_ITEMS) return;
    if (typeof it === 'string') {
      if (it !== 'other' && (!allowed || allowed.includes(it)) && !vistos.has(it)) { vistos.add(it); out.push(it); }
      return;
    }
    const label = textoCurto(it?.label);
    if (!label) return;
    let key = chaveDe(it?.key, i);
    while (vistos.has(`other:${key}`)) key = `${key}x`;
    vistos.add(`other:${key}`);
    out.push({ key, label });
  });
  return out;
}

/**
 * O que se grava em `tournaments.lists` (ou no padrão da plataforma): só as
 * listas com algum item. Nível por esporte (id do esporte livre, até 20).
 */
export function normalizeTournamentLists(lists) {
  const out = { v: LISTS_VERSION };
  const age = normalizeAgeItems(lists?.age?.items);
  if (age.length) out.age = { items: age };
  const level = {};
  Object.entries(lists?.level || {}).slice(0, 20).forEach(([sport, v]) => {
    const items = normalizeLevelItems(v?.items);
    if (/^[a-z_]{2,30}$/.test(sport) && items.length) level[sport] = { items };
  });
  if (Object.keys(level).length) out.level = level;
  const gender = normalizeSubset(lists?.gender?.items, GENDER_ITEMS);
  if (gender.length) out.gender = { items: gender };
  const format = normalizeSubset(lists?.format?.items, FORMAT_ITEMS);
  if (format.length) out.format = { items: format };
  return out;
}

/**
 * As listas que VALEM no torneio. `on` é a flag `tournament_lists`: desligada,
 * tudo é o de sempre (nada muda na tela). Sem lista própria vale o padrão do
 * admin da plataforma; sem ele, o de sempre. `level[esporte]` só existe quando
 * alguém o definiu (senão o seletor usa as opções do esporte, como sempre).
 */
export function resolveTournamentLists(tournament, platform = null, { on = false } = {}) {
  if (!on) return { age: [...DEFAULT_AGE_LIST], level: {}, gender: [...GENDER_ITEMS], format: [...FORMAT_ITEMS] };
  const proprio = normalizeTournamentLists(tournament?.lists);
  const padrao = normalizeTournamentLists(platform);
  return {
    age: proprio.age?.items || padrao.age?.items || [...DEFAULT_AGE_LIST],
    level: Object.fromEntries(Object.entries({ ...(padrao.level || {}), ...(proprio.level || {}) }).map(([k, v]) => [k, v.items])),
    gender: proprio.gender?.items || [...GENDER_ITEMS],
    format: proprio.format?.items || [...FORMAT_ITEMS],
  };
}

const opcaoDaLinha = (row) => ({ value: `${CUSTOM_AGE}:${row.key}`, label: row.label, hint: ageRuleText(row) });
const mesmaLinha = (row, f) => row.label.toLowerCase() === String(f.label || '').toLowerCase()
  && (row.min ?? null) === (f.min ?? null) && (row.max ?? null) === (f.max ?? null);

/**
 * As opções do seletor de faixa da modalidade: `[{ value, label, hint }]`.
 * `list`: a lista do torneio (`resolveTournamentLists(...).age`; sem ela, a
 * padrão). A faixa que a modalidade JÁ TEM entra sempre (editar uma
 * modalidade antiga nunca apaga a escolha dela).
 */
export function ageCategoryChoices({ current = null, list = null } = {}) {
  const itens = normalizeAgeItems(list || DEFAULT_AGE_LIST);
  const opts = itens.map((it) => (typeof it === 'string'
    ? { value: it, label: ageCategoryLabel(it), hint: ageRuleText(AGE_RULE[it]) }
    : opcaoDaLinha(it)));
  if (current && current.age_category) {
    const f = ageCategoryOf(current);
    const presente = f.custom
      ? itens.some((it) => typeof it !== 'string' && mesmaLinha(it, f))
      : opts.some((o) => o.value === f.id);
    if (!presente) opts.push({ value: f.id, label: f.label, hint: ageRuleText(f) });
  }
  return opts;
}

/** O valor do seletor para o que o formulário tem (a linha própria acha a sua opção pela fotografia). */
export function ageChoiceValue(form, list = null) {
  const f = ageCategoryOf(form);
  if (!f.custom) return f.id;
  const row = normalizeAgeItems(list || []).find((it) => typeof it !== 'string' && mesmaLinha(it, f));
  return row ? `${CUSTOM_AGE}:${row.key}` : CUSTOM_AGE;
}

/**
 * Os campos do formulário para a opção escolhida. `custom:<key>` fotografa a
 * linha da lista; `custom` sozinho é a faixa própria que a modalidade já
 * tinha (`current`).
 */
export function ageChoiceFields(value, list = null, current = null) {
  if (value === CUSTOM_AGE) {
    const f = ageCategoryOf(current);
    return { age_category: CUSTOM_AGE, age_label: f.label, age_min: f.min, age_max: f.max };
  }
  if (String(value).startsWith(`${CUSTOM_AGE}:`)) {
    const key = String(value).slice(CUSTOM_AGE.length + 1);
    const row = normalizeAgeItems(list || []).find((it) => typeof it !== 'string' && it.key === key);
    if (row) return { age_category: CUSTOM_AGE, age_label: row.label, age_min: row.min, age_max: row.max };
  }
  return { age_category: isCatalogAge(value) ? value : AGE_CATEGORY.OPEN, age_label: null, age_min: null, age_max: null };
}

/** As opções de gênero do torneio (a que a modalidade já tem nunca some). */
export function genderChoices(list = null, current = null) {
  const ids = normalizeSubset(list || GENDER_ITEMS, GENDER_ITEMS);
  if (current && !ids.includes(current)) ids.push(current);
  return ids;
}

/** Os formatos do torneio: `singles`, `doubles`, `team` (a que a modalidade já tem nunca some). */
export function formatChoices(list = null, current = null) {
  const ids = normalizeSubset(list || FORMAT_ITEMS, FORMAT_ITEMS);
  if (current && !ids.includes(current)) ids.push(current);
  return ids;
}

/**
 * Quantas modalidades do torneio usam cada item (o aviso "usada em 3
 * modalidades" da aba Listas). Faixa própria conta pelo nome.
 */
export function listUsage(modalities = []) {
  const conta = (m, k) => m.set(k, (m.get(k) || 0) + 1);
  const age = new Map();
  const level = new Map();
  const gender = new Map();
  const format = new Map();
  (modalities || []).forEach((m) => {
    const f = ageCategoryOf(m);
    conta(age, f.custom ? `${CUSTOM_AGE}:${f.label.toLowerCase()}` : f.id);
    if (m.skill_level) conta(level, m.skill_level === 'other' ? `other:${String(m.level_label || '').toLowerCase()}` : m.skill_level);
    conta(gender, m.gender_category || 'open');
    conta(format, m.team_config ? FORMAT_TEAM : (m.format || 'doubles'));
  });
  return { age, level, gender, format };
}

/** A chave de uso de um item de faixa etária (casa com `listUsage`). */
export const ageItemUsageKey = (it) => (typeof it === 'string' ? it : `${CUSTOM_AGE}:${it.label.toLowerCase()}`);

/**
 * A faixa vai ao ranking oficial da federação? Só as do catálogo: a linha
 * própria é exceção do torneio (docs/26 §22.3) — o navegador recusa o envio e
 * o servidor (`functions/federationRanking.js`) não lança os pontos.
 */
export const ageCountsForFederation = (modality) => !isCustomAge(modality);
