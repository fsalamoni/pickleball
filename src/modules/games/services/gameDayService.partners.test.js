/**
 * Várias duplas vinculadas de uma vez (Sugerir duplas, docs/61 §13).
 * Protege: o vínculo é mútuo, quem perde o parceiro fica sem vínculo, o resto
 * do dia não é tocado e nada é gravado quando nada muda.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({
  createAuditLog: vi.fn(),
  batchUpdate: vi.fn(),
  batchCommit: vi.fn(),
  participants: [],
}));

vi.mock('@/core/config/firebase', () => ({ db: {} }));
vi.mock('@/core/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));
vi.mock('@/core/services/auditService', () => ({ createAuditLog: h.createAuditLog }));
vi.mock('@/core/services/notificationService', () => ({ notifyUsers: vi.fn(), NOTIFICATION_TYPE: {} }));
vi.mock('@/core/services/platformSettingsService', () => ({ getPlatformSettings: async () => ({ feature_flags: {} }) }));
vi.mock('firebase/firestore', () => ({
  collection: vi.fn((_db, ...path) => ({ path })),
  doc: vi.fn((_db, col, id, sub, subId) => ({ col, id: subId || id, sub })),
  getDoc: vi.fn(),
  getDocs: vi.fn(async () => ({ docs: h.participants.map((d) => ({ id: d.id, data: () => d })) })),
  setDoc: vi.fn(),
  updateDoc: vi.fn(),
  deleteDoc: vi.fn(),
  query: vi.fn((c, ...rest) => ({ c, rest })),
  where: vi.fn(),
  orderBy: vi.fn(),
  serverTimestamp: vi.fn(() => 'ts'),
  arrayUnion: vi.fn(),
  arrayRemove: vi.fn(),
  writeBatch: vi.fn(() => ({ set: vi.fn(), delete: vi.fn(), update: h.batchUpdate, commit: h.batchCommit })),
}));

const { setPlayParticipantPartners } = await import('./gameDayService.js');

const gravado = () => Object.fromEntries(h.batchUpdate.mock.calls.map(([ref, d]) => [ref.id, d.partner_id]));

beforeEach(() => {
  vi.clearAllMocks();
  h.participants = [
    { id: 'a', partner_id: 'x' },
    { id: 'x', partner_id: 'a' },
    { id: 'b' }, { id: 'c' }, { id: 'd' },
    { id: 'y', partner_id: 'z' },
    { id: 'z', partner_id: 'y' },
  ];
});

describe('setPlayParticipantPartners', () => {
  it('vincula mútuo, solta quem perdeu o parceiro e não toca no resto', async () => {
    const r = await setPlayParticipantPartners('gd1', [['a', 'b'], ['c', 'd']], { uid: 'dono' });
    expect(gravado()).toEqual({ a: 'b', b: 'a', c: 'd', d: 'c', x: null });
    expect(r.changed).toBe(5);
    expect(h.createAuditLog).toHaveBeenCalledWith(expect.objectContaining({ action: 'game_day_play_partners_set' }));
  });

  it('nada muda, nada é gravado', async () => {
    const r = await setPlayParticipantPartners('gd1', [['y', 'z']], { uid: 'dono' });
    expect(r.changed).toBe(0);
    expect(h.batchCommit).not.toHaveBeenCalled();
  });

  it('recusa pessoa repetida ou desconhecida', async () => {
    await expect(setPlayParticipantPartners('gd1', [['a', 'b'], ['b', 'c']], {})).rejects.toThrow();
    await expect(setPlayParticipantPartners('gd1', [['a', 'nao']], {})).rejects.toThrow();
    expect(h.batchCommit).not.toHaveBeenCalled();
  });
});
