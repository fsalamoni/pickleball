/**
 * Operação do evento na tela (docs/59 §9): presença só de quem confirmou,
 * aviso que não sai para zero, tarefa que vai ao servidor, e falha dita.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const estado = { ops: {}, opsError: false, counts: { all: 3, going: 0, invited: 1, maybe: 0, waitlist: 0, unpaid: 0 } };
const mutate = vi.fn(async () => ({ count: 1 }));

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/modules/clubs/hooks/useClubs', () => ({
  useEventInvites: () => ({
    data: [
      { user_id: 'ana', user_name: 'Ana', status: 'going', party: [{ kind: 'child' }] },
      { user_id: 'bia', user_name: 'Bia', status: 'invited' },
    ],
    isLoading: false, isError: false,
  }),
}));
// O evento de pessoa (docs/65 §4.3): a lista vem do `pe_people`.
vi.mock('@/modules/events/hooks/usePersonEvents', () => ({
  usePersonEventPeople: () => ({
    data: [{ uid: 'cris', name: 'Cris', status: 'going' }, { uid: 'davi', name: 'Davi', status: 'not_going' }],
    isLoading: false, isError: false,
  }),
}));
vi.mock('@/modules/events/hooks/useEventManage', () => ({
  useEventOps: () => (estado.opsError
    ? { isLoading: false, isError: true, refetch: vi.fn() }
    : { data: estado.ops, isLoading: false, isError: false }),
  useEventNoticePreview: () => ({ data: { counts: estado.counts }, isError: false }),
  useEventOpsAction: () => ({ mutateAsync: mutate, isPending: false }),
}));

const { default: EventCheckinPanel } = await import('./EventCheckinPanel');
const { default: EventNoticesPanel } = await import('./EventNoticesPanel');
const { default: EventTasksPanel } = await import('./EventTasksPanel');

const EVENTO = { id: 'ev1', club_id: 'c1' };
let container, root;
beforeEach(() => {
  estado.ops = { checkins: {}, tasks: [], notices: [], reminders_on: false };
  estado.opsError = false;
  mutate.mockClear();
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });
const montar = async (el) => { await act(async () => { root.render(<MemoryRouter>{el}</MemoryRouter>); }); };
const botao = (texto) => [...container.querySelectorAll('button')].find((b) => b.textContent.includes(texto));
const digitar = (el, v) => {
  const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set;
  set.call(el, v);
  el.dispatchEvent(new Event('input', { bubbles: true }));
};

describe('presença', () => {
  it('lista só quem confirmou e marca a chegada', async () => {
    await montar(<EventCheckinPanel event={EVENTO} />);
    expect(container.textContent).toContain('Ana');
    expect(container.textContent).not.toContain('Bia');
    expect(container.textContent).toContain('de 1 chegaram');
    await act(async () => { botao('Marcar chegada').click(); });
    expect(mutate).toHaveBeenCalledWith({ action: 'checkin', uid: 'ana', present: true });
  });

  it('no evento de pessoa, lista quem vai pela lista do evento', async () => {
    await montar(<EventCheckinPanel event={EVENTO} kind="person_event" />);
    expect(container.textContent).toContain('Cris');
    expect(container.textContent).not.toContain('Davi');
    expect(container.textContent).not.toContain('Ana');
    await act(async () => { botao('Marcar chegada').click(); });
    expect(mutate).toHaveBeenCalledWith({ action: 'checkin', uid: 'cris', present: true });
  });

  it('falha é dita, nunca "ninguém confirmou"', async () => {
    estado.opsError = true;
    await montar(<EventCheckinPanel event={EVENTO} />);
    expect(container.textContent).toContain('Não foi possível carregar a presença');
    expect(container.textContent).not.toContain('Ninguém confirmou');
  });
});

describe('avisos', () => {
  it('não envia para um grupo vazio; "não pagou" só com o financeiro', async () => {
    await montar(<EventNoticesPanel event={EVENTO} />);
    expect(container.querySelector('option[value="unpaid"]')).toBeFalsy();
    await act(async () => { digitar(container.querySelector('textarea'), 'Tragam água'); });
    expect(botao('Enviar para 0').disabled).toBe(true);
  });

  it('envia para o grupo escolhido', async () => {
    await montar(<EventNoticesPanel event={EVENTO} financeOn />);
    expect(container.querySelector('option[value="unpaid"]')).toBeTruthy();
    const sel = container.querySelector('select');
    await act(async () => { sel.value = 'invited'; sel.dispatchEvent(new Event('change', { bubbles: true })); });
    await act(async () => { digitar(container.querySelector('textarea'), 'Responda até sexta'); });
    await act(async () => { container.querySelector('form[data-dica="evento-aviso"]').requestSubmit(); });
    expect(mutate).toHaveBeenCalledWith({ action: 'notify', segment: 'invited', message: 'Responda até sexta' });
  });

  it('com os lembretes ligados, cada um desliga sozinho; no evento de pessoa não há "responder"', async () => {
    estado.ops.reminders_on = true;
    estado.ops.reminders_off = ['amanha'];
    await montar(<EventNoticesPanel event={EVENTO} />);
    const sw = (k) => container.querySelector(`[id$="-lembrete-${k}"]`);
    expect(sw('amanha').getAttribute('aria-checked')).toBe('false');
    await act(async () => { sw('pagar').click(); });
    expect(mutate).toHaveBeenCalledWith({ action: 'reminders_set', on: true, off: ['amanha', 'pagar'] });
    act(() => root.unmount());
    root = createRoot(container);
    await montar(<EventNoticesPanel event={EVENTO} kind="person_event" />);
    expect(sw('responder')).toBeFalsy();
    expect(sw('pagar')).toBeTruthy();
  });
});

describe('tarefas', () => {
  it('adiciona e marca', async () => {
    estado.ops = { ...estado.ops, tasks: [{ id: 't1', text: 'Gelo', who: 'Ana', done: false }] };
    await montar(<EventTasksPanel event={EVENTO} />);
    expect(container.textContent).toContain('0 de 1 feitas');
    await act(async () => { container.querySelector('input[type="checkbox"]').click(); });
    expect(mutate).toHaveBeenCalledWith({ action: 'task_toggle', task_id: 't1' });
    await act(async () => { digitar(container.querySelector('input[placeholder="Ex.: levar as bolas"]'), 'Bolas'); });
    await act(async () => { container.querySelector('form').requestSubmit(); });
    expect(mutate).toHaveBeenCalledWith({ action: 'task_add', text: 'Bolas', who: '' });
  });
});
