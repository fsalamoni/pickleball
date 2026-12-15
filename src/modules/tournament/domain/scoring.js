/**
 * Engine de pontuação de pickleball.
 *
 * Cobre:
 *  - Determinação de vencedor de um game / partida considerando regras CBP/USAP.
 *  - Cálculo de pontos de classificação por vitória, set e saldo configurável pelo admin.
 *  - Validação básica de placar de game.
 *
 * Regras principais (CBP e USAP convergem na maioria dos pontos competitivos):
 *  - Game termina quando um lado atinge a pontuação alvo (11/15/21) com
 *    diferença mínima de 2 pontos sobre o adversário.
 *  - Em torneios pode-se jogar 1, 3 ou 5 sets (best-of).
 *  - Em regras CBP, o "rally scoring" é uma variante: ponto a cada bola jogada.
 *    Em regras USAP tradicionais, só pontua quem sacou.
 *    Para fins de pontuação no torneio, só o placar final do game importa.
 *
 * MODALIDADE DE OUTRO ESPORTE (multi esportes, etapa 6 — docs/62 §5J): o placar
 * é o do esporte. `resolveStageScoringConfig` devolve a configuração com
 * `sport_scoring` (o formato da fase, de `core/domain/sportScoring.js`) e todo
 * o motor passa a segui-lo: quantas parciais, o nome delas, o match tie-break
 * valendo UM set e UM game. Ali vence a parcial quem fez mais; o que foge do
 * formato é AVISADO na tela (`gameIssue`), nunca barrado — como no dia de
 * jogo. No pickleball nada muda.
 */

import { RULESET, RULESET_LABELS, TARGET_SCORE, MATCH_STATUS } from './constants.js';
import { t } from '@/core/i18n';
import { sportField, sportOf } from '@/core/domain/sports';
import {
  SCORE_UNIT, isMatchTiebreak, scoringOf, scoringSummary, setIssue,
} from '@/core/domain/sportScoring';

/** Configuração padrão de pontuação do torneio. */
export const DEFAULT_SCORING_CONFIG = Object.freeze({
  ruleset: RULESET.CBP,
  target_score: TARGET_SCORE.ELEVEN,
  win_by_two: true,
  /** Hard cap quando há vantagem (ex.: 11 com cap 15 = quem chegar primeiro a 15, mesmo sem 2 pts). */
  max_score_cap: null,
  /** Quantidade de sets em um match. */
  sets_per_match: 1,
  /** Pontos atribuídos no ranking. */
  points: {
    match_win: 3,
    match_draw: 1, // só faz sentido se sets_per_match for par; default não usado
    match_loss: 0,
    walkover_win: 3,
    walkover_loss: 0,
    /** Pontos extras por set vencido. */
    per_set_won: 0,
  },
});

/**
 * Normaliza configuração parcial mesclando com defaults.
 * @param {object} [config]
 */
export function normalizeScoringConfig(config) {
  const cfg = { ...DEFAULT_SCORING_CONFIG, ...(config || {}) };
  cfg.points = { ...DEFAULT_SCORING_CONFIG.points, ...(config?.points || {}) };
  // Outro esporte: os números do pickleball (11/15/21, 1/3/5 sets) não valem.
  if (cfg.sport_scoring?.custom) return cfg;
  if (!Object.values(TARGET_SCORE).includes(cfg.target_score)) {
    cfg.target_score = TARGET_SCORE.ELEVEN;
  }
  if (!Object.values(RULESET).includes(cfg.ruleset)) {
    cfg.ruleset = RULESET.CBP;
  }
  if (![1, 3, 5].includes(cfg.sets_per_match)) {
    cfg.sets_per_match = 1;
  }
  return cfg;
}

function mergeScoringLayers(configs = []) {
  return configs.reduce(
    (acc, config) => {
      if (!config || typeof config !== 'object') return acc;
      return {
        ...acc,
        ...config,
        points: config.points ? { ...acc.points, ...config.points } : acc.points,
      };
    },
    {
      ...DEFAULT_SCORING_CONFIG,
      points: { ...DEFAULT_SCORING_CONFIG.points },
    },
  );
}

/**
 * Normaliza apenas os campos editáveis no contexto de uma fase.
 * Mantém o shape pequeno para armazenar no array `stages`.
 * @param {object} [config]
 */
export function normalizeStageScoringOverride(config) {
  const cfg = normalizeScoringConfig(config);
  return {
    target_score: cfg.target_score,
    sets_per_match: cfg.sets_per_match,
    // O formato do esporte da modalidade (ids do catálogo; quem lê confere).
    ...(config?.format ? { format: String(config.format) } : {}),
    ...(config?.deuce ? { deuce: String(config.deuce) } : {}),
  };
}

/**
 * O placar do ESPORTE numa fase (`null` no pickleball). O formato é o da
 * própria fase — nunca herdado de outra —, e sem ele vale o padrão de torneio
 * do esporte.
 * @param {string|null|undefined} sport
 * @param {object|null|undefined} phase
 */
