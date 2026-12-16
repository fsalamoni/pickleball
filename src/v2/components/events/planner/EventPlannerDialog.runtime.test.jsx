/**
 * "Sugerir modalidades" (docs/61 §12): a tela lê os participantes do evento,
 * deixa ajustar a simulação e mostra os cenários do motor — sem gravar nada.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { SPORT } from '@/core/domain/sports';
import { sportLevelSteps } from '@/core/domain/sportLevels';

// O esporte do planejamento (docs/62 §5K): por padrão, só o pickleball liberado.
const esportes = { sport: SPORT.PICKLEBALL, options: [SPORT.PICKLEBALL] };
vi.mock('@/core/lib/useActiveSport', () => ({
  useNewSportChoice: () => ({ sport: esportes.sport, options: esportes.options, setSport: (id) => { esportes.sport = id; } }),
}));
vi.mock('@/core/lib/useSports', () => ({
  useSports: () => ({ enabled: esportes.options, multi: esportes.options.length > 1, choicesFor: () => esportes.options, shows: () => false }),
}));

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
const useSportLevels = vi.fn((uids, sport, { enabled }) => ({ levels: enabled ? { u0: sportLevelSteps(sport)[0].value, u1: sportLevelSteps(sport)[3].value } : {}, isLoading: false }));
vi.mock('@/modules/rating/hooks/useMyUnifiedLevel', () => ({
  useUnifiedLevels: (uids, { enabled }) => ({ levels: enabled ? { u0: 3.2, u1: 3.6 } : {}, isLoading: false }),
  useSportLevels: (...a) => useSportLevels(...a),
}));

const apply = vi.fn(async ({ actions, onStep }) => { onStep(1); return actions.map((a) => ({ kind: a.kind, id: a.key, name: a.name })); });
const undo = vi.fn(async (created) => ({ removed: created, kept: [] }));
vi.mock('@/modules/planner/hooks/usePlannerApply', () => ({ usePlannerApply: () => ({ apply, undo }) }));
vi.mock('@/modules/clubs/hooks/useClubs', () => ({ useClub: () => ({ data: { id: 'c1', name: 'Clube' } }) }));
// O rascunho guardado no servidor (docs/61 §12.5): por padrão, nenhum.
let guardado = { draft: null, ask_turn: false, answers: {} };
const salvar = vi.fn(async (x) => x);
vi.mock('@/modules/planner/hooks/usePlannerDraft', () => ({
  usePlannerDraft: () => ({ isSuccess: true, isLoading: false, isError: false, data: guardado }),
  useSavePlannerDraft: () => ({ mutateAsync: salvar, isPending: false }),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { default: EventPlannerDialog } = await import('./EventPlannerDialog');

let container, root;
beforeEach(() => { esportes.sport = SPORT.PICKLEBALL; esportes.options = [SPORT.PICKLEBALL]; container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); });
afterEach(() => { act(() => root.unmount()); container.remove(); document.body.innerHTML = ''; });
const botao = (texto) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.includes(texto));

describe('EventPlannerDialog', () => {
  it('mostra os participantes (o só convidado desmarcado) e devolve cenários', async () => {
    await act(async () => { root.render(<EventPlannerDialog event={{ id: 'ev1' }} open onOpenChange={() => {}} />); });
    const marcados = [...document.body.querySelectorAll('li input[type="checkbox"]')];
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

  it('volta o planejamento guardado, usa o turno respondido no convite e guarda ao ligar a pergunta', async () => {
    guardado = {
      draft: {
        turns: [{ id: 'manha', label: 'Sábado de manhã', start: '08:00', end: '12:00', courts: 2 }],
        pace: '15', custom_minutes: 25, priorities: ['by_level'], formats: ['americano'],
        overrides: { u2: { turn: 'dia' } }, extras: [{ id: 'sim-1', name: 'Zeca', include: true, gender: 'male', turn: 'manha' }],
      },
      ask_turn: false,
      answers: { u0: 'manha', u2: 'manha' },
    };
    salvar.mockClear();
    await act(async () => { root.render(<EventPlannerDialog event={{ id: 'ev1' }} open onOpenChange={() => {}} />); });
    expect(document.body.querySelector('#turno-0-nome').value).toBe('Sábado de manhã');
    expect(document.body.textContent).toContain('Zeca');
    // Ana respondeu no convite; Caio respondeu, mas quem organiza marcou outro turno — vale a marca.
    expect(document.body.querySelector('select[aria-label="Turno de Ana"]').value).toBe('manha');
    expect(document.body.querySelector('select[aria-label="Turno de Caio"]').value).toBe('dia');
    expect(document.body.textContent.match(/turno pelo convite/g)).toHaveLength(1);

    const pergunta = [...document.body.querySelectorAll('input[type="checkbox"]')].find((c) => c.closest('label')?.textContent.includes('Perguntar o turno'));
    await act(async () => { pergunta.click(); });
    expect(salvar).toHaveBeenCalledTimes(1);
    expect(salvar.mock.calls[0][0]).toMatchObject({ askTurn: true, draft: { turns: [{ id: 'manha', courts: 2 }], pace: '15', extras: [{ name: 'Zeca' }] } });
    expect(document.body.textContent).toContain('2 já responderam');
    guardado = { draft: null, ask_turn: false, answers: {} };
  });

  it('em outro esporte: o nível declarado NELE (nunca o de pickleball) e o esporte guardado no planejamento', async () => {
    esportes.options = [SPORT.PICKLEBALL, SPORT.PADEL];
    esportes.sport = SPORT.PADEL;
    salvar.mockClear();
    await act(async () => { root.render(<EventPlannerDialog event={{ id: 'ev1' }} open onOpenChange={() => {}} />); });
    expect(useSportLevels).toHaveBeenLastCalledWith(expect.any(Array), SPORT.PADEL, { enabled: true });
    expect(document.body.textContent).not.toContain('3,200');
    expect(document.body.textContent).toContain('5ª categoria');
    // Padel é de duplas: o tipo de jogo aparece e começa em duplas.
    expect(document.body.textContent).toContain('Jogo de duplas');
    await act(async () => { botao('Ver sugestões').click(); });
    expect(salvar.mock.calls[0][0].draft).toMatchObject({ sport: SPORT.PADEL });
    expect(document.body.textContent).toMatch(/jogos por pessoa/);
  });
});
