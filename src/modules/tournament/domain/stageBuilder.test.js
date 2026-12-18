import { describe, expect, it } from 'vitest';
import {
  KNOCKOUT_ROUND,
  SOURCE_KIND,
  arrangeSeeds,
  buildEliminationRounds,
  buildStageDiagram,
  describeSource,
  eliminationFromFeeder,
  finalSlotOf,
  gameNumbers,
  linkFromPrevious,
  orderSeedEntrants,
  pickedIds,
  planStageGames,
  qualifierTiers,
  resolveRound,
  resolveSource,
  stageBuiltComplete,
  stageDiagramFromMatches,
  stagePlacements,
  validateStageLinks,
} from './stageBuilder.js';
import { isStageBuilt, normalizeSource } from './stageBuilderConfig.js';
import { normalizePhase, normalizePhases, validatePhases } from './phases.js';
import { bracketSeedOrder, nextPowerOfTwo } from './drawPrimitives.js';

const grupos = (n, extra = {}) => normalizePhase({
  type: 'groups', division_mode: 'group_count', group_count: n, qualifiers_per_group: 2, ...extra,
}, { isFirst: true });

const montar = (feeder, opts = {}) => {
  const { stages, issue } = eliminationFromFeeder({ feeder, feederIndex: 0, startIndex: 1, ...opts });
  expect(issue).toBeNull();
  return [feeder, ...stages.map((s) => normalizePhase(s))];
};

const txt = (stages, src) => describeSource(src, { stages, numbers: gameNumbers(stages) });
const jogosTexto = (stages, si) => stages[si].slots.map((s) => `${txt(stages, s.a)} × ${txt(stages, s.b)}`);

describe('montar a eliminatória a partir dos grupos', () => {
  it('4 grupos, 2 por grupo: quartas cruzadas, semi, final e 3º', () => {
    const st = montar(grupos(4), { thirdPlace: true });
    expect(st.map((s) => s.name)).toEqual(['', 'Quartas de final', 'Semifinal', 'Final e 3º lugar']);
    expect(jogosTexto(st, 1)).toEqual([
      '1º do Grupo A × 2º do Grupo B',
      '1º do Grupo D × 2º do Grupo C',
      '1º do Grupo B × 2º do Grupo A',
      '1º do Grupo C × 2º do Grupo D',
    ]);
    expect(jogosTexto(st, 2)).toEqual(['Vencedor do J1 × Vencedor do J2', 'Vencedor do J3 × Vencedor do J4']);
    expect(jogosTexto(st, 3)).toEqual(['Vencedor do J5 × Vencedor do J6', 'Perdedor do J5 × Perdedor do J6']);
    expect(st[3].slots[0].final).toBe(true);
    expect(st[3].slots[1].third_place).toBe(true);
    expect(validateStageLinks(st)).toEqual({ valid: true, errors: [], warnings: [] });
  });

  it('9 inscritos em 3 grupos de 3: os 1ºs do A e do B entram direto na semifinal', () => {
    const st = montar(grupos(3), { thirdPlace: true });
    expect(st.map((s) => s.name)).toEqual(['', 'Quartas de final', 'Semifinal', 'Final e 3º lugar']);
    expect(st[1].slots).toHaveLength(2);
    expect(jogosTexto(st, 2)).toEqual(['1º do Grupo A × Vencedor do J1', '1º do Grupo B × Vencedor do J2']);
    // Ninguém do mesmo grupo se cruza nas quartas, e os dois do A só na final.
    const quartas = jogosTexto(st, 1).join(' | ');
    ['A', 'B', 'C'].forEach((g) => expect(quartas).not.toMatch(new RegExp(`Grupo ${g} × \\dº do Grupo ${g}`)));
    expect(validateStageLinks(st).valid).toBe(true);
  });

  it('com repescagem: 3 grupos × 2 + os 2 melhores 3ºs fecham uma chave de 8', () => {
    const st = montar(grupos(3, { wildcard_slots: 2 }));
    expect(st[1].slots).toHaveLength(4);
    const textos = jogosTexto(st, 1).join(' | ');
    expect(textos).toContain('Melhor 3º colocado');
    expect(textos).toContain('2º melhor 3º colocado');
    expect(validateStageLinks(st).valid).toBe(true);
  });

  it('grupo único (pontos corridos) vira "1º colocado"', () => {
    const feeder = normalizePhase({ type: 'round_robin', qualifiers_per_group: 4 }, { isFirst: true });
    const st = montar(feeder);
    expect(jogosTexto(st, 1)).toEqual(['1º colocado × 4º colocado', '2º colocado × 3º colocado']);
  });

  it('divisão por "até N por grupo": as ligações ficam para o sorteio', () => {
    const feeder = normalizePhase({ type: 'groups', division_mode: 'max_per_group', max_per_group: 4 }, { isFirst: true });
    const r = eliminationFromFeeder({ feeder, feederIndex: 0, startIndex: 1 });
    expect(r.stages).toEqual([]);
    expect(r.issue).toMatch(/sorteio/);
    expect(eliminationFromFeeder({ feeder, feederIndex: 0, startIndex: 1, groupCount: 5 }).stages.length).toBeGreaterThan(0);
  });

  it('do 2 ao 8 grupos, colegas de grupo nunca se cruzam na 1ª rodada', () => {
    for (let g = 2; g <= 8; g += 1) {
      const seeded = arrangeSeeds(qualifierTiers({ qualifiers_per_group: 2 }, 0, g));
      const order = bracketSeedOrder(nextPowerOfTwo(seeded.length));
      for (let i = 0; i < order.length; i += 2) {
        const a = seeded[order[i] - 1];
        const b = seeded[order[i + 1] - 1];
        if (a && b) expect(a.group).not.toBe(b.group);
      }
    }
  });
});

