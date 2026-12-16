import { describe, it, expect, vi, beforeEach } from 'vitest';

const m = vi.hoisted(() => ({
  openEventTournament: vi.fn(async () => ({ tournament_id: 'T1' })),
  createModality: vi.fn(async () => 'M1'),
  deleteModality: vi.fn(async () => {}),
  createRegistration: vi.fn(async () => 'R'),
  deleteRegistration: vi.fn(async () => {}),
  listRegistrations: vi.fn(async () => [{ id: 'r1' }, { id: 'r2' }]),
  listAllMatchesForModality: vi.fn(async () => []),
  createClubGameDay: vi.fn(async () => ({ id: 'G1' })),
  discardClubGameDay: vi.fn(async () => {}),
  archiveClubGameDay: vi.fn(async () => {}),
  addGameDayParticipant: vi.fn(async () => 'p'),
  listGameDayGames: vi.fn(async () => []),
  updateGameDay: vi.fn(async () => {}),
  addEventDate: vi.fn(async () => 'D1'),
  deleteEventDate: vi.fn(async () => {}),
  createAuditLog: vi.fn(async () => {}),
}));
vi.mock('@/core/services/auditService', () => ({ createAuditLog: m.createAuditLog }));
vi.mock('@/modules/events/services/eventGamesService', () => ({ openEventTournament: m.openEventTournament }));
vi.mock('@/modules/tournament/services/modalityService', () => ({ createModality: m.createModality, deleteModality: m.deleteModality }));
vi.mock('@/modules/tournament/services/registrationService', () => ({
  createRegistration: m.createRegistration, deleteRegistration: m.deleteRegistration, listRegistrations: m.listRegistrations,
}));
vi.mock('@/modules/tournament/services/matchService', () => ({ listAllMatchesForModality: m.listAllMatchesForModality }));
vi.mock('@/modules/games/services/clubGameDayService', () => ({
  createClubGameDay: m.createClubGameDay, discardClubGameDay: m.discardClubGameDay, archiveClubGameDay: m.archiveClubGameDay,
}));
vi.mock('@/modules/games/services/gameDayService', () => ({
  addGameDayParticipant: m.addGameDayParticipant, listGameDayGames: m.listGameDayGames, updateGameDay: m.updateGameDay,
}));
vi.mock('@/modules/clubs/services/clubService', () => ({ addEventDate: m.addEventDate, deleteEventDate: m.deleteEventDate }));

const { applyPlannerActions, undoPlannerActions, stepsOf } = await import('./plannerApplyService');

const pessoa = (id) => ({ user_id: id, name: id, photo_url: null, levelCode: null, gender: null });
const actions = [
  { key: 'a', kind: 'modality', name: 'Todos · Americano', modality: { name: 'x' }, people: [pessoa('u1'), pessoa('u2')], skipped: [] },
  { key: 'b', kind: 'game_day', name: 'Todos · Dia de jogo', gameDay: { date_time: '2026-12-20T19:00' }, people: [pessoa('u3')], skipped: [] },
];
const event = { id: 'E1', club_id: 'C1' };
const actor = { uid: 'org' };

beforeEach(() => vi.clearAllMocks());

