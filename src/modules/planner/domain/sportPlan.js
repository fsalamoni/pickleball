/**
 * O PLANEJADOR NOS OUTROS ESPORTES (multi esportes, etapa 6 — docs/62 §5K).
 *
 * O motor (`planner.js`) não sabe de esporte: recebe pessoas, turnos, minutos
 * por jogo e, quando o jogo é de um contra um, `singles`. Este arquivo traduz
 * o ESPORTE para essas entradas:
 *
 *  - o RITMO: os formatos de placar do esporte (`sportScoring.js`), cada um
 *    com a duração estimada de um jogo;
 *  - as FAIXAS: os níveis do próprio esporte (`sportLevels.js`), no lugar das
 *    faixas de DUPR do pickleball — o nível de um esporte não vale no outro;
 *  - os NOMES: como chamar um grupo ("3ª a 1ª classe").
 *
 * No pickleball tudo aqui devolve o de sempre (`MATCH_PACES`, sem faixas
 * próprias). Puro — sem React, sem Firebase.
 */
import { t } from '@/core/i18n';
import { SPORT, isDefaultSport, sportField } from '@/core/domain/sports';
import { SCORE_UNIT, scoringFormats, scoringOf } from '@/core/domain/sportScoring';
import { SPORT_LEVELS, hasSportLevels, sportLevelOptions, sportLevelRank, sportLevelSteps } from '@/core/domain/sportLevels';
import { MATCH_PACES } from './planner';

/** O ritmo "Outro" (minutos digitados) — vale em todo esporte. */
export const CUSTOM_PACE = 'custom';

/* --------------------------------- o ritmo --------------------------------- */

// Estimativas, ditas como estimativas na tela. Um game de tênis ou de
// padel leva perto de 4 minutos (3 no beach tennis, sem vantagem), e um set até N games tem em média
// 1,6 × N games; nos esportes de pontos, o tempo de um ponto (com a bola
// parada) e 1,7 × N pontos por parcial. Melhor de 3 dura 2,4 parciais em
// média; de 5, 4; de 7, 5,6. Tudo com 5 minutos de troca de quadra.
const TROCA = 5;
const MIN_POR_GAME = Object.freeze({ [SPORT.BEACH_TENNIS]: 3 });
const SEG_POR_PONTO = Object.freeze({ [SPORT.BADMINTON]: 25, [SPORT.TABLE_TENNIS]: 15, [SPORT.SQUASH]: 35 });
const PARCIAIS = Object.freeze({ 1: 1, 3: 2.4, 5: 4, 7: 5.6 });
const de5em5 = (min) => Math.max(10, Math.round(min / 5) * 5);

function minutosDoFormato(sport, sc) {
  // "Por pontos" nos esportes de games: o jogo curto do Americano.
  if (sc.unit === SCORE_UNIT.POINTS && !sc.to) return 20;
  const parciais = PARCIAIS[sc.bestOf] || sc.bestOf * 0.8;
  if (sc.unit === SCORE_UNIT.GAMES) {
    const set = sc.to * 1.6 * (MIN_POR_GAME[sport] || 4);
    // Com match tie-break, o set decisivo (0,4 em média) vira um jogo de 10 pontos.
    return de5em5(TROCA + (sc.mtb ? 2 * set + 0.4 * 10 : parciais * set));
  }
  return de5em5(TROCA + (parciais * sc.to * 1.7 * (SEG_POR_PONTO[sport] || 25)) / 60);
}

/**
 * Os ritmos de jogo do esporte, com o nome já na língua da pessoa.
 *
 * @returns {Array<{ id: string, label: string, minutes: number }>}
 */
export function matchPaces(sport) {
  const formatos = scoringFormats(sport);
  if (!formatos.length) return MATCH_PACES.map((p) => ({ ...p, label: t(p.label) }));
  return formatos.map((f) => ({
    id: f.id,
    label: f.label,
    minutes: minutosDoFormato(sport, scoringOf({ ...sportField(sport), scoring: { format: f.id } })),
  }));
}

