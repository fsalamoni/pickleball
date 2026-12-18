import { describe, expect, it } from 'vitest';
import { MODALITY_FORMAT, PHASE_DIVISION_MODE, TOURNAMENT_STAGE_TYPE as T } from './constants.js';
import { KNOCKOUT_ROUND, SOURCE_KIND, describeKnockoutRounds, validateStageLinks } from './stageBuilder.js';
import {
  addPhase, addSlot, addStageToPhase, buildFullElimination, estimatedGroupCounts, initialStages,
  insertStage, newStage, phasesOf, relinkRound, removePhase, removeSlot, removeStage, setPhaseName,
  setSlotFlag, setSlotSide, setStageType, sourceFromKey, sourceKey, sourceOptions, stageTypeChoices,
  toStageBuilt, refreshAutoRounds, gameNumberOf,
} from './stageBuilderEdit.js';

describe('rodadas automáticas acompanham os grupos', () => {
  const g4 = () => ({
    ...newStage(T.GROUPS, { phaseNo: 1, isFirst: true }),
    division_mode: PHASE_DIVISION_MODE.GROUP_COUNT,
    group_count: 4,
    qualifiers_per_group: 2,
  });
  const soKo = (list) => list.filter((s) => s.type === KNOCKOUT_ROUND);
  it('4 → 2 grupos refaz a chave e mantém o nome dado à rodada', () => {
    let s = buildFullElimination([g4()]).stages;
    expect(soKo(s)).toHaveLength(3);
    s = s.map((x, i) => (i === s.length - 1 ? { ...x, name: 'Grande final' } : x));
    const refeita = refreshAutoRounds(s.map((x, i) => (i === 0 ? { ...x, group_count: 2 } : x)));
    expect(soKo(refeita)).toHaveLength(2);
    expect(soKo(refeita)[0].slots).toHaveLength(2);
    const mesma = refreshAutoRounds(s.map((x, i) => (i === 0 ? { ...x, qualifiers_per_group: 2 } : x)));
    expect(soKo(mesma).at(-1).name).toBe('Grande final');
  });
  it('rodada mexida à mão não é refeita', () => {
    const s = setSlotSide(buildFullElimination([g4()]).stages, 1, 1, 'a', null);
    expect(refreshAutoRounds(s)).toBe(s);
  });
  it('número do jogo na numeração do torneio', () => {
    const s = buildFullElimination([g4()]).stages;
    expect(gameNumberOf(s, 2, 1)).toBe(5);
  });
});
import { normalizePhases } from './phases.js';

const grupos = (n, extra = {}) => ({
  ...newStage(T.GROUPS, { phaseNo: 1, isFirst: true }),
  division_mode: PHASE_DIVISION_MODE.GROUP_COUNT,
  group_count: n,
  qualifiers_per_group: 2,
  ...extra,
});
const ko = (stages) => stages.filter((s) => s.type === KNOCKOUT_ROUND);

describe('lista de tipos', () => {
  it('duplas: grupos e mata-mata na frente, o resto em "Mais formatos"', () => {
    const { main, more } = stageTypeChoices(MODALITY_FORMAT.DOUBLES);
    expect(main).toEqual([T.GROUPS, KNOCKOUT_ROUND]);
    expect(more).toContain(T.SWISS);
    expect(more).not.toContain(T.ROUND_ROBIN);
  });
  it('simples tem o Americano; o tipo gravado sempre aparece', () => {
    const { main, more } = stageTypeChoices(MODALITY_FORMAT.SINGLES, T.ROUND_ROBIN);
    expect(main).toContain(T.AMERICANO);
    expect(more).toContain(T.ROUND_ROBIN);
  });
  it('modalidade nova começa com uma fase de grupos', () => {
    const [s] = initialStages(MODALITY_FORMAT.DOUBLES);
    expect(s).toMatchObject({ type: T.GROUPS, phase_no: 1, division_mode: PHASE_DIVISION_MODE.GROUP_COUNT, group_count: 2 });
  });
});

