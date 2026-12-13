/**
 * A tabela que a tela mostra e a colocação do pódio/troféus/histórico saem da
 * MESMA conta (`phaseStandings`). Estes testes provam os empates e as
 * estruturas em que as duas contas divergiam.
 */
import { describe, expect, it } from 'vitest';
import { phaseStandings, phaseFinalOrder, entrantsFromMatches } from './phaseStandings.js';
import { modalityPlacement } from './podium.js';
import { normalizeTeamConfig, TEAM_GENDER, TEAM_WIN_RULE } from './teamFormat.js';

let seq = 0;
const jogo = (a, b, sa, sb, extra = {}) => {
  seq += 1;
  const ladoA = Array.isArray(a) ? a : [a];
  const ladoB = Array.isArray(b) ? b : [b];
  return {
    id: `g${String(seq).padStart(3, '0')}`, round: 1, position: seq, stage_index: 0, status: 'finished',
    side_a_ids: ladoA, side_b_ids: ladoB, side_a: ladoA.join('+'), side_b: ladoB.join('+'),
    games: [{ a: sa, b: sb }], winner_side: sa > sb ? 'a' : 'b',
    ...extra,
  };
};
const ordemDaTabela = (tabelas) => tabelas.groups.flatMap((g) => g.ranked.map((e) => e.id));
const posicoes = (mapa) => Object.fromEntries([...mapa].map(([id, c]) => [id, c.position]));

describe('pontos corridos: a tabela e o pódio dizem a mesma coisa', () => {
  // A vence B, B vence C, C vence A (triplo empate em vitórias); o saldo desempata.
  const modality = { id: 'm1', stages: [{ type: 'round_robin' }] };
  const matches = [jogo('A', 'B', 11, 9), jogo('B', 'C', 11, 3), jogo('C', 'A', 11, 8)];

  it('triplo empate em vitórias: mini-tabela/saldo decidem, igual nas duas contas', () => {
    const tabelas = phaseStandings({ modality, matches });
    expect(ordemDaTabela(tabelas)).toEqual(['B', 'A', 'C']);
    expect(posicoes(modalityPlacement({ modality, matches }))).toEqual({ B: 1, A: 2, C: 3 });
  });

  it('a ordem de desempate do TORNEIO vale nas duas', () => {
    // Pontos a favor antes do saldo: A 19, B 20, C 14.
    const tournament = { tiebreak_order: ['wins', 'points_for', 'balance'] };
    const tabelas = phaseStandings({ modality, tournament, matches });
    const porTabela = ordemDaTabela(tabelas);
    const porPodio = Object.entries(posicoes(modalityPlacement({ modality, tournament, matches })))
      .sort((x, y) => x[1] - y[1]).map(([id]) => id);
    expect(porPodio).toEqual(porTabela);
  });

  it('empate absoluto: a ordem não depende da ordem em que os jogos chegaram', () => {
    const espelho = [jogo('X', 'Y', 11, 5), jogo('Y', 'X', 11, 5)];
    const ida = phaseStandings({ modality, matches: espelho });
    const volta = phaseStandings({ modality, matches: espelho.slice().reverse() });
    expect(ordemDaTabela(ida)).toEqual(ordemDaTabela(volta));
  });
});