describe('mata-mata como 1ª etapa (cabeças)', () => {
  it.each([2, 3, 5, 6, 7, 8, 9, 12, 16, 17, 24, 32])('%i inscritos: n−1 jogos, byes para os melhores', (n) => {
    const seeded = Array.from({ length: n }, (_, i) => ({ kind: SOURCE_KIND.SEED, seed: i + 1 }));
    const rodadas = buildEliminationRounds(seeded, { startIndex: 0 }).map((s) => normalizePhase(s));
    expect(rodadas).toHaveLength(Math.ceil(Math.log2(n)));
    expect(rodadas.reduce((s, r) => s + r.slots.length, 0)).toBe(n - 1);
    expect(validateStageLinks(rodadas)).toEqual({ valid: true, errors: [], warnings: [] });
    // Quem não joga a 1ª rodada são os cabeças de cima.
    const naPrimeira = new Set(rodadas[0].slots.flatMap((s) => [s.a.seed, s.b.seed]));
    const diretos = seeded.map((s) => s.seed).filter((x) => !naPrimeira.has(x));
    expect(diretos).toEqual(Array.from({ length: diretos.length }, (_, i) => i + 1));
    expect(finalSlotOf(rodadas)).toEqual({ stage: rodadas.length - 1, game: 1 });
  });

  it('3º lugar só quando há semifinal de dois jogos', () => {
    const tres = buildEliminationRounds([1, 2, 3].map((seed) => ({ kind: 'seed', seed })), { startIndex: 0, thirdPlace: true });
    expect(tres[tres.length - 1].slots).toHaveLength(1);
    const quatro = buildEliminationRounds([1, 2, 3, 4].map((seed) => ({ kind: 'seed', seed })), { startIndex: 0, thirdPlace: true });
    expect(quatro[1].slots[1]).toEqual({
      a: { kind: 'loser', stage: 0, game: 1 }, b: { kind: 'loser', stage: 0, game: 2 }, third_place: true,
    });
  });
});

describe('ligar automaticamente', () => {
  it('vencedores dois a dois; a final ganha o 3º', () => {
    const prev = { type: KNOCKOUT_ROUND, slots: [{}, {}] };
    expect(linkFromPrevious(prev, 3, { thirdPlace: true })).toEqual([
      { a: { kind: 'winner', stage: 3, game: 1 }, b: { kind: 'winner', stage: 3, game: 2 }, final: true },
      { a: { kind: 'loser', stage: 3, game: 1 }, b: { kind: 'loser', stage: 3, game: 2 }, third_place: true },
    ]);
    expect(linkFromPrevious({ slots: [{}, {}, {}, {}] }, 1)).toHaveLength(2);
  });
});

