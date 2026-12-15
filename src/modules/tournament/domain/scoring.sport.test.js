/**
 * O placar do ESPORTE no torneio (docs/62 §5J). O pickleball segue como
 * sempre; os outros esportes têm o formato por FASE, a parcial ganha por quem
 * fez mais e o match tie-break valendo um set e um game.
 */
import { describe, it, expect } from 'vitest';
import { SPORT } from '@/core/domain/sports';
import { SCORE_UNIT } from '@/core/domain/sportScoring';
import { buildStandings } from './ranking.js';
import {
  formatScoringSummary,
  gameIssue,
  gamesTotal,
  getGameWinner,
  getMatchResult,
  normalizeStageScoringOverride,
  phaseScoringLine,
  phaseSportScoring,
  resolveStageScoringConfig,
  stampGames,
  standingsWords,
} from './scoring.js';

const modalidade = (sport, ...fases) => ({ ...(sport ? { sport } : {}), stages: fases.map((s) => ({ type: 'groups', ...s })) });
const cfg = (sport, ...fases) => resolveStageScoringConfig(modalidade(sport, ...fases), { scoring: {} }, 0);

describe('pickleball: nada muda', () => {
  it('⭐ modalidade sem esporte não tem placar de esporte, nem com formato que sobrou na fase', () => {
    const c = cfg(null, { scoring_override: { target_score: 15, sets_per_match: 3, format: 'sets3' } });
    expect(c.sport_scoring).toBeUndefined();
    expect(c.target_score).toBe(15);
    expect(c.sets_per_match).toBe(3);
    expect(phaseSportScoring(SPORT.PICKLEBALL, { scoring_override: { format: 'sets3' } })).toBeNull();
  });

  it('a parcial segue a regra de sempre (chegar ao alvo, 2 de diferença)', () => {
    expect(getGameWinner({ a: 6, b: 4 }, cfg(null, {})).valid).toBe(false);
    expect(getGameWinner({ a: 11, b: 9 }, cfg(null, {})).winner).toBe('a');
  });

  it('a soma e a marca do match tie-break não tocam o jogo de pickleball', () => {
    const games = [{ a: 11, b: 7 }, { a: 9, b: 11 }];
    expect(stampGames(games, cfg(null, {}))).toBe(games);
    expect(gamesTotal(games, 'a')).toBe(20);
    expect(gamesTotal(games, 'b')).toBe(18);
    expect(gameIssue(cfg(null, {}), { a: 3, b: 1 }, 0)).toBeNull();
  });

  it('a linha da fase traz as regras; as colunas são Sets, PF e PC', () => {
    expect(phaseScoringLine(cfg(null, {}))).toContain('CBP');
    expect(standingsWords(null)).toMatchObject({ pieces: 'Sets', pf: 'PF', pc: 'PC', note: null });
  });
});

describe('o formato é da fase, com o padrão de TORNEIO do esporte', () => {
  it('⭐ sem formato na fase: melhor de 3 sets no tênis e no padel, 3º em match tie-break no beach tennis, melhor de 3 e de 5 nos de pontos', () => {
    expect(cfg(SPORT.TENNIS, {}).sport_scoring).toMatchObject({ format: 'sets3', bestOf: 3, to: 6, mtb: null });
    expect(cfg(SPORT.PADEL, {}).sport_scoring.format).toBe('sets3');
    expect(cfg(SPORT.BEACH_TENNIS, {}).sport_scoring).toMatchObject({ format: 'sets3_mtb', mtb: 10 });
    expect(cfg(SPORT.BADMINTON, {}).sport_scoring).toMatchObject({ format: '3x21', to: 21, cap: 30 });
    expect(cfg(SPORT.TABLE_TENNIS, {}).sport_scoring.format).toBe('5x11');
    expect(cfg(SPORT.SQUASH, {}).sport_scoring.format).toBe('5x11');
  });

  it('o motor recebe os números do formato (quantas parciais), não os do pickleball', () => {
    const c = cfg(SPORT.TABLE_TENNIS, { scoring_override: { format: '7x11' } });
    expect(c.sets_per_match).toBe(7);
    expect(c.target_score).toBe(11);
    expect(formatScoringSummary(c)).not.toContain('CBP');
    expect(phaseScoringLine(c)).toBe(formatScoringSummary(c));
  });

  it('⭐ cada fase tem o seu; a cópia antiga na modalidade não vale para as fases', () => {
    const m = {
      sport: SPORT.TENNIS,
      scoring_override: { format: 'pro8' },
      stages: [{ type: 'groups', scoring_override: { format: 'set1' } }, { type: 'single_elimination' }],
    };
    expect(resolveStageScoringConfig(m, null, 0).sport_scoring.format).toBe('set1');
    expect(resolveStageScoringConfig(m, null, 1).sport_scoring.format).toBe('sets3');
  });

  it('formato de outro esporte (sobrou de uma troca) vale o padrão', () => {
    expect(cfg(SPORT.SQUASH, { scoring_override: { format: 'sets3' } }).sport_scoring.format).toBe('5x11');
  });

  it('a fase guarda o formato e a regra do 40 a 40 junto com os campos de sempre', () => {
    expect(normalizeStageScoringOverride({ format: 'sets3', deuce: 'golden', lixo: 1 })).toEqual({
      target_score: 11, sets_per_match: 1, format: 'sets3', deuce: 'golden',
    });
    expect(normalizeStageScoringOverride({ target_score: 15 })).toEqual({ target_score: 15, sets_per_match: 1 });
  });
});

