import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MATCH_STATUS } from '../domain/constants.js';

// swapGroupEntrants (docs/26 §18): lê grupos e jogos, pergunta ao domínio e
// grava NUM lote só — os dois grupos e só os jogos de quem trocou.
const h = vi.hoisted(() => ({
  getModality: vi.fn(),
  getTournament: vi.fn(),
  listAll: vi.fn(),
  getDocs: vi.fn(),
  audit: vi.fn(),
  batch: { update: vi.fn(), set: vi.fn(), commit: vi.fn() },
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(() => 'col'),
  doc: vi.fn((_db, col, id) => `${col}/${id}`),
  getDocs: h.getDocs,
  query: vi.fn(() => 'q'),
  where: vi.fn(),
  writeBatch: vi.fn(() => h.batch),
  serverTimestamp: vi.fn(() => 'agora'),
}));
vi.mock('./modalityService.js', () => ({ getModality: h.getModality }));
vi.mock('./tournamentService.js', () => ({ getTournament: h.getTournament }));
vi.mock('./registrationService.js', () => ({ listRegistrations: vi.fn() }));
vi.mock('./matchService.js', () => ({
  persistMatches: vi.fn(),
  clearStaleSingleGroupMarkers: vi.fn(),
  assertCanDiscardStageMatches: vi.fn(),
  listAllMatchesForModality: h.listAll,
}));
vi.mock('@/core/services/auditService', () => ({ createAuditLog: h.audit }));
vi.mock('@/core/config/firebase', () => ({ db: {} }));

const { swapGroupEntrants } = await import('./drawService.js');

const grupos = [
  { name: 'Grupo A', participants: ['a1', 'a2', 'a3'] },
  { name: 'Grupo B', participants: ['b1', 'b2', 'b3'] },
];
const jogo = (id, group, x, y, extra = {}) => ({
  id, group, stage_index: 0, tournament_id: 't', side_a_ids: [x], side_b_ids: [y], status: MATCH_STATUS.SCHEDULED, ...extra,
});

beforeEach(() => {
  vi.clearAllMocks();
  h.getModality.mockResolvedValue({ id: 'm', tournament_id: 't' });
  h.getTournament.mockResolvedValue({ id: 't' });
  h.getDocs.mockResolvedValue({ docs: grupos.map((g) => ({ ref: g.name, data: () => g })) });
  h.listAll.mockResolvedValue([
    jogo('j1', 'Grupo A', 'a1', 'a2', { status: MATCH_STATUS.FINISHED, games: [{ a: 11, b: 4 }], winner_side: 'a', slot: 3 }),
    jogo('j2', 'Grupo A', 'a2', 'a3'),
    jogo('j3', 'Grupo A', 'a1', 'a3', { status: MATCH_STATUS.FINISHED, games: [{ a: 11, b: 9 }] }),
    jogo('j4', 'Grupo B', 'b1', 'b2'),
    jogo('j5', 'Grupo B', 'b2', 'b3'),
    jogo('j6', 'Grupo B', 'b1', 'b3'),
  ]);
});

describe('swapGroupEntrants', () => {
  it('troca os dois de grupo e refaz só os jogos deles, num lote só', async () => {
    const res = await swapGroupEntrants({ tournamentId: 't', modalityId: 'm', aId: 'a2', bId: 'b3' }, { uid: 'adm' });
    expect(res).toMatchObject({ from: 'Grupo A', to: 'Grupo B', rebuilt: 4, reset: 1, kept: 2 });
    expect(h.batch.update).toHaveBeenCalledWith('Grupo A', { participants: ['a1', 'b3', 'a3'] });
    expect(h.batch.update).toHaveBeenCalledWith('Grupo B', { participants: ['b1', 'b2', 'a2'] });
    const gravados = Object.fromEntries(h.batch.set.mock.calls.map(([ref, v]) => [ref, v]));
    expect(Object.keys(gravados).sort()).toEqual(['tournament_matches/j1', 'tournament_matches/j2', 'tournament_matches/j5', 'tournament_matches/j6']);
    expect(gravados['tournament_matches/j1']).toMatchObject({ side_b_ids: ['b3'], status: MATCH_STATUS.SCHEDULED, games: [], slot: 3, tournament_id: 't' });
    expect(gravados['tournament_matches/j1'].winner_side).toBeUndefined();
    expect(h.batch.commit).toHaveBeenCalledTimes(1);
    expect(h.audit).toHaveBeenCalledWith(expect.objectContaining({ action: 'group_entrants_swapped' }));
  });

  it('recusa quando a fase seguinte já existe ou o torneio está bloqueado', async () => {
    h.listAll.mockResolvedValueOnce([jogo('k', null, 'a1', 'b1', { stage_index: 1 })]);
    await expect(swapGroupEntrants({ tournamentId: 't', modalityId: 'm', aId: 'a2', bId: 'b3' }, {})).rejects.toThrow(/fase seguinte/);
    h.getTournament.mockResolvedValueOnce({ id: 't', results_locked: true });
    await expect(swapGroupEntrants({ tournamentId: 't', modalityId: 'm', aId: 'a2', bId: 'b3' }, {})).rejects.toThrow(/bloqueado/);
    expect(h.batch.commit).not.toHaveBeenCalled();
  });
});
