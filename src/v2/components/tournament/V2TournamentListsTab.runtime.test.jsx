/**
 * Teste de RUNTIME da aba Listas do torneio (docs/26 §22.4): escolher "Lista
 * própria", criar uma faixa etária com nome e idade e salvar grava
 * `tournaments.lists` com a linha própria; "Usar o padrão" não grava lista.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const h = vi.hoisted(() => ({ save: vi.fn(() => Promise.resolve({})) }));

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/modules/tournament/hooks/useTournament', () => ({
  useModalities: () => ({ isSuccess: true, isError: false, data: [] }),
  useUpdateTournament: () => ({ mutateAsync: h.save, isPending: false }),
}));
vi.mock('@/core/lib/useSports', () => ({ useSports: () => ({ enabled: ['pickleball'], choicesFor: () => ['pickleball'] }) }));
vi.mock('@/v2/components/sports/SportChips', () => ({ SportPicker: () => null }));
vi.mock('@/modules/tournament/hooks/useTournamentLists', async () => {
  const { resolveTournamentLists } = await import('@/modules/tournament/domain/tournamentLists');
  return { useTournamentLists: () => ({ on: true, lists: resolveTournamentLists(null, null, { on: true }), platform: null }) };
});

const { default: V2TournamentListsTab } = await import('./V2TournamentListsTab');

let root;
let el;
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  h.save.mockClear();
});
afterEach(() => {
  act(() => root.unmount());
  el.remove();
});

const botao = (texto) => [...el.querySelectorAll('button')].find((b) => b.textContent.includes(texto));
const digitar = (id, v) => {
  const input = el.querySelector(`#${id}`);
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  act(() => { set.call(input, v); input.dispatchEvent(new Event('input', { bubbles: true })); });
};

describe('aba Listas do torneio', () => {
  it('cria uma faixa etária própria e salva a lista do torneio', async () => {
    act(() => root.render(<V2TournamentListsTab tournament={{ id: 't1' }} />));
    expect(botao('Salvar listas').disabled).toBe(true);

    const propria = el.querySelectorAll('input[name="lista-idade"]')[1];
    act(() => propria.click());
    digitar('lista-idade-nome', 'Sub-21');
    digitar('lista-idade-max', '20');
    act(() => botao('Acrescentar').click());
    expect(el.textContent).toContain('Sub-21');

    await act(async () => botao('Salvar listas').click());
    expect(h.save).toHaveBeenCalledTimes(1);
    const { lists } = h.save.mock.calls[0][0];
    expect(lists.age.items).toEqual(expect.arrayContaining(['open', 'u19', expect.objectContaining({ label: 'Sub-21', min: null, max: 20 })]));
    expect(lists.gender).toBeUndefined();
  });

  it('faixa sem idade não entra e explica o motivo', () => {
    act(() => root.render(<V2TournamentListsTab tournament={{ id: 't1' }} />));
    act(() => el.querySelectorAll('input[name="lista-idade"]')[1].click());
    digitar('lista-idade-nome', 'Master');
    act(() => botao('Acrescentar').click());
    expect(el.querySelector('[role="alert"]').textContent).toContain('pelo menos uma idade');
  });
});
