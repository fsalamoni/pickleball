/**
 * ⭐ Regra do dono (2026-12-19): classificação, colocação, grupos e resultados
 * têm de ser IDÊNTICOS em todo lugar onde aparecem — a tabela da tela, o
 * telão, a página pública, a impressão, o pódio/troféus/histórico, a prévia
 * de "quem passa" e o avanço que grava a próxima fase.
 *
 * Estes testes montam a MESMA fase de vários jeitos (grupos gravados ou não,
 * participantes e jogos em ordens diferentes, alguém gravado no grupo sem
 * jogo) e exigem a mesma resposta em todas as contas, inclusive nos empates
 * absolutos — que antes dependiam da ordem em que a lista chegava.
 */
import { describe, expect, it } from 'vitest';
import { phaseStandings, phaseFinalOrder, rankedGroupsForAdvance } from './phaseStandings.js';
import { modalityPlacement } from './podium.js';
import { previewPhaseAdvance } from './phaseAdvancePreview.js';
import { normalizePhases } from './phases.js';

let seq = 0;
const jogo = (grupo, a, b, sa, sb) => {
  seq += 1;
  return {
    id: `j${String(seq).padStart(3, '0')}`, round: 1, position: seq, stage_index: 0, status: 'finished', group: grupo,
    side_a_ids: [a], side_b_ids: [b], side_a: a, side_b: b,
    games: [{ a: sa, b: sb }], winner_side: sa > sb ? 'a' : 'b',
  };
};

// Grupo A: empate ABSOLUTO entre r3 e r1 (cada um vence um jogo por 11×5 e
// perde outro por 5×11 contra o outro, e os dois batem r2 igual).
// Grupo B: tudo decidido.
const jogosA = [
  jogo('Grupo A', 'r3', 'r1', 11, 5),
  jogo('Grupo A', 'r1', 'r3', 11, 5),
  jogo('Grupo A', 'r1', 'r2', 11, 7),
  jogo('Grupo A', 'r3', 'r2', 11, 7),
];
const jogosB = [
  jogo('Grupo B', 'r4', 'r5', 11, 2),
  jogo('Grupo B', 'r4', 'r6', 11, 3),
  jogo('Grupo B', 'r6', 'r5', 11, 9),
];
const todos = [...jogosA, ...jogosB];

const modality = {
  id: 'm1',
  stages: [
    { type: 'groups', qualifiers_per_group: 1, wildcard_slots: 1 },
    { type: 'single_elimination' },
  ],
};
const ent = (id) => ({ id, members: [id] });
const gruposGravados = (ordem) => [
  { name: 'Grupo A', group_index: 0, entrants: ordem.a.map(ent) },
  { name: 'Grupo B', group_index: 1, entrants: ordem.b.map(ent) },
];

const ordemDe = (tabelas) => tabelas.map((g) => g.ranked.map((e) => `${e.id}:${e.rank}`));

describe('⭐ a mesma fase dá a mesma classificação em toda conta', () => {
  const variantes = [
    { nome: 'sem grupos gravados', jogos: todos, grupos: [] },
    { nome: 'jogos de trás para a frente', jogos: todos.slice().reverse(), grupos: [] },
    { nome: 'grupos gravados', jogos: todos, grupos: gruposGravados({ a: ['r1', 'r2', 'r3'], b: ['r4', 'r5', 'r6'] }) },
    { nome: 'grupos gravados em outra ordem', jogos: todos.slice().reverse(), grupos: gruposGravados({ a: ['r3', 'r2', 'r1'], b: ['r6', 'r5', 'r4'] }) },
    {
      nome: 'gravado no grupo sem jogo nenhum',
      jogos: todos,
      grupos: [
        { name: 'Grupo B', group_index: 1, entrants: ['r5', 'r6', 'r4'].map(ent) },
        { name: 'Grupo A', group_index: 0, entrants: ['r2', 'r9', 'r3', 'r1'].map(ent) },
      ],
    },
  ];

  const referencia = ordemDe(phaseStandings({ modality, matches: todos }).groups);

  variantes.forEach(({ nome, jogos, grupos }) => {
    it(`tabela da tela — ${nome}`, () => {
      expect(ordemDe(phaseStandings({ modality, matches: jogos, storedGroups: grupos }).groups)).toEqual(referencia);
    });
    it(`avanço e prévia — ${nome}`, () => {
      expect(ordemDe(rankedGroupsForAdvance({ modality, matches: jogos, storedGroups: grupos }))).toEqual(referencia);
    });
  });

  it('o empate absoluto é decidido pelo código da inscrição, igual em todo lugar', () => {
    expect(referencia[0]).toEqual(['r1:1', 'r3:2', 'r2:3']);
  });

  it('quem passa (prévia = avanço) não muda com a ordem dos dados', () => {
    const [atual, proxima] = normalizePhases(modality.stages);
    const passa = (v) => previewPhaseAdvance({
      rankedGroups: rankedGroupsForAdvance({ modality, matches: v.jogos, storedGroups: v.grupos }),
      prevPhase: atual,
      nextPhase: proxima,
      seed: 'fixa',
    });
    const base = passa(variantes[0]);
    expect(base.blocked).toBeFalsy();
    const ids = (p) => p.entrants.map((e) => e.id).sort();
    variantes.slice(1).forEach((v) => expect(ids(passa(v)), v.nome).toEqual(ids(base)));
  });
});

describe('⭐ fase final de grupos: a ordem final da tabela é a colocação do pódio', () => {
  const soGrupos = { id: 'm2', stages: [{ type: 'groups' }] };
  it('pódio = ordem final da tabela, venham os jogos na ordem que vierem', () => {
    const porTabela = phaseFinalOrder(phaseStandings({ modality: soGrupos, matches: todos })).map((e) => e.id);
    [todos, todos.slice().reverse()].forEach((jogos) => {
      const pos = modalityPlacement({ modality: soGrupos, matches: jogos });
      const porPodio = [...pos].sort((x, y) => x[1].position - y[1].position).map(([id]) => id);
      expect(porPodio).toEqual(porTabela);
    });
  });
});
