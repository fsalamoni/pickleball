import { describe, it, expect, vi, beforeEach } from 'vitest';

// A próxima fase sai sozinha só quando não pede sorteio (docs/26 §32).
const h = vi.hoisted(() => ({
  getModality: vi.fn(),
  getTournament: vi.fn(),
  listMatches: vi.fn(),
  listRegistrations: vi.fn(),
  persist: vi.fn(),
}));
const reserva = vi.hoisted(() => ({ lease: null }));

vi.mock('@/core/config/firebase', () => ({ db: {} }));
vi.mock('@/core/services/auditService', () => ({ createAuditLog: vi.fn() }));
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(() => ({})),
  doc: vi.fn(() => ({ id: 'x' })),
  getDocs: vi.fn(async () => ({ docs: [], empty: true })),
  query: vi.fn(() => ({})),
  where: vi.fn(() => ({})),
  serverTimestamp: vi.fn(() => 'ts'),
  writeBatch: vi.fn(() => ({ set: vi.fn(), update: vi.fn(), delete: vi.fn(), commit: vi.fn() })),
  // A reserva do avanço automático: um "banco" de um documento só.
  runTransaction: vi.fn(async (_db, fn) => fn({
    get: async () => ({ exists: () => true, data: () => ({ auto_advance_lease: reserva.lease }) }),
    update: (_ref, dados) => { reserva.lease = dados.auto_advance_lease; },
  })),
}));
vi.mock('./modalityService.js', () => ({ getModality: h.getModality, updateModality: vi.fn() }));
vi.mock('./tournamentService.js', () => ({ getTournament: h.getTournament }));
vi.mock('./registrationService.js', () => ({ listRegistrations: h.listRegistrations }));
vi.mock('./matchService.js', () => ({
  persistMatches: h.persist,
  listMatches: h.listMatches,
  listAllMatchesForModality: vi.fn(async () => []),
  assertCanDiscardStageMatches: vi.fn(),
}));

const { autoAdvancePhaseIfReady } = await import('./phaseService.js');

const ref = { tournamentId: 't1', modalityId: 'm1', stageIndex: 0 };
const grupos = { type: 'groups', division_mode: 'single', qualifiers_per_group: 2 };
const feito = (id, a, b) => ({ id, stage_index: 0, status: 'finished', winner_side: 'a', side_a_ids: [a], side_b_ids: [b], games: [{ a: 11, b: 5 }] });

beforeEach(() => {
  Object.values(h).forEach((f) => f.mockReset());
  h.getTournament.mockResolvedValue({ id: 't1' });
  h.listRegistrations.mockResolvedValue([]);
  h.persist.mockResolvedValue({ created: 0, scheduleWarnings: [] });
});

describe('autoAdvancePhaseIfReady', () => {
  it('próxima fase com grupos redivididos: espera o sorteio', async () => {
    h.getModality.mockResolvedValue({ stages: [grupos, { type: 'groups', division_mode: 'group_count', group_count: 2 }] });
    expect(await autoAdvancePhaseIfReady(ref, {})).toEqual({ needsDraw: true });
    expect(h.listMatches).not.toHaveBeenCalled();
  });

  it('fase ainda aberta, próxima já gerada ou última fase: nada acontece', async () => {
    h.getModality.mockResolvedValue({ stages: [grupos, { type: 'knockout' }] });
    h.listMatches.mockImplementation(async (_m, i) => (i === 0 ? [{ ...feito('j1', 'a', 'b'), status: 'scheduled' }] : []));
    expect(await autoAdvancePhaseIfReady(ref, {})).toBeNull();
    h.listMatches.mockImplementation(async (_m, i) => (i === 0 ? [feito('j1', 'a', 'b')] : [{ id: 'k1' }]));
    expect(await autoAdvancePhaseIfReady(ref, {})).toBeNull();
    h.getModality.mockResolvedValue({ stages: [grupos] });
    expect(await autoAdvancePhaseIfReady(ref, {})).toBeNull();
    expect(h.persist).not.toHaveBeenCalled();
  });

  it('⭐ dois resultados finais ao mesmo tempo: só o primeiro gera a próxima fase', async () => {
    // 🐞 Os dois viam a próxima fase vazia e cada um gravava a sua.
    h.getModality.mockResolvedValue({ stages: [grupos, { type: 'knockout' }] });
    h.listMatches.mockImplementation(async (_m, i) => (i === 0 ? [feito('j1', 'a', 'b')] : []));
    reserva.lease = { stage: 0, ms: Date.now() };
    expect(await autoAdvancePhaseIfReady(ref, {})).toBeNull();
    expect(h.persist).not.toHaveBeenCalled();
    // Reserva de outra fase, ou vencida, não segura este avanço.
    reserva.lease = { stage: 0, ms: Date.now() - 3 * 60 * 1000 };
    await autoAdvancePhaseIfReady(ref, {});
    expect(reserva.lease.ms).toBeGreaterThan(Date.now() - 5000);
    reserva.lease = null;
  });

  it('torneio bloqueado: nada acontece', async () => {
    h.getModality.mockResolvedValue({ stages: [grupos, { type: 'knockout' }] });
    h.getTournament.mockResolvedValue({ id: 't1', results_locked: true });
    h.listMatches.mockImplementation(async (_m, i) => (i === 0 ? [feito('j1', 'a', 'b')] : []));
    expect(await autoAdvancePhaseIfReady(ref, {})).toBeNull();
  });
});
