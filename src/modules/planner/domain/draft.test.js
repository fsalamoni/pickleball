import { describe, it, expect } from 'vitest';
import { draftFromState, stateFromDraft, personTurn } from './draft';
import { ALL_TURNS } from './planner';

describe('rascunho do planejamento', () => {
  const estado = {
    turns: [{ id: 'manha', label: 'Manhã', start: '08:00', end: '12:00', courts: '4' }],
    pace: '15',
    customMinutes: '30',
    priorities: ['max_games'],
    formats: ['americano'],
    overrides: { u1: { turn: 'manha', include: false } },
    extras: [{ id: 'sim-1', name: 'Zé', status: 'sim', include: true, gender: 'male', level: null, turn: 'manha', extra: true }],
  };

  it('vai e volta sem perder nada do que a tela usa', () => {
    const d = draftFromState(estado);
    expect(d.turns[0].courts).toBe(4);
    expect(d.custom_minutes).toBe(30);
    expect(d.extras[0]).toEqual({ id: 'sim-1', name: 'Zé', include: true, gender: 'male', turn: 'manha' });
    const volta = stateFromDraft(d);
    expect(volta.turns).toEqual(d.turns);
    expect(volta.customMinutes).toBe('30');
    expect(volta.overrides).toEqual(estado.overrides);
    expect(volta.extras[0]).toMatchObject({ name: 'Zé', extra: true, status: 'sim' });
  });

  it('sem rascunho guardado, a tela começa do padrão', () => {
    expect(stateFromDraft(null)).toBeNull();
    expect(stateFromDraft({ turns: [] })).toBeNull();
  });

  it('o turno marcado por quem organiza vence a resposta do convite', () => {
    expect(personTurn({ turn: 'tarde' }, 'manha')).toBe('tarde');
    expect(personTurn({}, 'manha')).toBe('manha');
    expect(personTurn(undefined, undefined)).toBe(ALL_TURNS);
  });
});
