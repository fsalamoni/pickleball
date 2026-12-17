/**
 * Aba Competições do evento de pessoa (docs/65 §3).
 *
 * O que estes testes protegem:
 *  1. ⭐ consulta que falhou é erro com "Tentar de novo", nunca "Nenhum torneio"
 *     (que ofereceria criar um segundo torneio);
 *  2. sem torneio: o evento NÃO cria torneio (docs/65 §10) — leva a `/torneios/criar`;
 *  3. com torneio: o console do torneio e "Voltar a torneio básico" pede
 *     confirmação antes de chamar `pe_detach_tournament`;
 *  4. as pessoas do evento entram na inscrição, quem vai primeiro, sem quem não vai.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const estado = { q: null, torneio: null, mutate: vi.fn() };

vi.mock('@/modules/events/hooks/usePersonEvents', () => ({
  usePersonEventTournament: () => estado.q,
  usePersonEventTournamentAction: () => ({ mutate: estado.mutate, isPending: false }),
  usePersonEventPeople: () => ({ data: [], isLoading: false, isError: false }),
}));
vi.mock('@/modules/tournament/hooks/useTournament', () => ({ useTournament: () => estado.torneio }));
vi.mock('@/modules/athletes/hooks/useAthletes', () => ({ useAthletes: () => ({ data: [] }) }));
vi.mock('@/v2/components/tournament/V2TournamentAdminPanel', () => ({ default: () => <div>console-do-torneio</div> }));

const { default: PersonEventCompetitions, personEventPool } = await import('./PersonEventCompetitions.jsx');

let container;
let root;
const ev = { id: 'e1', title: 'Festa', status: 'draft' };

async function render() {
  await act(async () => {
    root.render(<MemoryRouter><PersonEventCompetitions ev={ev} /></MemoryRouter>);
  });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}
const texto = () => container.textContent;
const botao = (rotulo) => [...container.querySelectorAll('button')].filter((b) => b.textContent.includes(rotulo));

beforeEach(() => {
  estado.mutate = vi.fn();
  estado.torneio = null;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('PersonEventCompetitions', () => {
  it('falha é erro, nunca "Nenhum torneio"', async () => {
    estado.q = { isLoading: false, isError: true, refetch: vi.fn() };
    await render();
    expect(texto()).toContain('Não foi possível conferir as competições do evento');
    expect(texto()).not.toContain('Nenhum torneio');
    expect(botao('Criar o torneio do evento')).toHaveLength(0);
  });

  it('sem torneio, não cria pelo evento: leva a criar o torneio (o torneio é o evento)', async () => {
    estado.q = { isLoading: false, isError: false, data: { tournament_id: null } };
    await render();
    expect(texto()).toContain('Nenhum torneio neste evento');
    expect(botao('Criar o torneio do evento')).toHaveLength(0);
    expect(container.querySelector('a[href="/torneios/criar"]')).toBeTruthy();
    expect(estado.mutate).not.toHaveBeenCalled();
  });

  it('com torneio, mostra o console e confirma antes de voltar a básico', async () => {
    estado.q = { isLoading: false, isError: false, data: { tournament_id: 't1' } };
    estado.torneio = { isLoading: false, isError: false, data: { id: 't1', name: 'Open', status: 'draft' } };
    await render();
    expect(texto()).toContain('Open');
    expect(texto()).toContain('console-do-torneio');
    await act(async () => { botao('Voltar a torneio básico')[0].click(); });
    expect(estado.mutate).not.toHaveBeenCalled();
    expect(texto()).toContain('Nada é apagado');
    await act(async () => { botao('Voltar a torneio básico').at(-1).click(); });
    expect(estado.mutate).toHaveBeenCalledWith({ action: 'pe_detach_tournament', id: 'e1' }, expect.any(Object));
  });

  it('as pessoas do evento entram na inscrição sem quem não vai', () => {
    const pool = personEventPool([
      { uid: 'a', name: 'Ana', status: 'going' },
      { uid: 'b', name: 'Bia', status: 'not_going' },
    ], []);
    const ids = pool.map((p) => p.id || p.uid || p.user_id);
    expect(ids).toContain('a');
    expect(ids).not.toContain('b');
  });
});
