/**
 * `/eventos/:id` — a página do evento que qualquer pessoa cria (docs/65 §2).
 *
 * O que estes testes protegem:
 *  1. ⭐ falha de rede é erro com "Tentar de novo"; evento fechado ou
 *     inexistente (resposta do servidor) é "Evento indisponível" — nunca o
 *     contrário;
 *  2. quem não organiza vê "Vou" e a denúncia, nunca "Gerir evento";
 *  3. quem organiza vê "Gerir evento" e o aviso de rascunho, sem a denúncia;
 *  4. lotado mostra "Vagas esgotadas" em vez de "Vou".
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const estado = { q: null, mutate: vi.fn() };

vi.mock('@/modules/events/hooks/usePersonEvents', () => ({
  usePersonEvent: () => estado.q,
  usePersonEventAction: () => ({ mutate: estado.mutate, isPending: false }),
}));
vi.mock('@/core/lib/useClipboard', () => ({ useClipboard: () => ({ copy: vi.fn() }) }));

const { default: V2PersonEvent } = await import('./V2PersonEvent.jsx');

let container;
let root;
const AMANHA = Date.now() + 86400e3;
const evento = (extra = {}) => ({
  id: 'e1', title: 'Confraternização', status: 'published', visibility: 'public', starts_ms: AMANHA,
  going_count: 1, capacity: 0, organizer: { type: 'athlete', name: 'Ana' }, ...extra,
});

async function render() {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={['/eventos/e1']}>
        <Routes><Route path="/eventos/:id" element={<V2PersonEvent />} /></Routes>
      </MemoryRouter>,
    );
  });
}
const texto = () => container.textContent;

beforeEach(() => {
  estado.mutate = vi.fn();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('V2PersonEvent', () => {
  it('falha de rede é erro com tentar de novo', async () => {
    estado.q = { isLoading: false, isError: true, error: { code: 'unavailable' }, refetch: vi.fn() };
    await render();
    expect(texto()).toContain('Não foi possível abrir o evento');
    expect(texto()).not.toContain('Evento indisponível');
  });

  it('evento fechado é indisponível, não erro', async () => {
    estado.q = { isLoading: false, isError: true, error: { code: 'functions/permission-denied' }, refetch: vi.fn() };
    await render();
    expect(texto()).toContain('Evento indisponível');
    expect(texto()).not.toContain('Não foi possível abrir o evento');
  });

  it('quem não organiza vê "Vou" e a denúncia, sem "Gerir evento"', async () => {
    estado.q = { isLoading: false, isError: false, data: { event: evento(), role: { organizer: false }, me: null, people: [], reported: false } };
    await render();
    expect(texto()).toContain('Organizado por Ana');
    expect(texto()).toContain('Vou');
    expect(texto()).toContain('Denunciar evento');
    expect(texto()).not.toContain('Gerir evento');
    const vou = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Vou');
    await act(async () => { vou.click(); });
    expect(estado.mutate).toHaveBeenCalledWith({ action: 'pe_attend', id: 'e1', going: true }, expect.any(Object));
  });

  it('quem organiza vê "Gerir evento" e o rascunho, sem a denúncia nem o "Vou"', async () => {
    estado.q = { isLoading: false, isError: false, data: { event: evento({ status: 'draft' }), role: { organizer: true, owner: true }, me: null, people: [] } };
    await render();
    expect(texto()).toContain('Gerir evento');
    expect(texto()).toContain('Rascunho: só a organização vê');
    expect(texto()).not.toContain('Denunciar evento');
    expect([...container.querySelectorAll('button')].some((b) => b.textContent === 'Vou')).toBe(false);
  });

  it('o torneio do evento aparece com link para a página dele (docs/65 §3)', async () => {
    estado.q = { isLoading: false, isError: false, data: { event: evento({ tournament_id: 't9' }), role: { organizer: false }, me: null, tournament: { id: 't9', name: 'Open do Evento', status: 'registrations_open' } } };
    await render();
    expect(texto()).toContain('Torneio do evento');
    expect(texto()).toContain('Open do Evento');
    expect(container.querySelector('a[href="/torneios/t9"]')).not.toBeNull();
  });

  it('lotado mostra vagas esgotadas', async () => {
    estado.q = { isLoading: false, isError: false, data: { event: evento({ capacity: 1, going_count: 1 }), role: { organizer: false }, me: null, reported: true } };
    await render();
    expect(texto()).toContain('Vagas esgotadas');
    expect([...container.querySelectorAll('button')].some((b) => b.textContent === 'Vou')).toBe(false);
  });
});
