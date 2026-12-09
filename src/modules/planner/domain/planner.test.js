import { describe, it, expect } from 'vitest';
import {
  ALL_TURNS, DEFAULT_TURNS, OUT_REASON, PLAN_FORMAT, PLAN_PRIORITY,
  bandOf, peopleByTurn, segmentations, suggestScenarios, turnCapacity, turnSlots,
} from './planner.js';
import { evaluateFormat, minCourtsFor, americanoMatchCount, PLAN_EXCEPTION } from './formats.js';

const pessoas = (n, { gender = (i) => (i % 2 ? 'male' : 'female'), level = (i) => 2.5 + (i % 8) * 0.25, turns = [ALL_TURNS] } = {}) =>
  Array.from({ length: n }, (_, i) => ({ id: `p${i}`, gender: gender(i), level: level(i), turns }));

describe('formatos', () => {
  it('Americano: fecha com 8, pede o complemento com 7', () => {
    expect(evaluateFormat(PLAN_FORMAT.AMERICANO, 8)).toMatchObject({ matches: 14, games: { min: 7, max: 7 }, exception: null });
    expect(evaluateFormat(PLAN_FORMAT.AMERICANO, 7)).toBeNull();
    expect(evaluateFormat(PLAN_FORMAT.AMERICANO, 7, { allowExceptions: true })).toMatchObject({ matches: 11, exception: PLAN_EXCEPTION.COMPLEMENT });
    expect(americanoMatchCount(5)).toBe(5);
  });

  it('quadras mínimas para caber no horário', () => {
    const am = evaluateFormat(PLAN_FORMAT.AMERICANO, 8);
    expect(minCourtsFor(am, 7)).toBe(2);
    expect(minCourtsFor(am, 14)).toBe(1);
    expect(minCourtsFor(am, 6)).toBeNull();
  });

  it('duplas fixas: número ímpar deixa uma pessoa sem dupla', () => {
    expect(evaluateFormat(PLAN_FORMAT.ROUND_ROBIN_PAIRS, 9)).toMatchObject({ pairs: 4, unpaired: 1, matches: 6 });
    expect(evaluateFormat(PLAN_FORMAT.GROUPS_KNOCKOUT, 10)).toBeNull();
    expect(evaluateFormat(PLAN_FORMAT.GROUPS_KNOCKOUT, 16)).toMatchObject({ pairs: 8, groups: [4, 4] });
  });

  it('chave com consolação só com exceções liberadas', () => {
    expect(evaluateFormat(PLAN_FORMAT.KNOCKOUT_CONSOLATION, 16)).toBeNull();
    expect(evaluateFormat(PLAN_FORMAT.KNOCKOUT_CONSOLATION, 16, { allowExceptions: true })).toMatchObject({ games: { min: 2 } });
  });

  it('Mexicano ajusta as rodadas ao tempo e diz a folga', () => {
    const mx = evaluateFormat(PLAN_FORMAT.MEXICANO, 10);
    expect(mx.exception).toBe(PLAN_EXCEPTION.MEXICANO_BYE);
    expect(mx.fill(2, 12)).toMatchObject({ rounds: 8, matches: 16 });
    expect(mx.fill(1, 4)).toBeNull();
  });
});

describe('turnos e capacidade', () => {
  it('horários e teto de jogos por pessoa', () => {
    expect(turnSlots({ start: '08:00', end: '12:00' }, 20)).toBe(12);
    expect(turnCapacity({ start: '08:00', end: '12:00', courts: 4 }, 32, 20)).toMatchObject({ slots: 12, matches: 48, perPerson: 6 });
  });

  it('quem marca "dia todo" está em todos; turno inexistente fica de fora', () => {
    const { porTurno, semTurno } = peopleByTurn(
      [{ id: 'a', turns: [ALL_TURNS] }, { id: 'b', turns: ['manha'] }, { id: 'c', turns: ['noite'] }, { id: 'd' }],
      DEFAULT_TURNS,
    );
    expect(porTurno.get('manha')).toEqual(['a', 'b', 'd']);
    expect(porTurno.get('tarde')).toEqual(['a', 'd']);
    expect(semTurno).toEqual(['c']);
  });

  it('faixa oficial de cada nível; desconhecido é null', () => {
    expect(bandOf(2.4)).toBe(0);
    expect(bandOf(1.8)).toBe(0);
    expect(bandOf(3.6)).toBe(2);
    expect(bandOf(5.2)).toBe(4);
    expect(bandOf(null)).toBeNull();
  });
});