export function phaseSportScoring(sport, phase) {
  const sc = scoringOf({ ...sportField(sport), scoring: phase?.scoring_override }, 'tour');
  return sc.custom ? sc : null;
}

/**
 * Resolve a pontuação efetiva de uma fase, mesclando o torneio, a modalidade e
 * o override específico da fase (quando houver).
 * @param {object|null|undefined} modality
 * @param {object|null|undefined} tournament
 * @param {number} [stageIndex]
 */
export function resolveStageScoringConfig(modality, tournament, stageIndex = 0) {
  const stages = Array.isArray(modality?.stages) ? modality.stages : [];
  const normalizedStageIndex = Math.max(0, Number(stageIndex) || 0);
  const stage = stages[normalizedStageIndex] || null;
  const cfg = normalizeScoringConfig(
    mergeScoringLayers([
      tournament?.scoring,
      modality?.scoring_override,
      stage?.scoring_override,
    ]),
  );
  const sc = phaseSportScoring(sportOf(modality), stage);
  if (!sc) return cfg;
  return {
    ...cfg, sport_scoring: sc, sets_per_match: sc.bestOf, target_score: sc.to, max_score_cap: sc.cap, win_by_two: true,
  };
}

export function formatSetsPerMatchLabel(setsPerMatch) {
  const cfg = normalizeScoringConfig({ sets_per_match: setsPerMatch });
  return cfg.sets_per_match === 1 ? t('1 set') : t('Melhor de {sets_per_match}', { sets_per_match: cfg.sets_per_match });
}

export function formatScoringSummary(config) {
  const cfg = normalizeScoringConfig(config);
  if (cfg.sport_scoring) return scoringSummary(cfg.sport_scoring);
  return t('{target_score} pontos · {sets_per_match}', { target_score: cfg.target_score, sets_per_match: formatSetsPerMatchLabel(cfg.sets_per_match) });
}

/**
 * A linha que resume a fase para quem lê: "Regras · pontuação". Em modalidade
 * de outro esporte sai só o formato do placar — as regras brasileiras e
 * americanas são do pickleball.
 */
export function phaseScoringLine(config) {
  const cfg = normalizeScoringConfig(config);
  if (cfg.sport_scoring) return formatScoringSummary(cfg);
  return `${RULESET_LABELS[cfg.ruleset] || cfg.ruleset} · ${formatScoringSummary(cfg)}`;
}

/**
 * Valida e classifica o vencedor de um único game.
 * @param {{a: number, b: number}} game
 * @param {object} config
 * @returns {{winner: 'a' | 'b' | null, valid: boolean, reason?: string}}
 */
export function getGameWinner(game, config) {
  const cfg = normalizeScoringConfig(config);
  const a = Number(game?.a ?? 0);
  const b = Number(game?.b ?? 0);
  if (!Number.isFinite(a) || !Number.isFinite(b) || a < 0 || b < 0) {
    return { winner: null, valid: false, reason: t('Placar inválido.') };
  }
  if (cfg.sport_scoring) {
    if (a === b) return { winner: null, valid: false, reason: t('A parcial precisa de um vencedor.') };
    return { winner: a > b ? 'a' : 'b', valid: true };
  }
  if (a === b) return { winner: null, valid: false, reason: t('Empate não permitido em pickleball.') };
  const target = cfg.target_score;
  const cap = cfg.max_score_cap;
  const hi = Math.max(a, b);
  const lo = Math.min(a, b);
  const winner = a > b ? 'a' : 'b';
  if (hi < target) return { winner: null, valid: false, reason: t('Nenhum lado atingiu {target}.', { target }) };
  if (cfg.win_by_two) {
    if (cap && hi >= cap) return { winner, valid: true };
    if (hi - lo < 2) return { winner: null, valid: false, reason: t('É necessária vantagem de 2 pontos.') };
  }
  return { winner, valid: true };
}

/**
 * Calcula o vencedor de uma partida (best-of-sets) e o placar consolidado.
 * @param {{games: Array<{a:number,b:number}>, walkover?: 'a'|'b'|null}} match
 * @param {object} config
 * @returns {{
 *   winner: 'a' | 'b' | null,
 *   sets_a: number,
 *   sets_b: number,
 *   points_diff: number,
 *   finished: boolean,
 *   walkover: boolean,
 *   game_results: Array<{winner: 'a'|'b'|null, valid: boolean}>,
 * }}
 */