describe('aplicar um cenário', () => {
  it('cria o torneio, a modalidade com as inscrições e o dia de jogo com a data', async () => {
    const steps = [];
    const progress = {};
    const criados = await applyPlannerActions({ event, club: null, actions, progress, actor, onStep: (n) => steps.push(n) });
    expect(m.createModality).toHaveBeenCalledWith('T1', { name: 'x' }, actor);
    expect(m.createRegistration).toHaveBeenCalledTimes(2);
    expect(m.addEventDate).toHaveBeenCalledWith('E1', expect.objectContaining({ game_day_id: 'G1', date_time: '2026-12-20T19:00' }), actor);
    expect(m.addGameDayParticipant).toHaveBeenCalledTimes(1);
    expect(steps.at(-1)).toBe(stepsOf(actions));
    expect(criados).toEqual([
      { kind: 'modality', id: 'M1', dateId: undefined, name: 'Todos · Americano' },
      { kind: 'game_day', id: 'G1', dateId: 'D1', name: 'Todos · Dia de jogo' },
    ]);
  });

  it('torneio avulso: cria no torneio dado, sem abrir torneio de evento; dia de jogo é recusado', async () => {
    const vazia = { ...actions[0], people: [] };
    await applyPlannerActions({ tournamentId: 'TX', actions: [vazia], progress: {}, actor });
    expect(m.openEventTournament).not.toHaveBeenCalled();
    expect(m.createModality).toHaveBeenCalledWith('TX', { name: 'x' }, actor);
    expect(m.createRegistration).not.toHaveBeenCalled();
    await expect(applyPlannerActions({ tournamentId: 'TX', actions, progress: {}, actor })).rejects.toThrow('evento');
  });

  it('continuar depois de uma falha não repete o que já foi feito', async () => {
    m.createRegistration.mockResolvedValueOnce('R').mockRejectedValueOnce(new Error('rede'));
    const progress = {};
    await expect(applyPlannerActions({ event, club: null, actions, progress, actor })).rejects.toThrow('rede');
    await applyPlannerActions({ event, club: null, actions, progress, actor });
    expect(m.openEventTournament).toHaveBeenCalledTimes(1);
    expect(m.createModality).toHaveBeenCalledTimes(1);
    expect(m.createRegistration).toHaveBeenCalledTimes(3);
    expect(m.createRegistration.mock.calls.map((c) => c[0].player_a.user_id)).toEqual(['u1', 'u2', 'u2']);
  });

  it('outro esporte: o formato do placar entra no dia ANTES da data do evento (docs/62 §5K)', async () => {
    const ordem = [];
    m.updateGameDay.mockImplementationOnce(async () => { ordem.push('placar'); });
    m.addEventDate.mockImplementationOnce(async () => { ordem.push('data'); return 'D1'; });
    const dia = { ...actions[1], gameDay: { ...actions[1].gameDay, sport: 'x', scoring: { format: 'set1' } } };
    await applyPlannerActions({ event, club: null, actions: [dia], progress: {}, actor });
    expect(m.updateGameDay).toHaveBeenCalledWith('G1', { scoring: { format: 'set1' } }, actor);
    expect(ordem).toEqual(['placar', 'data']);
  });

  it('o placar falhando descarta o dia e não cria a data', async () => {
    m.updateGameDay.mockRejectedValueOnce(new Error('rede'));
    const dia = { ...actions[1], gameDay: { ...actions[1].gameDay, scoring: { format: 'set1' } } };
    await expect(applyPlannerActions({ event, club: null, actions: [dia], progress: {}, actor })).rejects.toThrow('rede');
    expect(m.discardClubGameDay).toHaveBeenCalledWith('G1');
    expect(m.addEventDate).not.toHaveBeenCalled();
  });

  it('a data falhando descarta o dia de jogo recém-criado', async () => {
    m.addEventDate.mockRejectedValueOnce(new Error('sem permissão'));
    await expect(applyPlannerActions({ event, club: null, actions: [actions[1]], progress: {}, actor })).rejects.toThrow('sem permissão');
    expect(m.discardClubGameDay).toHaveBeenCalledWith('G1');
  });
});

describe('desfazer', () => {
  it('apaga inscrições, modalidade, dia de jogo e data; o que já tem jogo fica', async () => {
    m.listGameDayGames.mockResolvedValueOnce([{ id: 'j' }]);
    const created = [
      { kind: 'modality', id: 'M1', name: 'A' },
      { kind: 'game_day', id: 'G1', dateId: 'D1', name: 'B' },
    ];
    const r = await undoPlannerActions({ event, created, actor });
    expect(m.deleteRegistration).toHaveBeenCalledTimes(2);
    expect(m.deleteModality).toHaveBeenCalledWith('M1', actor);
    expect(m.archiveClubGameDay).not.toHaveBeenCalled();
    expect(r.kept.map((c) => c.id)).toEqual(['G1']);
    expect(r.removed.map((c) => c.id)).toEqual(['M1']);
  });
});
