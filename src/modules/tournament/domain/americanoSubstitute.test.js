/**
 * Desistência no Americano (docs/61 §7.1): quem saiu é trocado por um
 * SUBSTITUTO do grupo nos jogos que faltam; o jogo vale para os outros três
 * e o substituto não pontua com ele na classificação.
 */
import { describe, it, expect } from 'vitest';
import {
  phaseSkip,
  planSubstitutes,
  sidesWithSubstitutes,
  substituteSkip,
  withdrawalOf,
} from './phaseExceptions.js';
import {
  EXCEPTION_KIND,
  WITHDRAWAL_MODE,
  americanoMissingPairs,
  planComplementMatches,
  withdrawalModesFor,
} from './americanoExceptions.js';
import { normalizePhase } from './phases.js';
import { rankEntrantsInGroup } from './phaseProgression.js';
import { DEFAULT_SCORING_CONFIG } from './scoring.js';

const jogo = (id, round, a, b, placar = null) => ({
  id,
  round,
  side_a_ids: a,
  side_b_ids: b,
  status: placar ? 'finished' : 'scheduled',
  games: placar ? [{ a: placar[0], b: placar[1] }] : [],
});

// Americano de 5 (cada rodada: um jogo, um folga). E desiste depois da rodada 2.
const JOGOS = [
  jogo('r1', 1, ['A', 'B'], ['C', 'D'], [11, 7]),
  jogo('r2', 2, ['A', 'C'], ['B', 'E'], [11, 9]),
  jogo('r3', 3, ['A', 'D'], ['C', 'E']),
  jogo('r4', 4, ['A', 'E'], ['B', 'D']),
  jogo('r5', 5, ['B', 'C'], ['D', 'E']),
];

