import { t, tk } from '@/core/i18n';
import { SPORT, sportOf } from './sports.js';

/**
 * O PLACAR DE CADA ESPORTE (multi esportes, etapa 5 — docs/62 §5F).
 *
 * São duas famílias (plano §2.1):
 *
 *  - PONTOS: pickleball, badminton, tênis de mesa e squash. Cada parcial (set
 *    ou game, conforme o esporte chama) vai até um número de pontos.
 *  - GAMES E SETS: tênis, padel e beach tennis. O número de cada set são os
 *    GAMES vencidos (6-4), com tie-break no empate e, se combinado, o set
 *    decisivo trocado por um match tie-break de 10 pontos.
 *
 * No TORNEIO (etapa 6, docs/62 §5J) o formato é de cada FASE da modalidade
 * (`stages[].scoring_override = { format, deuce }`) e o padrão é outro: a
 * partida inteira do esporte (`tour`), não a partida curta do dia (`day`).
 *
 * O jogo é gravado do MESMO jeito nas duas (`games/domain/gameSets.js`): com
 * uma parcial, `score_*` é o placar dela; com duas ou mais, `score_*` são as
 * parciais vencidas, `sets` o placar de cada uma e `points_*` o total (de
 * pontos ou de games). Nada novo no jogo além da marca `mtb` no set que foi
 * match tie-break — ele vale UM game no total, não dez.
 *
 * O que muda por esporte é o FORMATO: quantas parciais, até quanto, e o nome
 * das coisas. O formato do dia mora em `game_days.scoring = { format, deuce }`
 * (opcional; ausente = o padrão do esporte para o dia). **Pickleball não tem
 * formato e não grava nada**: o placar dele é o de sempre.
 *
 * A conferência do placar digitado (`setIssue`) é um AVISO, nunca uma trava:
 * jogo de dia de jogo é combinado na quadra (tempo, set mais curto), e a regra
 * oficial que não foi seguida é dita, não imposta.
 *
 * Os ids de formato e de regra do 40 a 40 são GRAVADOS: nunca renomeie.
 */

export const SCORE_UNIT = Object.freeze({ POINTS: 'points', GAMES: 'games' });

const G = SCORE_UNIT.GAMES;
const P = SCORE_UNIT.POINTS;

/** Teto de parciais na tela quando o formato não pede mais (o de sempre). */
const BASE_MAX_SETS = 5;

/** Formatos de games e sets (tênis, padel, beach tennis). */
const GAME_FORMATS = Object.freeze([
  { id: 'set1', label: tk('1 set até 6 games'), unit: G, bestOf: 1, to: 6 },
  { id: 'short4', label: tk('1 set curto, até 4 games'), unit: G, bestOf: 1, to: 4 },
  { id: 'pro8', label: tk('1 set profissional (pro set), até 8 games'), unit: G, bestOf: 1, to: 8 },
  { id: 'sets3', label: tk('Melhor de 3 sets'), unit: G, bestOf: 3, to: 6 },
  { id: 'sets3_mtb', label: tk('Melhor de 3 sets, com o 3º em match tie-break de 10'), unit: G, bestOf: 3, to: 6, mtb: 10 },
  { id: 'points', label: tk('Por pontos (comum no Americano)'), unit: P, bestOf: 1 },
]);

/** Um formato de pontos: `n` parciais até `to` pontos (teto `cap`, se houver). */
const pts = (n, to, cap = null) => ({ id: `${n}x${to}`, unit: P, bestOf: n, to, cap });

/** Regras do 40 a 40 (só nos formatos de games). */
const AD = { id: 'ad', label: tk('Com vantagem') };
const NOAD = { id: 'noad', label: tk('Sem vantagem (um ponto decide no 40 a 40)') };
const GOLDEN = { id: 'golden', label: tk('Ponto de ouro (um ponto decide no 40 a 40)') };
const STAR = { id: 'star', label: tk('Star point (até duas vantagens; depois, um ponto decide)') };

/**
 * O placar de cada esporte que não é pickleball. `day` é o formato sugerido
 * para o DIA DE JOGO (partidas curtas, com rodízio) e `tour` o do TORNEIO (a
 * partida do regulamento do esporte); `piece` é como o esporte chama a
 * parcial; a primeira regra de `deuce` é a padrão.
 */
