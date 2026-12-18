import { describe, expect, it } from 'vitest';
import { bracketStageSet, modalityBrackets } from './modalityBrackets.js';
import { eliminationFromFeeder } from './stageBuilder.js';
import { normalizePhase } from './phases.js';

const grupos = normalizePhase({
  type: 'groups', division_mode: 'group_count', group_count: 2, qualifiers_per_group: 2,
}, { isFirst: true });
const montada = () => {
  const { stages } = eliminationFromFeeder({ feeder: grupos, feederIndex: 0, startIndex: 1 });
  return [grupos, ...stages];
};

describe('modalityBrackets', () => {
  it('modalidade montada: UMA chave com todas as rodadas, já antes dos jogos', () => {
    const stages = montada();
    const jogos = [{ id: 'g', stage_index: 0, group: 'A' }, { id: 'g2', stage_index: 0, group: 'B' }];
    const r = modalityBrackets(stages, jogos);
    expect(r).toHaveLength(1);
    expect(r[0].diagram.sections[0].columns.length).toBe(stages.length - 1);
    expect(r[0].matches).toEqual([]);
    expect(bracketStageSet(r).has(0)).toBe(false);
    expect([...bracketStageSet(r)]).toEqual(stages.map((_, i) => i).slice(1));
  });

  it('modalidade comum: uma chave por fase de mata-mata, grupos ficam de fora', () => {
    const stages = [{ type: 'groups' }, { type: 'knockout' }];
    const jogos = [
      { id: 'a', stage_index: 0, group: 'A', round: 1 },
      { id: 'k1', stage_index: 1, round: 1, position: 1 },
      { id: 'k2', stage_index: 1, round: 1, position: 2 },
      { id: 'k3', stage_index: 1, round: 2, position: 1, ref_a: { match: 'k1' }, ref_b: { match: 'k2' } },
    ];
    const r = modalityBrackets(stages, jogos);
    expect(r.map((b) => [b.key, b.matches.length, b.diagram])).toEqual([['1', 3, null]]);
    expect(modalityBrackets([], [])).toEqual([]);
  });
});
