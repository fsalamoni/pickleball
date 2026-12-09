import { describe, it, expect } from 'vitest';
import { COUNT_LIMITS, bandMidpoint, countsTotal, peopleFromCounts } from './counts';
import { bandOf, suggestScenarios, ALL_TURNS, DEFAULT_TURNS } from './planner';

describe('peopleFromCounts', () => {
  it('uma pessoa de mentira por contagem, com categoria, faixa e turno', () => {
    const p = peopleFromCounts([
      { gender: 'female', band: '3.500-3.999', turn: 'manha', count: 3 },
      { gender: '', band: '', count: 2 },
    ]);
    expect(p).toHaveLength(5);
    expect(p[0]).toMatchObject({ gender: 'female', turn: 'manha', extra: true });
    expect(bandOf(p[0].level)).toBe(2);
    expect(p[3]).toMatchObject({ gender: null, level: null, turn: ALL_TURNS });
    expect(new Set(p.map((x) => x.id)).size).toBe(5);
  });

  it('o meio de cada faixa fica dentro dela', () => {
    ['2.000-2.999', '3.000-3.499', '3.500-3.999', '4.000-4.499', '4.500+'].forEach((b, i) => expect(bandOf(bandMidpoint(b))).toBe(i));
  });

  it('respeita os tetos e ignora o que não é número', () => {
    expect(countsTotal([{ count: 'x' }, { count: -3 }])).toBe(0);
    expect(countsTotal([{ count: 999 }, { count: 999 }, { count: 999 }])).toBe(COUNT_LIMITS.TOTAL);
  });

  it('alimenta o motor: 26 mulheres e 12 homens dão cenários', () => {
    const people = peopleFromCounts([{ gender: 'female', count: 26 }, { gender: 'male', count: 12 }]);
    const r = suggestScenarios({
      people: people.map((x) => ({ id: x.id, gender: x.gender, level: x.level, turns: [x.turn] })),
      turns: DEFAULT_TURNS,
      matchMinutes: 20,
    });
    expect(r.scenarios.length).toBeGreaterThan(0);
  });
});
