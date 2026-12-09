import { describe, it, expect } from 'vitest';
import { rosterGroupAssignments, suggestRosterGroups } from './rosterGroups';
import { matchGroupFor } from '@/modules/games/domain/playGroups';

const rng = () => 0.5;
const turma = (niveis) => niveis.map((n, i) => ({ id: `p${i}`, name: `P${i}`, level_value: n }));

describe('suggestRosterGroups', () => {
  it('poucos para dividir ou uma quadra só: nenhuma sugestão', () => {
    expect(suggestRosterGroups({ participants: turma(Array(15).fill(3)), courts: 4, rng })).toBeNull();
    expect(suggestRosterGroups({ participants: turma(Array(30).fill(3)), courts: 1, rng })).toBeNull();
  });

  it('corta pelos níveis da turma, cobre a régua inteira e reparte as quadras', () => {
    const niveis = Array.from({ length: 24 }, (_, i) => 2.5 + i * 0.1);
    const r = suggestRosterGroups({ participants: turma(niveis), courts: 5, rng });
    expect(r.groups).toHaveLength(3);
    expect(r.sizes).toEqual([8, 8, 8]);
    expect(r.groups[0].level_min).toBeNull();
    expect(r.groups[2].level_max).toBeNull();
    expect(r.groups[0].level_max).toBe(r.groups[1].level_min);
    expect(r.groups[1].level_max).toBe(r.groups[2].level_min);
    expect(r.groups.flatMap((g) => g.courts)).toEqual([1, 2, 3, 4, 5]);
    expect(r.groups.every((g) => g.courts.length >= 1)).toBe(true);
    expect(new Set(r.groups.map((g) => g.id)).size).toBe(3);
    expect(r.groups[0].name).toMatch(/^Nível até /);
    expect(r.groups[2].name).toMatch(/ou mais$/);
  });

  it('nunca mais grupos que quadras', () => {
    const r = suggestRosterGroups({ participants: turma(Array.from({ length: 40 }, (_, i) => 2 + i * 0.1)), courts: 2, rng });
    expect(r.groups).toHaveLength(2);
  });

  it('todo nível cai num grupo, e cada um no da sua fatia', () => {
    const niveis = [2.111, 2.5, 2.9, 3.001, 3.004, 3.333, 3.5, 3.524, 3.524, 3.6, 3.9, 4, 4.25, 4.5, 4.75, 5, 5.2, 5.5];
    const r = suggestRosterGroups({ participants: turma(niveis), courts: 3, rng });
    expect(r.groups).toHaveLength(2);
    niveis.forEach((n) => expect(matchGroupFor({ level: n }, { groups: r.groups }).group).not.toBeNull());
  });
});

describe('rosterGroupAssignments', () => {
  it('sem nível entra no grupo do meio; dupla vinculada vai junta', () => {
    const p = turma(Array.from({ length: 24 }, (_, i) => 2.5 + i * 0.1));
    p.push({ id: 'x', name: 'Sem nível' });
    p[0].partner_id = 'p23';
    p[23].partner_id = 'p0';
    const r = suggestRosterGroups({ participants: p, courts: 3, rng });
    expect(r.unknown).toBe(1);
    const a = new Map(rosterGroupAssignments(p, r.groups).map((x) => [x.pid, x.groupId]));
    expect(a.get('x')).toBe(r.groups[1].id);
    expect(a.get('p0')).toBe(a.get('p23'));
    expect(a.size).toBe(p.length);
  });
});
