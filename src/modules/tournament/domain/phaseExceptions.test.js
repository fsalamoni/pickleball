import { describe, it, expect } from 'vitest';
import {
  describePhaseExceptions,
  phaseExceptionOptions,
  phaseSkip,
  planWithdrawal,
  stagesWithWithdrawal,
  withdrawalCandidates,
  withdrawalOf,
  withdrawalSkip,
  withoutWithdrawn,
} from './phaseExceptions.js';
import { EXCEPTION_KIND, WITHDRAWAL_MODE, normalizeExceptions } from './americanoExceptions.js';
import { normalizePhase } from './phases.js';
import { rankEntrantsInGroup } from './phaseProgression.js';
import { DEFAULT_SCORING_CONFIG } from './scoring.js';

const jogo = (id, a, b, placar = null) => ({
  id,
  side_a_ids: [a],
  side_b_ids: [b],
  status: placar ? 'finished' : 'scheduled',
  games: placar ? [{ a: placar[0], b: placar[1] }] : [],
});

// Pontos corridos de 4: D ganhou de A e de B e desistiu antes de jogar com C.
const JOGOS = [
  jogo('1', 'A', 'B', [11, 5]),
  jogo('2', 'C', 'D', null),
  jogo('3', 'A', 'C', [11, 9]),
  jogo('4', 'B', 'D', [3, 11]),
  jogo('5', 'A', 'D', [4, 11]),
  jogo('6', 'B', 'C', [11, 8]),
];
const ENTRANTS = ['A', 'B', 'C', 'D'].map((id) => ({ id, members: [id] }));
const fase = (exceptions, type = 'round_robin') => normalizePhase({ type, exceptions });
const DESISTENCIA = (mode) => ({ kind: EXCEPTION_KIND.WITHDRAWAL, mode, entrants: ['D'] });

describe('exceção de desistência — gravação', () => {
  it('normaliza: lista vazia não grava; modo desconhecido vira a regra da USA Pickleball', () => {
    expect(normalizeExceptions([{ kind: 'withdrawal', entrants: [] }])).toEqual([]);
    expect(normalizeExceptions([{ kind: 'withdrawal', mode: 'x', entrants: ['D', 'D', ' '] }]))
      .toEqual([{ kind: 'withdrawal', mode: WITHDRAWAL_MODE.REMOVE_RESULTS, entrants: ['D'] }]);
  });

  it('vale em pontos corridos, grupos e Americano: noutro formato a fase descarta', () => {
    expect(withdrawalOf(fase([DESISTENCIA()]))).not.toBeNull();
    expect(withdrawalOf(fase([DESISTENCIA()], 'groups'))).not.toBeNull();
    expect(fase([DESISTENCIA()], 'knockout').exceptions).toBeUndefined();
    // No Americano o modo é sempre o do substituto (W.O. puniria o parceiro).
    expect(withdrawalOf(fase([DESISTENCIA(WITHDRAWAL_MODE.REMOVE_RESULTS)], 'americano')).mode)
      .toBe(WITHDRAWAL_MODE.SUBSTITUTE);
    expect(withdrawalOf(fase([DESISTENCIA(WITHDRAWAL_MODE.SUBSTITUTE)], 'round_robin')).mode)
      .toBe(WITHDRAWAL_MODE.REMOVE_RESULTS);
  });

  it('stagesWithWithdrawal grava e tira sem mexer no complemento nem nas outras fases', () => {
    const stages = [{ type: 'americano', exceptions: [{ kind: 'americano_complement' }] }, { type: 'round_robin' }];
    const com = stagesWithWithdrawal(stages, 1, { mode: 'keep_played', entrants: ['D'] });
    expect(com[0]).toBe(stages[0]);
    expect(com[1].exceptions).toEqual([{ kind: 'withdrawal', mode: 'keep_played', entrants: ['D'] }]);
    expect(stagesWithWithdrawal(com, 1, null)[1]).toEqual({ type: 'round_robin' });
  });
});

describe('exceção de desistência — jogos que faltavam', () => {
  it('candidatos: só quem está nos jogos com a inscrição cancelada ou em desistência', () => {
    const regs = [{ id: 'D', status: 'withdrawn' }, { id: 'B', status: 'confirmed' }, { id: 'Z', status: 'cancelled' }];
    expect(withdrawalCandidates(JOGOS, regs)).toEqual([{ id: 'D', pending: 1, played: 2 }]);
  });

  it('W.O. para quem ficou; o jogo entre dois que desistiram é apagado', () => {
    expect(planWithdrawal(JOGOS, ['D'])).toEqual({ walkovers: [{ id: '2', side: 'a' }], drop: [] });
    expect(planWithdrawal(JOGOS, ['C', 'D'])).toEqual({ walkovers: [], drop: ['2'] });
  });
});

