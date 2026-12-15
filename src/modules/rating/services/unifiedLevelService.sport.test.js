/**
 * O nível de cada participante num dia de OUTRO esporte (docs/62 §5D): sai do
 * nível que a pessoa declarou NAQUELE esporte, e o de pickleball nunca entra.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SPORT } from '@/core/domain/sports';
import { sportLevelValue } from '@/core/domain/sportLevels';

const h = vi.hoisted(() => ({ getDocs: vi.fn(), perfis: {} }));

vi.mock('@/core/config/firebase', () => ({ db: {} }));
vi.mock('@/core/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));
vi.mock('firebase/firestore', () => ({
  collection: vi.fn((_db, name) => ({ name })),
  documentId: vi.fn(() => '__id__'),
  query: vi.fn((c, w) => ({ col: c.name, ids: w.value })),
  where: vi.fn((field, op, value) => ({ field, op, value })),
  getDocs: h.getDocs,
}));

const { fetchUnifiedLevelsByParticipant } = await import('./unifiedLevelService.js');

const gente = [
  { id: 'p1', user_id: 'u1' }, { id: 'p2', user_id: 'u2' }, { id: 'p3', user_id: 'u3' },
  { id: 'p4', user_id: 'u4' }, { id: 'convidado', user_id: null },
];

beforeEach(() => {
  vi.clearAllMocks();
  h.perfis = {
    // Joga padel e declarou; tem DUPR de pickleball, que não pode entrar aqui.
    u1: { sports: [SPORT.PICKLEBALL, SPORT.PADEL], sport_levels: { padel: 'c5' }, dupr_rating: 5.5, level: 'advanced' },
    u2: { sports: [SPORT.PADEL], sport_levels: { padel: 'pro' } },
    // Só pickleball: num dia de padel, nível desconhecido.
    u3: { dupr_rating: 4.2, level: 'intermediate' },
    // Nível de padel largado no cadastro (tirou o esporte da lista): não vale.
    u4: { sports: [SPORT.TENNIS], sport_levels: { padel: 'c1', tennis: 'c3' } },
  };
  h.getDocs.mockImplementation(async (q) => ({
    docs: q.col === 'athlete_profiles'
      ? q.ids.filter((id) => h.perfis[id]).map((id) => ({ id, data: () => h.perfis[id] }))
      : [],
  }));
});

describe('fetchUnifiedLevelsByParticipant — dia de outro esporte', () => {
  it('⭐ devolve o nível declarado NAQUELE esporte; quem não declarou fica sem nível', async () => {
    const niveis = await fetchUnifiedLevelsByParticipant(gente, { sport: SPORT.PADEL });
    expect(niveis).toEqual({
      p1: sportLevelValue(SPORT.PADEL, 'c5'),
      p2: 8,
    });
  });

  it('lê só o perfil público, uma vez (nenhum ranking de pickleball é consultado)', async () => {
    await fetchUnifiedLevelsByParticipant(gente, { sport: SPORT.PADEL });
    expect(h.getDocs.mock.calls.map((c) => c[0].col)).toEqual(['athlete_profiles']);
  });

  it('cada esporte olha o seu: o mesmo perfil num dia de tênis', async () => {
    const niveis = await fetchUnifiedLevelsByParticipant(gente, { sport: SPORT.TENNIS });
    expect(niveis).toEqual({ p4: sportLevelValue(SPORT.TENNIS, 'c3') });
  });

  it('⭐ dia de pickleball, ou sem o dia: a régua unificada de sempre', async () => {
    const [semDia, pickle] = await Promise.all([
      fetchUnifiedLevelsByParticipant(gente),
      fetchUnifiedLevelsByParticipant(gente, { sport: SPORT.PICKLEBALL }),
    ]);
    expect(semDia).toEqual(pickle);
    expect(semDia.p1).toBe(5.5);
    expect(semDia.p3).toBe(4.2);
    expect(new Set(h.getDocs.mock.calls.map((c) => c[0].col))).toEqual(
      new Set(['athlete_profiles', 'player_skill_ratings', 'player_ratings']),
    );
  });

  it('perfil fora do ar: ninguém tem nível e o sorteio segue', async () => {
    h.getDocs.mockRejectedValue(new Error('sem rede'));
    await expect(fetchUnifiedLevelsByParticipant(gente, { sport: SPORT.PADEL })).resolves.toEqual({});
  });
});
