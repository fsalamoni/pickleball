import { describe, it, expect } from 'vitest';
import { planGroupSwap, rebuiltSwapMatch, matchHasResult } from './groupSwap.js';
import { buildGroupMatches } from './draw.js';
import { MATCH_STATUS } from './constants.js';

const grupos = [
  { name: 'Grupo A', participants: ['a1', 'a2', 'a3', 'a4'] },
  { name: 'Grupo B', participants: ['b1', 'b2', 'b3', 'b4'] },
  { name: 'Grupo C', participants: ['c1', 'c2', 'c3', 'c4'] },
];

function jogosDe(gs) {
  return buildGroupMatches(gs).map((m, i) => ({
    id: `m${i}`,
    group: m.group,
    round: m.round,
    side_a_ids: [m.side_a],
    side_b_ids: [m.side_b],
    status: MATCH_STATUS.SCHEDULED,
    games: [],
    slot: i,
    court: `Quadra ${i % 2}`,
  }));
}

const pares = (ms) => ms.map((m) => [...m.side_a_ids, ...m.side_b_ids].sort().join('-')).sort();

describe('planGroupSwap', () => {
  it('troca A e B de grupo, cada um no lugar do outro, e refaz só os jogos deles', () => {
    const jogos = jogosDe(grupos);
    jogos.find((m) => m.group === 'Grupo A' && m.side_a_ids[0] !== 'a2' && m.side_b_ids[0] !== 'a2').status = MATCH_STATUS.FINISHED;
    const plano = planGroupSwap(grupos, jogos, 'a2', 'b3');
    expect(plano.ok).toBe(true);
    expect(plano.groups.map((g) => g.participants)).toEqual([['a1', 'b3', 'a3', 'a4'], ['b1', 'b2', 'a2', 'b4']]);
    // 3 jogos de a2 + 3 de b3 refeitos; 3 + 3 seguem intactos (o placar fica).
    expect(plano.matches).toHaveLength(6);
    expect(plano.kept).toBe(6);
    expect(plano.reset).toBe(0);

    // O resultado é exatamente o todos-contra-todos da nova composição.
    const depois = jogos.filter((m) => ['Grupo A', 'Grupo B'].includes(m.group)).map((m) => {
      const r = plano.matches.find((x) => x.old.id === m.id);
      return r ? { ...m, side_a_ids: r.side_a_ids, side_b_ids: r.side_b_ids } : m;
    });
    const novos = [
      { name: 'Grupo A', participants: ['a1', 'b3', 'a3', 'a4'] },
      { name: 'Grupo B', participants: ['b1', 'b2', 'a2', 'b4'] },
    ];
    expect(pares(depois)).toEqual(pares(jogosDe(novos)));
  });

  it('conta os placares que voltam a zero e não toca no terceiro grupo', () => {
    const jogos = jogosDe(grupos);
    const deA2 = jogos.find((m) => m.side_a_ids[0] === 'a2' || m.side_b_ids[0] === 'a2');
    deA2.status = MATCH_STATUS.FINISHED;
    deA2.games = [{ a: 11, b: 5 }];
    const plano = planGroupSwap(grupos, jogos, 'a2', 'b3');
    expect(plano.reset).toBe(1);
    expect(plano.changed.every((id) => jogos.find((m) => m.id === id).group !== 'Grupo C')).toBe(true);
  });

  it('a agenda não ganha conflito: cada pessoa segue sem dois jogos no mesmo horário', () => {
    const jogos = jogosDe(grupos).map((m) => ({ ...m, slot: m.round }));
    const plano = planGroupSwap(grupos, jogos, 'a1', 'b1');
    const final = jogos.map((m) => {
      const r = plano.matches.find((x) => x.old.id === m.id);
      return r ? { ...m, side_a_ids: r.side_a_ids, side_b_ids: r.side_b_ids } : m;
    });
    const vistos = new Set();
    final.forEach((m) => [...m.side_a_ids, ...m.side_b_ids].forEach((p) => {
      const k = `${p}@${m.slot}`;
      expect(vistos.has(k)).toBe(false);
      vistos.add(k);
    }));
  });

  it('dupla por dupla: troca os membros também (jogos que guardam os atletas)', () => {
    const gs = [
      { name: 'Grupo A', entrants: [{ id: 'd1', members: ['x', 'y'] }, { id: 'd2', members: ['z', 'w'] }] },
      { name: 'Grupo B', entrants: [{ id: 'd3', members: ['p', 'q'] }, { id: 'd4', members: ['r', 's'] }] },
    ];
    const jogos = [
      { id: 'j1', group: 'Grupo A', side_a_ids: ['x', 'y'], side_b_ids: ['z', 'w'], status: MATCH_STATUS.SCHEDULED },
      { id: 'j2', group: 'Grupo B', side_a_ids: ['p', 'q'], side_b_ids: ['r', 's'], status: MATCH_STATUS.SCHEDULED },
    ];
    const plano = planGroupSwap(gs, jogos, 'd1', 'd3');
    expect(plano.ok).toBe(true);
    expect(plano.matches.find((r) => r.old.id === 'j1').side_a_ids).toEqual(['p', 'q']);
    expect(plano.matches.find((r) => r.old.id === 'j2').side_a_ids).toEqual(['x', 'y']);
    expect(plano.groups[0].entrants.map((e) => e.id)).toEqual(['d3', 'd2']);
    expect(plano.groups[0].participants).toEqual(['p', 'q', 'z', 'w']);
  });

  it('recusa o que não é troca', () => {
    expect(planGroupSwap(grupos, [], 'a1', 'a2').ok).toBe(false);
    expect(planGroupSwap(grupos, [], 'a1', 'a1').ok).toBe(false);
    expect(planGroupSwap(grupos, [], 'a1', 'zz').ok).toBe(false);
    const mistos = [
      { name: 'G1', entrants: [{ id: 'd1', members: ['x', 'y'] }] },
      { name: 'G2', entrants: [{ id: 'i1', members: ['i1'] }] },
    ];
    expect(planGroupSwap(mistos, [], 'd1', 'i1').ok).toBe(false);
  });
});

