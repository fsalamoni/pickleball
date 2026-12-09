import { describe, it, expect } from 'vitest';
import {
  etapaGroupSizes, etapaSizesOf, etapaNeedsComplement, etapasProgress, firstEtapaDraw, nextEtapa,
  simulateEtapas, explainAmericanoEtapas, etapaOfMatch,
} from './americanoEtapas.js';
import { planComplementMatches, describeAmericanoComplement, americanoComplementOf } from './americanoExceptions.js';
import { normalizePhase } from './phases.js';
import { TOURNAMENT_STAGE_TYPE } from './constants.js';

const atletas = (n) => Array.from({ length: n }, (_, i) => `p${i + 1}`);
const fase = (extra = {}) => normalizePhase({ type: TOURNAMENT_STAGE_TYPE.AMERICANO_ETAPAS, etapa_count: 2, ...extra });
const comExcecao = () => fase({ exceptions: [{ kind: 'americano_complement' }] });
const gravar = (jogos, desde = 0) => jogos.map((m, i) => ({
  id: `m${desde + i}`, ...m,
  side_a_ids: [].concat(m.side_a), side_b_ids: [].concat(m.side_b),
  status: 'finished', winner_side: 'a', games: [{ a: 11, b: 5 }],
}));

describe('Americano em etapas com o jogo de complemento (exceção à regra)', () => {
  it('sem a exceção, 6, 7 e 11 não fecham; com ela, fecham', () => {
    [6, 7, 11].forEach((n) => {
      expect(etapaGroupSizes(n)).toBeNull();
      const tam = etapaGroupSizes(n, undefined, { complement: true });
      expect(tam.reduce((s, x) => s + x, 0)).toBe(n);
      expect(etapaNeedsComplement(n)).toBe(true);
    });
    expect(etapaNeedsComplement(8)).toBe(false);
    expect(etapaGroupSizes(8, undefined, { complement: true })).toEqual(etapaGroupSizes(8));
    expect(etapaGroupSizes(3, undefined, { complement: true })).toBeNull();
  });

  it('a fase só usa os tamanhos que não fecham com a exceção ligada', () => {
    expect(etapaSizesOf(7, fase())).toBeNull();
    expect(etapaSizesOf(7, comExcecao())).toEqual([7]);
    expect(americanoComplementOf(comExcecao())).toBeTruthy();
    // Ida e volta cobre todas as duplas: a exceção não se aplica.
    expect(etapaSizesOf(7, { ...comExcecao(), round_robin_legs: 2 })).toBeNull();
  });

  it('a etapa só fecha depois do jogo de complemento', () => {
    const phase = comExcecao();
    const ids = atletas(7);
    const jogos = gravar(firstEtapaDraw(ids, phase, { seed: 's' }).matches);
    const prog = etapasProgress(jogos, phase);
    expect(prog.pendentes).toBe(0);
    expect(prog.complementoPendente).toBe(1);
    expect(prog.podeGerar).toBe(false);
    expect(nextEtapa(jogos, phase).error).toMatch(/complemento/);

    const { matches: comp, error } = planComplementMatches({ matches: jogos, standings: [ids], rule: 'worst' });
    expect(error).toBeUndefined();
    expect(etapaOfMatch(comp[0])).toBe(1);
    const todos = [...jogos, ...gravar(comp, jogos.length)];
    expect(etapasProgress(todos, phase).podeGerar).toBe(true);
    const prox = nextEtapa(todos, phase, { seed: 's' });
    expect(prox.etapa).toBe(2);
    expect(prox.matches.length).toBeGreaterThan(0);
    expect(prox.matches.every((m) => etapaOfMatch(m) === 2)).toBe(true);
  });

  it('a previsão e a explicação dizem que há a exceção', () => {
    expect(simulateEtapas(7, fase())).toBeNull();
    expect(simulateEtapas(7, comExcecao())).toBeTruthy();
    const linhas = JSON.stringify(explainAmericanoEtapas(7, comExcecao()));
    expect(linhas).toMatch(/Exceção à regra/);
    expect(describeAmericanoComplement({ kind: 'americano_complement' }, { etapas: true }).lines[0]).toMatch(/etapas/);
  });
});
