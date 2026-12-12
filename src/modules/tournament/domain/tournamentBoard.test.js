import { describe, it, expect } from 'vitest';
import { categorizeBoardMatches } from './tournamentBoard.js';

const matches = [
  { id: 'm1', status: 'in_progress', court: 2 },
  { id: 'm2', status: 'in_progress', court: 1 },
  // como o agendamento grava: o nome em `court`, o número em `court_index`
  { id: 'm9', status: 'in_progress', court: 'Quadra 10', court_index: 10 },
  { id: 'm8', status: 'in_progress', court: 'Quadra 3', court_index: 3 },
  { id: 'm3', status: 'scheduled', scheduled_at: '2026-08-01T18:00:00Z' },
  { id: 'm4', status: 'scheduled', scheduled_at: '2026-08-01T17:00:00Z' },
  { id: 'm5', status: 'finished', result_recorded_at: '2026-08-01T16:00:00Z' },
  { id: 'm6', status: 'walkover', result_recorded_at: '2026-08-01T16:30:00Z' },
  { id: 'm7', status: 'cancelled' },
];

describe('categorizeBoardMatches', () => {
  it('em andamento ordenado por quadra', () => {
    const { inProgress } = categorizeBoardMatches(matches);
    // 🐞 com `Number('Quadra 10')` = NaN a quadra 10 ia para antes da 3 só pela ordem de chegada
    expect(inProgress.map((m) => m.id)).toEqual(['m2', 'm1', 'm8', 'm9']);
  });

  it('próximos ordenados por horário ascendente', () => {
    const { upcoming } = categorizeBoardMatches(matches);
    expect(upcoming.map((m) => m.id)).toEqual(['m4', 'm3']);
  });

  it('recentes ordenados por resultado descendente (inclui WO)', () => {
    const { recent } = categorizeBoardMatches(matches);
    expect(recent.map((m) => m.id)).toEqual(['m6', 'm5']);
  });

  it('ignora cancelados e respeita limites', () => {
    const { upcoming } = categorizeBoardMatches(matches, { upcomingLimit: 1 });
    expect(upcoming).toHaveLength(1);
    expect(upcoming[0].id).toBe('m4');
  });

  it('lida com lista vazia', () => {
    expect(categorizeBoardMatches([])).toEqual({ inProgress: [], upcoming: [], recent: [], later: 0, laterFrom: null });
  });

  it('janela: só os próximos até agora + N min (atrasados entram), o resto vira "depois"', () => {
    const agora = Date.parse('2026-08-01T17:00:00Z');
    const lista = [
      { id: 'atrasado', status: 'scheduled', scheduled_at: '2026-08-01T16:40:00Z' },
      { id: 'logo', status: 'scheduled', scheduled_at: '2026-08-01T17:30:00Z' },
      { id: 'tarde', status: 'scheduled', scheduled_at: '2026-08-01T19:00:00Z' },
      { id: 'sem-hora', status: 'scheduled' },
    ];
    const r = categorizeBoardMatches(lista, { now: agora, windowMinutes: 45 });
    expect(r.upcoming.map((m) => m.id)).toEqual(['atrasado', 'logo']);
    expect(r.later).toBe(2);
    expect(r.laterFrom).toBe(Date.parse('2026-08-01T19:00:00Z'));
    // Sem janela (0 = todos), como sempre foi.
    expect(categorizeBoardMatches(lista, { now: agora, windowMinutes: 0 }).upcoming).toHaveLength(4);
    // Torneio sem horário nenhum: nada a recortar.
    const semHora = [{ id: 'a', status: 'scheduled' }, { id: 'b', status: 'scheduled' }];
    expect(categorizeBoardMatches(semHora, { now: agora, windowMinutes: 30 }).upcoming).toHaveLength(2);
  });
});
