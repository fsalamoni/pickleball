/**
 * 🐞 Sem conexão o `commit` do Firestore não termina nem falha, e o botão do
 * aviso ficava em "Registrando…" para sempre. O aceite agora vale no aparelho
 * na hora, o aviso segue em segundos e a escrita fica na fila.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

const recordConsents = vi.fn();
vi.mock('../services/consentService.js', () => ({
  recordConsents: (...a) => recordConsents(...a),
  listMyConsents: vi.fn(),
}));
vi.mock('@/core/lib/FirebaseAuthContext', () => ({ useAuth: () => ({ user: null }) }));
vi.mock('@/core/lib/logger', () => ({ logger: { warn: vi.fn(), error: vi.fn() } }));

const { acceptConsentsNow, readLocalConsents } = await import('./useConsents.js');

const user = { uid: 'u1' };
const docs = [{ key: 'termos-de-uso', version: 1, title: 'Termos' }, { key: 'privacidade', version: 2, title: 'Privacidade' }];

beforeEach(() => {
  recordConsents.mockReset();
  window.localStorage.clear();
});

describe('acceptConsentsNow', () => {
  it('servidor confirmou: devolve o gravado e guarda o aceite no aparelho', async () => {
    recordConsents.mockResolvedValue([{ id: 'u1_termos-de-uso' }]);
    await expect(acceptConsentsNow(user, docs, 50)).resolves.toEqual([{ id: 'u1_termos-de-uso' }]);
    expect(readLocalConsents('u1')).toEqual([
      { doc_key: 'termos-de-uso', version: 1 },
      { doc_key: 'privacidade', version: 2 },
    ]);
  });

  it('⭐ sem rede (commit que nunca termina): segue em segundos, com o aceite valendo no aparelho', async () => {
    recordConsents.mockReturnValue(new Promise(() => {}));
    const gravados = await acceptConsentsNow(user, docs, 20);
    expect(gravados.map((r) => [r.id, r.doc_key, r.version])).toEqual([
      ['u1_termos-de-uso', 'termos-de-uso', 1],
      ['u1_privacidade', 'privacidade', 2],
    ]);
    expect(readLocalConsents('u1')).toHaveLength(2);
  });

  it('recusa de verdade (regra) é erro e NÃO vale no aparelho', async () => {
    recordConsents.mockRejectedValue(new Error('permission-denied'));
    await expect(acceptConsentsNow(user, docs, 50)).rejects.toThrow('permission-denied');
    expect(readLocalConsents('u1')).toEqual([]);
  });

  it('o aceite guardado é por conta (tablet compartilhado) e nunca desce de versão', async () => {
    recordConsents.mockResolvedValue([]);
    await acceptConsentsNow(user, [{ key: 'privacidade', version: 3 }], 50);
    await acceptConsentsNow(user, [{ key: 'privacidade', version: 2 }], 50);
    expect(readLocalConsents('u1')).toEqual([{ doc_key: 'privacidade', version: 3 }]);
    expect(readLocalConsents('u2')).toEqual([]);
  });
});
