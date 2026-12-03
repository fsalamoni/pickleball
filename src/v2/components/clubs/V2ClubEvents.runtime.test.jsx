/**
 * Aba Eventos do clube: em aberto primeiro, encerrados à parte.
 *
 * 🐞 Antes, tudo junto do mais antigo ao mais novo, sem dizer o que já tinha
 * acontecido. Este arquivo prende a separação na TELA (a conta mora em
 * `clubs/domain/eventTimeline.js`, com teste próprio).
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/core/lib/FirebaseAuthContext', () => ({ useAuth: () => ({ user: { uid: 'u1' } }) }));
vi.mock('@/core/lib/FeatureFlagsContext', () => ({ useFeatureFlag: () => false }));
vi.mock('@/modules/clubs/components/EventFormDialog', () => ({ EventFormDialog: () => null }));

const estado = { events: [], dates: {} };
vi.mock('@/modules/clubs/hooks/useClubs', () => ({
  useClubEvents: () => ({ data: estado.events, isLoading: false, isError: false, refetch: vi.fn() }),
  useEventDatesMany: () => ({ datesOf: (id) => estado.dates[id], isLoading: false }),
  useEventInvites: () => ({ data: [] }),
  useDeleteClubEvent: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

const { default: V2ClubEvents } = await import('./V2ClubEvents.jsx');

let container;
let root;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 3, 20, 0));
  localStorage.clear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
});

function render() {
  act(() => root.render(<MemoryRouter><V2ClubEvents clubId="c1" isAdmin /></MemoryRouter>));
}

describe('V2ClubEvents — em aberto × encerrados', () => {
  it('mostra só os em aberto, o próximo primeiro, e guarda os encerrados recolhidos', () => {
    estado.events = [
      { id: 'churrasco', title: 'Churrasco e Torneio', starts_at: '2026-06-28T10:00' },
      { id: 'quinta', title: 'Pickleball de Quinta', recurring: true, starts_at: '2026-06-18T19:00' },
      { id: 'sabado', title: 'Sábado de jogo', starts_at: '2026-12-12T15:00' },
    ];
    estado.dates = { churrasco: [], quinta: [{ date_time: '2026-12-10T19:00' }] };
    render();
    const texto = container.textContent;
    expect(texto).toContain('Próximos e em aberto');
    expect(texto.indexOf('Pickleball de Quinta')).toBeLessThan(texto.indexOf('Sábado de jogo'));
    expect(texto).toContain('Agendado');
    expect(texto).toContain('Eventos encerrados');
    expect(texto).not.toContain('Churrasco e Torneio');

    const toggle = container.querySelector('button[aria-expanded="false"]');
    act(() => toggle.click());
    expect(container.textContent).toContain('Churrasco e Torneio');
    expect(container.textContent).toContain('Encerrado');
    expect(container.textContent).toContain('Ver evento');
  });

  it('datas que não carregaram não viram "encerrado"', () => {
    estado.events = [{ id: 'x', title: 'Evento antigo', starts_at: '2026-06-28T10:00' }];
    estado.dates = {};
    render();
    expect(container.textContent).toContain('Evento antigo');
    expect(container.textContent).not.toContain('Eventos encerrados');
  });

  it('só encerrados ⇒ diz que não há evento em aberto e oferece criar', () => {
    estado.events = [{ id: 'x', title: 'Evento antigo', starts_at: '2026-06-28T10:00' }];
    estado.dates = { x: [] };
    render();
    expect(container.textContent).toContain('Nenhum evento em aberto');
    expect(container.textContent).toContain('Criar evento');
    expect(container.textContent).toContain('Eventos encerrados');
  });
});