describe('fases e etapas', () => {
  it('acrescenta fase e etapa; tira a fase e renumera', () => {
    let s = initialStages(MODALITY_FORMAT.DOUBLES);
    s = addPhase(s, KNOCKOUT_ROUND);
    s = addStageToPhase(s, 2, KNOCKOUT_ROUND);
    s = addPhase(s, T.SWISS);
    expect(phasesOf(s).map((f) => [f.no, f.indices])).toEqual([[1, [0]], [2, [1, 2]], [3, [3]]]);
    s = removePhase(s, 2);
    expect(phasesOf(s).map((f) => [f.no, f.indices])).toEqual([[1, [0]], [2, [1]]]);
  });
  it('o nome da fase vale para todas as etapas dela', () => {
    let s = addStageToPhase(addPhase(initialStages(MODALITY_FORMAT.DOUBLES), KNOCKOUT_ROUND), 2, KNOCKOUT_ROUND);
    s = setPhaseName(s, 2, 'Eliminatória');
    expect(s.map((x) => x.phase_name)).toEqual([undefined, 'Eliminatória', 'Eliminatória']);
    expect(phasesOf(s)[1].name).toBe('Eliminatória');
    expect(setPhaseName(s, 2, '  ')[1].phase_name).toBeUndefined();
  });
});

describe('montar a eliminatória (o exemplo do pedido: 9 inscritos, 3 grupos de 3)', () => {
  const base = [grupos(3)];
  const { stages, issue } = buildFullElimination(base, { thirdPlace: true });

  it('quartas, semi e final com 3º; o 1º do A e o 1º do B entram direto na semi', () => {
    expect(issue).toBeNull();
    const rodadas = ko(stages);
    expect(rodadas.map((r) => r.name)).toEqual(['Quartas de final', 'Semifinal', 'Final e 3º lugar']);
    expect(rodadas.every((r) => r.phase_no === 2 && r.phase_name === 'Eliminatória')).toBe(true);
    const semi = rodadas[1].slots.flatMap((x) => [x.a, x.b]);
    expect(semi).toContainEqual({ kind: SOURCE_KIND.GROUP, stage: 0, group: 0, pos: 1 });
    expect(semi).toContainEqual({ kind: SOURCE_KIND.GROUP, stage: 0, group: 1, pos: 1 });
    expect(validateStageLinks(stages).valid).toBe(true);
  });

  it('o regulamento diz quem entra direto na semifinal', () => {
    const [, semi, final] = describeKnockoutRounds(stages);
    expect(semi.direct).toEqual(expect.arrayContaining(['1º do Grupo A', '1º do Grupo B']));
    expect(final.games.some((g) => g.includes('final'))).toBe(true);
    expect(final.games.some((g) => g.includes('3º lugar'))).toBe(true);
  });

  it('montar de novo troca as rodadas do fim, sem duplicar', () => {
    const outra = buildFullElimination(stages, { thirdPlace: false }).stages;
    expect(outra.length).toBe(4);
    expect(ko(outra)[2].slots).toHaveLength(1);
  });

  it('mata-mata abrindo o torneio usa os cabeças', () => {
    const r = buildFullElimination([], { expected: 8 });
    expect(r.issue).toBeNull();
    expect(r.stages[0].slots[0].a).toEqual({ kind: SOURCE_KIND.SEED, seed: 1 });
    expect(r.stages.map((x) => x.phase_no)).toEqual([1, 1, 1]);
  });

  it('grupos "até N por grupo": estima pelos inscritos e avisa que o sorteio refaz', () => {
    const g = { ...grupos(2), division_mode: PHASE_DIVISION_MODE.MAX_PER_GROUP, max_per_group: 4 };
    expect(estimatedGroupCounts([g], 16)).toEqual({ 0: 4 });
    const r = buildFullElimination([g], { expected: 16 });
    expect(ko(r.stages)[0].slots).toHaveLength(4);
    expect(describeKnockoutRounds(r.stages).every((x) => x.auto)).toBe(true);
  });
});

describe('ligações não quebram ao mexer nas etapas', () => {
  const { stages } = buildFullElimination([grupos(2)], {});

  it('inserir uma etapa antes desloca as origens', () => {
    const s = insertStage(stages, 0, newStage(T.SWISS, { phaseNo: 1, isFirst: true }));
    expect(s[2].slots[0].a.stage).toBe(1);
    expect(s[3].slots[0].a).toMatchObject({ kind: SOURCE_KIND.WINNER, stage: 2 });
  });

  it('tirar a etapa de grupos deixa os lados "a definir"', () => {
    const s = removeStage(stages, 0);
    expect(s[0].slots[0].a).toBeNull();
    expect(s[1].slots[0].a).toMatchObject({ kind: SOURCE_KIND.WINNER, stage: 0 });
  });

  it('tirar um jogo renumera quem dependia dos seguintes', () => {
    const s = removeSlot(stages, 1, 1);
    expect(s[1].slots).toHaveLength(1);
    expect(s[2].slots[0].a).toBeNull();
    expect(s[2].slots[0].b).toMatchObject({ kind: SOURCE_KIND.WINNER, stage: 1, game: 1 });
    expect(s[1].auto_links).toBe(false);
  });

  it('trocar o tipo solta quem apontava para a etapa', () => {
    const s = setStageType(stages, 0, T.SWISS);
    expect(s[0].type).toBe(T.SWISS);
    expect(s[1].slots[0].a).toBeNull();
  });
});

