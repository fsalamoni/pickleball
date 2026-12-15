import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SPORT } from '@/core/domain/sports';

// O esporte da modalidade (docs/62 §5H): pickleball não grava nada, outro
// esporte tira o que é só do pickleball, e com inscritos ou jogos não muda mais.
const h = vi.hoisted(() => ({
  getDoc: vi.fn(), getDocs: vi.fn(), setDoc: vi.fn(), updateDoc: vi.fn(),
}));

vi.mock('@/core/config/firebase', () => ({ db: {} }));
vi.mock('@/core/services/auditService', () => ({ createAuditLog: vi.fn() }));
vi.mock('firebase/firestore', () => ({
  collection: vi.fn((_db, col) => ({ col })),
  doc: vi.fn(() => ({ id: 'novo' })),
  getDoc: h.getDoc,
  getDocs: h.getDocs,
  setDoc: h.setDoc,
  updateDoc: h.updateDoc,
  deleteDoc: vi.fn(),
  query: vi.fn((c) => c),
  where: vi.fn(),
  orderBy: vi.fn(),
  limit: vi.fn(),
  serverTimestamp: vi.fn(() => 'ts'),
}));

const { createModality, updateModality } = await import('./modalityService.js');

const modalidade = (data) => ({ exists: () => true, id: 'mod1', data: () => data });
const snap = (rows) => ({ empty: rows.length === 0, docs: rows.map((r) => ({ data: () => r })) });
/** Responde a `modalityInUse`: jogos e inscrições da modalidade. */
function emUso({ jogos = [], inscricoes = [] }) {
  h.getDocs.mockImplementation((q) => Promise.resolve(snap(q.col === 'tournament_matches' ? jogos : inscricoes)));
}

describe('esporte da modalidade', () => {
  beforeEach(() => vi.clearAllMocks());

  it('pickleball (ou nenhum esporte) cria a modalidade de sempre, sem o campo', async () => {
    await createModality('t1', { name: 'Duplas', dupr_submit: true }, {});
    await createModality('t1', { name: 'Duplas', sport: SPORT.PICKLEBALL, dupr_submit: true }, {});
    h.setDoc.mock.calls.forEach(([, payload]) => {
      expect(payload).not.toHaveProperty('sport');
      expect(payload.dupr_submit).toBe(true);
    });
  });

  it('outro esporte grava o esporte e tira equipes, DUPR e adaptado', async () => {
    await createModality('t1', {
      name: 'Duplas', sport: SPORT.TENNIS, dupr_submit: true, adapted_class: 'x', adapted_class_label: 'X', team_config: { team_size: 4 },
    }, {});
    expect(h.setDoc.mock.calls[0][1]).toMatchObject({
      sport: SPORT.TENNIS, dupr_submit: null, adapted_class: null, adapted_class_label: null, team_config: null,
    });
  });

  it('editar sem trocar o esporte não grava o campo nem consulta inscritos', async () => {
    h.getDoc.mockResolvedValue(modalidade({ name: 'Duplas' }));
    await updateModality('mod1', { name: 'Duplas B', sport: SPORT.PICKLEBALL }, {});
    expect(h.getDocs).not.toHaveBeenCalled();
    expect(h.updateDoc.mock.calls[0][1]).not.toHaveProperty('sport');
  });

  it('modalidade vazia troca de esporte; voltar ao pickleball apaga a marca', async () => {
    emUso({ inscricoes: [{ status: 'cancelled' }] });
    h.getDoc.mockResolvedValue(modalidade({ name: 'Duplas' }));
    await updateModality('mod1', { sport: SPORT.PADEL, dupr_submit: true }, {});
    expect(h.updateDoc.mock.calls[0][1]).toMatchObject({ sport: SPORT.PADEL, dupr_submit: null, team_config: null });

    h.getDoc.mockResolvedValue(modalidade({ name: 'Duplas', sport: SPORT.PADEL }));
    await updateModality('mod1', { sport: SPORT.PICKLEBALL, dupr_submit: true }, {});
    expect(h.updateDoc.mock.calls[1][1]).toMatchObject({ sport: null, dupr_submit: true });
  });

  it('com inscrito ou com jogo, o esporte não muda mais', async () => {
    h.getDoc.mockResolvedValue(modalidade({ name: 'Duplas' }));
    emUso({ inscricoes: [{ status: 'confirmed' }] });
    await expect(updateModality('mod1', { sport: SPORT.TENNIS }, {})).rejects.toThrow(/esporte não muda mais/);
    emUso({ jogos: [{ id: 'j1' }] });
    await expect(updateModality('mod1', { sport: SPORT.TENNIS }, {})).rejects.toThrow(/esporte não muda mais/);
    expect(h.updateDoc).not.toHaveBeenCalled();
  });
});
