import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { SPORT } from '@/core/domain/sports';
import { courtsForSport, bookingSportField } from './bookingSport.js';

const antiga = { id: 'q1' }; // sem `sports` gravado = pickleball
const padel = { id: 'q2', sports: [SPORT.PADEL] };
const mista = { id: 'q3', sports: [SPORT.PICKLEBALL, SPORT.BEACH_TENNIS] };

describe('courtsForSport', () => {
  it('sem esporte pedido devolve todas as quadras', () => {
    expect(courtsForSport([antiga, padel, mista])).toEqual([antiga, padel, mista]);
  });

  it('filtra pelo esporte, e a quadra sem esporte gravado é de pickleball', () => {
    expect(courtsForSport([antiga, padel, mista], SPORT.PICKLEBALL)).toEqual([antiga, mista]);
    expect(courtsForSport([antiga, padel, mista], SPORT.PADEL)).toEqual([padel]);
    expect(courtsForSport([antiga, padel, mista], SPORT.SQUASH)).toEqual([]);
  });
});

describe('bookingSportField', () => {
  it('quadra só de pickleball sem escolha: não grava nada (documento de sempre)', () => {
    expect(bookingSportField(antiga)).toEqual({});
    expect(bookingSportField(null)).toEqual({});
  });

  it('quadra de um esporte só decide sozinha', () => {
    expect(bookingSportField(padel)).toEqual({ sport: SPORT.PADEL });
  });

  it('esporte pedido é gravado quando a quadra o recebe, inclusive o pickleball', () => {
    expect(bookingSportField(mista, SPORT.BEACH_TENNIS)).toEqual({ sport: SPORT.BEACH_TENNIS });
    expect(bookingSportField(mista, SPORT.PICKLEBALL)).toEqual({ sport: SPORT.PICKLEBALL });
  });

  it('recusa o esporte que a quadra não recebe', () => {
    expect(() => bookingSportField(padel, SPORT.PICKLEBALL)).toThrow(/não recebe/);
    expect(() => bookingSportField(antiga, SPORT.PADEL)).toThrow(/não recebe/);
    expect(() => bookingSportField(mista, 'futebol')).toThrow(/não recebe/);
  });

  it('quadra de vários esportes exige a escolha', () => {
    expect(() => bookingSportField(mista)).toThrow(/Escolha o esporte/);
  });

  // Criador de reserva que não passa por aqui grava a reserva sem esporte —
  // e ela vira "pickleball" numa quadra de padel, sem erro nenhum.
  it('os quatro criadores de reserva passam por bookingSportField', () => {
    const conta = (arquivo) => (readFileSync(`src/modules/arenas/services/${arquivo}`, 'utf8')
      .match(/bookingSportField\(/g) || []).length;
    expect(conta('bookingService.js')).toBe(3);
    expect(conta('sharedBookingService.js')).toBe(1);
  });
});
