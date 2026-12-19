import { describe, it, expect, vi, beforeEach } from 'vitest';
import { normalizePhase } from '../domain/phases.js';
import { eliminationFromFeeder } from '../domain/stageBuilder.js';
import { KNOCKOUT_ROUND } from '../domain/stageBuilderConfig.js';

// I/O mockado; a conta do mata-mata (planStageGames) roda de verdade.
const h = vi.hoisted(() => ({
  getModality: vi.fn(),
  updateModality: vi.fn(),
  listRegistrations: vi.fn(),
  listAll: vi.fn(),
  rank: vi.fn(),
  notClosed: vi.fn(),
  firstEntrants: vi.fn(),
  getDoc: vi.fn(),
  set: vi.fn(),
  update: vi.fn(),
  del: vi.fn(),
  commit: vi.fn(),
  audit: vi.fn(),
  n: 0,
}));

vi.mock('@/core/config/firebase', () => ({ db: {} }));
vi.mock('@/core/services/auditService', () => ({ createAuditLog: h.audit }));
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(() => ({})),
  doc: vi.fn((...a) => (a.length === 1 ? { id: `novo${(h.n += 1)}` } : { col: a[1], id: a[2] })),
  getDoc: h.getDoc,
  serverTimestamp: vi.fn(() => 'ts'),
  writeBatch: vi.fn(() => ({ set: h.set, update: h.update, delete: h.del, commit: h.commit })),
}));
vi.mock('./modalityService.js', () => ({ getModality: h.getModality, updateModality: h.updateModality }));
vi.mock('./registrationService.js', () => ({ listRegistrations: h.listRegistrations }));
vi.mock('./matchService.js', () => ({ listAllMatchesForModality: h.listAll }));
vi.mock('./phaseService.js', () => ({
  stageNotClosedReason: h.notClosed,
  rankStageGroups: h.rank,
  getFirstPhaseEntrants: h.firstEntrants,
  entrantsOfRegistrations: (regs) => regs.map((r) => ({ id: r.id, members: [r.id], strength: r.strength || 0 })),
}));

const { syncStageBuiltGames, drawStageBuiltKnockout, previewStageBuilt } = await import('./stageBuiltService.js');

const grupos = normalizePhase({ type: 'groups', division_mode: 'group_count', group_count: 3, qualifiers_per_group: 2 }, { isFirst: true });
const montado = () => {
  const { stages } = eliminationFromFeeder({ feeder: grupos, feederIndex: 0, startIndex: 1 });
  return [grupos, ...stages.map((s) => normalizePhase(s))];
};
const ids = ['A1', 'A2', 'A3', 'B1', 'B2', 'B3', 'C1', 'C2', 'C3'];
const regs = ids.map((id) => ({ id }));
const ent = (id) => ({ id, members: [id], stats: { wins: 1, played: 2, points_for: 11, points_against: 0 } });
const classificacao = ['A', 'B', 'C'].map((g, i) => ({ index: i, ranked: [ent(`${g}1`), ent(`${g}2`), ent(`${g}3`)] }));

beforeEach(() => {
  Object.values(h).forEach((f) => typeof f === 'function' && f.mockReset());
  h.getDoc.mockResolvedValue({ exists: () => true, data: () => ({}) });
  h.listRegistrations.mockResolvedValue(regs);
  h.notClosed.mockReturnValue(null);
  h.rank.mockResolvedValue(classificacao);
});

