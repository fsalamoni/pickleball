/**
 * A Central da arena — abas pela URL e o módulo Membros integrado.
 *
 * O que protege:
 *  1. ⭐ `?aba=` abre a aba certa — e os links antigos `?secao=&aba=` das
 *     outras telas, que caíam sempre em Reservas, funcionam;
 *  2. ⭐ clicar numa aba grava a aba na URL (recarregar não perde o lugar);
 *  3. ⭐ aba de módulo DESLIGADO cai em Reservas, sem tela em branco;
 *  4. ⭐ com Membros ligado, há seção Membros — e a aba Clientes diz quem é
 *     membro e oferece "Tornar membro" a quem reserva sempre;
 *  5. sem Membros, a aba Clientes é a de antes;
 *  6. ⭐ com Aulas ligado, há seção Aulas (agenda + lista única de
 *     professores) — e `?aba=professores` leva à lista única;
 *  7. ⭐ Torneios: os da casa (módulo) e os da plataforma sediados aqui, que
 *     antes não apareciam em lugar nenhum da gestão.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { ARENA_MODULE_ID } from '@/modules/arenas/domain/modules';
import { PERMANENT_FEATURE } from '@/core/featureFlags';

const LIGADOS = new Set();
const estado = { reservas: [], membros: [], torneiosPlataforma: [] };
const incluir = vi.fn(() => Promise.resolve());
const mutacao = () => ({ mutateAsync: vi.fn(), isPending: false });

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/core/lib/FirebaseAuthContext', () => ({
  useAuth: () => ({ user: { uid: 'eu' }, isPlatformAdmin: false }),
}));
vi.mock('@/core/lib/FeatureFlagsContext', () => ({
  useFeatureFlag: (k) => k === PERMANENT_FEATURE.ARENA_MODULES,
}));
vi.mock('@/modules/arenas/hooks/useArenas', () => ({
  useArena: () => ({ data: { id: 'a1', name: 'Arena Teste', owner_id: 'eu' }, isLoading: false }),
  useMyManagedArenas: () => ({ data: [] }),
  useUpdateArena: () => mutacao(),
  useSetArenaPhotos: () => mutacao(),
  useDeleteArena: () => mutacao(),
  useArenaManagers: () => ({ data: [] }),
  useAddManager: () => mutacao(),
  useRemoveManager: () => mutacao(),
  useArenaCourts: () => ({ data: [] }),
  useArenaCourtSchedules: () => ({ data: [] }),
}));
vi.mock('@/core/services/observabilityService', () => ({ recordEvent: vi.fn(), recordClientError: vi.fn() }));
vi.mock('@/modules/arenas/hooks/useBookings', () => ({
  useArenaBookings: () => ({ data: estado.reservas, isLoading: false }),
}));
// Pedidos de quadras de eventos (flag `event_venue`, desligada aqui).
vi.mock('@/modules/events/hooks/useEventVenue', () => ({
  useArenaEventRequests: () => ({ data: undefined, isSuccess: false }),
  useArenaEventDecide: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock('@/modules/arenas/hooks/useArenaModules', () => ({
  useArenaModules: () => ({ isOn: (id) => LIGADOS.has(id), isLoading: false }),
}));
vi.mock('@/modules/arenas/hooks/useArenaV3', () => ({
  useArenaMembers: () => ({ data: estado.membros }),
  useAddArenaMember: () => ({ mutateAsync: incluir, isPending: false }),
  // A faixa "Precisa de você" lê vendas e mensalidades (testada à parte).
  useArenaSales: () => ({ data: [], isSuccess: true }),
  useArenaSubscriptions: () => ({ data: [], isSuccess: true }),
}));
vi.mock('@/v2/pages/V2ArenaAdminMembers', () => ({
  default: () => null,
  ArenaMembersPanel: ({ view }) => <div>PAINEL MEMBROS {view}</div>,
}));
vi.mock('@/v2/components/arenas/ArenaModulesPanel', () => ({
  default: () => <div>PAINEL MODULOS</div>,
}));
vi.mock('@/v2/components/arenas/classes/ArenaClassesPanel', () => ({
  default: ({ podeGerir }) => <div>AGENDA DE AULAS {podeGerir ? 'gestão' : 'leitura'}</div>,
}));
vi.mock('@/v2/components/arenas/classes/ArenaCoachRoster', () => ({
  default: () => <div>LISTA ÚNICA DE PROFESSORES</div>,
}));
vi.mock('@/modules/tournament/hooks/useTournament', () => ({
  useArenaTournaments: () => ({ data: estado.torneiosPlataforma, isLoading: false }),
}));
vi.mock('@/v2/components/arenas/houseRanking/HouseRankingPanel', () => ({
  default: () => <div>RANKING DA CASA</div>,
}));
vi.mock('@/v2/components/arenas/tournaments/ArenaPlatformTournamentsTab', () => ({
  default: () => <div>TORNEIOS DA PLATAFORMA</div>,
}));
vi.mock('@/v2/pages/V2ArenaCoaches', () => ({
  default: () => null,
  ArenaCoachesManager: () => <div>SÓ PARCEIROS</div>,
}));

const { default: V2ArenaManage } = await import('./V2ArenaManage.jsx');

function Onde() {
  const loc = useLocation();
  return <div data-testid="onde">{loc.search}</div>;
}

let container, root;

beforeEach(() => {
  LIGADOS.clear();
  incluir.mockClear();
  estado.reservas = [];
  estado.membros = [];
  estado.torneiosPlataforma = [];
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = '';
});

async function render(rota) {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[rota]}>
        <Routes>
          <Route path="/arenas/:arenaId/gerir" element={<><V2ArenaManage /><Onde /></>} />
          <Route path="/arenas/:arenaId" element={<div>PÁGINA DA ARENA</div>} />
        </Routes>
      </MemoryRouter>,
    );
  });
  // abas entram por `lazy`
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}

const botao = (texto) => [...container.querySelectorAll('button')].find((b) => b.textContent.trim() === texto);
const clicar = async (el) => {
  await act(async () => { el.click(); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
};
const onde = () => container.querySelector('[data-testid="onde"]').textContent;

const reserva = (athlete_id, athlete_name, over = {}) => ({
  id: `${athlete_id}-${Math.random()}`, athlete_id, athlete_name, status: 'confirmed', agreed_price: 80,
  slots: [{ date: '2026-09-01', start: '19:00', end: '20:00' }], ...over,
});

describe('abas pela URL', () => {
  it('⭐ sem aba na URL, abre Hoje (a agenda do dia)', async () => {
    await render('/arenas/a1/gerir');
    expect(container.textContent).toContain('Agenda de hoje');
    expect(container.textContent).toContain('Nenhuma reserva confirmada para hoje');
  });

  it('⭐ Hoje lista quem joga hoje, por horário, e deixa favoritar a aba aberta', async () => {
    const hoje = new Date();
    const p = (n) => String(n).padStart(2, '0');
    const iso = `${hoje.getFullYear()}-${p(hoje.getMonth() + 1)}-${p(hoje.getDate())}`;
    estado.reservas = [
      reserva('u1', 'Tarde', { slots: [{ date: iso, start: '21:00', end: '22:00' }] }),
      reserva('u2', 'Cedo', { slots: [{ date: iso, start: '19:00', end: '20:00' }] }),
      reserva('u3', 'Pedido', { status: 'requested', slots: [{ date: iso, start: '08:00', end: '09:00' }] }),
    ];
    await render('/arenas/a1/gerir?aba=info');
    expect(botao('Favoritar esta aba')).toBeTruthy();
    await clicar(botao('Favoritar esta aba'));
    expect(botao('Tirar das favoritas')).toBeTruthy();
    expect(window.localStorage.getItem('v2:view:eu:arena:a1:favoritas')).toContain('info');
    await clicar(botao('Hoje'));
    const texto = container.textContent;
    expect(texto.indexOf('Cedo')).toBeLessThan(texto.indexOf('Tarde'));
    expect(texto).not.toContain('Pedido');
    window.localStorage.removeItem('v2:view:eu:arena:a1:favoritas');
  });

  it('⭐ o link antigo "?secao=configuracoes&aba=modulos" abre Módulos', async () => {
    await render('/arenas/a1/gerir?secao=configuracoes&aba=modulos');
    expect(container.textContent).toContain('PAINEL MODULOS');
  });

  it('só a seção também serve: abre a primeira aba dela', async () => {
    await render('/arenas/a1/gerir?secao=configuracoes');
    expect(container.textContent).toContain('PAINEL MODULOS');
  });

  it('⭐ clicar numa aba grava a aba na URL', async () => {
    await render('/arenas/a1/gerir');
    await clicar(botao('Configurações'));
    expect(onde()).toContain('aba=modulos');
    expect(container.textContent).toContain('PAINEL MODULOS');
  });

  it('⭐ aba de módulo desligado cai em Hoje — nunca tela em branco', async () => {
    await render('/arenas/a1/gerir?aba=membros');
    expect(container.textContent).toContain('Agenda de hoje');
    expect(container.textContent).not.toContain('PAINEL MEMBROS');
  });
});

describe('Membros dentro da Central', () => {
  it('⭐ com o módulo, há a seção Membros e a aba abre o painel', async () => {
    LIGADOS.add(ARENA_MODULE_ID.MEMBERS);
    await render('/arenas/a1/gerir?aba=membros');
    expect(botao('Membros')).toBeTruthy();
    expect(container.textContent).toContain('PAINEL MEMBROS membros');
  });

  it('Pacotes de horas é aba da mesma seção, com o módulo de pacotes', async () => {
    LIGADOS.add(ARENA_MODULE_ID.MEMBERS);
    LIGADOS.add(ARENA_MODULE_ID.MEMBERS_PACKAGES);
    await render('/arenas/a1/gerir?aba=planos');
    expect(container.textContent).toContain('PAINEL MEMBROS planos');
  });

  it('⭐ Clientes diz quem é membro e oferece "Tornar membro" a quem reserva sempre', async () => {
    LIGADOS.add(ARENA_MODULE_ID.MEMBERS);
    estado.reservas = [
      reserva('u1', 'Ana Frequente'), reserva('u1', 'Ana Frequente'), reserva('u1', 'Ana Frequente'),
      reserva('u2', 'Bia Membro'),
      reserva(null, 'Seu Zé'), reserva(null, 'Seu Zé'), reserva(null, 'Seu Zé'),
    ];
    estado.membros = [{ user_id: 'u2', points: 600 }];
    await render('/arenas/a1/gerir?aba=clientes');
    const txt = container.textContent;
    expect(txt).toContain('Ouro'); // 600 pontos
    expect(txt).toContain('Frequentes sem ser membro');
    const tornar = botao('Tornar membro');
    expect(tornar).toBeTruthy();
    // o avulso, com as mesmas 3 reservas, não é candidato: não tem conta
    expect([...container.querySelectorAll('button')].filter((b) => b.textContent.includes('Tornar membro'))).toHaveLength(1);
    await clicar(tornar);
    expect(incluir).toHaveBeenCalledWith({ arenaId: 'a1', target: { user_id: 'u1', user_name: 'Ana Frequente' } });
  });

  it('sem o módulo, Clientes é a de antes (sem coluna de membro)', async () => {
    estado.reservas = [reserva('u1', 'Ana'), reserva('u1', 'Ana'), reserva('u1', 'Ana')];
    await render('/arenas/a1/gerir?aba=clientes');
    expect(container.textContent).not.toContain('Tornar membro');
    expect(container.textContent).not.toContain('Frequentes sem ser membro');
  });

  it('a data da última reserva sai em pt-BR', async () => {
    estado.reservas = [reserva('u1', 'Ana')];
    await render('/arenas/a1/gerir?aba=clientes');
    expect(container.textContent).not.toContain('2026-09-01');
    expect(container.textContent).toContain('01/09');
  });
});

describe('⭐ Aulas dentro da Central', () => {
  it('com o módulo, `?aba=aulas` abre a agenda, com poder de gestão', async () => {
    LIGADOS.add(ARENA_MODULE_ID.CLASSES);
    await render('/arenas/a1/gerir?aba=aulas');
    expect(container.textContent).toContain('AGENDA DE AULAS gestão');
    expect(botao('Aulas')).toBeTruthy();
  });

  it('⭐ `?aba=professores` (link antigo) leva à lista ÚNICA', async () => {
    LIGADOS.add(ARENA_MODULE_ID.CLASSES);
    await render('/arenas/a1/gerir?aba=professores');
    expect(container.textContent).toContain('LISTA ÚNICA DE PROFESSORES');
    expect(container.textContent).not.toContain('SÓ PARCEIROS');
  });

  it('sem o módulo, Professores é a de parceiros, como era', async () => {
    await render('/arenas/a1/gerir?aba=professores');
    expect(container.textContent).toContain('SÓ PARCEIROS');
    expect(botao('Aulas')).toBeFalsy();
  });

  it('sem o módulo, `?aba=aulas` cai em Hoje', async () => {
    await render('/arenas/a1/gerir?aba=aulas');
    expect(container.textContent).not.toContain('AGENDA DE AULAS');
    expect(container.textContent).toContain('Agenda de hoje');
  });
});

describe('⭐ Torneios dentro da Central (Onda CB: os torneios da casa são os da plataforma)', () => {
  it('com o módulo, `?aba=torneios` abre os torneios da casa — os da plataforma sediados aqui', async () => {
    LIGADOS.add(ARENA_MODULE_ID.LEAGUES);
    await render('/arenas/a1/gerir?aba=torneios');
    expect(container.textContent).toContain('TORNEIOS DA PLATAFORMA');
    expect(container.textContent).not.toContain('RANKING DA CASA');
  });

  it('⭐ com o módulo, o ranking da casa é uma aba da seção', async () => {
    LIGADOS.add(ARENA_MODULE_ID.LEAGUES);
    await render('/arenas/a1/gerir?aba=ranking-da-casa');
    expect(container.textContent).toContain('RANKING DA CASA');
  });

  it('⭐ o link antigo `?aba=torneios-plataforma` ainda abre os torneios da casa', async () => {
    estado.torneiosPlataforma = [{ id: 'p1', name: 'Open', arena_id: 'a1' }];
    await render('/arenas/a1/gerir?aba=torneios-plataforma');
    expect(container.textContent).toContain('TORNEIOS DA PLATAFORMA');
    expect(botao('Torneios')).toBeTruthy();
  });

  it('sem o módulo, o ranking da casa não abre (cai em Reservas)', async () => {
    estado.torneiosPlataforma = [{ id: 'p1', name: 'Open', arena_id: 'a1' }];
    await render('/arenas/a1/gerir?aba=ranking-da-casa');
    expect(container.textContent).not.toContain('RANKING DA CASA');
  });

  it('torneio arquivado não conta', async () => {
    estado.torneiosPlataforma = [{ id: 'p1', name: 'Velho', arena_id: 'a1', archived: true }];
    await render('/arenas/a1/gerir');
    expect(botao('Torneios')).toBeFalsy();
  });

  it('sem módulo e sem torneio da plataforma, a Central não ganha seção', async () => {
    await render('/arenas/a1/gerir');
    expect(botao('Torneios')).toBeFalsy();
  });
});


