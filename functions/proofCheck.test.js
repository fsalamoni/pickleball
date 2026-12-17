/**
 * O robô conferidor (docs/64 §8b): lê no momento da escolha do arquivo, avisa
 * o que não bate, guarda a leitura e o envio a leva para o comprovante, com o
 * valor final. Só o próprio arquivo, só com a flag, com limite de leituras.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const C = require('./proofCheck.js');
const F = require('./eventFinance.js');
const { createFakeDb, FakeFieldValue } = require('../tests/fakes/fakeFirestore.cjs');

const NOW = Date.parse('2026-12-17T20:00:00-03:00');
const E2E = 'E1820360020261217173212345678901';
const TEXTO = `Comprovante\n17/12/2026\nValor R$ 100,00\nChave Pix\nfgp@exemplo.com.br\nFederação Gaúcha\n${E2E}`;

function falsoBucket() {
  const meta = (p) => [{ size: 2000, contentType: p.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg', md5Hash: `md5-${p}` }];
  return { file: (p) => ({ getMetadata: async () => meta(p), download: async () => [Buffer.from('x')], delete: async () => {} }) };
}
const ctx = (db) => ({ db, now: NOW, bucket: falsoBucket(), FieldValue: FakeFieldValue, Timestamp: { fromMillis: (ms) => ({ ms }) }, logger: { info() {}, warn() {} } });
const linha = [{ cat: 'r1', qty: 1, price_cents: 10000 }];
const due = (uid) => ({ target_key: 'tournament_t1', target_kind: 'tournament', target_id: 't1', payer_uid: uid, lines: linha });
function cenario({ robo = true } = {}) {
  return createFakeDb({
    'platform_settings/global': { feature_flags: { tournament_bag: true, payment_proof_check: robo } },
    'tournaments/t1': { name: 'Aberto', status: 'open_registration', payment_deadline_ms: NOW + 86400000 * 5 },
    'event_finance/tournament_t1': { enabled: true, target_kind: 'tournament', target_id: 't1', pix_key: 'fgp@exemplo.com.br', receiver_name: 'Federação Gaúcha' },
    'event_dues/tournament_t1__ana': due('ana'),
    'event_dues/tournament_t1__bia': due('bia'),
  });
}
const alvo = { kind: 'tournament', id: 't1' };
const extrair = (texto) => async () => ({ texto, method: 'pdf' });
const ler = (db, uid, path, valor, texto = TEXTO) => C.check(ctx(db), { uid }, { ...alvo, path, amount_cents: valor }, { extrair: extrair(texto) });

describe('robô conferidor', () => {
  it('flag desligada: não lê nada', async () => {
    await expect(ler(cenario({ robo: false }), 'ana', 'uploads/ana/private/evento/a.pdf', 10000)).rejects.toThrow(/não está disponível/);
  });

  it('só o arquivo da própria pasta', async () => {
    await expect(ler(cenario(), 'ana', 'uploads/bia/private/evento/a.pdf', 10000)).rejects.toThrow(/Comprovante inválido/);
  });

  it('valor diferente avisa; o envio com o valor certo leva a leitura sem o aviso', async () => {
    const db = cenario();
    const path = 'uploads/ana/private/evento/a.pdf';
    const r = await ler(db, 'ana', path, 8000);
    expect(r.check.status).toBe('diverge');
    expect(r.check.issues).toContain('amount_differs');
    expect(r.check.amount_cents).toBe(10000);
    expect(r.check.key_match).toBe(true);
    const env = await F.finance(ctx(db), { uid: 'ana' }, { ...alvo, action: 'declare', proofs: [{ path, amount_cents: 10000 }] });
    const p = env.due.proofs[0];
    expect(p.check).toMatchObject({ status: 'ok', issues: [], amount_cents: 10000, has_e2e: true, method: 'pdf' });
    expect(p.check.e2e).toBeUndefined();
    const doc = db.store.docs.get('event_dues/tournament_t1__ana');
    expect(doc.e2e_ids).toEqual([E2E]);
    expect(doc.proof_checks).toEqual({});
  });

  it('o mesmo Pix (E2E) em outra participação é apontado', async () => {
    const db = cenario();
    await ler(db, 'ana', 'uploads/ana/private/evento/a.pdf', 10000);
    await F.finance(ctx(db), { uid: 'ana' }, { ...alvo, action: 'declare', proofs: [{ path: 'uploads/ana/private/evento/a.pdf', amount_cents: 10000 }] });
    const r = await ler(db, 'bia', 'uploads/bia/private/evento/b.jpg', 10000);
    expect(r.check.issues).toContain('e2e_reused');
    expect(r.check.status).toBe('diverge');
  });

  it('arquivo ilegível vira "não deu para ler"; tirar o comprovante tira o E2E', async () => {
    const db = cenario();
    const r = await ler(db, 'ana', 'uploads/ana/private/evento/c.jpg', 10000, '');
    expect(r.check.status).toBe('unreadable');
    await ler(db, 'ana', 'uploads/ana/private/evento/a.pdf', 10000);
    const env = await F.finance(ctx(db), { uid: 'ana' }, { ...alvo, action: 'declare', proofs: [{ path: 'uploads/ana/private/evento/a.pdf', amount_cents: 10000 }] });
    await F.finance(ctx(db), { uid: 'ana' }, { ...alvo, action: 'proof_remove', proofId: env.due.proofs[0].id });
    expect(db.store.docs.get('event_dues/tournament_t1__ana').e2e_ids).toEqual([]);
  });

  it('passou do limite de leituras: segue sem leitura', async () => {
    const db = cenario();
    db.store.docs.set('event_dues/tournament_t1__ana', { ...due('ana'), proof_checks_n: C.LEITURAS_MAX });
    const r = await ler(db, 'ana', 'uploads/ana/private/evento/a.pdf', 10000);
    expect(r).toMatchObject({ ok: true, check: null, limit: true });
  });
});
