/**
 * A ocupação da arena que o servidor devolve a quem não a gere:
 * só quadra, horário e situação — nunca quem reservou.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { arenaIdDe, desde, ocupacaoPublica } = require('./arenaBookedSlots.js');

const reserva = (over = {}) => ({
  id: 'b1', arena_id: 'a1', court_id: 'q1', status: 'confirmed', kind: 'single',
  athlete_id: 'outro', athlete_name: 'Fulano de Tal', athlete_phone: '51 90000-0000',
  agreed_price: 120, notes: 'aniversário',
  slots: [{ date: '2026-12-20', start: '10:00', end: '11:00' }], ...over,
});

describe('ocupacaoPublica', () => {
  it('⭐ devolve quadra, horário e situação, e nada de quem reservou', () => {
    const [item] = ocupacaoPublica([reserva()], 'eu', '2026-12-14');
    expect(item).toEqual({
      id: 'b1', arena_id: 'a1', court_id: 'q1', status: 'confirmed', kind: 'single',
      slots: [{ date: '2026-12-20', start: '10:00', end: '11:00' }],
    });
  });

  it('marca só as reservas de quem perguntou', () => {
    const [minha] = ocupacaoPublica([reserva({ athlete_id: 'eu' })], 'eu', '2026-12-14');
    expect(minha.athlete_id).toBe('eu');
  });

  it('o que já passou fica de fora; reserva só com horário passado some', () => {
    const lista = ocupacaoPublica([
      reserva({ id: 'velha', slots: [{ date: '2026-11-01', start: '10:00', end: '11:00' }] }),
      reserva({ id: 'mista', slots: [
        { date: '2026-12-01', start: '10:00', end: '11:00' },
        { date: '2026-12-21', start: '10:00', end: '11:00' },
      ] }),
    ], 'eu', '2026-12-14');
    expect(lista.map((b) => b.id)).toEqual(['mista']);
    expect(lista[0].slots).toEqual([{ date: '2026-12-21', start: '10:00', end: '11:00' }]);
  });

  it('reserva antiga, com a data no próprio documento, também conta', () => {
    const [item] = ocupacaoPublica([
      reserva({ slots: undefined, date: '2026-12-20', start: '08:00', end: '09:00' }),
    ], 'eu', '2026-12-14');
    expect(item.slots).toEqual([{ date: '2026-12-20', start: '08:00', end: '09:00' }]);
  });

  it('sem quadra escolhida volta `court_id` nulo (ocupa "qualquer quadra")', () => {
    expect(ocupacaoPublica([reserva({ court_id: '' })], 'eu', '2026-12-14')[0].court_id).toBeNull();
  });
});

describe('arenaIdDe e desde', () => {
  it('só aceita id que pode ser de documento', () => {
    expect(arenaIdDe({ arenaId: ' a1 ' })).toBe('a1');
    expect(arenaIdDe({ arenaId: 'a/b' })).toBe('');
    expect(arenaIdDe({ arenaId: 7 })).toBe('');
    expect(arenaIdDe(null)).toBe('');
  });

  it('começa na véspera, para cobrir o fuso do Brasil', () => {
    expect(desde(Date.parse('2026-12-15T02:00:00Z'))).toBe('2026-12-13');
  });
});
