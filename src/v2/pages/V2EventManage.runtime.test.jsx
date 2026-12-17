/**
 * "Gerir evento" (docs/59 §8): a organização entra pelas abas ligadas, o
 * tesoureiro só no financeiro, quem só participa vê o aviso com o caminho de
 * volta, e a página pública não tem mais o "Editar evento" — tem "Gerir evento"
 * para quem o servidor diz que organiza.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const estado = { role: { organizer: true, owner: true }, flags: {}, roleError: false };
const EVENTO = { id: 'ev1', club_id: 'c1', created_by: 'org', title: 'Churrasco', type: 'social', visibility: 'public' };

vi.mock('@/modules/clubs/hooks/useClubs', () => ({
  useClubEvent: () => ({ data: EVENTO, isLoading: false, isError: false }),
  useMyMembership: () => ({ data: { role: 'member' } }),
  useEventInvites: () => ({ data: [] }),
}));
vi.mock('@/modules/events/hooks/useEventManage', () => ({
  useEventRole: () => (estado.roleError
    ? { data: undefined, isLoading: false, isError: true, refetch: vi.fn() }
    : { data: estado.role, isLoading: false, isError: false, refetch: vi.fn() }),
  // As abas desligadas (docs/65 §7.4); `isSuccess: false` não monta a escolha.
  useEventOps: () => ({ data: { tabs_off: estado.tabsOff || [] }, isSuccess: false }),
}));
vi.mock('@/core/lib/FeatureFlagsContext', () => ({ useFeatureFlag: (k) => estado.flags[k] === true }));
vi.mock('@/core/lib/FirebaseAuthContext', () => ({ useAuth: () => ({ user: { uid: 'ana' }, isPlatformAdmin: false }) }));
vi.mock('@/modules/clubs/components/EventFormDialog', () => ({ EventFormDialog: () => null }));
vi.mock('@/v2/components/clubs/V2EventDatesPanel', () => ({ default: ({ gerir }) => <div>datas gerir={String(gerir)}</div> }));
vi.mock('@/v2/components/clubs/V2EventParticipantsPanel', () => ({ default: ({ gestao }) => <div>participantes gestao={String(Boolean(gestao))}</div> }));
vi.mock('@/v2/components/clubs/V2EventChat', () => ({ default: () => null }));
vi.mock('@/v2/components/events/EventAdminsPanel', () => ({ default: () => <div>painel de administradores</div> }));
vi.mock('@/v2/components/events/EventToolsCard', () => ({ default: () => <div>o que este evento usa</div> }));
vi.mock('@/v2/components/events/finance/EventFinancePanel', () => ({ default: ({ view }) => <div>financeiro view={view}</div> }));
vi.mock('@/v2/components/events/ops/EventCheckinPanel', () => ({ default: () => <div>painel de presença</div> }));
vi.mock('@/v2/components/events/ops/EventNoticesPanel', () => ({ default: () => <div>painel de avisos</div> }));
vi.mock('@/v2/components/events/ops/EventTasksPanel', () => ({ default: () => <div>painel de tarefas</div> }));
vi.mock('@/v2/components/events/ops/EventDuplicateDialog', () => ({ default: () => <div>diálogo de duplicar</div> }));

const { default: V2EventManage } = await import('./V2EventManage');
const { default: V2EventDetail } = await import('./V2EventDetail');

let container, root;
beforeEach(() => {
  estado.role = { organizer: true, owner: true };
  estado.flags = {};
  estado.roleError = false;
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });

const montar = async (url) => {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/clubes/:clubId/eventos/:eventId" element={<V2EventDetail />} />
          <Route path="/clubes/:clubId/eventos/:eventId/gerir" element={<V2EventManage />} />
        </Routes>
      </MemoryRouter>,
    );
  });
  for (let i = 0; i < 3; i += 1) await act(async () => { await new Promise((r) => { setTimeout(r, 0); }); });
};
const botao = (texto) => [...container.querySelectorAll('button')].find((b) => b.textContent.includes(texto));

describe('Gerir evento', () => {
  it('a organização vê as abas ligadas e cada painel no modo de gestão', async () => {
    estado.flags = { event_admins: true, event_finance: true };
    await montar('/clubes/c1/eventos/ev1/gerir');
    ['Dados do evento', 'Datas', 'Participantes', 'Administradores', 'Financeiro'].forEach((a) => expect(botao(a), a).toBeTruthy());
    expect(botao('Editar evento')).toBeTruthy();
    await act(async () => { botao('Datas').click(); });
    expect(container.textContent).toContain('datas gerir=true');
    await act(async () => { botao('Participantes').click(); });
    expect(container.textContent).toContain('participantes gestao=true');
    await act(async () => { botao('Financeiro').click(); });
    await act(async () => { await new Promise((r) => { setTimeout(r, 0); }); });
    expect(container.textContent).toContain('financeiro view=staff');
  });

  it('flags desligadas: sem administradores nem financeiro', async () => {
    await montar('/clubes/c1/eventos/ev1/gerir');
    expect(botao('Administradores')).toBeFalsy();
    expect(botao('Financeiro')).toBeFalsy();
    expect(botao('Dados do evento')).toBeTruthy();
  });

  it('operação ligada: presença, avisos, tarefas e duplicar', async () => {
    estado.flags = { event_operations: true };
    await montar('/clubes/c1/eventos/ev1/gerir?aba=presenca');
    await act(async () => { await new Promise((r) => { setTimeout(r, 0); }); });
    expect(container.textContent).toContain('painel de presença');
    ['Avisos', 'Tarefas'].forEach((a) => expect(botao(a), a).toBeTruthy());
    await act(async () => { botao('Dados do evento').click(); });
    await act(async () => { botao('Duplicar').click(); });
    await act(async () => { await new Promise((r) => { setTimeout(r, 0); }); });
    expect(container.textContent).toContain('diálogo de duplicar');
  });

  it('aba desligada pela organização some da gestão', async () => {
    estado.flags = { event_operations: true };
    estado.tabsOff = ['avisos'];
    await montar('/clubes/c1/eventos/ev1/gerir?aba=avisos');
    expect(botao('Avisos')).toBeFalsy();
    expect(botao('Tarefas')).toBeTruthy();
    estado.tabsOff = [];
  });

  it('operação desligada: sem as abas nem o duplicar', async () => {
    await montar('/clubes/c1/eventos/ev1/gerir?aba=presenca');
    expect(botao('Presença')).toBeFalsy();
    expect(botao('Duplicar')).toBeFalsy();
  });

  it('tesoureiro: só o financeiro', async () => {
    estado.role = { organizer: false, treasurer: true };
    estado.flags = { event_finance: true };
    await montar('/clubes/c1/eventos/ev1/gerir?aba=participantes');
    await act(async () => { await new Promise((r) => { setTimeout(r, 0); }); });
    expect(botao('Participantes')).toBeFalsy();
    expect(container.textContent).toContain('financeiro view=staff');
  });

  it('quem só participa vê o aviso e o caminho para o evento', async () => {
    estado.role = { organizer: false, treasurer: false };
    await montar('/clubes/c1/eventos/ev1/gerir');
    expect(container.textContent).toContain('Área da organização do evento');
    expect(container.querySelector('a[href="/clubes/c1/eventos/ev1"]')).toBeTruthy();
  });

  it('falha do servidor é dita, com "tentar de novo"', async () => {
    estado.roleError = true;
    await montar('/clubes/c1/eventos/ev1/gerir');
    expect(container.textContent).toContain('Não foi possível abrir a gestão do evento');
  });
});

describe('página pública do evento', () => {
  it('sem "Editar evento"; "Gerir evento" para quem o servidor diz que organiza; datas sem gestão', async () => {
    estado.role = { organizer: true, owner: false };
    await montar('/clubes/c1/eventos/ev1');
    expect(botao('Editar evento')).toBeFalsy();
    expect(container.querySelector('a[href="/clubes/c1/eventos/ev1/gerir"]')).toBeTruthy();
    expect(container.textContent).toContain('datas gerir=false');
  });

  it('quem só participa não vê "Gerir evento"', async () => {
    estado.role = { organizer: false, treasurer: false };
    await montar('/clubes/c1/eventos/ev1');
    expect(container.querySelector('a[href="/clubes/c1/eventos/ev1/gerir"]')).toBeFalsy();
  });

  it('o mural é escolha do evento: com a flag, a aba só aparece depois que a organização o liga', async () => {
    estado.flags = { event_wall: true };
    await montar('/clubes/c1/eventos/ev1?tab=mural');
    expect(botao('Mural')).toBeFalsy();
    act(() => root.unmount());
    root = createRoot(container);
    EVENTO.wall_on = true;
    try {
      await montar('/clubes/c1/eventos/ev1');
      expect(botao('Mural')).toBeTruthy();
    } finally {
      delete EVENTO.wall_on;
    }
  });
});

describe('Gerir evento: o que este evento usa', () => {
  it('a aba Geral mostra as ferramentas que o evento escolhe', async () => {
    await montar('/clubes/c1/eventos/ev1/gerir');
    expect(container.textContent).toContain('o que este evento usa');
  });
});