describe('exceção de desistência — classificação', () => {
  const tabela = (exc) => rankEntrantsInGroup(ENTRANTS, JOGOS, DEFAULT_SCORING_CONFIG, phaseExceptionOptions(fase(exc)));

  it('sem exceção, tudo como antes (D lidera)', () => {
    expect(tabela(undefined).map((e) => e.id)[0]).toBe('D');
  });

  it('⭐ regra da USA Pickleball: D sai da tabela e os jogos dele não contam para ninguém', () => {
    const r = tabela([DESISTENCIA(WITHDRAWAL_MODE.REMOVE_RESULTS)]);
    expect(r.map((e) => e.id)).toEqual(['A', 'B', 'C']);
    const b = r.find((e) => e.id === 'B');
    expect(b.stats.played).toBe(2); // a derrota para D sumiu
    expect(b.stats.losses).toBe(1);
  });

  it('manter os disputados: D sai da tabela, mas a derrota de B para D continua contando', () => {
    const r = tabela([DESISTENCIA(WITHDRAWAL_MODE.KEEP_PLAYED)]);
    expect(r.map((e) => e.id)).not.toContain('D');
    expect(r.find((e) => e.id === 'B').stats.played).toBe(3);
  });

  it('skip só existe no modo da regra; withoutWithdrawn tira pelo id ou por membro', () => {
    expect(withdrawalSkip(JOGOS, DESISTENCIA(WITHDRAWAL_MODE.KEEP_PLAYED))).toBeNull();
    const skip = phaseSkip(JOGOS, DEFAULT_SCORING_CONFIG, { withdrawal: DESISTENCIA(WITHDRAWAL_MODE.REMOVE_RESULTS) });
    expect(skip(JOGOS[4], 'A')).toBe(true);
    expect(skip(JOGOS[0], 'A')).toBe(false);
    expect(withoutWithdrawn([{ id: 'x', members: ['D'] }, { id: 'A' }], DESISTENCIA()).map((e) => e.id)).toEqual(['A']);
  });
});

describe('avisos "Exceção à regra" da fase', () => {
  const kinds = (phase, ctx) => describePhaseExceptions(phase, ctx).map((d) => d.kind);

  it('as gravadas aparecem sempre; as de contexto só com a flag', () => {
    const p = fase([DESISTENCIA()], 'groups');
    expect(kinds(p, { groupSizes: [4, 3] })).toEqual(['withdrawal']);
    expect(kinds(p, { contextual: true, groupSizes: [4, 3] })).toEqual(['withdrawal', 'unequal_groups']);
  });

  it('grupo de 3 com ida e volta, repescagem, suíço ímpar e Mexicano com folga', () => {
    expect(kinds(normalizePhase({ type: 'groups', round_robin_legs: 2 }), { contextual: true, groupSizes: [3, 3] }))
      .toEqual(['group_of_three']);
    expect(kinds(normalizePhase({ type: 'groups', wildcard_slots: 2 }), { contextual: true, groupSizes: [4, 4] }))
      .toEqual(['wildcard']);
    expect(kinds(normalizePhase({ type: 'groups', wildcard_slots: 2 }), { contextual: true, isLast: true, groupSizes: [4, 4] }))
      .toEqual([]);
    expect(kinds(normalizePhase({ type: 'swiss' }), { contextual: true, groupSizes: [7] })).toEqual(['swiss_bye']);
    expect(kinds(normalizePhase({ type: 'swiss' }), { contextual: true, groupSizes: [8] })).toEqual([]);
    expect(kinds(normalizePhase({ type: 'mexicano' }), { contextual: true, groupSizes: [10] })).toEqual(['mexicano_bye']);
    expect(kinds(normalizePhase({ type: 'mexicano' }), { contextual: true, groupSizes: [12] })).toEqual([]);
  });

  it('o texto da desistência usa o nome, não o id', () => {
    const [d] = describePhaseExceptions(fase([DESISTENCIA()]), { nameOf: () => 'Ana e Bia' });
    expect(d.lines[0]).toContain('Ana e Bia');
  });
});