describe('rebuiltSwapMatch', () => {
  it('mantém horário, quadra e estrutura; zera placar, W.O. e vencedor', () => {
    const old = {
      id: 'm1', tournament_id: 't', modality_id: 'mod', stage_index: 0, stage_type: 'groups', group: 'Grupo A',
      round: 2, position: 3, scheduled_at: 'x', court: 'Quadra 1', court_index: 0, slot: 4,
      status: MATCH_STATUS.FINISHED, games: [{ a: 11, b: 3 }], winner_side: 'a', sets_a: 1, sets_b: 0,
      walkover: null, wo_reason: 'x', lucky_loser_out: 'q', substitutes: [{ out: 'a', in: 'b' }],
      sport: 'x',
    };
    const novo = rebuiltSwapMatch(old, ['b3'], ['a1']);
    expect(novo).toMatchObject({ id: 'm1', round: 2, slot: 4, court: 'Quadra 1', side_a: 'b3', status: MATCH_STATUS.SCHEDULED, games: [] });
    ['winner_side', 'sets_a', 'wo_reason', 'lucky_loser_out', 'substitutes'].forEach((k) => expect(novo[k]).toBeUndefined());
    expect(matchHasResult(novo)).toBe(false);
    // A cópia do esporte da modalidade segue no jogo refeito (docs/62 §5H).
    expect(novo).toMatchObject({ sport: 'x' });
  });

  it('confronto de equipes nasce de novo como confronto, sem etapas', () => {
    const novo = rebuiltSwapMatch({ id: 'm', team_confrontation: true, etapas: [{}], etapa_wins_a: 2 }, ['e1'], ['e2']);
    expect(novo).toMatchObject({ team_confrontation: true, etapas: [], etapa_wins_a: 0 });
  });
});
