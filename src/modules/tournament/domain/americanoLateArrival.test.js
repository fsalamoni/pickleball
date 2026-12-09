/**
 * Chegada atrasada no Americano (docs/61 §7.2) e adversários de nível mais
 * próximo no jogo de complemento.
 */
import { describe, it, expect } from 'vitest';
import { planLateArrival, planSubstitutes, reserveIds, describePhaseExceptions } from './phaseExceptions.js';
import {
  COMPLEMENT_OPPONENTS,
  EXCEPTION_KIND,
  exceptionsForType,
  lateArrivalOf,
  normalizeExceptions,
  pickComplementOpponents,
} from './americanoExceptions.js';
import { effectiveTiebreakOrder, perGameOrder } from './tournamentTiebreak.js';
import { normalizePhase } from './phases.js';
import { rankEntrantsInGroup } from './phaseProgression.js';
import { DEFAULT_SCORING_CONFIG } from './scoring.js';

const jogo = (id, round, a, b, placar = null, extra = {}) => ({
  id,
  round,
  side_a_ids: a,
  side_b_ids: b,
  status: placar ? 'finished' : 'scheduled',
  games: placar ? [{ a: placar[0], b: placar[1] }] : [],
  ...extra,
});

// Americano de 5: cada rodada um jogo e uma folga. E chega na rodada 3.
const JOGOS = [
  jogo('r1', 1, ['A', 'B'], ['C', 'D']),
  jogo('r2', 2, ['A', 'C'], ['B', 'E']),
  jogo('r3', 3, ['A', 'D'], ['C', 'E']),
  jogo('r4', 4, ['A', 'E'], ['B', 'D']),
  jogo('r5', 5, ['B', 'C'], ['D', 'E']),
];

describe('chegada atrasada — o que é gravado', () => {
  it('normaliza: rodada a partir de 2, um registro por atleta', () => {
    const [e] = normalizeExceptions([{
      kind: EXCEPTION_KIND.LATE_ARRIVAL,
      entrants: [{ id: 'E', from_round: 3 }, { id: 'E', from_round: 4 }, { id: 'X', from_round: 1 }, { id: '', from_round: 5 }],
    }]);
    expect(e.entrants).toEqual([{ id: 'E', from_round: 3 }]);
    expect(normalizeExceptions([{ kind: EXCEPTION_KIND.LATE_ARRIVAL, entrants: [] }])).toEqual([]);
  });

  it('só vale no Americano', () => {
    const raw = [{ kind: EXCEPTION_KIND.LATE_ARRIVAL, entrants: [{ id: 'E', from_round: 3 }] }];
    expect(exceptionsForType('americano', raw)).toHaveLength(1);
    expect(exceptionsForType('americano_etapas', raw)).toHaveLength(1);
    expect(exceptionsForType('round_robin', raw)).toHaveLength(0);
  });
});

describe('chegada atrasada — substitutos', () => {
  it('substitui só antes da chegada, marcando como atraso', () => {
    const { trocas, updates } = planLateArrival(JOGOS, [{ id: 'E', from_round: 3 }]);
    expect(trocas.map((s) => s.matchId)).toEqual(['r2']);
    // Rodada 2: A, C, B jogam; quem folga é D.
    expect(trocas[0]).toMatchObject({ out: 'E', in: 'D' });
    expect(updates).toEqual([{
      matchId: 'r2', side_a_ids: ['A', 'C'], side_b_ids: ['B', 'D'], substitutes: [{ out: 'E', in: 'D', late: true }],
    }]);
  });

  it('mudar a rodada ou tirar a pessoa devolve os jogos ainda não jogados', () => {
    const gravado = JOGOS.map((m) => (m.id === 'r2'
      ? { ...m, side_b_ids: ['B', 'D'], substitutes: [{ out: 'E', in: 'D', late: true }] }
      : m));
    expect(planLateArrival(gravado, []).updates).toEqual([{
      matchId: 'r2', side_a_ids: ['A', 'C'], side_b_ids: ['B', 'E'], substitutes: [],
    }]);
    // Já combinado igual: nada a regravar.
    expect(planLateArrival(gravado, [{ id: 'E', from_round: 3 }]).updates).toEqual([]);
    // Chega na rodada 4: o jogo da rodada 3 também ganha substituto.
    const mais = planLateArrival(gravado, [{ id: 'E', from_round: 4 }]);
    expect(mais.trocas.map((s) => s.matchId)).toEqual(['r2', 'r3']);
  });

  it('jogo já disputado com substituto de atraso não volta', () => {
    const gravado = JOGOS.map((m) => (m.id === 'r2'
      ? { ...m, side_b_ids: ['B', 'D'], substitutes: [{ out: 'E', in: 'D', late: true }], status: 'finished', games: [{ a: 11, b: 4 }] }
      : m));
    expect(planLateArrival(gravado, []).updates).toEqual([]);
  });

  it('num grupo de 4 o substituto vem de outro grupo ou da reserva', () => {
    const grupos = [
      jogo('a1', 1, ['A', 'B'], ['C', 'D'], null, { group: 'A' }),
      jogo('b1', 1, ['E', 'F'], ['G', 'H'], null, { group: 'B' }),
    ];
    const semReserva = planSubstitutes(grupos, ['A']);
    expect(semReserva[0].in).toBe('E');
    const comReserva = planSubstitutes(grupos, ['A'], {}, { reserves: ['R'] });
    // A reserva não joga na rodada: vem antes de quem está em quadra.
    expect(comReserva[0].in).toBe('R');
    expect(comReserva[0].options).toContain('E');
  });

  it('reserva = inscrição ativa fora de todos os jogos', () => {
    const regs = [{ id: 'A', status: 'confirmed' }, { id: 'R', status: 'confirmed' }, { id: 'Z', status: 'cancelled' }];
    expect(reserveIds(JOGOS, regs)).toEqual(['R']);
  });
});

