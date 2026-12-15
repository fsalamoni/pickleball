/**
 * 🐞 O atleta que não gere a arena nunca pôde listar `arena_bookings` por
 * arena (a regra recusa). `listArenaBookings` cai na ocupação do servidor e
 * devolve INTEIRAS as reservas de quem pergunta.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const getDocs = vi.fn();
const chamada = vi.fn();

vi.mock('@/core/config/firebase', () => ({
  db: {}, functions: {}, auth: { currentUser: { uid: 'eu' } },
}));
vi.mock('firebase/firestore', async (orig) => ({
  ...(await orig()),
  collection: vi.fn(() => ({})),
  where: vi.fn((campo, _op, valor) => ({ campo, valor })),
  query: vi.fn((_c, filtro) => filtro),
  getDocs: (...a) => getDocs(...a),
}));
vi.mock('firebase/functions', () => ({ httpsCallable: vi.fn(() => chamada) }));

const { listArenaBookings } = await import('./bookingService.js');

const snap = (docs) => ({ docs: docs.map((d) => ({ id: d.id, data: () => d })) });
const negado = Object.assign(new Error('negado'), { code: 'permission-denied' });

describe('listArenaBookings', () => {
  beforeEach(() => { getDocs.mockReset(); chamada.mockReset(); });

  it('quem gere a arena lê direto, sem chamar o servidor', async () => {
    getDocs.mockResolvedValueOnce(snap([{ id: 'r1', athlete_name: 'Ana' }]));
    expect(await listArenaBookings('arena-gestor')).toEqual([{ id: 'r1', athlete_name: 'Ana' }]);
    expect(chamada).not.toHaveBeenCalled();
  });

  it('recusado pela regra: ocupação do servidor + as próprias reservas inteiras', async () => {
    getDocs.mockImplementation(async (q) => {
      if (q.campo === 'arena_id') throw negado;
      return snap([{ id: 'minha', participants: [{ user_id: 'x' }] }]);
    });
    chamada.mockResolvedValue({ data: { bookings: [{ id: 'minha', slots: [] }, { id: 'outra', slots: [] }] } });

    const r = await listArenaBookings('arena-atleta');
    expect(r).toEqual([{ id: 'minha', participants: [{ user_id: 'x' }] }, { id: 'outra', slots: [] }]);
    expect(chamada).toHaveBeenCalledWith({ arenaId: 'arena-atleta' });

    // Da segunda vez não tenta de novo a leitura que a regra recusa.
    getDocs.mockClear();
    await listArenaBookings('arena-atleta');
    expect(getDocs.mock.calls.every(([q]) => q.campo !== 'arena_id')).toBe(true);
  });

  it('falha que não é de permissão continua sendo falha', async () => {
    getDocs.mockRejectedValueOnce(new Error('rede'));
    await expect(listArenaBookings('arena-rede')).rejects.toThrow('rede');
  });
});