describe('dupla formada (dois ids no lado) é UMA linha e divide a colocação', () => {
  const modality = { id: 'm1', stages: [{ type: 'americano' }, { type: 'round_robin' }] };
  const fase2 = [
    jogo(['a', 'b'], ['c', 'd'], 11, 4, { stage_index: 1 }),
    jogo(['a', 'b'], ['e', 'f'], 11, 6, { stage_index: 1 }),
    jogo(['c', 'd'], ['e', 'f'], 11, 9, { stage_index: 1 }),
  ];

  it('a tabela tem 3 linhas (as duplas), não 6', () => {
    const t = phaseStandings({ modality, stageIndex: 1, matches: fase2 });
    expect(t.groups[0].ranked.map((e) => e.members)).toEqual([['a', 'b'], ['c', 'd'], ['e', 'f']]);
  });

  it('as duas inscrições da dupla campeã são 1º — nunca 1º e 2º', () => {
    const pos = posicoes(modalityPlacement({ modality, matches: fase2 }));
    expect(pos).toMatchObject({ a: 1, b: 1, c: 2, d: 2, e: 3, f: 3 });
  });

  it('na americana (rotação) cada inscrição é uma linha', () => {
    const rot = [jogo(['a', 'b'], ['c', 'd'], 11, 4), jogo(['a', 'c'], ['b', 'd'], 11, 4)];
    expect(entrantsFromMatches(rot, 'americano').map((e) => e.id)).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('última fase com vários grupos', () => {
  const modality = { id: 'm1', stages: [{ type: 'groups' }] };
  const matches = [
    // Grupo A: A1 vence tudo (2 jogos).
    jogo('A1', 'A2', 11, 2, { group: 'Grupo A' }), jogo('A1', 'A3', 11, 2, { group: 'Grupo A' }), jogo('A2', 'A3', 11, 9, { group: 'Grupo A' }),
    // Grupo B: B1 vence tudo, com saldo menor.
    jogo('B1', 'B2', 11, 9, { group: 'Grupo B' }), jogo('B1', 'B3', 11, 9, { group: 'Grupo B' }), jogo('B2', 'B3', 11, 9, { group: 'Grupo B' }),
  ];

  it('a tabela é uma por grupo', () => {
    expect(phaseStandings({ modality, matches }).groups.map((g) => g.name)).toEqual(['Grupo A', 'Grupo B']);
  });

  it('a colocação vem por colocação no grupo e, dentro dela, pelo aproveitamento — o 2º de um grupo nunca passa o 1º de outro', () => {
    const pos = posicoes(modalityPlacement({ modality, matches }));
    // 1ºs: A1 (saldo +18) antes de B1 (+4). 2ºs: B2 (saldo 0) antes de A2 (−7).
    // 3ºs: B3 (−4) antes de A3 (−11). Nenhum 2º passa um 1º.
    expect(pos).toMatchObject({ A1: 1, B1: 2, B2: 3, A2: 4, B3: 5, A3: 6 });
    const ordem = phaseFinalOrder(phaseStandings({ modality, matches })).map((e) => e.id);
    expect(ordem).toEqual(['A1', 'B1', 'B2', 'A2', 'B3', 'A3']);
  });
});

describe('equipes: o pódio usa os critérios de equipes, como a tabela', () => {
  const team_config = normalizeTeamConfig({
    team_size: 2, gender: TEAM_GENDER.MALE, win_rule: TEAM_WIN_RULE.BEST_OF, win_target: 2,
    etapas: [{ type: 'mens_doubles' }, { type: 'mens_doubles' }, { type: 'singles' }],
  }).value;
  const modality = { id: 'm1', team_config, stages: [{ type: 'round_robin' }] };
  const confronto = (a, b, etapas) => ({ ...jogo(a, b, 0, 0), games: [], team_confrontation: true, winner_side: 'a', etapas });
  // B vence C por 2-1 (saldo de etapas +1); A vence C por 2-0 (+2). O jogo de B
  // vem primeiro: só os critérios de EQUIPES põem A à frente.
  const matches = [
    confronto('B', 'C', [{ score_a: 11, score_b: 9 }, { score_a: 8, score_b: 11 }, { score_a: 11, score_b: 9 }]),
    confronto('A', 'C', [{ score_a: 11, score_b: 0 }, { score_a: 11, score_b: 0 }]),
  ];

  it('tabela e pódio: A (saldo de etapas +2), B (+1), C', () => {
    expect(ordemDaTabela(phaseStandings({ modality, matches }))).toEqual(['A', 'B', 'C']);
    expect(posicoes(modalityPlacement({ modality, matches }))).toMatchObject({ A: 1, B: 2, C: 3 });
  });
});

describe('mata-mata', () => {
  const ko = (id, round, a, b, w, extra = {}) => ({ ...jogo(a, b, w === 'a' ? 11 : 4, w === 'a' ? 4 : 11, extra), id, round });
  const modality = { id: 'm1', stages: [{ type: 'groups' }, { type: 'knockout' }] };

  it('quem ganhou mais jogos nos grupos e perdeu a final é 2º — o campeão é quem venceu a final', () => {
    const matches = [
      jogo('A', 'B', 11, 2, { group: 'G' }), jogo('A', 'C', 11, 2, { group: 'G' }), jogo('A', 'D', 11, 2, { group: 'G' }),
      ko('s1', 1, 'A', 'C', 'a', { stage_index: 1 }), ko('s2', 1, 'B', 'D', 'a', { stage_index: 1, position: 2 }),
      ko('f', 2, 'A', 'B', 'b', { stage_index: 1 }),
    ];
    expect(posicoes(modalityPlacement({ modality, matches }))).toMatchObject({ B: 1, A: 2, C: 3, D: 3 });
  });

  it('final sem resultado: ninguém tem colocação (uma semifinal decidida não é final)', () => {
    const matches = [
      ko('s1', 1, 'A', 'C', 'a', { stage_index: 1 }),
      { ...ko('s2', 1, 'B', 'D', 'a', { stage_index: 1, position: 2 }), status: 'scheduled', winner_side: null, score_a: null, score_b: null },
    ];
    const pos = posicoes(modalityPlacement({ modality, matches }));
    expect(Object.values(pos).every((p) => p == null)).toBe(true);
  });
});

describe('dupla eliminação: colocação pela grande final, não por vitórias', () => {
  const modality = { id: 'm1', stages: [{ type: 'double_knockout' }] };
  const de = (id, bracket, round, a, b, w, position = 1) => ({
    ...jogo(a, b, w === 'a' ? 11 : 4, w === 'a' ? 4 : 11, { stage_type: 'double_knockout' }), id, bracket, round, position,
  });
  // 4 participantes: WB r1 (A×B, C×D), WB final, LB r1, LB r2 (final da LB), GF.
  const base = [
    de('w11', 'wb', 1, 'A', 'B', 'a'), de('w12', 'wb', 1, 'C', 'D', 'a', 2),
    de('w21', 'wb', 2, 'A', 'C', 'a'),
    de('l11', 'lb', 1, 'B', 'D', 'a'),
    de('l21', 'lb', 2, 'B', 'C', 'b'),
  ];

  it('sem reset: 1º quem vence a GF, 2º quem perde, 3º quem perde a final da LB, 4º a rodada anterior', () => {
    const matches = [...base, de('gf1', 'gf', 1, 'A', 'C', 'a')];
    expect(posicoes(modalityPlacement({ modality, matches }))).toMatchObject({ A: 1, C: 2, B: 3, D: 4 });
  });

  it('com reset: o lado da LB vence a GF-1, vale o jogo de desempate', () => {
    const matches = [...base, de('gf1', 'gf', 1, 'A', 'C', 'b'), de('gf2', 'gf', 2, 'A', 'C', 'b')];
    // A venceu mais jogos (3) que C, mas C venceu o desempate da grande final.
    expect(posicoes(modalityPlacement({ modality, matches }))).toMatchObject({ C: 1, A: 2, B: 3, D: 4 });
  });

  it('GF-1 vencida pelo lado da LB e desempate ainda por jogar: ninguém é campeão', () => {
    const matches = [...base, de('gf1', 'gf', 1, 'A', 'C', 'b')];
    expect(modalityPlacement({ modality, matches }).get('C').position).toBeNull();
  });
});

describe('⭐ grupo em andamento: confronto direto só com todos os empatados já se enfrentando (2026-12-13)', () => {
  // P1, P2, P3 e P4 com 2 vitórias. Entre eles só P1×P2 e P2×P4 aconteceram.
  // Antes: P3 (sem jogo contra os empatados) contava 0 vitórias na mini-tabela e
  // caía para trás de P2 (saldo −5) com saldo +15 — "saldo melhor em posição mais baixa".
  const modality = { id: 'm-andamento', stages: [{ type: 'round_robin' }] };
  const matches = [
    jogo('P1', 'P2', 11, 0), jogo('P2', 'P4', 11, 9), jogo('P2', 'P5', 11, 7),
    jogo('P3', 'P5', 11, 3), jogo('P3', 'P6', 11, 4),
    jogo('P4', 'P5', 11, 4), jogo('P4', 'P6', 11, 9),
    jogo('P1', 'P6', 11, 2),
  ];
  it('com o recorte incompleto, o saldo decide e a tabela diz por quê', () => {
    const linhas = phaseStandings({ modality, matches }).groups[0].ranked;
    expect(linhas.map((e) => e.id).slice(0, 4)).toEqual(['P1', 'P3', 'P4', 'P2']);
    expect(linhas.find((e) => e.id === 'P3').tiebreak_next).toBe('balance');
  });
});