const SPORT_SCORING = Object.freeze({
  [SPORT.TENNIS]: { formats: GAME_FORMATS, day: 'set1', tour: 'sets3', piece: 'set', deuce: [AD, NOAD] },
  [SPORT.PADEL]: { formats: GAME_FORMATS, day: 'set1', tour: 'sets3', piece: 'set', deuce: [GOLDEN, AD, STAR] },
  [SPORT.BEACH_TENNIS]: { formats: GAME_FORMATS, day: 'set1', tour: 'sets3_mtb', piece: 'set', deuce: [NOAD] },
  [SPORT.BADMINTON]: { formats: [pts(1, 21, 30), pts(3, 21, 30), pts(1, 15, 21), pts(3, 15, 21)], day: '1x21', tour: '3x21', piece: 'game' },
  [SPORT.TABLE_TENNIS]: { formats: [pts(1, 11), pts(3, 11), pts(5, 11), pts(7, 11)], day: '3x11', tour: '5x11', piece: 'set' },
  [SPORT.SQUASH]: { formats: [pts(1, 11), pts(3, 11), pts(5, 11)], day: '3x11', tour: '5x11', piece: 'game' },
});

/** O placar de sempre (pickleball e todo documento sem esporte). */
const CLASSIC = Object.freeze({
  format: null, unit: P, piece: 'set', bestOf: 1, to: null, cap: null, mtb: null,
  deuce: null, startRows: 1, maxSets: BASE_MAX_SETS, custom: false,
});

const plural = (piece) => (piece === 'game' ? t('games') : t('sets'));
const singular = (piece) => (piece === 'game' ? t('game') : t('set'));

/** O nome de um formato, na língua da pessoa. */
function formatLabel(f, piece) {
  if (f.label) return t(f.label);
  return f.bestOf === 1
    ? t('1 {peca} de {p} pontos', { peca: singular(piece), p: f.to })
    : t('Melhor de {n} {pecas} de {p} pontos', { n: f.bestOf, pecas: plural(piece), p: f.to });
}

/** Os formatos de placar que o esporte oferece (`[]` no pickleball). */
export function scoringFormats(sport) {
  const cfg = SPORT_SCORING[sport];
  return cfg ? cfg.formats.map((f) => ({ id: f.id, label: formatLabel(f, cfg.piece) })) : [];
}

/**
 * As regras do 40 a 40 que o esporte oferece NAQUELE formato (`[]` quando não
 * há o que escolher: esporte de pontos, formato por pontos ou regra única).
 * `base` é o padrão quando o formato não veio: `'day'` ou `'tour'`.
 */
export function deuceChoices(sport, format, base = 'day') {
  const cfg = SPORT_SCORING[sport];
  const f = cfg?.formats.find((x) => x.id === format) || cfg?.formats.find((x) => x.id === cfg[base]);
  if (!cfg?.deuce || f?.unit !== G) return [];
  return cfg.deuce.map((d) => ({ id: d.id, label: t(d.label) }));
}

/**
 * O placar que vale para um documento com `sport` e `scoring` (o dia de jogo).
 * Formato que não é do esporte (sobrou de uma troca) vale o padrão do esporte:
 * o do dia de jogo, ou o do torneio com `base = 'tour'`.
 */
export function scoringOf(doc, base = 'day') {
  const sport = sportOf(doc);
  const cfg = SPORT_SCORING[sport];
  if (!cfg) return { ...CLASSIC, sport };
  const gravado = doc?.scoring || {};
  const f = cfg.formats.find((x) => x.id === gravado.format) || cfg.formats.find((x) => x.id === cfg[base]);
  const regras = f.unit === G ? cfg.deuce || [] : [];
  const deuce = regras.find((d) => d.id === gravado.deuce) || regras[0] || null;
  return {
    sport,
    format: f.id,
    label: formatLabel(f, cfg.piece),
    unit: f.unit,
    piece: cfg.piece,
    bestOf: f.bestOf,
    to: f.to ?? null,
    cap: f.cap ?? null,
    mtb: f.mtb ?? null,
    deuce: deuce?.id || null,
    deuceLabel: deuce ? t(deuce.label) : null,
    startRows: Math.ceil(f.bestOf / 2),
    maxSets: Math.max(f.bestOf, BASE_MAX_SETS),
    custom: true,
  };
}

