/**
 * Regulamento do torneio, parte 2 (docs/26 §28): quem cria aprova e publica
 * num passo (salvando antes); com aprovação dupla só envia; o que espera
 * aprovação é aprovado pelo SHA-256 que a pessoa viu; o histórico mostra
 * versões, erratas e nomes resolvidos (conta excluída vira "Conta removida").
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/core/lib/FirebaseAuthContext', () => ({ useAuth: () => ({ user: { uid: 'u1' } }) }));
vi.mock('@/modules/tournament/hooks/useTournament', () => ({
  useModalities: () => ({ isSuccess: true, isError: false, data: [{ id: 'm1', name: 'Mista 4.0', format: 'doubles', stages: [{ type: 'knockout' }] }] }),
}));
const mutateAsync = vi.fn(() => Promise.resolve({ ok: true, published: 1 }));
let vista;
vi.mock('@/modules/tournament/hooks/useTournamentRegulation', () => ({
  useTournamentRegulation: () => ({ isSuccess: true, isError: false, data: vista }),
  useTournamentRegulationAction: () => ({ mutateAsync, mutate: vi.fn(), isPending: false }),
  uploadRegulationPdf: vi.fn(),
  useRegulationModel: () => modelo,
}));
let modelo = { isSuccess: true, isError: false, data: { day_rules: {}, edits: {} } };

const { default: TournamentRegulationTab } = await import('./TournamentRegulationTab');

const TORNEIO = { id: 't1', name: 'Aberto de Verão', start_date: '2027-01-10' };
let container, root;
beforeEach(() => { mutateAsync.mockClear(); container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); });
afterEach(() => { act(() => root.unmount()); container.remove(); });
const botao = (texto) => [...container.querySelectorAll('button')].find((b) => b.textContent.trim() === texto);
const montar = async () => { await act(async () => { root.render(<TournamentRegulationTab tournament={TORNEIO} />); }); };

describe('regulamento do torneio — aprovação e versões', () => {
  it('sem nada salvo, "Aprovar e publicar" salva o rascunho e manda o conteúdo montado', async () => {
    vista = { ok: true, draft: null, current: null, versions: [], me: { approve: true, owner: true }, names: {} };
    await montar();
    expect(container.textContent).toContain('O regulamento ainda não foi publicado.');
    await act(async () => { botao('Aprovar e publicar').click(); });
    expect(mutateAsync.mock.calls.map(([a]) => a.action)).toEqual(['reg_save', 'reg_approve']);
    const aprovar = mutateAsync.mock.calls[1][0];
    expect(aprovar.content.sections.length).toBeGreaterThan(3);
    expect(aprovar.content.title).toBe('Aberto de Verão');
  });

  it('com aprovação dupla não há passo único; quem espera aprova pelo SHA-256 visto', async () => {
    vista = {
      ok: true,
      draft: { origin: 'generated', require_second: true, status: 'pending', approvals: [{ uid: 'u2' }], current_version: 0,
        pending: { sha256: 'abc', by: 'u2', reason: '', content: { origin: 'generated', title: 'X', sections: [{ id: 'regras', title: '2. Regras', blocks: [{ kind: 'p', text: 'Texto aprovado.' }] }] } } },
      current: null, versions: [], me: { approve: true }, names: { u2: 'Bia' },
    };
    await montar();
    expect(botao('Aprovar e publicar')).toBeUndefined();
    expect(container.textContent).toContain('Esperando aprovação, enviado por Bia.');
    expect(container.textContent).toContain('Texto aprovado.');
    await act(async () => { botao('Aprovar').click(); });
    expect(mutateAsync).toHaveBeenCalledWith({ action: 'reg_approve', sha256: 'abc', checked: false });
  });

  it('depois de publicado, nova versão pede o motivo e o histórico mostra erratas e quem aprovou', async () => {
    const atual = { version: 1, published_ms: Date.UTC(2026, 11, 1), origin: 'generated', sha256: 'f'.repeat(64), approved_by: [{ uid: 'u1' }, { uid: 'sumiu' }],
      errata: [{ id: 'e1', text: 'A final é às 16h.', reason: 'Horário', at_ms: Date.UTC(2026, 11, 2), by: 'u1' }],
      content: { sections: [{ id: 'horarios', title: 'Horários' }] } };
    vista = { ok: true, draft: { origin: 'generated', status: 'published', current_version: 1 }, current: atual, versions: [atual], me: { approve: true }, names: { u1: 'Ana', sumiu: 'Conta removida' } };
    await montar();
    expect(botao('Aprovar e publicar').disabled).toBe(true);
    expect(container.textContent).toContain('Aprovado por: Ana, Conta removida');
    expect(container.textContent).toContain('A final é às 16h.');
    expect(botao('Publicar uma errata')).toBeTruthy();
  });

  it('sem rascunho, parte do MODELO da plataforma e o copia no primeiro salvar', async () => {
    modelo = { isSuccess: true, isError: false, data: { day_rules: { wo_minutes: 10 }, edits: { conduta: 'Respeito ao adversário, sempre.' } } };
    vista = { ok: true, draft: null, current: null, versions: [], me: { approve: true, owner: true }, names: {} };
    await montar();
    expect(container.textContent).toContain('Respeito ao adversário, sempre.');
    await act(async () => { botao('Aprovar e publicar').click(); });
    const salvar = mutateAsync.mock.calls[0][0];
    expect(salvar.draft.day_rules).toEqual({ wo_minutes: 10 });
    expect(salvar.draft.edits).toEqual({ conduta: 'Respeito ao adversário, sempre.' });
    modelo = { isSuccess: false, isError: true, data: undefined };
  });

  it('modelo que não carrega não trava a aba e é dito', async () => {
    modelo = { isSuccess: false, isError: true, data: undefined };
    vista = { ok: true, draft: null, current: null, versions: [], me: { approve: true, owner: true }, names: {} };
    await montar();
    expect(container.textContent).toContain('O modelo de regulamento da plataforma não carregou.');
    expect(botao('Aprovar e publicar')).toBeTruthy();
    modelo = { isSuccess: true, isError: false, data: { day_rules: {}, edits: {} } };
  });

  it('torneio chancelado: o botão manda à federação e a espera é dita', async () => {
    vista = { ok: true, draft: null, current: null, versions: [], me: { approve: true, owner: true }, names: {}, federation: { id: 'fgp', name: 'FGP', approved: false, waiting: false } };
    await montar();
    expect(botao('Aprovar e enviar à federação')).toBeTruthy();
    expect(container.textContent).toContain('Torneio chancelado pela FGP');
    act(() => root.unmount()); root = createRoot(container);
    vista = {
      ok: true, current: null, versions: [], me: { approve: true, owner: true }, names: { u1: 'Ana', f1: 'Fábio' },
      federation: { id: 'fgp', name: 'FGP', approved: false, waiting: true },
      draft: { origin: 'generated', status: 'pending', approvals: [{ uid: 'u1', owner: true }], current_version: 0,
        pending: { sha256: 'abc', by: 'u1', reason: '', content: { title: 'X', sections: [] } } },
    };
    await montar();
    expect(container.textContent).toContain('Falta a aprovação da federação FGP');
    expect(botao('Aprovar')).toBeUndefined(); // eu já aprovei
  });
});
