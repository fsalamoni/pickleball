/**
 * A rede de segurança do planejador (docs/61 §12): centenas de cenários
 * sintéticos — de 4 a 150 pessoas, proporções de categoria, níveis, turnos,
 * quadras e durações — e as regras conferidas em todos:
 *  - ninguém some: cada pessoa presente num turno está numa modalidade ou na
 *    lista de quem fica de fora, com o motivo;
 *  - as quadras somadas (com as livres) são as do turno;
 *  - cada modalidade cabe no horário com as quadras que recebeu;
 *  - os formatos respeitam a regra (Americano que fecha ou com a exceção,
 *    grupos de 4+, duplas fixas dentro do limite);
 *  - exceção nova só com as exceções liberadas;
 *  - no máximo 3 cenários, todos diferentes entre si.
 */
import { describe, it, expect } from 'vitest';
import { ALL_TURNS, OUT_REASON, PLAN_FORMAT, peopleByTurn, suggestScenarios } from './planner.js';
import { PLAN_EXCEPTION } from './formats.js';
import { americanoFits } from '@/modules/tournament/domain/americanoExceptions';

/** Gerador determinístico (mulberry32). */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const HORAS = ['07:00', '08:00', '09:00', '13:00', '14:00', '15:00'];

function cenarioSintetico(seed) {
  const r = rng(seed);
  const n = 4 + Math.floor(r() * 147);
  const nTurnos = 1 + Math.floor(r() * 3);
  const turns = Array.from({ length: nTurnos }, (_, i) => {
    const inicio = HORAS[Math.floor(r() * HORAS.length)];
    const horas = 2 + Math.floor(r() * 5);
    const [h] = inicio.split(':').map(Number);
    return { id: `t${i}`, start: inicio, end: `${String(Math.min(23, h + horas)).padStart(2, '0')}:00`, courts: 1 + Math.floor(r() * 10) };
  });
  const propFem = r();
  const semCategoria = r() < 0.2;
  const people = Array.from({ length: n }, (_, i) => {
    const turnoSorteado = Math.floor(r() * (nTurnos + 2));
    return {
      id: `p${i}`,
      gender: semCategoria && r() < 0.1 ? null : (r() < propFem ? 'female' : 'male'),
      level: r() < 0.15 ? null : Math.round((2 + r() * 3.5) * 1000) / 1000,
      turns: turnoSorteado >= nTurnos ? [ALL_TURNS] : [`t${turnoSorteado}`],
    };
  });
  return {
    people,
    turns,
    matchMinutes: [15, 20, 25, 30, 45][Math.floor(r() * 5)],
    allowExceptions: r() < 0.6,
    priorities: ['max_games', 'equal_games', 'by_level', 'by_category', 'champion', 'simple', 'free_court'].filter(() => r() < 0.3),
  };
}

function conferir(entrada) {
  const { scenarios, capacity } = suggestScenarios(entrada);
  expect(scenarios.length).toBeGreaterThanOrEqual(1);
  expect(scenarios.length).toBeLessThanOrEqual(3);
  expect(new Set(scenarios.map((s) => s.signature)).size).toBe(scenarios.length);
  const { porTurno } = peopleByTurn(entrada.people, entrada.turns);
  // Participação obrigatória: nenhum cenário deixa de fora mais gente que outro.
  const fora = scenarios.map((s) => s.out.reduce((soma, o) => soma + o.count, 0));
  expect(new Set(fora).size).toBe(1);

  scenarios.forEach((s) => {
    s.turns.forEach((t, i) => {
      const turn = entrada.turns[i];
      const cap = capacity[i];
      const presentes = porTurno.get(turn.id);
      // Ninguém some: modalidades + fora = presentes, sem repetir ninguém.
      const nasModalidades = t.segments.flatMap((g) => g.people);
      const foraComNome = t.out.flatMap((o) => o.ids);
      expect(new Set([...nasModalidades, ...foraComNome]).size).toBe(nasModalidades.length + foraComNome.length);
      expect([...nasModalidades, ...foraComNome].sort()).toEqual([...presentes].sort());
      t.out.forEach((o) => expect(Object.values(OUT_REASON)).toContain(o.reason));
      // Quem fica sem dupla é dito.
      const semDupla = t.segments.reduce((soma, g) => soma + g.unpaired, 0);
      expect(t.out.filter((o) => o.reason === OUT_REASON.UNPAIRED).reduce((soma, o) => soma + o.count, 0)).toBe(semDupla);
      // Quadras e horário.
      expect(t.segments.reduce((soma, g) => soma + g.courts, 0) + t.freeCourts).toBe(turn.courts);
      t.segments.forEach((g) => {
        expect(g.courts).toBeGreaterThanOrEqual(1);
        expect(g.slots).toBeLessThanOrEqual(cap.slots);
        expect(g.people.length).toBeGreaterThanOrEqual(4);
        expect(g.games.min).toBeGreaterThanOrEqual(1);
        expect(g.games.max).toBeGreaterThanOrEqual(g.games.min);
        if (g.format === PLAN_FORMAT.AMERICANO && !americanoFits(g.people.length)) {
          expect(g.exception).toBe(PLAN_EXCEPTION.COMPLEMENT);
        }
        if (g.pairs) expect(g.pairs * 2 + g.unpaired).toBe(g.people.length);
        if (!entrada.allowExceptions) {
          expect([PLAN_EXCEPTION.COMPLEMENT, PLAN_EXCEPTION.CONSOLATION]).not.toContain(g.exception);
        }
        if (g.gender) {
          g.people.forEach((id) => expect(entrada.people.find((p) => p.id === id).gender).toBe(g.gender));
        }
      });
    });
  });
}

describe('⭐ planejador em centenas de cenários sintéticos', () => {
  it('300 cenários: ninguém some, quadras e horário respeitados, formatos na regra', () => {
    for (let seed = 1; seed <= 300; seed += 1) conferir(cenarioSintetico(seed));
  }, 60_000);

  it('150 pessoas, três turnos, tudo liberado: responde em menos de 1 s', () => {
    const entrada = cenarioSintetico(7);
    entrada.people = Array.from({ length: 150 }, (_, i) => ({
      id: `p${i}`, gender: i % 3 ? 'female' : 'male', level: 2 + (i % 30) * 0.12, turns: [ALL_TURNS],
    }));
    entrada.turns = [
      { id: 'a', start: '08:00', end: '12:00', courts: 10 },
      { id: 'b', start: '13:00', end: '17:00', courts: 10 },
      { id: 'c', start: '17:00', end: '21:00', courts: 10 },
    ];
    entrada.allowExceptions = true;
    const inicio = performance.now();
    conferir(entrada);
    expect(performance.now() - inicio).toBeLessThan(1000);
  });
});
