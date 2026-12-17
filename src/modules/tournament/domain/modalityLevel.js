/**
 * ⭐ O NÍVEL NA MODALIDADE, NO ESPORTE DELA (docs/62 §5I) — fonte única.
 *
 * Duas coisas falam de nível numa modalidade de torneio:
 *  - a CATEGORIA da modalidade (`tournament_modalities.skill_level`): para quem
 *    ela é;
 *  - o nível de cada JOGADOR inscrito (`tournament_registrations.player_*_level`):
 *    o que ordena os cabeças e equilibra o sorteio.
 *
 * No pickleball as duas seguem como sempre (faixas oficiais e a tabela de
 * nivelamento). Numa modalidade de OUTRO esporte as duas usam os níveis
 * DAQUELE esporte, com os nomes dele (`core/domain/sportLevels.js`), mais
 * "OPEN" na categoria (todos os níveis). O nível de um esporte nunca vale no
 * outro: o id `pro` existe nas duas listas e quer dizer coisas diferentes —
 * por isso nenhuma tela ou conta lê esses campos sem passar por aqui.
 *
 * Lógica pura.
 */
import { isDefaultSport, sportOf } from '@/core/domain/sports';
import {
  hasSportLevels, sportLevelLabel, sportLevelOptions, sportLevelRank, sportLevelTerm, sportLevelValue,
} from '@/core/domain/sportLevels';
import { levelBracketOptions } from '@/core/domain/levelBrackets';
import { t } from '@/core/i18n';
import { LEVEL_OPTIONS } from '../../leveling/data/levels.js';
import { declaredLevelToUnified } from '../../rating/domain/unifiedLevel.js';
import { SKILL_LEVEL, SKILL_LEVEL_LABELS } from './constants.js';
import { levelRank } from './seeding.js';

/** A modalidade usa os níveis de OUTRO esporte? */
const doEsporte = (modality) => !isDefaultSport(modality) && hasSportLevels(sportOf(modality));

/* ------------------------- a categoria da modalidade ------------------------- */

/** A categoria com que a modalidade nasce: no outro esporte, OPEN (todos os níveis). */
export function defaultModalityLevel(modality) {
  return isDefaultSport(modality) ? SKILL_LEVEL.INTERMEDIATE : SKILL_LEVEL.OPEN;
}

/**
 * O que o seletor de categoria oferece. O valor que a modalidade JÁ tem nunca
 * sai da lista.
 *
 * @returns {Array<{ value: string, label: string }>}
 */
export function modalityLevelOptions(modality, current = null) {
  if (!doEsporte(modality)) return levelBracketOptions(current, { withOther: false });
  const opcoes = [
    ...sportLevelOptions(sportOf(modality)),
    { value: SKILL_LEVEL.OPEN, label: SKILL_LEVEL_LABELS[SKILL_LEVEL.OPEN] },
  ];
  if (current && !opcoes.some((o) => o.value === current)) opcoes.push({ value: current, label: String(current) });
  return opcoes;
}

/** O nome da categoria na tela ("Intermediário", "3ª classe", "OPEN"). */
export function modalityLevelLabel(modality) {
  const nivel = modality?.skill_level;
  if (!nivel) return '';
  // A categoria PRÓPRIA do torneio (aba Listas, docs/26 §22.4): o nome fotografado.
  if (nivel === OTHER) return String(modality?.level_label || '').trim() || t('Outra');
  if (doEsporte(modality) && sportLevelRank(sportOf(modality), nivel) !== null) return sportLevelLabel(sportOf(modality), nivel);
  return SKILL_LEVEL_LABELS[nivel] || String(nivel);
}

/* -------------------- a lista de nível do torneio (aba Listas) -------------------- */

const OTHER = 'other';
const LABEL_MAX = 40;
const rotuloDe = (v) => String(v || '').trim().slice(0, LABEL_MAX);

/**
 * As opções do seletor de categoria com a lista do torneio
 * (`resolveTournamentLists(...).level[esporte]`; sem ela, as do esporte).
 * Linha própria vira `other:<key>`; a categoria que a modalidade JÁ tem nunca
 * some.
 */
