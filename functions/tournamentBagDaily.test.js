/**
 * A varredura diária da sacola (docs/64 §9): "hoje é o último dia" só para quem
 * ainda deve (e uma vez), nada com a flag desligada, e o arquivo do comprovante
 * apagado 90 dias depois do torneio, mantendo o registro.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const D = require('./tournamentBagDaily.js');
const F = require('./eventFinance.js');
const { createFakeDb, FakeFieldValue } = require('../tests/fakes/fakeFirestore.cjs');

// 2026-12-20, 8h em Brasília.
const NOW = Date.parse('2026-12-20T08:00:00-03:00');
const PRAZO = Date.parse('2026-12-20T23:59:00-03:00');
const ctx = (db, now = NOW, bucket = null) => ({ db, now, bucket, FieldValue: FakeFieldValue, Timestamp: { fromMillis: (ms) => ({ ms }) }, logger: { info() {}, warn() {} } });

function falsoBucket(arquivos) {
  const vivos = new Set(arquivos);
  return { vivos, file: (p) => ({ delete: async () => { vivos.delete(p); } }) };
}

const linha = (preco) => [{ cat: 'r1', qty: 1, price_cents: preco }];
function cenario({ flag = true, prazo = PRAZO, extra = {} } = {}) {
  return createFakeDb({
    'platform_settings/global': { feature_flags: { tournament_bag: flag } },
    'tournaments/t1': { name: 'Aberto de Verão', status: 'open_registration', payment_deadline_ms: prazo, starts_at: '2026-12-27' },
    'event_finance/tournament_t1': { enabled: true, target_kind: 'tournament', target_id: 't1' },
    // Deve tudo.
    'event_dues/tournament_t1__ana': { target_key: 'tournament_t1', target_kind: 'tournament', target_id: 't1', payer_uid: 'ana', lines: linha(10000) },
    // Mandou comprovante que cobre o que falta: não precisa do aviso.
    'event_dues/tournament_t1__bia': {
      target_key: 'tournament_t1', target_kind: 'tournament', target_id: 't1', payer_uid: 'bia', lines: linha(10000), declared_ms: NOW - 1000,
      proofs: [{ id: 'p1', path: 'uploads/bia/private/evento/a.pdf', amount_cents: 10000, status: 'pending' }], proof_files: true,
    },
    // Já pagou.
    'event_dues/tournament_t1__caio': { target_key: 'tournament_t1', target_kind: 'tournament', target_id: 't1', payer_uid: 'caio', lines: linha(10000), payments: [{ amount_cents: 10000 }] },
    ...extra,
  });
}
const avisosDe = (db) => [...db.store.docs.keys()].filter((k) => k.startsWith('notifications/'));

describe('último dia para pagar', () => {
  it('avisa só quem ainda deve e não mandou comprovante, uma vez só', async () => {
    const db = cenario();
    const r = await D.daily(ctx(db));
    expect(r.avisos).toEqual({ torneios: 1, avisos: 1 });
    expect(avisosDe(db)).toEqual(['notifications/bag_lastday_tournament_t1_ana']);
    const aviso = db.store.docs.get('notifications/bag_lastday_tournament_t1_ana');
    expect(aviso.link).toBe('/torneios/t1?sacola=1');
    expect(aviso.message).toContain('23:59');
    expect(aviso.origin).toBe('server');
    await D.daily(ctx(db, NOW + 3600000));
    expect(avisosDe(db)).toHaveLength(1);
  });

  it('prazo em outro dia, torneio cancelado ou flag desligada: ninguém é avisado', async () => {
    for (const db of [
      cenario({ prazo: PRAZO + 86400000 }),
      cenario({ extra: { 'tournaments/t1': { name: 'X', status: 'cancelled', payment_deadline_ms: PRAZO } } }),
      cenario({ flag: false }),
    ]) {
      // eslint-disable-next-line no-await-in-loop
      await D.daily(ctx(db));
      expect(avisosDe(db)).toEqual([]);
    }
  });
});

describe('o prazo no financeiro', () => {
  it('depois do prazo o atleta não informa mais o pagamento; antes, sim', async () => {
    const db = cenario();
    const chamar = (now) => F.finance(ctx(db, now), { uid: 'ana' }, { kind: 'tournament', id: 't1', action: 'declare', note: 'paguei' });
    await expect(chamar(PRAZO + 60000)).rejects.toThrow(/prazo para pagar terminou/);
    await expect(chamar(NOW)).resolves.toMatchObject({ ok: true });
  });
});

describe('"Precisa de você" da sacola', () => {
  it('fica com comprovante a verificar, diz o último dia e some com o torneio encerrado', async () => {
    const db = cenario();
    const pend = (uid, banco = db) => F.finance(ctx(banco), { uid }, { action: 'pending' });
    expect((await pend('ana')).items[0]).toMatchObject({ kind: 'tournament', id: 't1', balance_cents: 10000, checking_cents: 0, pay_window: 'last_day' });
    expect((await pend('bia')).items[0]).toMatchObject({ checking_cents: 10000, declared: true });
    expect((await pend('caio')).items).toEqual([]);
    const fim = cenario({ extra: { 'tournaments/t1': { name: 'X', status: 'finished', payment_deadline_ms: PRAZO } } });
    expect((await pend('ana', fim)).items).toEqual([]);
  });
});

describe('arquivo do comprovante apagado 90 dias depois', () => {
  it('antes dos 90 dias guarda; depois apaga o arquivo e mantém o registro', async () => {
    const db = cenario();
    const bucket = falsoBucket(['uploads/bia/private/evento/a.pdf']);
    const dia89 = Date.parse('2027-03-27T08:00:00-03:00');
    expect((await D.daily(ctx(db, dia89, bucket))).limpeza).toEqual({ participacoes: 0, arquivos: 0 });
    expect(bucket.vivos.size).toBe(1);
    const dia91 = Date.parse('2027-03-28T08:00:00-03:00');
    expect((await D.daily(ctx(db, dia91, bucket))).limpeza).toEqual({ participacoes: 1, arquivos: 1 });
    expect(bucket.vivos.size).toBe(0);
    const due = db.store.docs.get('event_dues/tournament_t1__bia');
    expect(due.proof_files).toBe(false);
    expect(due.proofs[0]).toMatchObject({ id: 'p1', amount_cents: 10000, status: 'pending', path: null, purged_ms: dia91 });
    // Abrir o arquivo apagado diz o porquê.
    await expect(F.finance(ctx(db, dia91), { uid: 'bia' }, { kind: 'tournament', id: 't1', action: 'proof', dueId: 'tournament_t1__bia', proofId: 'p1' }))
      .rejects.toThrow(/apagado 90 dias depois/);
  });

  it('torneio sem data não tem "90 dias depois": o arquivo fica', () => {
    expect(D.arquivosVencidos({ name: 'x' }, NOW)).toBe(false);
    expect(D.diaDoTorneio({ starts_at: '2026-12-27T09:00', ends_at: '2026-12-28' })).toBe('2026-12-28');
  });
});