/** O ritmo com que o esporte começa: no outro esporte, a partida curta do dia de jogo. */
export function defaultPace(sport) {
  return isDefaultSport(sportField(sport)) ? MATCH_PACES[0].id : scoringOf(sportField(sport)).format;
}

/** O ritmo que vale: o escolhido se for do esporte (ou "Outro"), senão o padrão dele. */
export function paceFor(sport, pace) {
  return pace === CUSTOM_PACE || matchPaces(sport).some((p) => p.id === pace) ? pace : defaultPace(sport);
}

/** Minutos por jogo do ritmo escolhido. */
export function paceMinutesFor(sport, pace, customMinutes) {
  if (pace === CUSTOM_PACE) return Number(customMinutes) || 20;
  const lista = matchPaces(sport);
  return (lista.find((p) => p.id === pace) || lista.find((p) => p.id === defaultPace(sport)) || lista[0]).minutes;
}

/**
 * O formato de placar a gravar nas fases e no dia de jogo criados: o ritmo
 * escolhido, quando é um formato do esporte. Pickleball e "Outro" não gravam.
 */
export function paceScoring(sport, pace) {
  return scoringFormats(sport).some((f) => f.id === pace) ? { format: pace } : null;
}

/* --------------------------------- as faixas --------------------------------- */

/** Quantos níveis o esporte tem (0 no pickleball: lá valem as faixas de DUPR). */
export function planBandCount(sport) {
  return hasSportLevels(sport) ? SPORT_LEVELS[sport].length : 0;
}

/** Os níveis do esporte para o seletor de uma linha de contagem: `value` é a posição. */
export function planBandOptions(sport) {
  return sportLevelOptions(sport).map((o, i) => ({ value: String(i), label: o.label }));
}

/** A posição (faixa) do nível declarado; desconhecido = `null`, e não barra ninguém. */
export function planBandOf(sport, levelId) {
  return sportLevelRank(sport, levelId);
}

/** A posição do nível a partir do número do sorteio (`fetchSportLevelValues`). */
export function planBandOfValue(sport, value) {
  const n = Number(value);
  if (!hasSportLevels(sport) || value == null || !Number.isFinite(n)) return null;
  const i = sportLevelSteps(sport).findIndex((s) => Math.abs(s.value - n) < 0.005);
  return i < 0 ? null : i;
}

/** O id (gravado) e o nome do nível numa posição. */
export const planBandId = (sport, band) => (hasSportLevels(sport) && band != null ? SPORT_LEVELS[sport][band]?.id || null : null);
export const planBandLabel = (sport, band) => (band == null ? '' : sportLevelOptions(sport)[band]?.label || '');

const ptBr = (nivel) => (nivel.n === undefined ? nivel.label : nivel.label.replace('{n}', nivel.n));

/**
 * O nome da faixa de um grupo ("5ª classe", "3ª a 1ª classe", "até Classe B").
 * `pt: true` devolve em português (o que é gravado); senão na língua da pessoa.
 */
export function planBandText(sport, seg, { pt = false } = {}) {
  if (!hasSportLevels(sport) || seg?.bandFrom == null || seg?.bandTo == null) return '';
  const lista = SPORT_LEVELS[sport];
  const nome = (i) => (pt ? ptBr(lista[i]) : sportLevelOptions(sport)[i]?.label) || '';
  const min = nome(seg.bandFrom);
  const max = nome(seg.bandTo);
  if (seg.bandFrom === seg.bandTo) return min;
  if (seg.bandFrom <= 0) return pt ? `até ${max}` : t('até {max}', { max });
  if (seg.bandTo >= lista.length - 1) return pt ? `${min} ou mais` : t('{min} ou mais', { min });
  return pt ? `${min} a ${max}` : t('{min} a {max}', { min, max });
}

/** A categoria da modalidade criada: o nível do esporte quando o grupo é de um só; senão `null` (aberta). */
export function planBandLevelId(sport, seg) {
  if (!hasSportLevels(sport) || seg?.bandFrom == null || seg.bandFrom !== seg.bandTo) return null;
  return SPORT_LEVELS[sport][seg.bandFrom]?.id || null;
}
