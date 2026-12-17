/**
 * Quadro de tarefas (docs/65 §8.2–8.3): valor previsto e modalidade na tarefa,
 * e os modelos que a pessoa guardou — falha dita, aplicar pelo servidor.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const estado = { modelos: { templates: [{ id: 'm1', name: 'Torneio de verão', count: 4 }] }, modelosErro: false, quem: {} };
const mutate = vi.fn();

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/core/lib/FirebaseAuthContext', () => ({ useAuth: () => ({ user: { uid: 'org' } }) }));
vi.mock('@/core/lib/FeatureFlagsContext', () => ({ useFeatureFlag: (k) => (estado.flags || []).includes(k) }));
vi.mock('@/modules/events/hooks/useEventTeam', () => ({
  useEventTeam: () => ({
    isLoading: false, isError: false,
    data: {
      org: true, me: null, team: [], roles: [], event_day: '2027-02-10', ...estado.quem,
      board: { mode: 'list', columns: [{ id: 'todo', name: 'A fazer' }, { id: 'done', name: 'Feito' }], done_col: 'done' },
      modalities: [{ id: 'm1', name: 'Dupla mista' }],
      tasks: [
        { id: 'a', title: 'Bolas', assignees: [], labels: [], checklist: [], col: 'todo', due: null, priority: 'normal', history: [], amount_cents: 15000, modality_id: 'm1' },
        { id: 'b', title: 'Som', assignees: [], labels: [], checklist: [], col: 'done', due: null, priority: 'normal', history: [], amount_cents: 5000, modality_id: '' },
      ],
    },
  }),
  useEventTeamAction: () => ({ mutate, isPending: false }),
  useMyTaskTemplates: () => (estado.modelosErro
    ? { isLoading: false, isError: true, isSuccess: false, refetch: vi.fn() }
    : { isLoading: false, isError: false, isSuccess: true, data: estado.modelos }),
}));

const { default: EventTasksBoard } = await import('./EventTasksBoard');

let container, root;
beforeEach(() => {
  estado.modelosErro = false;
  estado.quem = {};
  estado.flags = [];
  mutate.mockClear();
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });
const montar = async () => { await act(async () => { root.render(<EventTasksBoard alvo={{ kind: 'person_event', id: 'e1' }} />); }); };
const botao = (texto) => [...document.querySelectorAll('button')].find((b) => b.textContent.includes(texto));

describe('quadro de tarefas', () => {
  it('mostra o valor previsto e filtra pela modalidade', async () => {
    await montar();
    expect(container.querySelector('[data-testid="custo-tarefas"]').textContent).toMatch(/200,00.*150,00/);
    expect(container.textContent).toContain('Dupla mista');
    const sel = [...container.querySelectorAll('select')].find((s) => [...s.options].some((o) => o.value === 'm1'));
    await act(async () => { sel.value = 'm1'; sel.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(container.textContent).toContain('Bolas');
    expect(container.textContent).not.toContain('Som');
  });

  it('modelos: aplica o da pessoa pelo servidor', async () => {
    await montar();
    await act(async () => { botao('Modelos').click(); });
    await vi.waitFor(() => expect(document.body.textContent).toContain('Torneio de verão'));
    await act(async () => { botao('Aplicar').click(); });
    expect(mutate.mock.calls[0][0]).toEqual({ action: 'team_template_apply', template: 'u:m1' });
  });

  it('quem coordena uma modalidade cria tarefa só nela e edita só as dela (docs/65 §8.4)', async () => {
    estado.quem = { org: false, me: 'u_bia', my_grants: [], team: [{ id: 'u_bia', uid: 'bia', name: 'Bia', roles: ['referee'], status: 'active', modalities: ['m1'] }] };
    await montar();
    expect(botao('Modelos')).toBeFalsy();
    await act(async () => { botao('Nova tarefa').click(); });
    await vi.waitFor(() => expect(document.body.textContent).toContain('Modalidade (opcional)'));
    const sel = [...document.querySelectorAll('[role="dialog"] select')].find((s) => [...s.options].some((o) => o.value === 'm1'));
    expect([...sel.options].map((o) => o.value)).toEqual(['m1']);
  });

  it('sem função liberada nem modalidade, quem é da equipe não cria tarefa', async () => {
    estado.quem = { org: false, me: 'u_bia', my_grants: [], team: [{ id: 'u_bia', uid: 'bia', name: 'Bia', roles: ['referee'], status: 'active', modalities: [] }] };
    await montar();
    expect(botao('Nova tarefa')).toBeFalsy();
    estado.quem = { ...estado.quem, my_grants: ['tasks'] };
    await montar();
    expect(botao('Nova tarefa')).toBeTruthy();
  });

  it('tarefa com valor: "Lançar nas contas" só com o financeiro ligado e para quem lança nas contas (docs/65 §8.7)', async () => {
    const abrirBolas = async () => {
      await montar();
      await act(async () => { botao('Bolas').click(); });
      await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeTruthy());
    };
    await abrirBolas();
    expect(botao('Lançar nas contas')).toBeFalsy();
    estado.flags = ['event_finance'];
    await abrirBolas();
    expect(botao('Lançar nas contas')).toBeTruthy();
    estado.quem = { org: false, me: 'u_bia', my_grants: [], team: [{ id: 'u_bia', uid: 'bia', name: 'Bia', roles: ['referee'], status: 'active', modalities: [] }] };
    await abrirBolas();
    expect(botao('Lançar nas contas')).toBeFalsy();
    estado.quem = { ...estado.quem, my_grants: ['finance'] };
    await abrirBolas();
    expect(botao('Lançar nas contas')).toBeTruthy();
  });

  it('modelos que não carregaram: a falha é dita, nunca "nenhum modelo"', async () => {
    estado.modelosErro = true;
    await montar();
    await act(async () => { botao('Modelos').click(); });
    await vi.waitFor(() => expect(document.body.textContent).toContain('Não foi possível carregar os seus modelos'));
    expect(document.body.textContent).not.toContain('ainda não guardou');
    expect(botao('Guardar modelo')).toBeFalsy();
  });
});