export function getMatchResult(match, config) {
  const cfg = normalizeScoringConfig(config);
  // CONFRONTO DE EQUIPES: o jogo não tem games próprios — ele é decidido pelas
  // ETAPAS (sub-jogos), já apuradas e gravadas por `recordConfrontation`. Para
  // o resto do motor (classificação, progressão de fase, chave), o confronto se
  // comporta como um jogo cujos "sets" são as etapas vencidas.
  if (match?.team_confrontation && match?.walkover !== 'a' && match?.walkover !== 'b') {
    const setsA = Number(match.etapa_wins_a) || 0;
    const setsB = Number(match.etapa_wins_b) || 0;
    const winner = match.winner_side === 'a' || match.winner_side === 'b' ? match.winner_side : null;
    return {
      winner,
      sets_a: setsA,
      sets_b: setsB,
      points_diff: (Number(match.points_a) || 0) - (Number(match.points_b) || 0),
      finished: winner != null && match.status === MATCH_STATUS.FINISHED,
      walkover: false,
      game_results: [],
    };
  }
  if (match?.walkover === 'a' || match?.walkover === 'b') {
    return {
      winner: match.walkover,
      sets_a: 0,
      sets_b: 0,
      points_diff: 0,
      finished: true,
      walkover: true,
      game_results: [],
    };
  }
  const games = Array.isArray(match?.games) ? match.games : [];
  const setsNeeded = Math.ceil(cfg.sets_per_match / 2);
  let setsA = 0;
  let setsB = 0;
  let diff = 0;
  const gameResults = games.map((g, i) => {
    const res = getGameWinner(g, cfg);
    if (res.valid) {
      if (res.winner === 'a') setsA += 1;
      else if (res.winner === 'b') setsB += 1;
      const d = (Number(g.a) || 0) - (Number(g.b) || 0);
      diff += g?.mtb || isMatchTiebreak(cfg.sport_scoring, i) ? Math.sign(d) : d;
    }
    return res;
  });
  const finished = setsA >= setsNeeded || setsB >= setsNeeded;
  const winner = finished ? (setsA > setsB ? 'a' : 'b') : null;
  return {
    winner,
    sets_a: setsA,
    sets_b: setsB,
    points_diff: diff,
    finished,
    walkover: false,
    game_results: gameResults,
  };
}

/**
 * Calcula os pontos de ranking concedidos a cada lado por um match finalizado.
 * @returns {{a: number, b: number, sets_a: number, sets_b: number, points_diff: number}}
 */
export function getMatchPoints(match, config) {
  const cfg = normalizeScoringConfig(config);
  const result = getMatchResult(match, cfg);
  if (!result.finished) {
    return { a: 0, b: 0, sets_a: 0, sets_b: 0, points_diff: 0 };
  }
  if (result.walkover) {
    const winSide = result.winner;
    return {
      a: winSide === 'a' ? cfg.points.walkover_win : cfg.points.walkover_loss,
      b: winSide === 'b' ? cfg.points.walkover_win : cfg.points.walkover_loss,
      sets_a: 0,
      sets_b: 0,
      points_diff: 0,
    };
  }
  return {
    a:
      (result.winner === 'a' ? cfg.points.match_win : cfg.points.match_loss) +
      result.sets_a * cfg.points.per_set_won,
    b:
      (result.winner === 'b' ? cfg.points.match_win : cfg.points.match_loss) +
      result.sets_b * cfg.points.per_set_won,
    sets_a: result.sets_a,
    sets_b: result.sets_b,
    points_diff: result.points_diff,
  };
}

/**
 * O que NÃO bate com o formato do esporte na parcial `index` — um aviso para a
 * tela de lançamento, ou `null` (pickleball, em branco ou tudo certo).
 */
export function gameIssue(config, game, index) {
  return setIssue(config?.sport_scoring, game, index);
}

/**
 * As parciais como vão ser GRAVADAS: a que foi match tie-break leva
 * `mtb: true` — vale UM set e UM game nas somas (docs/62 §5J), mesmo que
 * tenham jogado o set inteiro por engano.
 */
export function stampGames(games, config) {
  const sc = config?.sport_scoring;
  if (!sc?.mtb) return games;
  return games.map((g, i) => (isMatchTiebreak(sc, i) ? { ...g, mtb: true } : g));
}

/**
 * O total de um lado nas parciais de um jogo (pontos, ou games no esporte de
 * games e sets). É a ÚNICA soma: classificação, confronto direto, Mexicano e
 * complemento passam por aqui, para o match tie-break valer um game em todas.
 * @param {Array<{a:number,b:number,mtb?:boolean}>|null|undefined} games
 * @param {'a'|'b'} side
 */
export function gamesTotal(games, side) {
  const other = side === 'a' ? 'b' : 'a';
  return (games || []).reduce((s, g) => {
    const v = Number(g?.[side]) || 0;
    return s + (g?.mtb ? Number(v > (Number(g?.[other]) || 0)) : v);
  }, 0);
}

/**
 * Os nomes das colunas da classificação. `sc` é o que a fase conta
 * (`{ unit, piece }` do placar do esporte) ou `null` no pickleball.
 */
export function standingsWords(sc) {
  const games = sc?.unit === SCORE_UNIT.GAMES;
  return {
    pieces: sc?.piece === 'game' ? t('Games') : t('Sets'),
    pf: games ? t('GF') : t('PF'),
    pc: games ? t('GC') : t('PC'),
    note: games ? t('GF e GC são os games ganhos e perdidos. O match tie-break vale um set e um game.') : null,
  };
}
