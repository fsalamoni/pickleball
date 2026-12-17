/**
 * PARIDADE cliente × servidor da EQUIPE E TAREFAS (docs/65 §4): os mesmos ids
 * gravados, os mesmos limites e a mesma normalização. Mexer num lado só
 * reprova — a tela aceitaria o que o servidor recusa (ou o contrário).
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import {
  BOARD_MODES, DEFAULT_BOARD, TASK_PRIORITIES, TASK_TEMPLATES, TEAM_LIMITS, TEAM_MEMBER_STATUS, TEAM_ROLES,
  addDays, normalizeBoard, normalizeTask, normalizeTeamMember, normalizeTeamRoles, TEAM_GRANTS, normalizeRoleGrants, grantsOf,
} from '@/modules/events/domain/eventTeam.js';

const require = createRequire(import.meta.url);
const s = require('./eventTeamPolicy.js');

describe('paridade da equipe e das tarefas', () => {
  it('os mesmos ids e limites', () => {
    expect([...s.ROLES]).toEqual([...TEAM_ROLES]);
    expect([...s.PRIORITIES]).toEqual([...TASK_PRIORITIES]);
    expect([...s.BOARD_MODES]).toEqual([...BOARD_MODES]);
    expect([...s.MEMBER_STATUS]).toEqual([...TEAM_MEMBER_STATUS]);
    expect([...s.GRANTS]).toEqual([...TEAM_GRANTS]);
    expect({ ...s.LIMITS }).toEqual({ ...TEAM_LIMITS });
    expect(JSON.parse(JSON.stringify(s.DEFAULT_BOARD))).toEqual(JSON.parse(JSON.stringify(DEFAULT_BOARD)));
    expect(Object.keys(s.TEMPLATES)).toEqual([...TASK_TEMPLATES]);
  });

  it('as normalizações devolvem o mesmo', () => {
    const quadros = [
      { mode: 'list', columns: [{ id: 'a', name: ' Um ' }, { id: 'b', name: 'Dois' }], done_col: 'x' },
      { columns: [{ id: 'a', name: 'Um' }] },
      { columns: [{ id: 'A!', name: 'Um' }, { id: 'b', name: 'Dois' }] },
    ];
    quadros.forEach((q) => expect(normalizeBoard(q)).toEqual(s.normalizeBoard(q)));
    const funcoes = [[{ id: 'c_dj', name: 'DJ' }], [{ id: 'dj', name: 'DJ' }], [{ id: 'c_a', name: 'X' }, { id: 'c_b', name: 'x' }]];
    funcoes.forEach((f) => expect(normalizeTeamRoles(f)).toEqual(s.normalizeRoles(f)));
    const pessoas = [[{ name: ' Ana ', roles: ['finance', 'zz', 'c_dj'], contact: ' 51 ' }, { customRoleIds: ['c_dj'] }], [{ name: 'A', roles: ['finance'] }, {}], [{ name: 'Ana', roles: [] }, {}], [{ name: 'Ana', roles: ['finance'], modalities: ['m1', 'm1', 'a/b'] }, {}], [{ name: 'Ana', roles: ['finance'], modalities: Array.from({ length: 21 }, (_, i) => `m${i}`) }, {}]];
    const concessoes = [[{ volunteer: ['tasks', 'zz', 'checkin'], c_dj: ['finance'], nada: ['tasks'], courts: [] }, ['volunteer', 'c_dj', 'courts']], [['tasks'], ['volunteer']], [null, []]];
    concessoes.forEach(([g, r]) => expect(normalizeRoleGrants(g, r)).toEqual(s.normalizeRoleGrants(g, r)));
    const mapa = { volunteer: ['checkin'], courts: ['finance', 'tasks'] };
    [{ status: 'active', roles: ['volunteer', 'courts'] }, { status: 'invited', roles: ['courts'] }, null, { status: 'active', roles: ['zz'] }]
      .forEach((m) => expect(grantsOf(m, mapa)).toEqual(s.grantsOf(m, mapa)));
    pessoas.forEach(([m, o]) => expect(normalizeTeamMember(m, o)).toEqual(s.normalizeMember(m, o)));
    const tarefas = [
      [{ title: ' Som ', assignees: ['u_a', 'x'], due: '2027-01-02', priority: 'high', labels: [' a ', 'a', 'b'], checklist: [{ text: 'um' }, { id: 'k', text: 'dois', done: true }], col: 'doing' }, { memberIds: ['u_a'], colIds: ['todo', 'doing'] }],
      [{ title: 'x' }, {}],
      [{ title: 'Som', due: '02/01/2027' }, {}],
      [{ title: 'Som', col: 'nada' }, { colIds: ['a', 'b'] }],
      [{ title: 'Som', amount_cents: 1500, modality_id: 'm-1' }, {}],
      [{ title: 'Som', amount_cents: 1.5 }, {}],
      [{ title: 'Som', amount_cents: '', modality_id: 'a/b' }, {}],
    ];
    tarefas.forEach(([t, o]) => expect(normalizeTask(t, o)).toEqual(s.normalizeTask(t, o)));
    expect(addDays('2027-03-01', -1)).toBe(s.addDays('2027-03-01', -1));
    expect(s.templateTasks('evento', '2027-02-10').at(-1)).toEqual({ title: 'Fechar as contas', due: '2027-02-13' });
    expect(s.templateTasks('nada', '2027-02-10')).toBeNull();
  });
});