describe('chegada atrasada — classificação por média por jogo', () => {
  const fase = normalizePhase({
    type: 'americano',
    exceptions: [{ kind: EXCEPTION_KIND.LATE_ARRIVAL, entrants: [{ id: 'E', from_round: 3 }] }],
  });

  it('a ordem do organizador vira por jogo', () => {
    expect(perGameOrder(['wins', 'head_to_head', 'balance', 'points_for'])).toEqual(['win_rate', 'head_to_head', 'balance_rate', 'points_for']);
    expect(effectiveTiebreakOrder({ tiebreak_order: ['wins', 'balance'] }, fase)).toEqual(['win_rate', 'balance_rate']);
    expect(effectiveTiebreakOrder({ tiebreak_order: ['wins', 'balance'] }, normalizePhase({ type: 'americano' }))).toEqual(['wins', 'balance']);
    expect(lateArrivalOf(fase)).toBeTruthy();
  });

  it('quem jogou menos e venceu tudo fica à frente de quem venceu mais em número', () => {
    // E jogou 2 e venceu 2; A jogou 4 e venceu 3.
    const jogos = [
      jogo('j1', 1, ['A', 'B'], ['C', 'D'], [11, 5]),
      jogo('j2', 2, ['A', 'C'], ['B', 'D'], [11, 5]),
      jogo('j3', 3, ['A', 'E'], ['B', 'D'], [11, 5]),
      jogo('j4', 4, ['A', 'B'], ['C', 'E'], [5, 11]),
    ];
    const entrants = ['A', 'B', 'C', 'D', 'E'].map((id) => ({ id, members: [id] }));
    const absoluto = rankEntrantsInGroup(entrants, jogos, DEFAULT_SCORING_CONFIG, {});
    expect(absoluto[0].id).toBe('A');
    const porJogo = rankEntrantsInGroup(entrants, jogos, DEFAULT_SCORING_CONFIG, {
      tiebreakOrder: effectiveTiebreakOrder(null, fase),
    });
    expect(porJogo[0].id).toBe('E');
  });

  it('o aviso da fase explica a exceção', () => {
    const avisos = describePhaseExceptions(fase, { nameOf: (id) => `Atleta ${id}` });
    const atraso = avisos.find((a) => a.kind === EXCEPTION_KIND.LATE_ARRIVAL);
    expect(atraso.lines[0]).toContain('Atleta E');
    expect(atraso.lines.join(' ')).toContain('média por jogo');
  });
});

describe('complemento — os dois de nível mais próximo', () => {
  const ranked = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
  const levels = { A: 6, B: 5, C: 4, D: 3.5, E: 3, F: 2, F2: 1 };

  it('pega os dois mais próximos da média da dupla', () => {
    const r = pickComplementOpponents({ ranked, pair: ['F', 'G'], rule: COMPLEMENT_OPPONENTS.LEVEL, levels });
    // Dupla: só F tem nível (2). Mais próximos: E (3) e D (3,5).
    expect(r.borrowed).toEqual(['E', 'D']);
  });

  it('nível desconhecido vai para o fim; sem nível na dupla, valem os dois últimos', () => {
    const r = pickComplementOpponents({ ranked, pair: ['A', 'B'], rule: COMPLEMENT_OPPONENTS.LEVEL, levels: { A: 4, B: 4, C: 4 } });
    // Só C tem nível; o outro sai do fim da tabela (G).
    expect(r.borrowed).toEqual(['C', 'G']);
    const s = pickComplementOpponents({ ranked, pair: ['A', 'B'], rule: COMPLEMENT_OPPONENTS.LEVEL, levels: {} });
    expect(s.borrowed).toEqual(['F', 'G']);
  });
});