describe('conferência', () => {
  const base = () => montar(grupos(4), { thirdPlace: true });

  it('a mesma origem em dois jogos', () => {
    const st = base();
    st[1].slots[1].a = { ...st[1].slots[0].a };
    const r = validateStageLinks(st);
    expect(r.valid).toBe(false);
    expect(r.errors.join()).toMatch(/1º do Grupo A" está em dois jogos \(J1 e J2\)/);
    expect(r.warnings.length).toBe(0);
  });

  it('lado sem origem, jogo do futuro e grupo que não existe', () => {
    const st = base();
    st[1].slots[0].a = null;
    st[2].slots[0].a = { kind: 'winner', stage: 3, game: 1 };
    st[1].slots[1].b = { kind: 'group', stage: 0, group: 6, pos: 2 };
    const erros = validateStageLinks(st).errors.join(' | ');
    expect(erros).toMatch(/J1: falta dizer de onde vem o lado A/);
    expect(erros).toMatch(/J5: "Vencedor do J7" aponta para um jogo que não existe ou que vem depois/);
    expect(erros).toMatch(/"2º do Grupo G" não existe — a etapa tem 4 grupo\(s\)/);
  });

  it('vencedor que não segue para lugar nenhum é aviso; sem final é erro', () => {
    const st = base();
    st[2].slots[1].b = { kind: 'group', stage: 0, group: 3, pos: 3 };
    expect(validateStageLinks(st).warnings).toEqual(['O vencedor do J4 não segue para nenhum jogo.']);
    st[3].slots = [st[3].slots[1]];
    expect(validateStageLinks(st).errors).toContain('Falta dizer qual jogo é a final.');
  });

  it('grupos depois do mata-mata ainda não', () => {
    const st = [...base(), normalizePhase({ type: 'groups' })];
    expect(validateStageLinks(st).errors.join()).toMatch(/depois do mata-mata/);
  });
});

/* Inscritos de mentira: "A1" = 1º do Grupo A. */
const ent = (id, wins = 0, played = 2) => ({ id, members: [id], stats: { wins, played, points_for: wins * 11, points_against: 0 } });
const jogo = (stage, position, a, b, venc = 'a') => ({
  stage_index: stage, position, side_a_ids: [a], side_b_ids: [b], winner_side: venc, status: 'finished',
});

describe('resolver as origens', () => {
  const st = montar(grupos(3, { wildcard_slots: 1 }));
  const standings = {
    0: [
      { index: 0, ranked: [ent('A1', 2), ent('A2', 1), ent('A3', 1, 2)] },
      { index: 1, ranked: [ent('B1', 2), ent('B2', 1), ent('B3', 0, 2)] },
      { index: 2, ranked: [ent('C1', 2), ent('C2', 1), ent('C3', 1, 3)] },
    ],
  };

  it('grupo e melhor colocado (quem foi citado um a um não concorre)', () => {
    expect(resolveSource({ kind: 'group', stage: 0, group: 1, pos: 2 }, { stages: st, standings }).ids).toEqual(['B2']);
    // Melhor 3º: A3 (1 de 2) vence C3 (1 de 3) por aproveitamento.
    expect(resolveSource({ kind: 'best', stage: 0, pos: 3, rank: 1 }, { stages: st, standings }).ids).toEqual(['A3']);
    const citando = [...st];
    citando[1] = { ...st[1], slots: [{ a: { kind: 'group', stage: 0, group: 0, pos: 3 }, b: null }] };
    expect(resolveSource({ kind: 'best', stage: 0, pos: 3, rank: 1 }, { stages: citando, standings }).ids).toEqual(['C3']);
  });

  it('pendente enquanto a classificação não fecha ou o jogo não termina', () => {
    expect(resolveSource({ kind: 'group', stage: 0, group: 0, pos: 1 }, { stages: st }).pending).toBe(true);
    const m = { ...jogo(1, 1, 'A1', 'B2'), status: 'scheduled', winner_side: null };
    expect(resolveSource({ kind: 'winner', stage: 1, game: 1 }, { stages: st, matchesByStage: { 1: [m] } }).pending).toBe(true);
    expect(resolveSource({ kind: 'pick', id: null }, {}).pending).toBe(true);
  });

  it('vencedor e perdedor de jogo, cabeça e escolhido', () => {
    const mbs = { 1: [jogo(1, 1, 'A1', 'B2', 'b')] };
    expect(resolveSource({ kind: 'winner', stage: 1, game: 1 }, { matchesByStage: mbs }).ids).toEqual(['B2']);
    expect(resolveSource({ kind: 'loser', stage: 1, game: 1 }, { matchesByStage: mbs }).ids).toEqual(['A1']);
    expect(resolveSource({ kind: 'seed', seed: 2 }, { seeds: [ent('x'), ent('y')] }).ids).toEqual(['y']);
    expect(resolveSource({ kind: 'pick', id: 'r9' }, { picks: { r9: ent('r9') } }).ids).toEqual(['r9']);
  });

  it('a rodada inteira', () => {
    const r = resolveRound(st, 1, { standings });
    expect(r.every((j) => !j.a.pending && !j.b.pending)).toBe(true);
    // 7 classificados numa chave de 8: o 1º do A (melhor cabeça) espera na semifinal.
    expect(r.flatMap((j) => [...j.a.ids, ...j.b.ids]).sort()).toEqual(['A2', 'A3', 'B1', 'B2', 'C1', 'C2']);
  });
});

describe('colocação e desenho (9 inscritos)', () => {
  const st = montar(grupos(3), { thirdPlace: true });
  // Quartas: J1 2ºB × 2ºC, J2 1ºC × 2ºA. Semi: J3 1ºA × V J1, J4 1ºB × V J2. Final J5, 3º J6.
  const mbs = {
    1: [jogo(1, 1, 'B2', 'C2'), jogo(1, 2, 'C1', 'A2')],
    2: [jogo(2, 1, 'A1', 'B2'), jogo(2, 2, 'B1', 'C1', 'b')],
    3: [jogo(3, 1, 'A1', 'C1'), jogo(3, 2, 'B2', 'B1', 'b')],
  };

  it('pódio pela final marcada, 3º pelo jogo de 3º, quartas em 5º', () => {
    expect(stagePlacements(st, mbs, { allRounds: true })).toEqual([
      { ids: ['A1'], place: 1 }, { ids: ['C1'], place: 2 },
      { ids: ['B1'], place: 3 }, { ids: ['B2'], place: 4 },
      { ids: ['C2'], place: 5 }, { ids: ['A2'], place: 5 },
    ]);
    expect(stagePlacements(st, { ...mbs, 3: [mbs[3][1]] })).toEqual([]);
  });

  it('sem jogo de 3º, os semifinalistas dividem o 3º', () => {
    const sem = montar(grupos(3));
    const r = stagePlacements(sem, { ...mbs, 3: [mbs[3][0]] });
    expect(r.filter((x) => x.place === 3).map((x) => x.ids[0])).toEqual(['B2', 'B1']);
  });

  it('o desenho: coluna por rodada, quem entra direto sem linha, o 3º à parte', () => {
    const d = buildStageDiagram(st, { matchesByStage: { 1: mbs[1] } });
    const cols = d.sections[0].columns;
    expect(cols.map((c) => c.label)).toEqual(['Quartas de final', 'Semifinal', 'Final e 3º lugar']);
    expect(cols[1].cells.map((c) => c.refs)).toEqual([
      [{ tipo: 'origem', texto: '1º do Grupo A' }, { tipo: 'vencedor', jogo: 1 }],
      [{ tipo: 'origem', texto: '1º do Grupo B' }, { tipo: 'vencedor', jogo: 2 }],
    ]);
    expect(cols[1].cells.map((c) => c.feeders)).toEqual([[0], [1]]);
    expect(cols[2].cells[0].feeders).toEqual([0, 1]);
    expect(cols[1].cells[0].placeholder).toBe(true);
    expect(cols[0].cells[0].status).toBe('finished');
    expect(d.thirdPlace.refs).toEqual([{ tipo: 'perdedor', jogo: 3 }, { tipo: 'perdedor', jogo: 4 }]);
    expect(d.champion).toEqual({ ids: null, ref: { tipo: 'vencedor', jogo: 5 } });
    expect(buildStageDiagram([grupos(2)])).toBeNull();
  });

  it('o desenho a partir dos jogos gravados: agrupa por etapa e conta os grupos', () => {
    const jogos = [
      { id: 'g1', stage_index: 0, group: 'A' }, { id: 'g2', stage_index: 0, group: 'B' },
      { id: 'g3', stage_index: 0, group: 'C' }, ...mbs[1].map((m) => ({ ...m, stage_index: 1 })),
    ];
    const d = stageDiagramFromMatches(st, jogos);
    expect(d).toEqual(buildStageDiagram(st, {
      matchesByStage: { 0: jogos.slice(0, 3), 1: jogos.slice(3) },
      groupCounts: { 0: 3 },
    }));
    expect(d.sections[0].columns[0].cells[0].status).toBe('finished');
    expect(stageDiagramFromMatches([grupos(2)], jogos)).toBeNull();
  });

  it('as células seguem as linhas (sem cruzar)', () => {
    const quatro = montar(grupos(4), { thirdPlace: true });
    // Semi J5 = V J1 × V J2 e J6 = V J3 × V J4 — mas se a pessoa ligar J5 a J1 e J3…
    quatro[2].slots = [
      { a: { kind: 'winner', stage: 1, game: 1 }, b: { kind: 'winner', stage: 1, game: 3 } },
      { a: { kind: 'winner', stage: 1, game: 2 }, b: { kind: 'winner', stage: 1, game: 4 } },
    ];
    const cols = buildStageDiagram(quatro).sections[0].columns;
    expect(cols[0].cells.map((c) => c.number)).toEqual([1, 3, 2, 4]);
    expect(cols[1].cells.map((c) => c.feeders)).toEqual([[0, 1], [2, 3]]);
  });
});

describe('o modelo gravado', () => {
  it('etapa antiga não ganha campo novo', () => {
    const antes = normalizePhase({ type: 'knockout' });
    expect(antes).not.toHaveProperty('slots');
    expect(antes).not.toHaveProperty('phase_no');
    expect(isStageBuilt([antes])).toBe(false);
  });

  it('rodada de mata-mata guarda jogos, origens e a fase', () => {
    const r = normalizePhase({
      type: KNOCKOUT_ROUND, name: 'Semifinal', phase_no: 2, phase_name: ' Eliminatória ',
      slots: [{ a: { kind: 'group', stage: 0, group: 0, pos: 1, lixo: 1 }, b: { kind: 'nada' }, final: 1 }],
    });
    expect(r).toMatchObject({
      type: KNOCKOUT_ROUND, name: 'Semifinal', phase_no: 2, phase_name: 'Eliminatória', auto_links: true,
      slots: [{ a: { kind: 'group', stage: 0, group: 0, pos: 1 }, b: null, final: true }],
    });
    expect(isStageBuilt([r])).toBe(true);
    expect(normalizePhase({ type: KNOCKOUT_ROUND, auto_links: false }).auto_links).toBe(false);
  });

  it('até 12 etapas e a rodada vale em toda inscrição', () => {
    const doze = Array.from({ length: 14 }, () => ({ type: 'groups' }));
    expect(normalizePhases(doze)).toHaveLength(12);
    const st = montar(grupos(4));
    expect(validatePhases(st, 'doubles').errors).toEqual([]);
  });

  it('origens: só o que é válido', () => {
    expect(normalizeSource({ kind: 'winner', stage: 1, game: 0 })).toBeNull();
    expect(normalizeSource({ kind: 'best', stage: 0, pos: 3 })).toBeNull();
    expect(normalizeSource({ kind: 'seed', seed: '2' })).toEqual({ kind: 'seed', seed: 2 });
    expect(normalizeSource({ kind: 'pick' })).toEqual({ kind: 'pick', id: null });
  });

  it('textos', () => {
    expect(describeSource({ kind: 'seed', seed: 3 })).toBe('Cabeça 3');
    expect(describeSource({ kind: 'pick', id: 'r1' }, { names: { r1: 'Ana e Bia' } })).toBe('Escolhido: Ana e Bia');
    expect(describeSource(null)).toBe('A definir');
  });
});

describe('o mata-mata andando (planStageGames)', () => {
  const st = montar(grupos(3), { thirdPlace: true });
  const standings = {
    0: ['A', 'B', 'C'].map((g, i) => ({ index: i, ranked: [ent(`${g}1`, 2), ent(`${g}2`, 1), ent(`${g}3`)] })),
  };
  const ids = (l) => l.map((j) => `${j.stage}:${j.game}`);

  it('sem a classificação, nada nasce; com ela, só as quartas', () => {
    expect(planStageGames(st, {}).create).toEqual([]);
    const p = planStageGames(st, { standings });
    expect(ids(p.create)).toEqual(['1:1', '1:2']);
    expect(p.waiting).toBe(4);
  });

  it('o resultado faz a semifinal nascer; desfeito, ela sai; com placar, fica', () => {
    const q1 = { ...jogo(1, 1, 'B2', 'C2'), id: 'q1' };
    const q2 = { ...jogo(1, 2, 'C1', 'A2'), id: 'q2', status: 'scheduled', winner_side: null };
    const p = planStageGames(st, { standings, matchesByStage: { 1: [q1, q2] } });
    expect(ids(p.create)).toEqual(['2:1']);
    expect(p.create[0]).toMatchObject({ a: ['A1'], b: ['B2'], bye: false });
    const s1 = { ...jogo(2, 1, 'A1', 'B2'), id: 's1', status: 'scheduled', winner_side: null };
    const desfeito = planStageGames(st, {
      standings, matchesByStage: { 1: [{ ...q1, status: 'scheduled', winner_side: null }, q2], 2: [s1] },
    });
    expect(desfeito.remove).toEqual([{ id: 's1', stage: 2, game: 1 }]);
    const jogado = planStageGames(st, {
      standings, matchesByStage: { 1: [{ ...q1, winner_side: 'b' }, q2], 2: [{ ...s1, status: 'finished', winner_side: 'a' }] },
    });
    expect(jogado.update).toEqual([]);
    expect(jogado.locked).toBe(2);
  });

  it('origem que não existiu vira bye, e o outro lado segue na mesma passada', () => {
    const curto = { 0: [standings[0][0], standings[0][1], { index: 2, ranked: [ent('C1', 2)] }] };
    const p = planStageGames(st, { standings: curto });
    // J1 é 2ºB × 2ºC: sem 2º do C, o 2º do B passa e a semifinal J3 já nasce.
    expect(p.create.find((j) => j.stage === 1 && j.game === 1)).toMatchObject({ a: ['B2'], b: [], bye: true });
    expect(p.create.find((j) => j.stage === 2 && j.game === 1)).toMatchObject({ a: ['A1'], b: ['B2'] });
  });

  it('a chave como 1ª etapa: cabeças pela ordem, byes viram entrada direta', () => {
    const { stages: ko } = eliminationFromFeeder({ feeder: null, feederIndex: -1, entrants: 5, startIndex: 0 });
    const seeds = orderSeedEntrants(
      [{ id: 'e', strength: 2 }, { id: 'a', strength: 9 }, { id: 'c', strength: 5 }, { id: 'b', strength: 7 }, { id: 'd', strength: 3 }],
      'x',
    ).map((e) => ({ ...e, members: [e.id] }));
    expect(seeds.map((e) => e.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
    const p = planStageGames(ko, { seeds });
    expect(p.create.map((j) => [...j.a, ...j.b].sort().join(''))).toEqual(['de', 'bc']);
    expect(stageBuiltComplete(ko, {})).toBe(false);
  });

  it('escolhidos a dedo e o fim do mata-mata', () => {
    const comPick = [...st];
    comPick[2] = { ...st[2], slots: [{ a: { kind: 'pick', id: 'r7' }, b: st[2].slots[0].b }, st[2].slots[1]] };
    expect([...pickedIds(comPick)]).toEqual(['r7']);
    const fim = { 1: [jogo(1, 1, 'B2', 'C2'), jogo(1, 2, 'C1', 'A2')], 3: [jogo(3, 1, 'A1', 'C1'), jogo(3, 2, 'B2', 'B1')] };
    expect(stageBuiltComplete(st, fim)).toBe(true);
    expect(stageBuiltComplete(st, { ...fim, 3: [fim[3][0]] })).toBe(false);
  });
});
