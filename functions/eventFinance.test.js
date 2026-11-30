/**
 * Financeiro do evento no SERVIDOR contra um Firestore falso: a régua tem a
 * mesma cópia na tela; quem participa escolhe a própria participação e só
 * INFORMA o pagamento; organização e tesoureiros registram, estornam (sem
 * apagar), dispensam e cancelam com motivo; o resumo e a transparência não
 * expõem quem pagou o quê; e quem não é do evento não lê nada.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import * as C from '@/modules/events/domain/finance.js';

const require = createRequire(import.meta.url);
const F = require('./eventFinance.js');
const S = require('./eventFinancePolicy.js');
const { createFakeDb, FakeFieldValue } = require('../tests/fakes/fakeFirestore.cjs');

const NOW = Date.UTC(2026, 10, 30, 15, 0, 0);
const ORG = { uid: 'org' };
const membro = (uid) => ({ [`club_members/c1_${uid}`]: { club_id: 'c1', user_id: uid, role: 'member' }, [`users/${uid}`]: { full_name: uid.toUpperCase() } });

function cenario(flag = true) {
  return createFakeDb({
    'platform_settings/global': { feature_flags: { event_finance: flag } },
    'users/org': { platform_name: 'Organizador' },
    'club_events/ev1': { club_id: 'c1', created_by: 'org', title: 'Churrasco', visibility: 'public' },
    'club_members/c1_org': { club_id: 'c1', user_id: 'org', role: 'member' },
    ...membro('ana'), ...membro('bia'), ...membro('tes'),
    'users/fora': { full_name: 'Fora' },
  });
}
const ARQ = { 'uploads/ana/private/evento/abc.pdf': { bytes: Buffer.from('PDF'), meta: { size: 3, contentType: 'application/pdf' } } };
const bucket = { file: (p) => ({ getMetadata: async () => (ARQ[p] ? [ARQ[p].meta] : Promise.reject(new Error('404'))), download: async () => [ARQ[p].bytes] }) };
const ctx = (db, now = NOW) => ({ db, now, bucket, FieldValue: FakeFieldValue, Timestamp: { fromMillis: (ms) => ({ ms }) }, logger: { info() {}, warn() {} } });
const chamar = (db, actor, data, now = NOW) => F.finance(ctx(db, now), actor, { kind: 'club_event', id: 'ev1', ...data });
const avisos = (db, uid) => [...db.store.docs.entries()].filter(([p, d]) => p.startsWith('notifications/') && d.user_id === uid).map(([, d]) => d);
const auditorias = (db) => [...db.store.docs.entries()].filter(([p]) => p.startsWith('audit_logs/')).map(([, d]) => d.action);

const AJUSTES = {
  enabled: true, pix_key: 'org@pix.com', receiver_name: 'Org', city: 'Recife', instructions: 'Até sexta.',
  categories: [
    { id: 'joga', name: 'Adulto que joga', price_cents: 6000, kind: 'adult', plays: true },
    { id: 'naojoga', name: 'Adulto que não joga', price_cents: 4000, kind: 'adult', plays: false },
    { id: 'crianca', name: 'Criança', price_cents: 0, kind: 'child', plays: false },
  ],
  extras: [{ id: 'camisa', name: 'Camiseta', price_cents: 5000, options: ['P', 'M', 'G'] }],
  pay_by_ms: NOW + 86400000,
  treasurers: ['tes'],
  transparency: 'staff',
};
const ligar = (db, extra = {}) => chamar(db, ORG, { action: 'save', settings: { ...AJUSTES, ...extra } });

describe('régua do financeiro', () => {
  it('cliente e servidor têm a mesma régua', () => {
    ['CATEGORIES_MAX', 'EXTRAS_MAX', 'OPTIONS_MAX', 'TREASURERS_MAX', 'QTY_MAX', 'PRICE_MAX_CENTS', 'CATEGORY_KINDS', 'PAY_METHODS', 'TRANSPARENCY', 'DUE_STATUS', 'STATUS_ORDER']
      .forEach((k) => expect(S[k], k).toEqual(C[k]));
    const ajustes = [AJUSTES, { enabled: true }, { categories: [{ id: 'X!', name: 'a', price_cents: 1 }] }, { categories: [{ id: 'a', name: '', price_cents: 1 }] },
      { categories: [{ id: 'a', name: 'A', price_cents: -1 }] }, { extras: [{ id: 'e', name: 'E', price_cents: 10, options: ['  p ', 'p', 'M'] }] }, { transparency: 'todos', pay_by_ms: 'x' }];
    ajustes.forEach((a) => expect(S.normalizeFinance(a)).toEqual(C.normalizeFinance(a)));
    const cfg = S.normalizeFinance(AJUSTES).settings;
    const escolhas = [
      { lines: [{ cat: 'joga', qty: 1 }, { cat: 'joga', qty: 2 }, { cat: 'crianca', qty: 1 }], extras: [{ id: 'camisa', option: 'M', qty: 2 }] },
      { lines: [] }, { lines: [{ cat: 'nada', qty: 1 }] }, { lines: [{ cat: 'joga', qty: 0 }] },
      { lines: [{ cat: 'joga', qty: 1 }], extras: [{ id: 'camisa', option: 'XG', qty: 1 }] },
    ];
    escolhas.forEach((e) => expect(S.normalizeSelection(cfg, e)).toEqual(C.normalizeSelection(cfg, e)));
    const dues = [
      { lines: [{ cat: 'joga', qty: 2, price_cents: 6000 }], extras: [{ id: 'camisa', option: 'M', qty: 1, price_cents: 5000 }], payments: [{ amount_cents: 5000 }] },
      { lines: [{ cat: 'crianca', qty: 1, price_cents: 0 }] },
      { lines: [{ cat: 'joga', qty: 1, price_cents: 6000 }], adjust_cents: -1000, declared_ms: 1 },
      { lines: [{ cat: 'joga', qty: 1, price_cents: 6000 }], payments: [{ amount_cents: 6000, reverted_ms: 2 }], waived: true },
      { lines: [{ cat: 'joga', qty: 1, price_cents: 6000 }], cancelled: true, payments: [{ amount_cents: 1000 }] },
    ];
    dues.forEach((d) => {
      ['dueAmount', 'paidCents', 'dueStatus', 'dueBalance'].forEach((fn) => expect(S[fn](d), fn).toEqual(C[fn](d)));
      expect(S.dueOverdue(d, cfg, NOW + 2 * 86400000)).toEqual(C.dueOverdue(d, cfg, NOW + 2 * 86400000));
    });
    expect(S.financeSummary(dues, cfg, NOW)).toEqual(C.financeSummary(dues, cfg, NOW));
    expect(S.sortDues(dues.map((d, i) => ({ ...d, payer_name: `p${i}` })))).toEqual(C.sortDues(dues.map((d, i) => ({ ...d, payer_name: `p${i}` }))));
  });

  it('contas: parcial, gratuito, desconto que não fica negativo, estorno não conta', () => {
    expect(S.dueAmount({ lines: [{ qty: 1, price_cents: 1000 }], adjust_cents: -5000 })).toBe(0);
    expect(S.dueStatus({ lines: [{ qty: 1, price_cents: 0 }] })).toBe('paid');
    expect(S.dueStatus({ lines: [{ qty: 1, price_cents: 1000 }], payments: [{ amount_cents: 400 }] })).toBe('partial');
    expect(S.dueStatus({ lines: [{ qty: 1, price_cents: 1000 }], payments: [{ amount_cents: 1000, reverted_ms: 1 }] })).toBe('open');
    expect(C.dueStatusLabel({ lines: [{ qty: 1, price_cents: 0 }] })).toBe('Gratuito');
    expect(S.normalizeFinance({ enabled: true }).error).toMatch(/ao menos uma categoria/);
  });

  it('a sugestão inicial põe a pessoa e os acompanhantes nas categorias do tipo deles', () => {
    const cfg = S.normalizeFinance(AJUSTES).settings;
    expect(C.suggestSelection(cfg, [{ kind: 'adult' }, { kind: 'child' }, { kind: 'child' }]))
      .toEqual({ lines: [{ cat: 'joga', qty: 2 }, { cat: 'crianca', qty: 2 }], extras: [] });
  });

  it('o Pix sai com o que FALTA pagar e some sem saldo', () => {
    const cfg = S.normalizeFinance(AJUSTES).settings;
    const due = { id: 'club_event_ev1__ana', lines: [{ qty: 1, price_cents: 6000 }], payments: [{ amount_cents: 1000 }] };
    expect(C.duePixPayload(due, cfg)).toContain('540550.00');
    expect(C.duePixPayload({ ...due, payments: [{ amount_cents: 6000 }] }, cfg)).toBeNull();
    expect(C.duePixPayload(due, { ...cfg, pix_key: '' })).toBeNull();
  });
});

describe('financeiro do evento no servidor', () => {
  it('com a flag desligada nada funciona; quem não é do clube não lê', async () => {
    await expect(chamar(cenario(false), ORG, { action: 'get' })).rejects.toThrow(/não está disponível/);
    const db = cenario();
    await ligar(db);
    await expect(chamar(db, { uid: 'fora' }, { action: 'get' })).rejects.toThrow(/não tem acesso/);
  });

  it('só quem organiza configura; o evento ganha o sinal finance_on e a auditoria', async () => {
    const db = cenario();
    await expect(chamar(db, { uid: 'ana' }, { action: 'save', settings: AJUSTES })).rejects.toThrow(/Só quem organiza/);
    await ligar(db);
    expect(db.store.docs.get('club_events/ev1').finance_on).toBe(true);
    expect(auditorias(db)).toContain('event_finance_saved');
  });

  it('desligado: quem participa recebe só "desligado"; a organização vê os ajustes', async () => {
    const db = cenario();
    await ligar(db, { enabled: false });
    expect((await chamar(db, { uid: 'ana' }, { action: 'get' })).settings).toEqual({ enabled: false });
    expect((await chamar(db, ORG, { action: 'get' })).settings.categories).toHaveLength(3);
    await expect(chamar(db, { uid: 'ana' }, { action: 'choose', lines: [{ cat: 'joga', qty: 1 }] })).rejects.toThrow(/não usa o financeiro/);
  });

  it('a pessoa escolhe, informa o pagamento com comprovante, e a organização confirma', async () => {
    const db = cenario();
    await ligar(db);
    const r = await chamar(db, { uid: 'ana' }, { action: 'choose', lines: [{ cat: 'joga', qty: 1 }, { cat: 'crianca', qty: 1 }], extras: [{ id: 'camisa', option: 'M', qty: 1 }] });
    expect(r.due.amount_cents).toBe(11000);
    expect(r.due.status).toBe('open');
    const v = (await chamar(db, { uid: 'ana' }, { action: 'get' }));
    expect(v.dues).toBeUndefined();
    expect(v.settings.treasurers).toBeUndefined();
    expect(v.my.amount_cents).toBe(11000);

    await expect(chamar(db, { uid: 'ana' }, { action: 'declare', proof: { path: 'uploads/bia/private/evento/x.pdf' } })).rejects.toThrow(/Comprovante inválido/);
    const d = await chamar(db, { uid: 'ana' }, { action: 'declare', note: 'paguei ontem', proof: { path: 'uploads/ana/private/evento/abc.pdf', name: 'c.pdf' } });
    expect(d.due.status).toBe('declared');
    expect(d.due.has_proof).toBe(true);
    expect(avisos(db, 'org')).toHaveLength(1);
    expect(avisos(db, 'tes')).toHaveLength(1);

    // A pessoa nunca se marca como paga.
    await expect(chamar(db, { uid: 'ana' }, { action: 'pay', dueId: 'club_event_ev1__ana', amount_cents: 11000, method: 'pix' })).rejects.toThrow(/Só a organização/);
    // O tesoureiro abre o comprovante (auditado) e confirma em duas partes.
    const pf = await chamar(db, { uid: 'tes' }, { action: 'proof', dueId: 'club_event_ev1__ana' });
    expect(Buffer.from(pf.base64, 'base64').toString()).toBe('PDF');
    expect(auditorias(db)).toContain('event_finance_proof_view');
    await expect(chamar(db, { uid: 'bia' }, { action: 'proof', dueId: 'club_event_ev1__ana' })).rejects.toThrow(/Só a organização/);
    const p1 = await chamar(db, { uid: 'tes' }, { action: 'pay', dueId: 'club_event_ev1__ana', amount_cents: 5000, method: 'pix' });
    expect(p1.due.status).toBe('partial');
    expect(p1.due.balance_cents).toBe(6000);
    const p2 = await chamar(db, ORG, { action: 'pay', dueId: 'club_event_ev1__ana', amount_cents: 6000, method: 'cash', note: 'na hora' });
    expect(p2.due.status).toBe('paid');
    expect(avisos(db, 'ana').map((a) => a.title)).toEqual(expect.arrayContaining([expect.stringMatching(/em parte/), expect.stringMatching(/confirmado/)]));

    // Estorno: exige motivo, fica marcado e a situação volta.
    await expect(chamar(db, ORG, { action: 'revert', dueId: 'club_event_ev1__ana', paymentId: p2.due.payments[1].id, reason: '' })).rejects.toThrow(/motivo/);
    const rv = await chamar(db, ORG, { action: 'revert', dueId: 'club_event_ev1__ana', paymentId: p2.due.payments[1].id, reason: 'lançado em dobro' });
    expect(rv.due.status).toBe('partial');
    expect(rv.due.payments).toHaveLength(2);
    expect(rv.due.payments[1].reverted_ms).toBe(NOW);
  });

  it('a organização monta a participação de quem não tem conta, com desconto e motivo; dispensa e cancela', async () => {
    const db = cenario();
    await ligar(db);
    await expect(chamar(db, ORG, { action: 'staff_set', payer_name: 'Tio Zé', lines: [{ cat: 'joga', qty: 1 }], adjust_cents: -1000 })).rejects.toThrow(/motivo/);
    const r = await chamar(db, ORG, { action: 'staff_set', payer_name: 'Tio Zé', lines: [{ cat: 'joga', qty: 1 }], adjust_cents: -1000, adjust_reason: 'aniversariante' });
    expect(r.due.amount_cents).toBe(5000);
    expect(r.due.has_account).toBe(false);
    const w = await chamar(db, ORG, { action: 'waive', dueId: r.due.id, reason: 'convidado' });
    expect(w.due.status).toBe('waived');
    await expect(chamar(db, ORG, { action: 'pay', dueId: r.due.id, amount_cents: 100, method: 'pix' })).rejects.toThrow(/Reabra/);
    expect((await chamar(db, ORG, { action: 'reopen', dueId: r.due.id })).due.status).toBe('open');
    expect((await chamar(db, ORG, { action: 'cancel', dueId: r.due.id, reason: 'desistiu' })).due.status).toBe('cancelled');
    const g = await chamar(db, ORG, { action: 'get' });
    expect(g.summary.by_status.cancelled).toBe(1);
    expect(g.summary.expected_cents).toBe(0);
  });

  it('transparência: quem participa vê só os totais, nunca a lista', async () => {
    const db = cenario();
    await ligar(db, { transparency: 'participants' });
    await chamar(db, { uid: 'ana' }, { action: 'choose', lines: [{ cat: 'joga', qty: 1 }] });
    const v = await chamar(db, { uid: 'bia' }, { action: 'get' });
    expect(v.summary).toEqual({ people: 1, expected_cents: 6000, received_cents: 0 });
    expect(v.dues).toBeUndefined();
  });

  it('exportação e limpeza', async () => {
    const db = cenario();
    await ligar(db);
    await chamar(db, { uid: 'ana' }, { action: 'choose', lines: [{ cat: 'joga', qty: 1 }] });
    const m = await F.finance(ctx(db), { uid: 'ana' }, { action: 'mine' });
    expect(m.dues).toHaveLength(1);
    await F.cleanupFinance(ctx(db), 'club_event_ev1');
    expect([...db.store.docs.keys()].filter((k) => k.startsWith('event_dues/') || k.startsWith('event_finance/'))).toEqual([]);
  });
});