describe('divisões', () => {
  it('categoria só quando todos têm categoria e cada lado tem 4', () => {
    const keys = (lista) => segmentations(lista).map((s) => s.key);
    expect(keys(pessoas(12))).toContain('categoria');
    expect(keys(pessoas(12, { gender: (i) => (i === 0 ? null : 'female') }))).not.toContain('categoria');
    expect(keys(pessoas(6))).not.toContain('categoria');
  });

  it('nível desconhecido entra no grupo menor e todo grupo tem 4+', () => {
    const lista = [
      ...Array.from({ length: 6 }, (_, i) => ({ id: `a${i}`, level: 2.5 })),
      ...Array.from({ length: 3 }, (_, i) => ({ id: `b${i}`, level: 4.2 })),
      { id: 'x', level: null },
    ];
    const nivel = segmentations(lista).find((s) => s.key === 'nivel2');
    expect(nivel.segments.map((s) => s.people.length)).toEqual([6, 4]);
    expect(nivel.segments[1].people).toContain('x');
    expect(nivel.segments[1]).toMatchObject({ levelMin: 3, levelMax: null });
  });
});

describe('cenários', () => {
  it('o exemplo do plano: 38 pessoas em dois turnos, até 3 cenários diferentes', () => {
    const lista = [
      ...pessoas(26, { gender: () => 'female' }).map((p, i) => ({ ...p, id: `f${i}`, turns: i < 20 ? [ALL_TURNS] : ['manha'] })),
      ...pessoas(12, { gender: () => 'male' }).map((p, i) => ({ ...p, id: `m${i}`, turns: i < 6 ? [ALL_TURNS] : ['tarde'] })),
    ];
    const r = suggestScenarios({ people: lista, turns: DEFAULT_TURNS, matchMinutes: 20, allowExceptions: true });
    expect(r.capacity.map((c) => c.present)).toEqual([32, 32]);
    expect(r.scenarios.length).toBeGreaterThanOrEqual(2);
    expect(new Set(r.scenarios.map((s) => s.signature)).size).toBe(r.scenarios.length);
    r.scenarios.forEach((s) => expect(s.out).toEqual([]));
  });

  it('a prioridade escolhida muda o primeiro cenário', () => {
    const lista = pessoas(24);
    const simples = suggestScenarios({ people: lista, turns: [DEFAULT_TURNS[0]], matchMinutes: 20, priorities: [PLAN_PRIORITY.SIMPLE] });
    const nivel = suggestScenarios({ people: lista, turns: [DEFAULT_TURNS[0]], matchMinutes: 20, priorities: [PLAN_PRIORITY.BY_CATEGORY, PLAN_PRIORITY.CHAMPION] });
    expect(simples.scenarios[0].turns[0].segments.length).toBe(1);
    expect(nivel.scenarios[0].turns[0].byCategory).toBe(true);
  });

  it('turno com menos de 4 pessoas: ficam de fora com o motivo', () => {
    const r = suggestScenarios({ people: pessoas(3), turns: [DEFAULT_TURNS[0]], matchMinutes: 20 });
    expect(r.scenarios[0].out).toEqual([expect.objectContaining({ count: 3, reason: OUT_REASON.FEW })]);
  });

  it('sem exceções liberadas, nenhum cenário usa exceção nova', () => {
    const r = suggestScenarios({ people: pessoas(7), turns: [DEFAULT_TURNS[0]], matchMinutes: 20, formats: [PLAN_FORMAT.AMERICANO, PLAN_FORMAT.PLAY] });
    r.scenarios.forEach((s) => expect(s.exceptions).toEqual([]));
    const com = suggestScenarios({ people: pessoas(7), turns: [DEFAULT_TURNS[0]], matchMinutes: 20, formats: [PLAN_FORMAT.AMERICANO], allowExceptions: true });
    expect(com.scenarios[0].exceptions).toEqual([PLAN_EXCEPTION.COMPLEMENT]);
  });

  it('é determinístico', () => {
    const entrada = { people: pessoas(30), turns: DEFAULT_TURNS, matchMinutes: 25, allowExceptions: true };
    expect(suggestScenarios(entrada)).toEqual(suggestScenarios(entrada));
  });
});
