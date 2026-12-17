/**
 * Painel do evento na tela (docs/65 §4.4): só os cartões das abas que a
 * pessoa vê, esconder só para mim (navegador), personalizar para todos
 * (servidor) e falha dita.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const estado = { ops: {}, opsError: false };
const mutate = vi.fn((vars, cb) => cb?.onSuccess?.());

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/core/lib/FirebaseAuthContext', () => ({ useAuth: () => ({ user: { uid: 'u1' } }) }));
vi.mock('@/modules/clubs/hooks/useClubs', () => ({
  useEventInvites: () => ({
    data: [
      { user_id: 'ana', status: 'going' }, { user_id: 'bia', status: 'going' }, { user_id: 'cris', status: 'invited' },
    ],
    isLoading: false, isError: false,
  }),
}));
vi.mock('@/modules/events/hooks/usePersonEvents', () => ({
  usePersonEventPeople: () => ({ data: [], isLoading: false, isError: false }),
}));
vi.mock('@/modules/events/hooks/useEventManage', () => ({
  useEventOps: () => (estado.opsError
    ? { isLoading: false, isError: true, refetch: vi.fn() }
    : { data: estado.ops, isLoading: false, isError: false }),
  useEventOpsAction: () => ({ mutate, isPending: false }),
}));
vi.mock('@/modules/events/hooks/useEventTeam', () => ({
  useEventTeam: () => ({
    data: { tasks: [{ col: 'todo', due: '2000-01-01' }, { col: 'feito' }], board: { done_col: 'feito' }, team: [{ status: 'active' }] },
    isLoading: false, isError: false,
  }),
}));
vi.mock('@/modules/events/hooks/useEventFinance', () => ({
  useEventFinance: () => ({ data: { summary: { received_cents: 5000, to_receive_cents: 2000, overdue: 0 } }, isLoading: false, isError: false }),
}));
vi.mock('@/modules/events/hooks/useEventPartners', () => ({
  useEventPartners: () => (estado.partnersError
    ? { isLoading: false, isError: true, refetch: vi.fn() }
    : { data: { summary: { counterparts_open: 2, to_receive_cents: 0, to_pay_cents: 0 } }, isLoading: false, isError: false }),
}));

const { default: EventPanel } = await import('./EventPanel');

const ALVO = { kind: 'club_event', id: 'ev1' };
const ABAS = ['painel', 'geral', 'participantes', 'presenca', 'tarefas', 'equipe'];
let container, root;
beforeEach(() => {
  estado.ops = { checkins: { ana: true } };
  estado.opsError = false;
  mutate.mockClear();
  localStorage.clear();
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });
const montar = async (props = {}) => {
  await act(async () => { root.render(<EventPanel alvo={ALVO} event={{ id: 'ev1' }} abas={ABAS} {...props} />); });
};
const botao = (texto) => [...container.querySelectorAll('button')].find((b) => (b.textContent + (b.getAttribute('aria-label') || '')).includes(texto));

describe('painel do evento', () => {
  it('mostra os cartões das abas que a pessoa vê, com os números de cada uma', async () => {
    await montar();
    expect(container.textContent).toContain('Participantes');
    expect(container.textContent).toContain('1/2');
    expect(container.textContent).toContain('atrasadas');
    // Financeiro sem a flag e sem a aba: não há cartão.
    expect(container.textContent).not.toContain('recebido');
  });

  it('esconder é só para mim e dá para mostrar de novo', async () => {
    await montar();
    await act(async () => { botao('Esconder "Participantes"').click(); });
    expect(container.textContent).toContain('Mostrar o cartão que você escondeu');
    await act(async () => { botao('Mostrar o cartão').click(); });
    expect(container.textContent).not.toContain('Mostrar o cartão');
    expect(mutate).not.toHaveBeenCalled();
  });

  it('personalizar grava para toda a organização pelo servidor', async () => {
    await montar();
    await act(async () => { botao('Personalizar').click(); });
    await act(async () => { container.querySelector('#painel-equipe').click(); });
    await act(async () => { botao('Salvar').click(); });
    expect(mutate.mock.calls[0][0]).toEqual({ action: 'panel_set', panel: ['participantes', 'presenca', 'tarefas'] });
  });

  it('fechamento: fechado até abrir; diz o que ficou aberto e leva à aba', async () => {
    const onGo = vi.fn();
    await montar({ abas: [...ABAS, 'financeiro', 'parceiros'], financeOn: true, event: { id: 'ev1', finance_on: true }, onGo });
    expect(container.textContent).not.toContain('tarefa ainda aberta');
    await act(async () => { botao('Ver o fechamento').click(); });
    expect(container.textContent).toContain('1 tarefa ainda aberta');
    expect(container.textContent).toContain('a receber das participações');
    expect(container.textContent).toContain('Contas ainda abertas');
    expect(container.textContent).toContain('2 contrapartidas a entregar');
    await act(async () => { botao('Resolver').click(); });
    expect(onGo).toHaveBeenCalledWith('tarefas');
  });

  it('fechamento: o evento de pessoa que passou abre sozinho; fonte que falhou é dita', async () => {
    estado.partnersError = true;
    await montar({ alvo: { kind: 'person_event', id: 'p1' }, abas: [...ABAS, 'parceiros'], event: { id: 'p1', starts_ms: 1000 } });
    expect(container.textContent).toContain('O evento já passou');
    expect(container.textContent).toContain('Não deu para conferir: Parceiros');
    expect(container.textContent).toContain('1 tarefa ainda aberta');
    estado.partnersError = false;
  });

  it('a falha ao carregar é dita, nunca um painel vazio', async () => {
    estado.opsError = true;
    await montar();
    expect(container.textContent).toContain('Não foi possível abrir o painel');
  });
});
