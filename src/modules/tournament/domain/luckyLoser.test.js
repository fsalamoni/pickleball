import { describe, it, expect } from 'vitest';
import { isLuckyLoserMatch, advancingIds, knockoutNextRound, luckyLoserPlan } from './progression.js';
import { MATCH_STATUS } from './constants.js';

let seq = 0;
function jogo(round, position, a, b, extra = {}) {
  seq += 1;
  return {
    id: `ll${seq}`, round, position, side_a: a, side_b: b,
    side_a_ids: [a], side_b_ids: [b], status: MATCH_STATUS.SCHEDULED, winner_side: null, ...extra,
  };
}
const decide = (m, lado) => ({ ...m, status: MATCH_STATUS.FINISHED, winner_side: lado });
const ll = (m) => ({ ...m, lucky_loser_out: [...m.side_a_ids] });

describe('lucky loser (exceção à regra)', () => {
  it('quem perdeu segue na chave no lugar de quem desistiu', () => {
    const q1 = ll(decide(jogo(1, 1, 'a', 'b'), 'a'));
    const q2 = decide(jogo(1, 2, 'c', 'd'), 'a');
    expect(isLuckyLoserMatch(q1)).toBe(true);
    expect(advancingIds(q1)).toEqual(['b']);
    const res = knockoutNextRound([q1, q2]);
    expect(res.matches[0].side_a).toBe('b');
    expect(res.matches[0].side_b).toBe('c');
  });

  it('a marca deixa de valer se o resultado mudar', () => {
    const q1 = { ...ll(decide(jogo(1, 1, 'a', 'b'), 'a')), winner_side: 'b' };
    expect(isLuckyLoserMatch(q1)).toBe(false);
    expect(advancingIds(q1)).toEqual(['b']);
  });

  it('o jogo seguinte ainda intocado é corrigido', () => {
    const q1 = ll(decide(jogo(1, 1, 'a', 'b'), 'a'));
    const q2 = decide(jogo(1, 2, 'c', 'd'), 'a');
    const semi = jogo(2, 1, 'a', 'c');
    const res = knockoutNextRound([q1, q2, semi]);
    expect(res.updates).toEqual([{ id: semi.id, side_a: 'b', side_b: 'c' }]);
  });

  it('semifinal com lucky loser não gera disputa de 3º', () => {
    const s1 = ll(decide(jogo(1, 1, 'a', 'b'), 'a'));
    const s2 = decide(jogo(1, 2, 'c', 'd'), 'a');
    const res = knockoutNextRound([s1, s2], { thirdPlace: true });
    expect(res.matches).toHaveLength(1);
    expect(res.matches[0].third_place).toBeFalsy();
  });

  it('o plano confere o jogo e o que vem depois', () => {
    const q1 = decide(jogo(1, 1, 'a', 'b'), 'a');
    const q2 = decide(jogo(1, 2, 'c', 'd'), 'a');
    const semi = jogo(2, 1, 'a', 'c');
    const plano = luckyLoserPlan([q1, q2, semi], q1.id);
    expect(plano.out).toEqual(['a']);
    expect(plano.in).toEqual(['b']);
    expect(plano.dropIds).toEqual([]);
    expect(luckyLoserPlan([q1, q2, { ...semi, status: MATCH_STATUS.IN_PROGRESS }], q1.id).error).toBeTruthy();
    expect(luckyLoserPlan([{ ...q1, walkover: 'b' }, q2], q1.id).error).toBeTruthy();
    const final = decide(jogo(2, 1, 'a', 'c'), 'a');
    expect(luckyLoserPlan([q1, q2, final], final.id).error).toBeTruthy();
    expect(luckyLoserPlan([q1, q2], q1.id, { undo: true }).error).toBeTruthy();
    expect(luckyLoserPlan([ll(q1), q2], q1.id, { undo: true }).dropIds).toEqual([]);
    expect(luckyLoserPlan([ll(q1), q2], q1.id).error).toBeTruthy();
  });

  it('na semifinal, apaga a disputa de 3º ainda intocada', () => {
    const s1 = decide(jogo(1, 1, 'a', 'b'), 'a');
    const s2 = decide(jogo(1, 2, 'c', 'd'), 'a');
    const terceiro = { ...jogo(2, 2, 'b', 'd'), third_place: true };
    expect(luckyLoserPlan([s1, s2, terceiro], s1.id).dropIds).toEqual([terceiro.id]);
    expect(luckyLoserPlan([s1, s2, decide(terceiro, 'a')], s1.id).error).toBeTruthy();
    expect(luckyLoserPlan([s1, s2, terceiro], terceiro.id).error).toBeTruthy();
  });
});
