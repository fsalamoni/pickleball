/**
 * O espelho público sai do `users/{uid}` GRAVADO, não do perfil na memória da
 * tela (caso real: o diretório mostrava o começo do e-mail no lugar do nome).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const writes = [];
let gravado = null;
vi.mock('@/core/config/firebase', () => ({ db: {} }));
vi.mock('@/core/services/auditService', () => ({ createAuditLog: vi.fn() }));
vi.mock('firebase/firestore', () => ({
  doc: (...p) => p.slice(1).join('/'),
  collection: () => ({}),
  query: () => ({}),
  where: () => ({}),
  getDocs: async () => ({ docs: [{ data: () => ({ club_id: 'c1', club_name: 'Clube' }) }] }),
  getDoc: async () => {
    if (gravado instanceof Error) throw gravado;
    return { exists: () => gravado != null, data: () => gravado };
  },
  setDoc: async (ref, data) => writes.push([ref, data]),
  serverTimestamp: () => 'TS',
  deleteField: () => 'DEL',
  deleteDoc: vi.fn(),
  writeBatch: vi.fn(),
}));

const { syncAthleteProfile, restoreAthleteProfileFromUserDoc } = await import('./athleteService.js');
const USER = { uid: 'u1', email: 'vicente.bcosta@icloud.com' };

beforeEach(() => { writes.length = 0; gravado = null; });

describe('syncAthleteProfile', () => {
  it('⭐ o nome e o DUPR gravados vencem o perfil velho da memória', async () => {
    gravado = { platform_name: 'Vicente Borges da Costa', dupr_rating: 3.026 };
    await syncAthleteProfile(USER, { platform_name: '' });
    expect(writes[0][0]).toBe('athlete_profiles/u1');
    expect(writes[0][1]).toMatchObject({ platform_name: 'Vicente Borges da Costa', dupr_rating: 3.026 });
  });
  it('leitura do cadastro falhando: usa o perfil recebido, como antes', async () => {
    gravado = new Error('offline');
    await syncAthleteProfile(USER, { platform_name: 'Nome da tela' });
    expect(writes[0][1].platform_name).toBe('Nome da tela');
  });
});

describe('restoreAthleteProfileFromUserDoc', () => {
  it('mantém os clubes no espelho (antes gravava a lista vazia)', async () => {
    gravado = { platform_name: 'Vicente Borges da Costa' };
    await restoreAthleteProfileFromUserDoc('u1', { uid: 'adm' });
    expect(writes[0][1]).toMatchObject({ club_ids: ['c1'] });
  });
});
