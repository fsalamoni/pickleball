import { describe, it, expect } from 'vitest';
import { awardsByModality, awardsSummary, playersPerEntry, suggestAwards, thirdPlaces } from './awards.js';

describe('premiação do torneio', () => {
  it('atletas por inscrição e quantos 3º lugares', () => {
    expect(playersPerEntry({ format: 'singles' })).toBe(1);
    expect(playersPerEntry({ format: 'doubles' })).toBe(2);
    expect(playersPerEntry({ team_config: { team_size: 6 } })).toBe(6);
    expect(thirdPlaces({ stages: [{ type: 'groups' }, { type: 'knockout' }] })).toBe(2);
    expect(thirdPlaces({ stages: [{ type: 'knockout', third_place: true }] })).toBe(1);
    expect(thirdPlaces({ stages: [{ type: 'round_robin' }] })).toBe(1);
  });

  it('a sugestão conta 1º, 2º e 3º de cada modalidade', () => {
    const s = suggestAwards([{ id: 'm1', name: 'Mista', format: 'doubles', stages: [{ type: 'knockout' }] }, { id: '' }], { kind: 'trophy' });
    expect(s.map((a) => [a.place, a.qty, a.kind, a.modality_id])).toEqual([['1', 2, 'trophy', 'm1'], ['2', 2, 'trophy', 'm1'], ['3', 4, 'trophy', 'm1']]);
    expect(s[0].name).toBe('Troféu · 1º lugar · Mista');
  });

  it('resumo: custo só do que a organização paga; dinheiro somado à parte', () => {
    const s = awardsSummary([
      { kind: 'medal', qty: 4, unit_cents: 1000, source: 'buy', status: 'todo' },
      { kind: 'kit', qty: 40, unit_cents: 3000, source: 'partner', status: 'ready' },
      { kind: 'money', qty: 1, unit_cents: 50000, source: 'buy', status: 'delivered' },
    ]);
    expect(s).toEqual({ count: 3, cost_cents: 54000, money_cents: 50000, todo: 1, ready: 1, delivered: 1 });
  });

  it('a vitrine agrupa por modalidade, com o torneio todo por último', () => {
    expect(awardsByModality([{ id: 'a', modality_id: '' }, { id: 'b', modality_id: 'm1' }]).map((g) => g.modality_id)).toEqual(['m1', '']);
  });
});
