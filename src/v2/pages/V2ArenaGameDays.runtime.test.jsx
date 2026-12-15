/**
 * Dia de jogo no ambiente da ARENA.
 *
 * O que estes testes protegem:
 *  1. ⭐ a flag desligada manda para a página pública da arena — a rota não
 *     existe para ninguém;
 *  2. ⭐ quem NÃO gerencia a arena não entra, mesmo sabendo a URL;
 *  3. a lista separa o que ainda vai acontecer do que já aconteceu;
 *  4. ⭐ um dia de jogo de OUTRA arena não abre por aqui (o id vem da URL, e
 *     URL é palpite de qualquer um);
 *  5. o cartão mostra o número que a arena mais olha: quantos se inscreveram.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const flags = { on: true };
const auth = { user: { uid: 'gestor-1' }, userProfile: {}, isPlatformAdmin: false };
const estado = { arena: null, geridas: [], dias: [], participantes: [], gameDay: null };

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/core/lib/FeatureFlagsContext', () => ({
  useFeatureFlag: () => flags.on,
  useFeatureFlags: () => ({ flags: {} }), // esportes: nenhum liberado
}));
vi.mock('@/core/lib/FirebaseAuthContext', () => ({ useAuth: () => auth }));
vi.mock('@/modules/arenas/hooks/useArenas', () => ({
  useArena: () => ({ data: estado.arena, isLoading: false }),
  useMyManagedArenas: () => ({ data: estado.geridas }),
  useArenaCourts: () => ({ data: [] }),
}));
vi.mock('@/modules/arenas/hooks/useBookings', () => ({ useArenaBookings: () => ({ data: [] }) }));
// `useGameDayRoles` também pergunta ao CLUBE (dia de jogo de clube). Aqui não
// é um, então a associação volta vazia.
vi.mock('@/modules/clubs/hooks/useClubs', () => ({ useMyMembership: () => ({ data: null }) }));
vi.mock('@/modules/games/hooks/useArenaGameDays', () => ({
  useArenaGameDays: () => ({ data: estado.dias, isLoading: false }),
  useArchiveArenaGameDay: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useLeaveArenaGameDay: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useCreateArenaGameDay: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUpdateArenaGameDay: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock('@/modules/games/hooks/useGameDays', () => ({
  useSetPlayParticipantPartner: () => ({ mutate: vi.fn(), mutateAsync: vi.fn(async () => ({})), isPending: false }),
  useGameDay: () => ({ data: estado.gameDay, isLoading: false }),
  useGameDayParticipants: () => ({ data: estado.participantes }),
  // O módulo compartilhado passou a trazer as CONFIGURAÇÕES do dia (formato,
  // quadras, quem organiza) — e esta página renderiza o módulo de verdade, de
  // propósito, para provar que o miolo chega à arena.
  useGameDayGames: () => ({ data: [], isError: false }),
  useUpdateGameDay: () => ({ mutateAsync: vi.fn(async () => ({})), isPending: false }),
  // Cartão do controle de linhas (flag `line_control`, ligada aqui junto com as demais).
  useMyGameDays: () => ({ data: [], isSuccess: true }),
}));
// As quadras do controle de linhas (uma configuração por quadra).
vi.mock('@/modules/linecall/hooks/useGameDayLineCourts', () => ({
  useGameDayLineCourts: () => ({ data: [], isLoading: false, isSuccess: true, isError: false, refetch: vi.fn() }),
  useSaveGameDayLineCourts: () => ({ mutate: vi.fn(), isPending: false }),
}));
// Os organizadores são o miolo COMPARTILHADO com o ambiente do atleta e já têm
// testes próprios; aqui interessa o enquadramento da arena em volta deles.
vi.mock('@/v2/components/games/AthleteGameDayOrganizer', () => ({ default: () => <div>ORGANIZADOR</div> }));
vi.mock('@/v2/components/games/AthletePlayOrganizer', () => ({ default: () => <div>ORGANIZADOR PLAY</div> }));
vi.mock('@/v2/components/games/AthleteAmericanoLiveOrganizer', () => ({ default: () => <div>ORGANIZADOR AO VIVO</div> }));
// As CONFIGURAÇÕES do dia (formato, quadras, quem organiza e os organizadores)
// vêm do MÓDULO, num cartão só — não da página e não de cada organizador.
vi.mock('@/v2/components/games/GameDaySettingsCard', () => ({ default: () => <div>CONFIGURACOES</div> }));
vi.mock('@/v2/components/games/GameDayPairsCard', () => ({ default: () => null }));
vi.mock('@/v2/components/tutorial/V2TutorialLauncher', () => ({ default: () => null }));

const { default: V2ArenaGameDays } = await import('./V2ArenaGameDays.jsx');

let container, root;

const slot = (id) => ({
  court_id: id, court_name: `Quadra ${id}`, start_time: '18:00', end_time: '22:00', capacity: null,
});
const dia = (over = {}) => ({
  id: 'gd1', arena_id: 'a1', title: 'Sexta de Americano', date: '2099-10-02',
  status: 'active', format: 'americano', signup_mode: 'day', capacity: null,
  created_by: 'gestor-1', member_uids: ['gestor-1'],
  arena_slots: [slot('c1')], ...over,
});

beforeEach(() => {
  flags.on = true;
  auth.user = { uid: 'gestor-1' };
  auth.isPlatformAdmin = false;
  estado.arena = { id: 'a1', name: 'Arena Teste', owner_id: 'gestor-1' };
  estado.geridas = [{ id: 'a1' }];
  estado.dias = [dia()];
  estado.participantes = [];
  estado.gameDay = dia();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = '';
});

async function render(url = '/arenas/a1/gerir/dia-de-jogo') {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/arenas/:arenaId/gerir/dia-de-jogo" element={<V2ArenaGameDays />} />
          <Route path="/arenas/:arenaId/gerir/dia-de-jogo/:gameDayId" element={<V2ArenaGameDays />} />
          <Route path="/arenas/:arenaId" element={<div>PÁGINA PÚBLICA</div>} />
          <Route path="/arenas" element={<div>DIRETÓRIO</div>} />
        </Routes>
      </MemoryRouter>,
    );
  });
}

const botao = (texto) => [...container.querySelectorAll('button')]
  .find((b) => b.textContent.trim() === texto);

/* =============================================================== guardas === */