describe('grupos → mata-mata montado', () => {
  it('confirmado com os grupos fechados: cria os jogos que já têm os dois lados', async () => {
    h.getModality.mockResolvedValue({ tournament_id: 't1', stages: montado() });
    h.listAll.mockResolvedValue([]);
    const r = await syncStageBuiltGames({ tournamentId: 't1', modalityId: 'm1', confirm: true }, { uid: 'adm' });
    expect(r.created).toBeGreaterThan(0);
    expect(h.set).toHaveBeenCalledTimes(r.created);
    const jogo = h.set.mock.calls[0][1];
    expect(jogo).toMatchObject({ stage_type: KNOCKOUT_ROUND, tournament_id: 't1', modality_id: 'm1', winner_side: null });
    expect(jogo.side_a_ids).toHaveLength(1);
    // ⭐ Id fixo por vaga: duas sincronizações ao mesmo tempo escrevem o MESMO
    // documento em vez de dois jogos iguais.
    expect(jogo.id).toBe(`m1_e${jogo.stage_index}_j${jogo.position}`);
    expect(new Set(h.set.mock.calls.map((c) => c[1].id)).size).toBe(r.created);
    expect(h.audit).toHaveBeenCalledWith(expect.objectContaining({ action: 'stage_built_synced' }));
  });

  it('depois do último resultado dos grupos, sem clique: o mata-mata nasce sozinho', async () => {
    h.getModality.mockResolvedValue({ tournament_id: 't1', stages: montado() });
    h.listAll.mockResolvedValue([]);
    const r = await syncStageBuiltGames({ tournamentId: 't1', modalityId: 'm1' }, { uid: 'adm' });
    expect(r.created).toBeGreaterThan(0);
    expect(h.commit).toHaveBeenCalled();
  });

  it('grupos ainda abertos ou torneio bloqueado: sozinho, nada é gravado', async () => {
    h.getModality.mockResolvedValue({ tournament_id: 't1', stages: montado() });
    h.listAll.mockResolvedValue([]);
    h.notClosed.mockReturnValue('Faltam 2 jogos.');
    expect((await syncStageBuiltGames({ tournamentId: 't1', modalityId: 'm1' }, {})).created).toBe(0);
    h.notClosed.mockReturnValue(null);
    h.getDoc.mockResolvedValue({ exists: () => true, data: () => ({ results_locked: true }) });
    expect((await syncStageBuiltGames({ tournamentId: 't1', modalityId: 'm1' }, {})).created).toBe(0);
    expect(h.commit).not.toHaveBeenCalled();
  });

  it('grupo não fechado: a confirmação recusa com o motivo; a prévia só avisa', async () => {
    h.getModality.mockResolvedValue({ tournament_id: 't1', stages: montado() });
    h.listAll.mockResolvedValue([]);
    h.notClosed.mockReturnValue('Faltam 2 jogos.');
    await expect(syncStageBuiltGames({ tournamentId: 't1', modalityId: 'm1', confirm: true }, {})).rejects.toThrow('Faltam 2 jogos.');
    const p = await previewStageBuilt({ tournamentId: 't1', modalityId: 'm1' });
    expect(p.notClosed[0]).toBe('Faltam 2 jogos.');
    expect(h.commit).not.toHaveBeenCalled();
  });

  it('vaga "a dedo" sem nome trava a confirmação', async () => {
    const st = montado();
    st[1] = { ...st[1], slots: [{ ...st[1].slots[0], a: { kind: 'pick', id: null } }, ...st[1].slots.slice(1)] };
    h.getModality.mockResolvedValue({ tournament_id: 't1', stages: st });
    h.listAll.mockResolvedValue([]);
    await expect(syncStageBuiltGames({ tournamentId: 't1', modalityId: 'm1', confirm: true }, {})).rejects.toThrow(/a dedo/);
  });

  it('torneio bloqueado recusa', async () => {
    h.getModality.mockResolvedValue({ tournament_id: 't1', stages: montado() });
    h.listAll.mockResolvedValue([]);
    h.getDoc.mockResolvedValue({ exists: () => true, data: () => ({ results_locked: true }) });
    await expect(syncStageBuiltGames({ tournamentId: 't1', modalityId: 'm1', confirm: true }, {})).rejects.toThrow(/bloqueado/);
  });
});

describe('mata-mata como 1ª etapa', () => {
  const koPrimeiro = () => {
    const { stages } = eliminationFromFeeder({ feeder: null, feederIndex: -1, entrants: 5, startIndex: 0 });
    return stages.map((s) => normalizePhase(s));
  };
  const cinco = ['a', 'b', 'c', 'd', 'e'].map((id, i) => ({ id, members: [id], strength: 9 - i }));

  it('sorteia, grava a ordem dos cabeças e cria a 1ª rodada', async () => {
    const st = koPrimeiro();
    h.getModality.mockResolvedValueOnce({ tournament_id: 't1', stages: st });
    h.listAll.mockResolvedValue([]);
    h.firstEntrants.mockResolvedValue(cinco);
    h.listRegistrations.mockResolvedValue(cinco.map((e) => ({ id: e.id, strength: e.strength })));
    h.updateModality.mockImplementation(async (_id, patch) => {
      h.getModality.mockResolvedValue({ tournament_id: 't1', stages: patch.stages, stage_seeds: patch.stage_seeds });
    });
    const r = await drawStageBuiltKnockout({ tournamentId: 't1', modalityId: 'm1', seed: 'x' }, { uid: 'adm' });
    expect(r.seeded).toBe(5);
    expect(h.updateModality.mock.calls[0][1].stage_seeds).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(r.created).toBeGreaterThan(0);
  });

  it('jogo com placar não é apagado sem a tela ter visto', async () => {
    h.getModality.mockResolvedValue({ tournament_id: 't1', stages: koPrimeiro() });
    h.listAll.mockResolvedValue([{ id: 'j1', stage_index: 0, status: 'finished', winner_side: 'a', side_a_ids: ['a'], side_b_ids: ['b'] }]);
    h.firstEntrants.mockResolvedValue(cinco);
    await expect(drawStageBuiltKnockout({ tournamentId: 't1', modalityId: 'm1' }, {})).rejects.toThrow();
    expect(h.del).not.toHaveBeenCalled();
    expect(h.updateModality).not.toHaveBeenCalled();
  });
});
