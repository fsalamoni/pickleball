/**
 * O Painel do torneio (docs/65): "Resolver" leva à aba certa, e "Tudo em dia"
 * só aparece com as leituras em mãos — com uma falhando, o painel diz.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, afterEach, vi } from 'vitest';

const q = (data, extra = {}) => ({ data, isSuccess: true, isError: false, refetch: vi.fn(), ...extra });
const estado = { mod: q([]), reg: q([]), jog: q([]) };

vi.mock('@/modules/tournament/hooks/useTournament', () => ({
  useModalities: () => estado.mod,
  useRegistrationsByTournament: () => estado.reg,
  useMatchesByTournament: () => estado.jog,
}));
vi.mock('@/modules/events/hooks/useEventFinance', () => ({ useEventFinance: () => ({ isSuccess: false, isError: false }) }));
vi.mock('@/core/lib/FeatureFlagsContext', () => ({ useFeatureFlag: () => false }));
const auth = { isPlatformAdmin: false };
vi.mock('@/core/lib/FirebaseAuthContext', () => ({ useAuth: () => auth }));

const { default: Painel } = await import('./V2TournamentOpsTab.jsx');

let root;
let el;
function montar(tournament, onNavigate) {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  act(() => {
    root.render(<MemoryRouter><Painel tournament={{ id: 't1', ...tournament }} onNavigate={onNavigate} /></MemoryRouter>);
  });
}
afterEach(() => { act(() => root.unmount()); el.remove(); });

describe('Painel do torneio', () => {
  it('a pendência leva à aba que a resolve', () => {
    estado.mod = q([{ id: 'm1', name: 'Duplas' }]);
    estado.reg = q([{ modality_id: 'm1', status: 'confirmed' }]);
    estado.jog = q([]);
    const ir = vi.fn();
    montar({ status: 'registrations_closed' }, ir);
    expect(el.textContent).toContain('Modalidade "Duplas" ainda sem sorteio');
    act(() => [...el.querySelectorAll('button')].find((b) => b.textContent.includes('Resolver')).click());
    expect(ir).toHaveBeenCalledWith('sorteio', undefined);
  });

  it('pagamento pendente: "Resolver" leva às inscrições filtradas no pagamento', () => {
    estado.mod = q([{ id: 'm1', name: 'Duplas' }]);
    estado.reg = q([{ modality_id: 'm1', status: 'pending_payment' }]);
    estado.jog = q([]);
    const ir = vi.fn();
    montar({ status: 'published' }, ir);
    act(() => [...el.querySelectorAll('button')].find((b) => b.textContent.includes('Resolver')).click());
    expect(ir).toHaveBeenCalledWith('inscricoes', 'pagamento');
  });

  it('sem pendência e tudo carregado: tudo em dia', () => {
    estado.mod = q([]);
    estado.reg = q([]);
    estado.jog = q([]);
    montar({ status: 'published' }, vi.fn());
    expect(el.textContent).toContain('Tudo em dia por aqui.');
  });

  it('leitura que falhou não vira "tudo em dia"', () => {
    estado.jog = q(undefined, { isSuccess: false, isError: true });
    montar({ status: 'published' }, vi.fn());
    expect(el.textContent).not.toContain('Tudo em dia');
    expect(el.textContent).toContain('Parte do painel não carregou');
  });

  it('"Tudo do torneio": cada aba com a situação, e o toque leva até ela', () => {
    estado.mod = q([{ id: 'm1', name: 'Duplas' }]);
    estado.reg = q([{ modality_id: 'm1', status: 'confirmed' }]);
    estado.jog = q([]);
    const ir = vi.fn();
    el = document.createElement('div');
    document.body.appendChild(el);
    root = createRoot(el);
    const areas = [{ value: 'modalidades', label: 'Modalidades' }, { value: 'tarefas', label: 'Tarefas' }];
    act(() => {
      root.render(<MemoryRouter><Painel tournament={{ id: 't1', status: 'published' }} onNavigate={ir} areas={areas} /></MemoryRouter>);
    });
    expect(el.textContent).toContain('Tudo do torneio');
    expect(el.textContent).toContain('1 modalidade(s)');
    expect(el.textContent).toContain('Quadro de tarefas');
    act(() => [...el.querySelectorAll('button')].find((b) => b.textContent.startsWith('Tarefas')).click());
    expect(ir).toHaveBeenCalledWith('tarefas');
  });

  it('sem as ferramentas ligadas, o admin da plataforma vê onde ligar', () => {
    auth.isPlatformAdmin = true;
    montar({ status: 'published' }, vi.fn());
    expect(el.textContent).toContain('Ligar em Funcionalidades');
    auth.isPlatformAdmin = false;
  });
});