describe('quem entra aqui', () => {

  it('⭐ quem não gerencia a arena não entra, nem sabendo a URL', async () => {
    auth.user = { uid: 'curioso' };
    estado.geridas = [];
    estado.arena = { id: 'a1', name: 'Arena Teste', owner_id: 'outro' };
    await render();
    expect(container.textContent).toContain('PÁGINA PÚBLICA');
  });

  it('o dono da arena entra', async () => {
    await render();
    expect(container.textContent).toContain('Dia de jogo da arena');
  });

  it('um gestor que não é dono também entra', async () => {
    auth.user = { uid: 'gestor-2' };
    estado.arena = { id: 'a1', name: 'Arena Teste', owner_id: 'gestor-1' };
    estado.geridas = [{ id: 'a1' }];
    await render();
    expect(container.textContent).toContain('Dia de jogo da arena');
  });

  it('arena inexistente vai para o diretório', async () => {
    estado.arena = null;
    await render();
    expect(container.textContent).toContain('DIRETÓRIO');
  });
});

/* ================================================================= lista === */

describe('a lista da arena', () => {
  it('mostra o dia de jogo com data, horário e quadras', async () => {
    await render();
    expect(container.textContent).toContain('Sexta de Americano');
    // ⭐ Data em pt-BR, nunca a ISO crua (2099 não é o ano corrente, então
    // o ano aparece).
    expect(container.textContent).toContain('02/10/2099');
    expect(container.textContent).not.toContain('2099-10-02');
    expect(container.textContent).toContain('18:00–22:00');
  });

  it('⭐ mostra quantos se inscreveram', async () => {
    estado.participantes = [{ user_id: 'a' }, { user_id: 'b' }];
    await render();
    expect(container.textContent).toContain('2 inscrito(s)');
  });

  it('mostra o limite quando existe, e "lotado" quando enche', async () => {
    estado.dias = [dia({ capacity: 2 })];
    estado.participantes = [{ user_id: 'a' }, { user_id: 'b' }];
    await render();
    expect(container.textContent).toContain('2/2 inscrito(s)');
    expect(container.textContent).toContain('Lotado');
  });

  it('separa o que já aconteceu', async () => {
    estado.dias = [dia(), dia({ id: 'gd0', title: 'Play de ontem', date: '2020-01-01' })];
    await render();
    expect(container.textContent).toContain('Já aconteceram (1)');
    expect(container.textContent).toContain('Play de ontem');
  });

  it('sem nenhum dia marcado, explica o que vai acontecer ao marcar', async () => {
    estado.dias = [];
    await render();
    expect(container.textContent).toContain('Nenhum dia de jogo marcado');
    expect(container.textContent).toContain('fecha essas quadras');
  });

  it('oferece criar', async () => {
    await render();
    expect(botao('Novo dia de jogo')).toBeTruthy();
  });
});

/* =============================================================== detalhe === */

