/**
 * A regra do W.O. do admin aplicada no recálculo do ranking (docs/18 §11).
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { aplicarRegraDoWo, regraDoWoMudou, relatorioVazio, normalizeMatches } = require('./platformRankings.js');
const { computeRatings } = require('./ranking.js');
const { computeDoublesRanking } = require('./engines/doubles.js');

const jogo = (extra = {}) => ({ side_a: ['a'], side_b: ['b'], winner: 'a', points_a: 11, points_b: 5, at: 1, ...extra });
const wo = (reason) => jogo({ points_a: 0, points_b: 0, wo: true, wo_reason: reason });

describe('regra do W.O. no recálculo', () => {
  it('sem regra (padrão): W.O. conta inteiro nos dois rankings', () => {
    const r = aplicarRegraDoWo([jogo(), wo('injury')], undefined);
    expect(r.elo).toHaveLength(2);
    expect(r.elo[1].weight).toBeUndefined();
    expect(r.duplas).toHaveLength(2);
  });

  it('recomendado: lesão fora dos dois; não comparecer pela metade no nacional', () => {
    const regra = {
      no_show: { elo: 'half', doubles: 'count' },
      injury: { elo: 'none', doubles: 'none' },
    };
    const rel = relatorioVazio();
    const r = aplicarRegraDoWo([jogo(), wo('injury'), wo('no_show')], regra, rel);
    expect(r.elo.map((m) => m.weight)).toEqual([undefined, 0.5]);
    expect(r.duplas).toHaveLength(2);
    expect(rel.wo).toEqual({ total: 2, elo_meio: 1, elo_fora: 1, duplas_fora: 1 });
  });

  it('W.O. pela metade mexe menos no ELO; fora do de duplas não soma vitória', () => {
    const cheio = computeRatings([wo('no_show')], {})[0].rating;
    const meio = computeRatings(aplicarRegraDoWo([wo('no_show')], { no_show: { elo: 'half' } }).elo, {})[0].rating;
    expect(cheio).toBeGreaterThan(meio);
    const duplas = computeDoublesRanking(aplicarRegraDoWo([wo('other')], { other: { doubles: 'none' } }).duplas, { minGames: 1 });
    expect(duplas).toEqual([]);
  });

  it('partida de torneio em W.O. sai marcada com o motivo; motivo antigo ausente = null', () => {
    const base = {
      winner_side: 'a', side_a_ids: ['r1'], side_b_ids: ['r2'], tournament_id: 't', games: [],
    };
    const regById = new Map([['r1', { player_a_user_id: 'a' }], ['r2', { player_a_user_id: 'b' }]]);
    const out = normalizeMatches({
      tournamentMatches: [{ ...base, status: 'walkover', wo_reason: 'injury' }, { ...base, status: 'walkover' }, { ...base, status: 'finished', games: [{ a: 11, b: 3 }] }],
      clubEventMatches: [],
      regById,
      eligibleTournamentIds: new Set(['t']),
    });
    expect(out.map((m) => [m.wo, m.wo_reason])).toEqual([[true, 'injury'], [true, null], [false, null]]);
  });

  it('o gatilho só recalcula quando a regra do W.O. muda de fato', () => {
    expect(regraDoWoMudou(null, { walkover: {} })).toBe(false);
    expect(regraDoWoMudou(null, { walkover: { injury: { elo: 'none' } } })).toBe(true);
    expect(regraDoWoMudou({ walkover: { injury: { elo: 'none' } } }, { walkover: { injury: { elo: 'none' } }, updated_by: 'x' })).toBe(false);
  });
});
