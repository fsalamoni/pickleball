import { describe, it, expect } from 'vitest';
import {
  normalizePersonEventInput, isListedPersonEvent, isPersonEventOver, personEventHasSeat, attendState,
  toLocalInput, fromLocalInput, organizerEventsView,
} from './personEvent.js';

describe('organizerEventsView', () => {
  it('próximos em ordem, cancelado de fora, passados contados e rascunhos esperando', () => {
    const DIA = 24 * 60 * 60 * 1000;
    const v = organizerEventsView([
      { id: 'b', status: 'published', starts_ms: 5 * DIA },
      { id: 'a', status: 'draft', starts_ms: 3 * DIA },
      { id: 'velho', status: 'published', starts_ms: 1 },
      { id: 'x', status: 'cancelled', starts_ms: 4 * DIA },
    ], 2 * DIA);
    expect(v.proximos.map((e) => e.id)).toEqual(['a', 'b']);
    expect(v).toMatchObject({ passados: 1, rascunhos: 1 });
    expect(organizerEventsView(undefined)).toEqual({ proximos: [], passados: 0, rascunhos: 0 });
  });
});

const AGORA = Date.UTC(2026, 11, 17, 12);
const HORA = 3600e3;

describe('evento de pessoa (domínio)', () => {
  it('normaliza e recusa nome curto, sem data ou fim antes do começo', () => {
    expect(normalizePersonEventInput({ title: 'ab', starts_ms: AGORA }).error).toMatch(/3 letras/);
    expect(normalizePersonEventInput({ title: 'Encontro' }).error).toMatch(/começa/);
    expect(normalizePersonEventInput({ title: 'Encontro', starts_ms: AGORA, ends_ms: AGORA - HORA }).error).toMatch(/depois/);
    const { value } = normalizePersonEventInput({
      title: '  Encontro   de  fim ', starts_ms: AGORA, state: 'sp', visibility: 'x', capacity: '-3',
      page: { color: '#ABCDEF', show_people: false },
    });
    expect(value).toMatchObject({ title: 'Encontro de fim', state: 'SP', visibility: 'public', capacity: 0, page: { color: '#abcdef', show_people: false } });
  });

  it('parcial só toca no que veio', () => {
    expect(normalizePersonEventInput({ page: { color: 'red' } }, { partial: true }).value).toEqual({ page: { color: '', show_people: true } });
  });

  it('lista só o publicado, aberto e não oculto', () => {
    expect(isListedPersonEvent({ status: 'published', visibility: 'public' })).toBe(true);
    expect(isListedPersonEvent({ status: 'draft', visibility: 'public' })).toBe(false);
    expect(isListedPersonEvent({ status: 'published', visibility: 'invite' })).toBe(false);
    expect(isListedPersonEvent({ status: 'published', visibility: 'public', hidden: true })).toBe(false);
  });

  it('vagas, fim e o botão de participar', () => {
    const ev = { status: 'published', starts_ms: AGORA + HORA, capacity: 2, going_count: 2 };
    expect(personEventHasSeat(ev)).toBe(false);
    expect(personEventHasSeat({ capacity: 0, going_count: 99 })).toBe(true);
    expect(attendState(ev, null, AGORA)).toEqual({ going: false, canGo: false });
    expect(attendState(ev, { status: 'going' }, AGORA)).toEqual({ going: true, canGo: true });
    expect(isPersonEventOver({ starts_ms: AGORA - 25 * HORA }, AGORA)).toBe(true);
    expect(attendState({ ...ev, status: 'cancelled' }, null, AGORA)).toBeNull();
  });

  it('data local ida e volta', () => {
    const ms = new Date(2026, 11, 17, 19, 30).getTime();
    expect(fromLocalInput(toLocalInput(ms))).toBe(ms);
    expect(fromLocalInput('')).toBeNull();
  });
});