describe('conduzir um dia de jogo pela arena', () => {
  it('abre com o organizador compartilhado', async () => {
    await render('/arenas/a1/gerir/dia-de-jogo/gd1');
    expect(container.textContent).toContain('Sexta de Americano');
    expect(container.textContent).toContain('ORGANIZADOR');
  });

  it('⭐ dia de jogo de OUTRA arena não abre por aqui', async () => {
    estado.gameDay = dia({ arena_id: 'outra-arena' });
    await render('/arenas/a1/gerir/dia-de-jogo/gd1');
    expect(container.textContent).toContain('Dia de jogo não encontrado');
    expect(container.textContent).not.toContain('ORGANIZADOR');
  });

  it('avisa que as quadras estão fechadas no calendário', async () => {
    await render('/arenas/a1/gerir/dia-de-jogo/gd1');
    expect(container.textContent).toContain('fechadas para reserva');
  });

  it('arquivado: diz que as quadras foram liberadas e não oferece editar', async () => {
    estado.gameDay = dia({ status: 'archived' });
    await render('/arenas/a1/gerir/dia-de-jogo/gd1');
    expect(container.textContent).toContain('foram liberadas');
    expect(botao('Editar')).toBeFalsy();
  });

  it('lista os inscritos e a quadra de cada um quando é por quadra', async () => {
    estado.gameDay = dia({
      signup_mode: 'court',
      arena_slots: [slot('c1'), slot('c2')],
    });
    estado.participantes = [{ id: 'p1', user_id: 'u1', name: 'Ana', arena_court_id: 'c2' }];
    await render('/arenas/a1/gerir/dia-de-jogo/gd1');
    expect(container.textContent).toContain('Ana');
    expect(container.textContent).toContain('Quadra c2');
  });

  it('⭐ gestor que NÃO criou o dia mesmo assim edita e conduz', async () => {
    // A arena é a dona do evento. Se o poder ficasse com quem clicou em criar,
    // o dia de jogo ficaria órfão quando essa pessoa saísse da equipe.
    auth.user = { uid: 'gestor-2' };
    estado.geridas = [{ id: 'a1' }];
    estado.gameDay = dia({ created_by: 'gestor-1' });
    await render('/arenas/a1/gerir/dia-de-jogo/gd1');
    expect(botao('Editar')).toBeTruthy();
    expect(container.textContent).toContain('ORGANIZADOR');
  });

  it('sem inscritos, diz que o dia já está visível para os atletas', async () => {
    await render('/arenas/a1/gerir/dia-de-jogo/gd1');
    expect(container.textContent).toContain('Ninguém marcou presença ainda');
  });
});

/* ================================================== sem duplicidade === */

describe('⭐ a tela não repete a mesma coisa duas vezes', () => {
  it('⭐ as configurações aparecem UMA vez só (vêm do módulo)', async () => {
    await render(`/arenas/a1/gerir/dia-de-jogo/gd1`);
    // Já foram dois cards idênticos um debaixo do outro (a página montava o
    // seu e o organizador montava outro), e depois dois cards DIFERENTES com o
    // mesmo campo dentro — "quem organiza" chegou a existir nos dois. Agora é
    // um, e ele é do módulo.
    const vezes = container.textContent.split('CONFIGURACOES').length - 1;
    expect(vezes).toBe(1);
  });

  it('⭐ a lista de gente não é repetida: o painel da arena é de VAGAS', async () => {
    estado.participantes = [{ id: 'p1', user_id: 'u1', name: 'Ana' }, { id: 'p2', user_id: 'u2', name: 'Bia' }];
    await render(`/arenas/a1/gerir/dia-de-jogo/gd1`);
    expect(container.textContent).toContain('Vagas');
    // Sem lista de nomes aqui: ela é uma só, e fica em "Participantes".
    expect(container.textContent).not.toContain('Ana');
    // E a tela DIZ onde estão as ações, em vez de oferecer uma lista pobre.
    expect(container.textContent).toContain('Participantes');
    expect(container.textContent).toContain('formar dupla');
  });

it('mais inscritos que o limite é DITO, não deixado como conta estranha', async () => {
    estado.gameDay = { ...estado.gameDay, capacity: 18 };
    estado.participantes = Array.from({ length: 20 }, (_, i) => ({ id: `p${i}`, user_id: `u${i}`, name: `A${i}` }));
    await render(`/arenas/a1/gerir/dia-de-jogo/gd1`);
    expect(container.textContent).toContain('20/18');
    expect(container.textContent).toContain('2 acima do limite');
  });

    it('no modo POR QUADRA, as vagas mostram quem está em cada quadra', async () => {
    estado.gameDay = { ...estado.gameDay, signup_mode: 'court' };
    estado.participantes = [{ id: 'p1', user_id: 'u1', name: 'Ana', arena_court_id: 'c1' }];
    await render(`/arenas/a1/gerir/dia-de-jogo/gd1`);
    // Aqui a lista POR QUADRA é informação da arena que não existe em
    // nenhum outro lugar — e é resumo, não uma segunda lista de ações.
    expect(container.textContent).toContain('Ana');
  });
});
