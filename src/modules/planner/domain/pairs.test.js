import { describe, it, expect } from 'vitest';
import {
  suggestPairs, describePairs, swapPeople, fillLevel, sumsSpread,
  PAIR_KIND, PAIR_CRITERION, PAIR_LEFT_REASON, PAIR_ISSUE,
} from './pairs.js';

const gente = (lista) => lista.map(([id, level, gender = null]) => ({ id, level, gender }));
const ids = (r) => r.pairs.map((p) => [p.a, p.b].sort().join('+')).sort();

describe('suggestPairs', () => {
  const oito = gente([['a', 5], ['b', 4.5], ['c', 4], ['d', 3.5], ['e', 3], ['f', 2.5], ['g', 2.2], ['h', 2]]);

  it('parelhas: as somas ficam próximas (forte com fraco)', () => {
    const r = suggestPairs(oito, { criterion: PAIR_CRITERION.BALANCED });
    expect(r.pairs).toHaveLength(4);
    expect(r.left).toEqual([]);
    expect(r.spread).toBeLessThanOrEqual(0.6);
    expect(ids(r)).toContain('a+h');
  });

  it('nível parecido: vizinhos de nível juntos', () => {
    const r = suggestPairs(oito, { criterion: PAIR_CRITERION.SIMILAR });
    expect(ids(r)).toEqual(['a+b', 'c+d', 'e+f', 'g+h']);
  });

  it('forte com iniciante: cada dupla tem um de cima e um de baixo', () => {
    const r = suggestPairs(oito, { criterion: PAIR_CRITERION.MENTOR });
    const cima = new Set(['a', 'b', 'c', 'd']);
    r.pairs.forEach((p) => expect(cima.has(p.a) !== cima.has(p.b)).toBe(true));
  });

  it('mista: homem com mulher; sobra de um sexo sai com o motivo', () => {
    const ps = gente([['h1', 4, 'male'], ['h2', 3, 'male'], ['h3', 2.5, 'male'], ['m1', 4, 'female'], ['m2', 3, 'female'], ['x', 3, null]]);
    const r = suggestPairs(ps, { kind: PAIR_KIND.MIXED });
    expect(r.pairs).toHaveLength(2);
    r.pairs.forEach((p) => {
      expect(p.a.startsWith('h')).toBe(true);
      expect(p.b.startsWith('m')).toBe(true);
      expect(p.issues).toEqual([]);
    });
    expect(r.left).toEqual(expect.arrayContaining([
      { id: 'x', reason: PAIR_LEFT_REASON.GENDER_UNKNOWN },
      expect.objectContaining({ reason: PAIR_LEFT_REASON.SURPLUS }),
    ]));
  });

  it('feminina: homem fica de fora pelo sexo', () => {
    const ps = gente([['m1', 3, 'female'], ['m2', 3, 'female'], ['h1', 3, 'male']]);
    const r = suggestPairs(ps, { kind: PAIR_KIND.FEMALE });
    expect(r.pairs).toHaveLength(1);
    expect(r.left).toEqual([{ id: 'h1', reason: PAIR_LEFT_REASON.GENDER }]);
  });

  it('ímpar: uma pessoa sobra, com o motivo', () => {
    const r = suggestPairs(oito.slice(0, 7), { criterion: PAIR_CRITERION.SIMILAR });
    expect(r.pairs).toHaveLength(3);
    expect(r.left).toHaveLength(1);
    expect(r.left[0].reason).toBe(PAIR_LEFT_REASON.ODD);
  });

  it('dupla combinada não se mexe; inválida é ignorada e dita', () => {
    const r = suggestPairs(oito, { criterion: PAIR_CRITERION.SIMILAR, fixed: [['a', 'h'], ['b', 'zz']] });
    expect(ids(r)).toContain('a+h');
    expect(r.pairs.find((p) => p.a === 'a' || p.b === 'a').fixed).toBe(true);
    expect(r.ignoredFixed).toEqual([['b', 'zz']]);
  });

  it('"não pôr juntos" é respeitado quando há saída', () => {
    const r = suggestPairs(oito, { criterion: PAIR_CRITERION.SIMILAR, avoid: [['a', 'b']] });
    expect(ids(r)).not.toContain('a+b');
    expect(r.avoidBroken).toBe(0);
  });

  it('nível desconhecido entra no meio e a dupla sai marcada', () => {
    const ps = gente([['a', 5], ['b', 2], ['c', null], ['d', 3]]);
    const r = suggestPairs(ps);
    expect(r.fill).toBe(3);
    expect(r.pairs.find((p) => p.a === 'c' || p.b === 'c').unknown).toBe(true);
  });

  it('é determinístico e aguenta 120 pessoas', () => {
    const muitos = Array.from({ length: 121 }, (_, i) => ({ id: `p${String(i).padStart(3, '0')}`, level: 2 + ((i * 37) % 60) / 10, gender: i % 2 ? 'male' : 'female' }));
    const t0 = Date.now();
    const r1 = suggestPairs(muitos, { kind: PAIR_KIND.MIXED });
    const r2 = suggestPairs(muitos, { kind: PAIR_KIND.MIXED });
    expect(Date.now() - t0).toBeLessThan(2000);
    expect(ids(r1)).toEqual(ids(r2));
    expect(r1.pairs).toHaveLength(60);
    expect(r1.left).toHaveLength(1);
  });
});

describe('ajustes manuais', () => {
  it('trocar pessoas e reconferir mostra o problema causado', () => {
    const ps = gente([['h1', 4, 'male'], ['h2', 3, 'male'], ['m1', 4, 'female'], ['m2', 3, 'female']]);
    const r = suggestPairs(ps, { kind: PAIR_KIND.MIXED });
    const byId = new Map(ps.map((p) => [p.id, p]));
    const novo = swapPeople(r, 'h1', 'm1');
    const d = describePairs(novo.pairs.map((p) => [p.a, p.b]), byId, { kind: PAIR_KIND.MIXED });
    expect(d.some((p) => p.issues.includes(PAIR_ISSUE.GENDER))).toBe(true);
  });

  it('auxiliares', () => {
    expect(fillLevel([])).toBe(3.5);
    expect(fillLevel([{ level: 2 }, { level: 4 }])).toBe(3);
    expect(sumsSpread([{ sum: 7 }, { sum: 6.5 }])).toBe(0.5);
  });
});
