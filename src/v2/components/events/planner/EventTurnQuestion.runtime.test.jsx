/** "Em que turno você joga?": só com a flag e com a pergunta ligada; responde pela organização. */
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const flags = { format_planner: true };
let consulta = { isLoading: false, isError: false, data: { ask: false, turns: [], mine: null } };
const responder = vi.fn(async (turn) => ({ mine: turn }));

vi.mock('@/core/lib/FeatureFlagsContext', () => ({ useFeatureFlag: (k) => Boolean(flags[k]) }));
vi.mock('@/modules/planner/hooks/usePlannerDraft', () => ({
  useEventTurnQuestion: () => consulta,
  useAnswerEventTurn: () => ({ mutateAsync: responder, isPending: false }),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { default: EventTurnQuestion } = await import('./EventTurnQuestion');

let container, root;
beforeEach(() => { container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); });
afterEach(() => { act(() => root.unmount()); container.remove(); });

describe('EventTurnQuestion', () => {
  it('sem a pergunta (ou sem a flag) não desenha nada', async () => {
    await act(async () => { root.render(<EventTurnQuestion eventId="ev1" />); });
    expect(container.innerHTML).toBe('');
    flags.format_planner = false;
    consulta = { isLoading: false, isError: false, data: { ask: true, turns: [{ id: 'manha', label: 'Manhã', start: '08:00', end: '12:00' }], mine: null } };
    await act(async () => { root.render(<EventTurnQuestion eventId="ev1" />); });
    expect(container.innerHTML).toBe('');
    flags.format_planner = true;
  });

  it('com a pergunta: os turnos e "o dia todo", a resposta marcada e enviada', async () => {
    consulta = { isLoading: false, isError: false, data: { ask: true, turns: [{ id: 'manha', label: 'Manhã', start: '08:00', end: '12:00' }], mine: 'dia' } };
    await act(async () => { root.render(<EventTurnQuestion eventId="ev1" />); });
    const botoes = [...container.querySelectorAll('button')];
    expect(botoes.map((b) => b.textContent)).toEqual(['Manhã · 08:00–12:00', 'O dia todo']);
    expect(botoes[1].getAttribute('aria-pressed')).toBe('true');
    await act(async () => { botoes[0].click(); });
    expect(responder).toHaveBeenCalledWith('manha');
  });

  it('falha ao consultar é dita, nunca vira "não perguntam"', async () => {
    consulta = { isLoading: false, isError: true, data: undefined, refetch: vi.fn() };
    await act(async () => { root.render(<EventTurnQuestion eventId="ev1" />); });
    expect(container.textContent).toContain('Não foi possível ver se a organização pergunta o seu turno');
  });
});
