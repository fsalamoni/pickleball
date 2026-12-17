/**
 * A aba da gestão do torneio mora no endereço (`?secao=`): recarregar ou
 * mandar o link abre a mesma aba. Dentro do evento de clube (`embedded`) o
 * `?aba=` é da página do evento, então a aba do torneio NÃO toca a URL.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { describe, it, expect, afterEach, vi } from 'vitest';

vi.mock('@/v2/components/competition/CompetitionHero', () => ({ CompetitionAdminHub: () => null }));
vi.mock('@/v2/components/tournament/V2TournamentOpsTab', () => ({
  default: ({ onNavigate }) => <p>aba-resumo<button type="button" onClick={() => onNavigate('inscricoes', 'pagamento')}>Resolver</button></p>,
}));
vi.mock('@/v2/components/tournament/V2TournamentModalitiesTab', () => ({ default: () => <p>aba-modalidades</p> }));
vi.mock('@/v2/components/tournament/V2TournamentRegistrationsTab', () => ({ default: ({ foco }) => <p>aba-inscricoes foco:{foco || 'nenhum'}</p> }));
vi.mock('@/v2/components/tournament/V2TournamentDrawTab', () => ({ default: () => <p>aba-sorteio</p> }));
vi.mock('@/v2/components/tournament/V2MatchesBlock', () => ({ V2TournamentMatches: () => <p>aba-resultados</p> }));
vi.mock('@/modules/tournament/components/TournamentAdminTab', () => ({ default: () => <p>aba-geral</p> }));
// Só a sacola ligada (docs/64); as outras flags seguem desligadas.
vi.mock('@/core/lib/FeatureFlagsContext', () => ({ useFeatureFlag: (k) => k === 'tournament_bag' }));
vi.mock('@/v2/components/events/finance/EventFinancePanel', () => ({ default: () => <p>aba-financeiro</p> }));
vi.mock('@/modules/tournament/hooks/useTournament', () => ({
  useModalities: () => ({ data: [] }),
  useMatchesByTournament: () => ({ data: [] }),
  useMaybeAutoCloseTournament: () => ({ mutateAsync: () => Promise.resolve() }),
}));

const { default: Painel } = await import('./V2TournamentAdminPanel.jsx');

let root;
let el;
let local;
function Onde() { local = useLocation(); return null; }
function montar(url, props = {}) {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  act(() => {
    root.render(
      <MemoryRouter initialEntries={[url]}>
        <Painel tournament={{ id: 't1', status: 'published' }} {...props} />
        <Onde />
      </MemoryRouter>,
    );
  });
}
const clicar = (rotulo) => act(() => {
  [...el.querySelectorAll('button')].find((b) => b.textContent.includes(rotulo)).click();
});

afterEach(() => { act(() => root.unmount()); el.remove(); });

describe('aba da gestão do torneio no endereço', () => {
  it('abre a aba do `?secao=` e grava a escolhida', () => {
    montar('/torneios/t1/gerenciar?secao=sorteio');
    expect(el.textContent).toContain('aba-sorteio');
    clicar('Inscrições');
    expect(el.textContent).toContain('aba-inscricoes');
    expect(local.search).toBe('?secao=inscricoes');
  });

  // 🐞 2026-12-17: o "Resolver" do pagamento pendente abria Inscrições com tudo
  // recolhido. Agora leva o foco junto, e trocar de aba à mão o tira.
  it('"Resolver" do Painel abre a aba filtrada (`?foco=`)', () => {
    montar('/torneios/t1/gerenciar');
    clicar('Resolver');
    expect(el.textContent).toContain('aba-inscricoes foco:pagamento');
    expect(local.search).toBe('?secao=inscricoes&foco=pagamento');
    clicar('Sorteio');
    clicar('Inscrições');
    expect(el.textContent).toContain('foco:nenhum');
    expect(local.search).toBe('?secao=inscricoes');
  });

  it('valor desconhecido cai na aba padrão (o Painel)', () => {
    montar('/torneios/t1/gerenciar?secao=nada');
    expect(el.textContent).toContain('aba-resumo');
  });

  it('dentro do evento não mexe no `?aba=` da página', () => {
    montar('/clubes/c/eventos/e/gerir?aba=jogos', { embedded: true, initialTab: 'modalidades' });
    expect(el.textContent).toContain('aba-modalidades');
    clicar('Sorteio');
    expect(el.textContent).toContain('aba-sorteio');
    expect(local.search).toBe('?aba=jogos');
  });

  // 🐞 2026-12-17: dentro do evento de pessoa a aba Financeiro sumia, e com ela
  // o valor por número de inscrições. Só o torneio do evento de CLUBE fica sem.
  it('a sacola do torneio aparece também dentro do evento de pessoa', () => {
    montar('/eventos/e/gerir?aba=competicoes', { embedded: true });
    expect(el.textContent).toContain('Financeiro');
  });

  it('o torneio do evento de clube segue sem a sacola (cobra pelo evento)', () => {
    el = document.createElement('div');
    document.body.appendChild(el);
    root = createRoot(el);
    act(() => {
      root.render(
        <MemoryRouter initialEntries={['/clubes/c/eventos/e/gerir?aba=jogos']}>
          <Painel tournament={{ id: 't1', status: 'published', origin: 'club_event' }} embedded />
        </MemoryRouter>,
      );
    });
    expect(el.textContent).not.toContain('Financeiro');
  });
});