export function modalityLevelChoices(modality, { list = null, current = null } = {}) {
  const base = modalityLevelOptions(modality);
  const opts = !list?.length ? base : list.flatMap((it) => {
    if (typeof it !== 'string') return [{ value: `${OTHER}:${it.key}`, label: rotuloDe(it.label) }];
    const o = base.find((b) => b.value === it);
    return o ? [o] : [];
  });
  if (!opts.length) opts.push(...base);
  const atual = levelChoiceValue(current, list);
  if (atual && !opts.some((o) => o.value === atual)) {
    opts.push({ value: atual, label: modalityLevelLabel({ ...modality, ...current }) });
  }
  return opts;
}

/** O valor do seletor para o que o formulário tem (a linha própria acha a sua pelo nome). */
export function levelChoiceValue(form, list = null) {
  const nivel = form?.skill_level;
  if (nivel !== OTHER) return nivel || '';
  const nome = rotuloDe(form.level_label).toLowerCase();
  const row = (list || []).find((it) => typeof it !== 'string' && rotuloDe(it.label).toLowerCase() === nome);
  return row ? `${OTHER}:${row.key}` : OTHER;
}

/** Os campos do formulário para a opção escolhida (`other:<key>` fotografa o nome da linha). */
export function levelChoiceFields(value, list = null, current = null) {
  if (value === OTHER) return { skill_level: OTHER, level_label: rotuloDe(current?.level_label) || null };
  if (String(value).startsWith(`${OTHER}:`)) {
    const key = String(value).slice(OTHER.length + 1);
    const row = (list || []).find((it) => typeof it !== 'string' && it.key === key);
    if (row) return { skill_level: OTHER, level_label: rotuloDe(row.label) };
  }
  return { skill_level: value, level_label: null };
}

/** O que a modalidade grava: `level_label` só com a categoria própria (`other`). */
export function levelCategoryFields(data = {}) {
  if (data.skill_level !== OTHER) return { level_label: null };
  return { level_label: rotuloDe(data.level_label) || null };
}

/** Como a modalidade chama o nível: "Nível", "Categoria", "Classe" ou "Rating". */
export function modalityLevelTerm(modality) {
  return doEsporte(modality) ? sportLevelTerm(sportOf(modality)) : t('Nível');
}

/* --------------------------- o nível de cada jogador --------------------------- */

/**
 * O que o seletor de nível do JOGADOR oferece na inscrição.
 *
 * @returns {Array<{ value: string, label: string }>}
 */
export function playerLevelOptions(modality, { gender, current } = {}) {
  if (!doEsporte(modality)) return LEVEL_OPTIONS.map((o) => ({ value: o.code, label: o.label }));
  const opcoes = sportLevelOptions(sportOf(modality), { gender, current });
  if (current && !opcoes.some((o) => o.value === current)) opcoes.push({ value: current, label: String(current) });
  return opcoes;
}

/** O nome do nível de um jogador inscrito; desconhecido aparece como foi gravado. */
export function playerLevelLabel(modality, code) {
  if (!code) return '';
  if (doEsporte(modality)) return sportLevelLabel(sportOf(modality), code);
  return LEVEL_OPTIONS.find((o) => o.code === code)?.label || String(code);
}

/** A posição do nível do jogador (0 = o mais fraco); desconhecido = −1. */
export function playerLevelRank(modality, code) {
  if (!doEsporte(modality)) return isDefaultSport(modality) ? levelRank(code) : -1;
  return sportLevelRank(sportOf(modality), code) ?? -1;
}

/** O nível do jogador como NÚMERO do sorteio (régua de 2 a 8); desconhecido = `null`. */
export function playerLevelValue(modality, code) {
  if (!doEsporte(modality)) return isDefaultSport(modality) ? declaredLevelToUnified(code) : null;
  return sportLevelValue(sportOf(modality), code);
}

/**
 * O par de níveis de uma inscrição para `combinedStrength`: no pickleball os
 * códigos de sempre; no outro esporte só o NÚMERO, nunca o código (o `pro` de
 * um esporte não pode ser lido pela tabela do outro).
 */
export function registrationLevelMeta(modality, reg, { doubles = true } = {}) {
  const a = reg?.player_a_level || null;
  const b = doubles ? reg?.player_b_level || null : null;
  if (isDefaultSport(modality)) return { level: a, partner_level: b };
  return {
    level: null,
    partner_level: null,
    level_value: playerLevelValue(modality, a),
    partner_level_value: playerLevelValue(modality, b),
  };
}
