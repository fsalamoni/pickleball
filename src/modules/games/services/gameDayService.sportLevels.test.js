/**
 * O NÍVEL DO ESPORTE no dia de jogo — a camada de serviço (docs/62 §5D).
 *
 * O nível de um esporte não vale no outro. O que protege:
 *  1. ⭐ dia de pickleball (ou sem esporte): o participante é gravado como
 *     sempre foi, com o código de nível do cadastro;
 *  2. ⭐ dia de outro esporte: o código do cadastro (texto, de pickleball) NÃO
 *     é gravado; o número escolhido para o convidado avulso fica;
 *  3. trocar o esporte do dia limpa as faixas dos grupos e o nível guardado
 *     nos participantes;
 *  (Que todo sorteio pede o nível dizendo de que DIA é está no guarda
 *  `src/core/guards/multiEsportes.test.js`.)
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SPORT } from '@/core/domain/sports';

const h = vi.hoisted(() => ({
  batchUpdate: vi.fn(),
  batchCommit: vi.fn(),
  setDoc: vi.fn(),
  updateDoc: vi.fn(),
  getDoc: vi.fn(),
  getDocs: vi.fn(),
}));

vi.mock('@/core/config/firebase', () => ({ db: {} }));
vi.mock('@/core/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));
vi.mock('@/core/services/auditService', () => ({ createAuditLog: vi.fn() }));
vi.mock('@/core/services/notificationService', () => ({ notifyUsers: vi.fn(), NOTIFICATION_TYPE: {} }));
vi.mock('@/core/services/platformSettingsService', () => ({ getPlatformSettings: async () => ({ feature_flags: {} }) }));
vi.mock('@/modules/rating/services/ratingService', () => ({ maybeAutoRecomputeRatings: vi.fn() }));
vi.mock('@/modules/rating/services/unifiedLevelService', () => ({ fetchUnifiedLevelsByParticipant: async () => ({}) }));
vi.mock('firebase/firestore', () => ({
  collection: vi.fn((_db, ...path) => ({ path })),
  doc: vi.fn((_db, col, id, sub, subId) => ({ col, id: subId || id || 'novo', sub, subId })),
  getDoc: h.getDoc,
  getDocs: h.getDocs,
  setDoc: h.setDoc,
  updateDoc: h.updateDoc,
  deleteDoc: vi.fn(),
  query: vi.fn((c, ...rest) => ({ c, rest })),
  where: vi.fn((field, op, value) => ({ field, op, value })),
  serverTimestamp: vi.fn(() => 'ts'),
  arrayUnion: vi.fn((...v) => ({ arrayUnion: v })),
  arrayRemove: vi.fn((...v) => ({ arrayRemove: v })),
  writeBatch: vi.fn(() => ({ set: vi.fn(), delete: vi.fn(), update: h.batchUpdate, commit: h.batchCommit })),
}));

const {
  declaredLevelFor, buildGameDayParticipant, addGameDayParticipant, updateGameDay,
} = await import('./gameDayService.js');

const ACTOR = { uid: 'dono' };
const PADEL = { id: 'gd1', sport: SPORT.PADEL };
const existe = (id, data) => ({ exists: () => true, id, data: () => data });
const participanteGravado = () => h.setDoc.mock.calls.find((c) => c[0].sub === 'participants')?.[1];

// Toda inserção já lê o dia UMA vez depois de gravar (o espelho do jogo aberto).
const LEITURAS_DE_SEMPRE = 1;

beforeEach(() => {
  vi.clearAllMocks();
  h.getDocs.mockResolvedValue({ docs: [], empty: true });
  h.getDoc.mockResolvedValue(existe('gd1', {}));
});

describe('o nível que o participante guarda (`play_level`)', () => {
  it('⭐ pickleball ou sem o dia: como sempre foi — código do cadastro e número ficam', () => {
    [null, {}, { sport: SPORT.PICKLEBALL }].forEach((dia) => {
      expect(declaredLevelFor(dia, 'intermediate')).toBe('intermediate');
      expect(declaredLevelFor(dia, 3.5)).toBe(3.5);
      expect(buildGameDayParticipant('p1', { play_level: 'intermediate' }, dia).play_level).toBe('intermediate');
    });
    expect(buildGameDayParticipant('p1', { play_level: 'advanced' }).play_level).toBe('advanced');
  });

  it('⭐ outro esporte: o código de pickleball não é gravado; o número do convidado fica', () => {
    expect(declaredLevelFor(PADEL, 'intermediate')).toBeNull();
    expect(declaredLevelFor(PADEL, 4.25)).toBe(4.25);
    expect(declaredLevelFor(PADEL, '')).toBeNull();
    expect(declaredLevelFor(PADEL, null)).toBeNull();
    expect(buildGameDayParticipant('p1', { user_id: 'u1', play_level: 'advanced' }, PADEL).play_level).toBeNull();
    expect(buildGameDayParticipant('p1', { name: 'Convidado', play_level: 5 }, PADEL).play_level).toBe(5);
  });

  it('inserir com o dia em mãos não lê nada a mais', async () => {
    await addGameDayParticipant('gd1', { name: 'Ana', play_level: 'advanced' }, ACTOR, { gameDay: PADEL });
    expect(h.getDoc).toHaveBeenCalledTimes(LEITURAS_DE_SEMPRE);
    expect(participanteGravado().play_level).toBeNull();
  });

  it('⭐ sem o dia em mãos, um nível em texto pede a leitura dele (é o esporte que decide)', async () => {
    h.getDoc.mockResolvedValue(existe('gd1', { sport: SPORT.PADEL }));
    await addGameDayParticipant('gd1', { name: 'Ana', play_level: 'advanced' }, ACTOR);
    expect(h.getDoc).toHaveBeenCalledTimes(LEITURAS_DE_SEMPRE + 1);
    expect(participanteGravado().play_level).toBeNull();

    vi.clearAllMocks();
    h.getDoc.mockResolvedValue(existe('gd1', {}));
    await addGameDayParticipant('gd1', { name: 'Ana', play_level: 'advanced' }, ACTOR);
    expect(participanteGravado().play_level).toBe('advanced');
  });

  it('sem nível em texto, sem o dia: nenhuma leitura a mais', async () => {
    await addGameDayParticipant('gd1', { name: 'Convidado', play_level: 4 }, ACTOR);
    await addGameDayParticipant('gd1', { name: 'Outro' }, ACTOR);
    expect(h.getDoc).toHaveBeenCalledTimes(2 * LEITURAS_DE_SEMPRE);
    expect(h.setDoc.mock.calls[0][1].play_level).toBe(4);
  });
});

describe('updateGameDay — trocar o esporte do dia', () => {
  const GRUPOS = [
    { id: 'g1', name: 'A', level_min: 2, level_max: 3.5, max_level_gap: 1, formation: 'mixed' },
    { id: 'g2', name: 'B', level_min: 4, level_max: null, max_level_gap: null },
  ];
  const dia = (extra = {}) => ({
    title: 'Sábado', visibility: 'private', created_by: 'dono', date: '2026-12-20', format: 'play', ...extra,
  });
  const part = (id, play_level) => ({ id, ref: { id }, data: () => ({ play_level }) });
  const patchDoDia = () => h.updateDoc.mock.calls.find((c) => c[0].col === 'game_days')?.[1];

  it('⭐ limpa as faixas e a diferença dos grupos (o resto do grupo fica) e o nível de quem tinha', async () => {
    h.getDoc.mockResolvedValue(existe('gd1', dia({ play_groups: GRUPOS })));
    h.getDocs.mockResolvedValue({ docs: [part('p1', 'advanced'), part('p2', 4.5), part('p3', null)], empty: false });
    await updateGameDay('gd1', { sport: SPORT.PADEL }, ACTOR);

    const patch = patchDoDia();
    expect(patch.sport).toBe(SPORT.PADEL);
    expect(patch.play_groups).toEqual([
      { id: 'g1', name: 'A', level_min: null, level_max: null, max_level_gap: null, formation: 'mixed' },
      { id: 'g2', name: 'B', level_min: null, level_max: null, max_level_gap: null },
    ]);
    expect(h.batchUpdate.mock.calls.map((c) => [c[0].id, c[1]])).toEqual([
      ['p1', { play_level: null }], ['p2', { play_level: null }],
    ]);
    expect(h.batchCommit).toHaveBeenCalledTimes(1);
  });

  it('voltar ao pickleball também limpa (o nível do outro esporte não vale no pickleball)', async () => {
    h.getDoc.mockResolvedValue(existe('gd1', dia({ sport: SPORT.PADEL, play_groups: GRUPOS })));
    h.getDocs.mockResolvedValue({ docs: [part('p1', 5)], empty: false });
    await updateGameDay('gd1', { sport: SPORT.PICKLEBALL }, ACTOR);
    expect(patchDoDia().play_groups.every((g) => g.level_min === null && g.max_level_gap === null)).toBe(true);
    expect(h.batchUpdate).toHaveBeenCalledWith({ id: 'p1' }, { play_level: null });
  });

  it('⭐ o mesmo esporte de novo, ou outra edição qualquer, não toca em grupo nem em participante', async () => {
    h.getDoc.mockResolvedValue(existe('gd1', dia({ sport: SPORT.PADEL, play_groups: GRUPOS })));
    h.getDocs.mockResolvedValue({ docs: [part('p1', 5)], empty: false });
    await updateGameDay('gd1', { sport: SPORT.PADEL }, ACTOR);
    await updateGameDay('gd1', { title: 'Domingo' }, ACTOR);
    h.updateDoc.mock.calls.filter((c) => c[0].col === 'game_days').forEach((c) => expect(c[1]).not.toHaveProperty('play_groups'));
    expect(h.batchUpdate).not.toHaveBeenCalled();
  });

  it('⭐ formato do placar (etapa 5): só ids do esporte do dia; trocar o esporte leva o formato junto', async () => {
    h.getDocs.mockResolvedValue({ docs: [], empty: true });
    h.getDoc.mockResolvedValue(existe('gd1', dia({ sport: SPORT.PADEL })));
    await updateGameDay('gd1', { scoring: { format: 'sets3_mtb', deuce: 'star', outro: 1 } }, ACTOR);
    expect(patchDoDia().scoring).toEqual({ format: 'sets3_mtb', deuce: 'star' });

    // Formato de pontos do badminton não existe no padel; no pickleball não há formato.
    h.updateDoc.mockClear();
    await updateGameDay('gd1', { scoring: { format: '3x21' } }, ACTOR);
    expect(patchDoDia().scoring).toBeNull();
    h.updateDoc.mockClear();
    h.getDoc.mockResolvedValue(existe('gd1', dia()));
    await updateGameDay('gd1', { scoring: { format: 'sets3' } }, ACTOR);
    expect(patchDoDia().scoring).toBeNull();

    h.updateDoc.mockClear();
    h.getDoc.mockResolvedValue(existe('gd1', dia({ sport: SPORT.PADEL, scoring: { format: 'sets3' } })));
    await updateGameDay('gd1', { sport: SPORT.BADMINTON }, ACTOR);
    expect(patchDoDia().scoring).toBeNull();
    // Sem formato gravado, trocar o esporte não cria o campo.
    h.updateDoc.mockClear();
    h.getDoc.mockResolvedValue(existe('gd1', dia({ sport: SPORT.PADEL })));
    await updateGameDay('gd1', { sport: SPORT.BADMINTON }, ACTOR);
    expect(patchDoDia()).not.toHaveProperty('scoring');
  });

  it('a limpeza dos participantes falhando não desfaz a troca do esporte', async () => {
    h.getDoc.mockResolvedValue(existe('gd1', dia()));
    h.getDocs.mockRejectedValue(new Error('sem rede'));
    await expect(updateGameDay('gd1', { sport: SPORT.PADEL }, ACTOR)).resolves.not.toThrow();
    expect(patchDoDia().sport).toBe(SPORT.PADEL);
  });
});