describe('Americano — desistência com substituto', () => {
  it('no Americano o único modo é o substituto', () => {
    expect(withdrawalModesFor('americano')).toEqual([WITHDRAWAL_MODE.SUBSTITUTE]);
    expect(withdrawalModesFor('americano_etapas')).toEqual([WITHDRAWAL_MODE.SUBSTITUTE]);
    expect(withdrawalModesFor('round_robin')).not.toContain(WITHDRAWAL_MODE.SUBSTITUTE);
  });

  it('sugere quem folga na rodada, nunca quem já está no jogo nem quem saiu', () => {
    const plano = planSubstitutes(JOGOS, ['E']);
    expect(plano.map((s) => s.matchId)).toEqual(['r3', 'r4', 'r5']);
    // Rodada 3: A, D, C jogam ⇒ quem folga é B.
    expect(plano[0]).toMatchObject({ out: 'E', in: 'B' });
    // Rodada 4: A, B, D jogam ⇒ C.
    expect(plano[1]).toMatchObject({ out: 'E', in: 'C' });
    // Rodada 5: B, C, D jogam ⇒ A.
    expect(plano[2]).toMatchObject({ out: 'E', in: 'A' });
    plano.forEach((s) => {
      expect(s.options).not.toContain('E');
      const m = JOGOS.find((x) => x.id === s.matchId);
      [...m.side_a_ids, ...m.side_b_ids].filter((id) => id !== 'E').forEach((id) => expect(s.options).not.toContain(id));
    });
  });

  it('a escolha de quem organiza vale se for possível; senão fica a sugestão', () => {
    const ok = planSubstitutes(JOGOS, ['E'], { 'r3:E': 'B' });
    expect(ok[0].in).toBe('B');
    const invalida = planSubstitutes(JOGOS, ['E'], { 'r3:E': 'A' });
    expect(invalida[0].in).toBe('B');
  });

  it('troca o lado e guarda quem saiu e quem entrou', () => {
    const [s] = planSubstitutes(JOGOS, ['E']);
    const lados = sidesWithSubstitutes(JOGOS[2], [s]);
    expect(lados).toEqual({
      side_a_ids: ['A', 'D'],
      side_b_ids: ['C', 'B'],
      substitutes: [{ out: 'E', in: 'B' }],
    });
  });

  it('o substituto não pontua com o jogo; os outros três sim', () => {
    const r3 = { ...jogo('r3', 3, ['A', 'D'], ['C', 'B'], [11, 3]), substitutes: [{ out: 'E', in: 'B' }] };
    const skip = substituteSkip([r3]);
    expect(skip(r3, 'B')).toBe(true);
    ['A', 'C', 'D'].forEach((id) => expect(skip(r3, id)).toBe(false));
    expect(substituteSkip(JOGOS)).toBeNull();
    // Compõe com as outras exceções da fase.
    expect(phaseSkip([r3], DEFAULT_SCORING_CONFIG, {})(r3, 'B')).toBe(true);
  });

  it('na classificação, quem saiu some e o substituto não ganha a vitória do jogo', () => {
    const r3 = { ...jogo('r3', 3, ['A', 'D'], ['C', 'B'], [3, 11]), substitutes: [{ out: 'E', in: 'B' }] };
    const jogos = [JOGOS[0], JOGOS[1], r3];
    const desistencia = { kind: EXCEPTION_KIND.WITHDRAWAL, mode: WITHDRAWAL_MODE.SUBSTITUTE, entrants: ['E'] };
    const entrants = ['A', 'B', 'C', 'D', 'E'].map((id) => ({ id, members: [id] }));
    const ranked = rankEntrantsInGroup(entrants, jogos, DEFAULT_SCORING_CONFIG, { withdrawal: desistencia });
    const ids = ranked.map((e) => String(e.id));
    expect(ids).not.toContain('E');
    // B venceu r1 e perdeu r2; a vitória em r3 (substituto) não conta para ele.
    const b = ranked.find((e) => String(e.id) === 'B');
    const c = ranked.find((e) => String(e.id) === 'C');
    expect(b.stats?.wins ?? b.wins).toBe(1);
    // C perdeu r1, venceu r2 e venceu r3 (com o substituto).
    expect(c.stats?.wins ?? c.wins).toBe(2);
  });

  it('a fase de Americano grava a desistência com o modo do substituto', () => {
    const fase = normalizePhase({
      type: 'americano',
      exceptions: [{ kind: 'withdrawal', mode: 'remove_results', entrants: ['E'] }],
    });
    expect(withdrawalOf(fase)).toEqual({ kind: 'withdrawal', mode: 'substitute', entrants: ['E'] });
  });
});

describe('Americano — complemento com quem desistiu', () => {
  // Americano de 6 (a escala deixa uma dupla de fora) e um jogo com substituto.
  const base = [
    jogo('1', 1, ['A', 'B'], ['C', 'D'], [11, 1]),
    jogo('2', 1, ['E', 'F'], ['A', 'C'], [11, 1]),
    { ...jogo('3', 2, ['A', 'D'], ['B', 'F'], [11, 1]), substitutes: [{ out: 'E', in: 'F' }], side_b_ids: ['B', 'F'] },
  ];

  it('dupla com quem desistiu não pede complemento', () => {
    const todas = americanoMissingPairs(base).map((f) => f.pair.join(''));
    const semE = americanoMissingPairs(base, { withdrawn: ['E'] }).map((f) => f.pair.join(''));
    expect(todas.some((p) => p.includes('E'))).toBe(true);
    expect(semE.some((p) => p.includes('E'))).toBe(false);
  });

  it('o jogo com substituto conta como a dupla ORIGINAL na escala', () => {
    // O jogo 3 era B+E: com o substituto F, a dupla B+F não fica "jogada".
    const pares = americanoMissingPairs(base).map((f) => f.pair.join(''));
    expect(pares).toContain('BF');
    expect(pares).not.toContain('BE');
  });

  it('o plano do complemento ignora quem saiu', () => {
    const plano = planComplementMatches({
      matches: base, standings: [['A', 'B', 'C', 'D', 'F']], rule: 'random', withdrawn: ['E'],
    });
    plano.matches.forEach((m) => {
      expect([...m.side_a, ...m.side_b]).not.toContain('E');
    });
  });
});
