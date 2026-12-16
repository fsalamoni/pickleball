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
 *  3. a lista do TORNEIO (a aba Listas, próxima etapa do plano), que pode ter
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

/**
 * As opções do seletor de faixa da modalidade: `[{ value, label, hint }]`.
 * Hoje é a lista padrão; a faixa que a modalidade JÁ TEM entra sempre (editar
 * uma modalidade antiga nunca apaga a escolha dela).
 */
export function ageCategoryChoices({ current = null } = {}) {
  const ids = [...DEFAULT_AGE_LIST];
  const opts = ids.map((id) => ({ value: id, label: ageCategoryLabel(id), hint: ageRuleText(AGE_RULE[id]) }));
  if (current && current.age_category && !ids.includes(current.age_category)) {
    const f = ageCategoryOf(current);
    opts.push({ value: f.id, label: f.label, hint: ageRuleText(f) });
  }
  return opts;
}

/**
 * A faixa vai ao ranking oficial da federação? Só as do catálogo: a linha
 * própria é exceção do torneio (docs/26 §22.3) — o navegador recusa o envio e
 * o servidor (`functions/federationRanking.js`) não lança os pontos.
 */
export const ageCountsForFederation = (modality) => !isCustomAge(modality);