describe('jogos à mão', () => {
  const { stages } = buildFullElimination([grupos(2)], {});

  it('escolher um lado desliga a ligação automática daquela rodada', () => {
    const src = { kind: SOURCE_KIND.GROUP, stage: 0, group: 1, pos: 1 };
    const s = setSlotSide(stages, 1, 1, 'a', src);
    expect(s[1].slots[0].a).toEqual(src);
    expect(s[1].auto_links).toBe(false);
    expect(s[2].auto_links).toBe(true);
  });

  it('só existe uma final; 3º e final não convivem no mesmo jogo', () => {
    let s = addSlot(stages, 2);
    s = setSlotFlag(s, 2, 2, 'final', true);
    expect(s[2].slots.map((x) => Boolean(x.final))).toEqual([false, true]);
    s = setSlotFlag(s, 2, 2, 'third_place', true);
    expect(s[2].slots[1]).toMatchObject({ third_place: true });
    expect(s[2].slots[1].final).toBeUndefined();
  });

  it('ligar à rodada anterior refaz vencedor × vencedor', () => {
    const solta = setSlotSide(stages, 2, 1, 'a', null);
    const s = relinkRound(solta, 2);
    expect(s[2].slots[0]).toMatchObject({ a: { kind: SOURCE_KIND.WINNER, stage: 1, game: 1 }, final: true });
    expect(s[2].auto_links).toBe(true);
  });
});

describe('de onde pode vir cada lado', () => {
  it('colocações, melhores, vencedores, perdedores e a dedo', () => {
    const { stages } = buildFullElimination([grupos(2)], {});
    const grupos2 = sourceOptions(stages, 2);
    const chaves = grupos2.flatMap((b) => b.options.map((o) => o.label));
    expect(chaves).toEqual(expect.arrayContaining(['2º do Grupo B', 'Melhor 3º colocado', 'Vencedor do J1', 'Perdedor do J2', 'A escolher']));
    expect(chaves).not.toContain('Cabeça 1');
  });
  it('sem etapa de grupos antes, oferece os cabeças', () => {
    const chaves = sourceOptions([newStage(KNOCKOUT_ROUND, { phaseNo: 1, isFirst: true })], 0, { expected: 4 })
      .flatMap((b) => b.options.map((o) => o.label));
    expect(chaves).toEqual(['Cabeça 1', 'Cabeça 2', 'Cabeça 3', 'Cabeça 4', 'A escolher']);
  });
  it('a chave do <select> volta a ser a mesma origem', () => {
    const src = { kind: SOURCE_KIND.BEST, stage: 0, pos: 3, rank: 2 };
    expect(sourceFromKey(sourceKey(src))).toEqual(src);
    expect(sourceFromKey('')).toBeNull();
    expect(sourceFromKey('{lixo')).toBeNull();
  });
});

describe('passar uma modalidade antiga para a montagem por etapas', () => {
  it('grupos → chave inteira vira grupos + rodadas ligadas', () => {
    const antigas = normalizePhases([
      { type: T.GROUPS, division_mode: PHASE_DIVISION_MODE.GROUP_COUNT, group_count: 2, qualifiers_per_group: 2 },
      { type: T.KNOCKOUT, third_place: true, scoring_override: { sets_per_match: 3 } },
    ]);
    const s = toStageBuilt(antigas, { expected: 8 });
    expect(s.map((x) => [x.type, x.phase_no])).toEqual([
      [T.GROUPS, 1], [KNOCKOUT_ROUND, 2], [KNOCKOUT_ROUND, 2],
    ]);
    expect(s[2].slots.some((x) => x.third_place)).toBe(true);
    expect(s[1].scoring_override.sets_per_match).toBe(3);
    expect(validateStageLinks(s).valid).toBe(true);
  });
  it('o que não dá para converter fica como está', () => {
    const s = toStageBuilt([{ type: T.KNOCKOUT }]);
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ type: T.KNOCKOUT, phase_no: 1 });
  });
});