describe('a parcial e o jogo', () => {
  const tenis = cfg(SPORT.TENNIS, {});
  const beach = cfg(SPORT.BEACH_TENNIS, {});

  it('⭐ ganha a parcial quem fez mais; fora do formato é AVISADO, nunca barrado', () => {
    expect(getGameWinner({ a: 6, b: 4 }, tenis)).toEqual({ winner: 'a', valid: true });
    expect(getGameWinner({ a: 5, b: 3 }, tenis)).toEqual({ winner: 'a', valid: true });
    expect(gameIssue(tenis, { a: 5, b: 3 }, 0)).toEqual(expect.any(String));
    expect(gameIssue(tenis, { a: 6, b: 4 }, 0)).toBeNull();
    expect(getGameWinner({ a: 6, b: 6 }, tenis).valid).toBe(false);
  });

  it('melhor de 3: 2 a 0 encerra, 1 a 1 não', () => {
    expect(getMatchResult({ games: [{ a: 6, b: 4 }, { a: 7, b: 5 }] }, tenis)).toMatchObject({
      winner: 'a', sets_a: 2, sets_b: 0, points_diff: 4, finished: true,
    });
    expect(getMatchResult({ games: [{ a: 6, b: 4 }, { a: 3, b: 6 }] }, tenis).finished).toBe(false);
  });

  it('⭐ o match tie-break vale UM set e UM game (10-8 não soma dez games)', () => {
    const games = [{ a: 6, b: 4 }, { a: 3, b: 6 }, { a: 10, b: 8 }];
    expect(getMatchResult({ games }, beach)).toMatchObject({ winner: 'a', sets_a: 2, sets_b: 1, points_diff: 0 });
    const gravadas = stampGames(games, beach);
    expect(gravadas[2]).toEqual({ a: 10, b: 8, mtb: true });
    expect(gravadas[0]).toBe(games[0]);
    expect(gamesTotal(gravadas, 'a')).toBe(10);
    expect(gamesTotal(gravadas, 'b')).toBe(10);
    // A marca gravada vale mesmo se o formato da fase mudar depois.
    expect(getMatchResult({ games: gravadas }, tenis).points_diff).toBe(0);
  });

  it('a classificação soma games, com o match tie-break valendo um', () => {
    const jogos = [{
      side_a_ids: ['x'], side_b_ids: ['y'],
      games: stampGames([{ a: 6, b: 4 }, { a: 3, b: 6 }, { a: 10, b: 8 }], beach),
    }];
    const [x, y] = buildStandings(jogos, ['x', 'y'], beach);
    expect(x).toMatchObject({ wins: 1, sets_won: 2, sets_lost: 1, points_for: 10, points_against: 10 });
    expect(y).toMatchObject({ losses: 1, sets_won: 1, sets_lost: 2, points_for: 10, points_against: 10 });
  });
});

describe('as colunas da classificação', () => {
  it('games e sets: GF e GC, com a nota do match tie-break', () => {
    const w = standingsWords({ unit: SCORE_UNIT.GAMES, piece: 'set' });
    expect(w).toMatchObject({ pieces: 'Sets', pf: 'GF', pc: 'GC' });
    expect(w.note).toEqual(expect.any(String));
  });

  it('badminton e squash: a parcial é o game e os pontos seguem PF e PC', () => {
    expect(standingsWords({ unit: SCORE_UNIT.POINTS, piece: 'game' })).toMatchObject({
      pieces: 'Games', pf: 'PF', pc: 'PC', note: null,
    });
  });
});
