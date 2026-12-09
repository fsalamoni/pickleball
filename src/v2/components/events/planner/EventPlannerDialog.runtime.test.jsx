/**
 * "Sugerir modalidades" (docs/61 §12): a tela lê os participantes do evento,
 * deixa ajustar a simulação e mostra os cenários do motor — sem gravar nada.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const flags = { format_exceptions: false };
const NOMES = ['Ana', 'Bia', 'Caio', 'Duda', 'Edu', 'Fabi', 'Gil', 'Hugo', 'Iara', 'Juca', 'Kika', 'Leo'];

vi.mock('@/core/lib/FeatureFlagsContext', () => ({ useFeatureFlag: (k) => Boolean(flags[k]) }));
vi.mock('@/modules/events/hooks/useEventGames', () => ({
  useEventPlayerPool: () => ({
    people: NOMES.map((name, i) => ({ uid: `u${i}`, name, status: i === 11 ? 'invited' : 'going', competition_gender: i % 2 ? 'male' : 'female' })),
    isLoading: false,
    isError: false,
  }),
}));
vi.mock('@/modules/rating/hooks/useMyUnifiedLevel', () => ({
  useUnifiedLevels: () => ({ levels: { u0: 3.2, u1: 3.6 }, isLoading: false }),
}));

const apply = vi.fn(async ({ actions, onStep }) => { onStep(1); return actions.map((a) => ({ kind: a.kind, id: a.key, name: a.name })); });
const undo = vi.fn(async (created) => ({ removed: created, kept: [] }));
vi.mock('@/modules/planner/hooks/usePlannerApply', () => ({ usePlannerApply: () => ({ apply, undo }) }));
vi.mock('@/modules/clubs/hooks/useClubs', () => ({ useClub: () => ({ data: { id: 'c1', name: 'Clube' } }) }));

const { default: EventPlannerDialog } = await import('./EventPlannerDialog');

let container, root;
beforeEach(() => { container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); });
afterEach(() => { act(() => root.unmount()); container.remove(); document.body.innerHTML = ''; });
const botao = (texto) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.includes(texto));

describe('EventPlannerDialog', () => {
  it('mostra os participantes (o só convidado desmarcado) e devolve cenários', async () => {
    await act(async () => { root.render(<EventPlannerDialog event={{ id: 'ev1' }} open onOpenChange={() => {}} />); });
    const marcados = [...document.body.querySelectorAll('input[type="checkbox"]')];
    expect(marcados).toHaveLength(12);
    expect(marcados.filter((c) => c.checked)).toHaveLength(11);
    expect(document.body.textContent).toContain('3,200');
    expect(document.body.textContent).toContain('As exceções de formato');

    await act(async () => { botao('Ver sugestões').click(); });
    expect(document.body.textContent).toContain('Mais jogos');
    expect(document.body.textContent).toMatch(/jogos por pessoa/);
    expect(botao('Sugerir de novo')).toBeTruthy();
  });

  it('acrescentar uma pessoa só para a simulação limpa as sugestões antigas', async () => {
    await act(async () => { root.render(<EventPlannerDialog event={{ id: 'ev1' }} open onOpenChange={() => {}} />); });
    await act(async () => { botao('Ver sugestões').click(); });
    const campo = document.body.querySelector('#planner-extra');
    const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    await act(async () => { set.call(campo, 'Zeca'); campo.dispatchEvent(new Event('input', { bubbles: true })); });
    await act(async () => { document.body.querySelector('button[type="submit"]').click(); });
    expect(document.body.textContent).toContain('Zeca');
    expect(document.body.textContent).toContain('só na simulação');
    expect(botao('Ver sugestões')).toBeTruthy();
  });

  it('implementar: mostra o que será criado, cria na data escolhida e deixa desfazer', async () => {
    await act(async () => { root.render(<EventPlannerDialog event={{ id: 'ev1', club_id: 'c1', starts_at: '2026-12-20T19:00' }} open onOpenChange={() => {}} />); });
    await act(async () => { botao('Ver sugestões').click(); });
    await act(async () => { botao('Implementar este cenário').click(); });
    // O painel é preguiçoso (lazy): espera ele chegar.
    for (let i = 0; i < 50 && !document.body.querySelector('#planner-data'); i += 1) {
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    }
    expect(document.body.querySelector('#planner-data').value).toBe('2026-12-20');
    expect(document.body.textContent).toMatch(/Modalidade de torneio|Dia de jogo/);
    await act(async () => { botao('Criar no evento').click(); });
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply.mock.calls[0][0].actions.length).toBeGreaterThan(0);
    expect(document.body.textContent).toContain('Pronto:');
    await act(async () => { botao('Desfazer').click(); });
    expect(undo).toHaveBeenCalledTimes(1);
    expect(document.body.textContent).toContain('Desfeito:');
  });
});
