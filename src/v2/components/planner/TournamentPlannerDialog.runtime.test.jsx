/**
 * "Sugerir modalidades" no torneio avulso (docs/61 §12.6): quem organiza diz
 * quantas pessoas espera, o motor sugere e "Implementar" cria só as
 * modalidades, vazias, no torneio — nenhuma inscrição, nenhum dia de jogo.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { SPORT } from '@/core/domain/sports';

// O esporte do planejamento (docs/62 §5K): por padrão, só o pickleball liberado.
const esportes = { sport: SPORT.PICKLEBALL, options: [SPORT.PICKLEBALL] };
vi.mock('@/core/lib/useActiveSport', () => ({
  useNewSportChoice: () => ({ sport: esportes.sport, options: esportes.options, setSport: (id) => { esportes.sport = id; } }),
}));
vi.mock('@/core/lib/useSports', () => ({
  useSports: () => ({ enabled: esportes.options, multi: esportes.options.length > 1, choicesFor: () => esportes.options, shows: () => false }),
}));

vi.mock('@/core/lib/FeatureFlagsContext', () => ({ useFeatureFlag: () => false }));
const apply = vi.fn(async ({ actions, onStep }) => { onStep(1); return actions.map((a) => ({ kind: a.kind, id: a.key, name: a.name })); });
const usePlannerApply = vi.fn(() => ({ apply, undo: vi.fn() }));
vi.mock('@/modules/planner/hooks/usePlannerApply', () => ({ usePlannerApply: (...a) => usePlannerApply(...a) }));
vi.mock('@/modules/clubs/hooks/useClubs', () => ({ useClub: () => ({ data: null }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { default: TournamentPlannerDialog } = await import('./TournamentPlannerDialog');

let container, root;
beforeEach(() => { esportes.sport = SPORT.PICKLEBALL; esportes.options = [SPORT.PICKLEBALL]; apply.mockClear(); container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); });
afterEach(() => { act(() => root.unmount()); container.remove(); document.body.innerHTML = ''; });
const botao = (texto) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.includes(texto));
const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
async function digitar(campo, valor) {
  await act(async () => { set.call(campo, valor); campo.dispatchEvent(new Event('input', { bubbles: true })); });
}

describe('TournamentPlannerDialog', () => {
  it('sem ninguém esperado não sugere; com as contagens, sugere sem Play e cria só modalidades no torneio', async () => {
    await act(async () => { root.render(<TournamentPlannerDialog tournament={{ id: 't1', starts_at: '2027-01-10T08:00' }} open onOpenChange={() => {}} />); });
    expect(botao('Ver sugestões').disabled).toBe(true);
    // O Play é dia de jogo: não existe num torneio avulso.
    expect(document.body.textContent).not.toMatch(/\bPlay\b/);

    const [mulheres, homens] = [...document.body.querySelectorAll('input[id^="contagem-"]')];
    await digitar(mulheres, '16');
    await digitar(homens, '12');
    expect(botao('Ver sugestões').disabled).toBe(false);
    await act(async () => { botao('Ver sugestões').click(); });
    expect(document.body.textContent).toMatch(/jogos por pessoa/);
    // Pessoas de mentira não têm nome para mostrar.
    expect(botao('Ver nomes')).toBeFalsy();

    await act(async () => { botao('Implementar este cenário').click(); });
    for (let i = 0; i < 50 && !botao('Criar no torneio'); i += 1) {
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    }
    expect(usePlannerApply).toHaveBeenLastCalledWith(null, null, 't1');
    expect(document.body.textContent).toContain('Nasce vazia');
    await act(async () => { botao('Criar no torneio').click(); });
    expect(apply).toHaveBeenCalledTimes(1);
    const { actions } = apply.mock.calls[0][0];
    expect(actions.length).toBeGreaterThan(0);
    expect(actions.every((a) => a.kind === 'modality')).toBe(true);
    expect(actions.every((a) => !(a.registrations || []).length)).toBe(true);
    // Pickleball: nada de esporte nem de placar gravado.
    expect(actions.every((a) => !a.modality.sport && !a.modality.stages.some((f) => f.scoring_override))).toBe(true);
  });

  it('em outro esporte: níveis e ritmo do esporte, jogo de simples, e a modalidade nasce com ele', async () => {
    esportes.options = [SPORT.PICKLEBALL, SPORT.TABLE_TENNIS];
    esportes.sport = SPORT.TABLE_TENNIS;
    await act(async () => { root.render(<TournamentPlannerDialog tournament={{ id: 't1', starts_at: '2027-01-10T08:00' }} open onOpenChange={() => {}} />); });
    // Tênis de mesa começa em simples, e o seletor de esporte aparece.
    expect(document.body.querySelector('[aria-label="Esporte do planejamento"]')).toBeTruthy();
    expect(document.body.textContent).toContain('Jogo de um contra um');
    // O ritmo é um formato de placar do esporte (melhor de 3 games até 11).
    expect([...document.body.querySelectorAll('option')].some((o) => /11/.test(o.textContent) && /min/.test(o.textContent))).toBe(true);
    // As faixas são os níveis do esporte, nunca as de DUPR.
    expect(document.body.textContent).not.toMatch(/\d\.\d{3}-\d\.\d{3}/);
    expect(document.body.textContent).not.toMatch(/Americano/);

    const [mulheres, homens] = [...document.body.querySelectorAll('input[id^="contagem-"]')];
    await digitar(mulheres, '8');
    await digitar(homens, '10');
    await act(async () => { botao('Ver sugestões').click(); });
    expect(document.body.textContent).toMatch(/Simples/);
    await act(async () => { botao('Implementar este cenário').click(); });
    for (let i = 0; i < 50 && !botao('Criar no torneio'); i += 1) {
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    }
    await act(async () => { botao('Criar no torneio').click(); });
    const { actions } = apply.mock.calls[0][0];
    expect(actions.length).toBeGreaterThan(0);
    actions.forEach((a) => {
      expect(a.modality.sport).toBe(SPORT.TABLE_TENNIS);
      expect(a.modality.format).toBe('singles');
      expect(a.modality.stages.every((f) => f.scoring_override?.format)).toBe(true);
    });
  });
});