/**
 * O que gravar em `scoring` a partir do que a tela mandou: só ids do esporte;
 * sem nada válido (ou no pickleball), `null` — o campo sai do documento.
 */
export function scoringPatch(sport, input, base = 'day') {
  const cfg = SPORT_SCORING[sport];
  if (!cfg || !input) return null;
  const f = cfg.formats.find((x) => x.id === input.format);
  const deuce = deuceChoices(sport, f?.id, base).find((d) => d.id === input.deuce);
  const out = { ...(f ? { format: f.id } : {}), ...(deuce ? { deuce: deuce.id } : {}) };
  return Object.keys(out).length ? out : null;
}

/** Esta linha (de 0) é o match tie-break do formato? */
export function isMatchTiebreak(scoring, index) {
  return !!scoring?.mtb && index === scoring.bestOf - 1;
}

/** O nome da parcial na linha `index`: "Set 2", "Game 1", "Match tie-break". */
export function pieceLabel(scoring, index) {
  if (isMatchTiebreak(scoring, index)) return t('Match tie-break');
  return scoring?.piece === 'game' ? t('Game {n}', { n: index + 1 }) : t('Set {n}', { n: index + 1 });
}

/** "Adicionar set" / "Adicionar game". */
export function addPieceLabel(scoring) {
  return scoring?.piece === 'game' ? t('Adicionar game') : t('Adicionar set');
}

/** O nome das parciais no plural, para o detalhe do placar: "sets" ou "games". */
export function piecesWord(scoring) {
  return plural(scoring?.piece);
}

/** O que o número de cada parcial conta: "pontos" ou "games". */
export function unitWord(scoring) {
  return scoring?.unit === G ? t('games') : t('pontos');
}

/** A linha "como ficou" do placar com várias parciais. */
export function tallyText(scoring, fields) {
  const v = { sa: fields.score_a, sb: fields.score_b, pa: fields.points_a, pb: fields.points_b };
  if (scoring?.unit === G) return t('Por sets: {sa} × {sb} ({pa} × {pb} em games)', v);
  return scoring?.piece === 'game'
    ? t('Por games: {sa} × {sb} ({pa} × {pb} em pontos)', v)
    : t('Por sets: {sa} × {sb} ({pa} × {pb} em pontos)', v);
}

/** O formato numa linha ("Melhor de 3 sets · Ponto de ouro…"), ou `null` no pickleball. */
export function scoringSummary(scoring) {
  if (!scoring?.custom) return null;
  return [scoring.label, scoring.deuceLabel].filter(Boolean).join(' · ');
}

/** Uma parcial até `to` com 2 de diferença (e teto `cap`, se houver) terminou assim? */
function finishedTo(w, l, to, cap) {
  if (w === to) return l <= to - 2;
  if (cap && w === cap) return l === cap - 1 || l === cap - 2;
  return w > to && (!cap || w < cap) && w - l === 2;
}

/**
 * O que NÃO bate com a regra do formato numa parcial digitada — um AVISO para
 * a tela mostrar, ou `null` (em branco, empatada, pickleball ou tudo certo).
 */
export function setIssue(scoring, set, index) {
  if (!scoring?.custom) return null;
  const vazio = (v) => v === '' || v == null;
  if (vazio(set?.a) || vazio(set?.b)) return null;
  const a = Number(set.a);
  const b = Number(set.b);
  if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0 || a === b) return null;
  const w = Math.max(a, b);
  const l = Math.min(a, b);

  if (isMatchTiebreak(scoring, index)) {
    return finishedTo(w, l, scoring.mtb, null)
      ? null
      : t('O match tie-break vai até {n} pontos, com 2 de diferença.', { n: scoring.mtb });
  }
  if (scoring.unit === G) {
    const n = scoring.to;
    const ok = (w === n && l <= n - 2) || (w === n + 1 && (l === n - 1 || l === n));
    return ok ? null : t('Um set até {n} games termina em {n} (com 2 de diferença), {a} ou {b}.', {
      n, a: `${n + 1}-${n - 1}`, b: `${n + 1}-${n}`,
    });
  }
  if (!scoring.to || finishedTo(w, l, scoring.to, scoring.cap)) return null;
  return scoring.cap
    ? t('Vai até {n} pontos, com 2 de diferença (no máximo {c}).', { n: scoring.to, c: scoring.cap })
    : t('Vai até {n} pontos, com 2 de diferença.', { n: scoring.to });
}
