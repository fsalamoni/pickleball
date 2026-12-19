import { describe, it, expect } from 'vitest';
import {
  GROUP_COMPOSITION, compositionApplies, composeNextGroups, compositionLine, describeSeat,
  normalizeSeats, validateSeats,
} from './groupComposition.js';
import { normalizePhase, normalizePhases } from './phases.js';
import { buildNextPhaseEntrants } from './phaseProgression.js';
import { buildPhaseDraw } from './phaseDraw.js';
import { TOURNAMENT_STAGE_TYPE as T, PHASE_DIVISION_MODE as D } from './constants.js';

// 4 grupos de origem, 2 classificados cada: A1 A2 B1 B2 C1 C2 D1 D2.
const classificados = () => ['A', 'B', 'C', 'D'].flatMap((l, gi) => [1, 2].map((pos) => ({
  id: `${l}${pos}`, members: [`${l}${pos}`], _groupIndex: gi, _seedRank: pos,
  stats: { wins: 3 - pos + gi, played: 3, points_for: 30, points_against: 20 },
})));

describe('de onde vem quem forma os próximos grupos', () => {
  it('equilibrado (padrão) devolve null: segue o sorteio de sempre', () => {
    expect(composeNextGroups(classificados(), [4, 4], { type: T.GROUPS })).toBeNull();
  });

  it('potes: cada grupo recebe um de cada colocação e nunca dois do mesmo grupo de origem', () => {
    for (let s = 0; s < 20; s += 1) {
      const g = composeNextGroups(classificados(), [4, 4], { group_composition: 'pots' }, { seed: `s${s}` });
      g.forEach((grupo) => {
        expect(grupo.entrants.filter((e) => e._seedRank === 1)).toHaveLength(2);
        const origens = grupo.entrants.map((e) => e._groupIndex);
        expect(new Set(origens).size).toBe(origens.length);
      });
    }
  });

  it('vaga a vaga: o que foi dito entra no lugar; o resto é sorteado sem repetir origem', () => {
    const fase = {
      group_composition: 'manual',
      group_seats: [{ seats: [{ kind: 'group', group: 0, pos: 1 }, { kind: 'best', pos: 2, rank: 1 }] }, { seats: [{ kind: 'group', group: 1, pos: 1 }] }],
    };
    const g = composeNextGroups(classificados(), [4, 4], fase, { seed: 'x' });
    expect(g[0].entrants.map((e) => e.id)).toContain('A1');
    expect(g[1].entrants.map((e) => e.id)).toContain('B1');
    // Melhor 2º: o de mais vitórias entre os 2ºs (D2).
    expect(g[0].entrants.map((e) => e.id)).toContain('D2');
    expect(g.flatMap((x) => x.entrants)).toHaveLength(8);
    expect(g.map((x) => x.entrants.length)).toEqual([4, 4]);
  });

  it('grava sem lista dentro de lista (Firestore) e só quando foge do padrão', () => {
    const f = normalizePhase({ type: T.GROUPS, group_composition: 'manual', group_seats: [[{ kind: 'group', group: 0, pos: 1 }, null]] });
    expect(f.group_seats).toEqual([{ seats: [{ kind: 'group', group: 0, pos: 1 }, null] }]);
    expect(normalizePhase({ type: T.GROUPS })).not.toHaveProperty('group_composition');
    expect(normalizePhase({ type: T.GROUPS, group_composition: 'pots' }, { isFirst: true })).not.toHaveProperty('group_composition');
    expect(normalizeSeats(f.group_seats)[0][0]).toEqual({ kind: 'group', group: 0, pos: 1 });
  });

  it('vale só onde há grupos formados a partir de um pote', () => {
    expect(compositionApplies({ type: T.GROUPS, division_mode: D.GROUP_COUNT }, {})).toBe(true);
    expect(compositionApplies({ type: T.GROUPS, division_mode: D.SINGLE }, {})).toBe(false);
    expect(compositionApplies({ type: T.KNOCKOUT }, {})).toBe(false);
    expect(compositionApplies({ type: T.AMERICANO_ETAPAS }, {})).toBe(true);
    expect(compositionApplies({ type: T.GROUPS, division_mode: D.GROUP_COUNT }, { isFirst: true })).toBe(false);
  });

  it('confere vagas repetidas e grupos que não existem', () => {
    const { errors } = validateSeats([[{ kind: 'group', group: 0, pos: 1 }], [{ kind: 'group', group: 0, pos: 1 }, { kind: 'group', group: 5, pos: 1 }]], { prevGroups: 4 });
    expect(errors).toHaveLength(2);
    expect(describeSeat(null)).toBe('Sorteada');
    expect(compositionLine({ group_composition: GROUP_COMPOSITION.POTS })).toMatch(/pote 1/);
  });

  it('ponta a ponta: a próxima fase de grupos sai pelos potes', () => {
    const [prev, next] = normalizePhases([
      { type: T.GROUPS, division_mode: D.GROUP_COUNT, group_count: 4, qualifiers_per_group: 2 },
      { type: T.GROUPS, division_mode: D.GROUP_COUNT, group_count: 2, group_composition: 'pots' },
    ]);
    const fonte = ['A', 'B', 'C', 'D'].map((l, i) => ({
      index: i, name: `Grupo ${l}`,
      ranked: [1, 2, 3].map((p) => ({ id: `${l}${p}`, members: [`${l}${p}`], stats: { wins: 3 - p, played: 2 } })),
    }));
    const { groups } = buildNextPhaseEntrants(fonte, prev, next, { seed: 'z' });
    expect(groups).toHaveLength(2);
    groups.forEach((g) => expect(g.entrants.filter((e) => e._seedRank === 1)).toHaveLength(2));
  });

  it('Americano em etapas: a 1ª etapa usa os grupos montados', () => {
    const fase = normalizePhase({ type: T.AMERICANO_ETAPAS, max_per_group: 4, etapa_count: 2 });
    const grupos = [
      { name: 'Grupo A', entrants: ['a', 'b', 'c', 'd'].map((id) => ({ id, members: [id] })) },
      { name: 'Grupo B', entrants: ['e', 'f', 'g', 'h'].map((id) => ({ id, members: [id] })) },
    ];
    const { matches } = buildPhaseDraw(fase, grupos, { seed: 'k' });
    const grupoDe = new Map();
    matches.forEach((m) => [...m.side_a, ...m.side_b].forEach((id) => grupoDe.set(id, m.group)));
    expect(grupoDe.get('a')).toBe(grupoDe.get('d'));
    expect(grupoDe.get('a')).not.toBe(grupoDe.get('e'));
  });
});

describe('montagem no resumo da fase e no regulamento', () => {
  it('aparece só quando foge do padrão, com as vagas citadas', async () => {
    const { describePhaseRules } = await import('./phaseRules.js');
    const base = { type: T.GROUPS, division_mode: D.GROUP_COUNT, group_count: 2 };
    expect(describePhaseRules(base, { isFirst: false }).rows.some((r) => r.key === 'montagem')).toBe(false);
    const manual = { ...base, group_composition: 'manual', group_seats: [{ seats: [{ kind: 'group', group: 0, pos: 1 }] }] };
    const linha = describePhaseRules(manual, { isFirst: false }).rows.find((r) => r.key === 'montagem');
    expect(linha.value).toContain('1º do Grupo A');
  });
});
