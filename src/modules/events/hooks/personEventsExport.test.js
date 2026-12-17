import { describe, it, expect, vi, beforeEach } from 'vitest';

const respostas = {};
vi.mock('@/modules/events/services/eventManageService', () => ({
  manageAction: vi.fn(async (acao, dados) => {
    const r = respostas[dados?.scope || acao];
    if (r instanceof Error) throw r;
    return r;
  }),
}));
vi.mock('@/core/lib/FirebaseAuthContext', () => ({ useAuth: () => ({ user: null }) }));

const { collectPersonEventsExport } = await import('./usePersonEvents');

describe('collectPersonEventsExport', () => {
  beforeEach(() => {
    respostas.mine = { events: [{ id: 'e1' }] };
    respostas.going = { events: [] };
    respostas.team_mine = { tasks: [{ title: 'Faixas' }], invites: [] };
    respostas.team_templates_mine = { templates: [{ id: 'm1', name: 'Torneio de verão', tasks: [] }] };
  });

  it('leva os eventos e as tarefas abertas de equipe', async () => {
    const r = await collectPersonEventsExport();
    expect(r.incomplete).toEqual([]);
    expect(r.personEvents.organized).toHaveLength(1);
    expect(r.personEvents.staff_tasks).toEqual([{ title: 'Faixas' }]);
    expect(r.personEvents.task_templates[0].name).toBe('Torneio de verão');
  });

  it('tarefas que falharam: os eventos saem e a falha é dita', async () => {
    respostas.team_mine = new Error('x');
    const r = await collectPersonEventsExport();
    expect(r.personEvents.organized).toHaveLength(1);
    expect(r.personEvents.staff_tasks).toBeUndefined();
    expect(r.incomplete).toEqual(['Tarefas de evento']);
  });
});
