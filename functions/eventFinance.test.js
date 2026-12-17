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
const apagados = [];
const bucket = {
  file: (p) => ({ getMetadata: async () => (ARQ[p] ? [ARQ[p].meta] : Promise.reject(new Error('404'))), download: async () => [ARQ[p].bytes] }),
  deleteFiles: async ({ prefix }) => { apagados.push(prefix); },
};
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
      { categories: [{ id: 'a', name: 'A', price_cents: -1 }] }, { extras: [{ id: 'e', name: 'E', price_cents: 10, options: ['  p ', 'p', 'M'] }] }, { transparency: 'todos', pay_by_ms: 'x' },
      { extras: [{ id: 'e', name: 'E', price_cents: 10, partner_id: '  p1 ' }, { id: 'f', name: 'F', price_cents: 0, partner_id: '' }] }];
    expect(S.normalizeFinance(ajustes.at(-1)).settings.extras.map((x) => x.partner_id)).toEqual(['p1', undefined]);
    ajustes.forEach((a) => expect(S.normalizeFinance(a)).toEqual(C.normalizeFinance(a)));
    // Imagem do QR Pix (docs/64 §5): só da pasta `uploads/{uid}/pix-qr/` do Storage.
    const qrOk = 'https://firebasestorage.googleapis.com/v0/b/proj.firebasestorage.app/o/uploads%2Fu_1%2Fpix-qr%2F1700-qr.png?alt=media&token=ab-12';
    const qrs = [qrOk, '', '  ', 'https://evil.com/qr.png', qrOk.replace('pix-qr', 'patrocinio'), `${qrOk}"><script>`, 'http://firebasestorage.googleapis.com/x'];
    qrs.forEach((u) => expect(S.normalizeFinance({ ...AJUSTES, pix_qr_url: u })).toEqual(C.normalizeFinance({ ...AJUSTES, pix_qr_url: u })));
    expect(S.normalizeFinance({ ...AJUSTES, pix_qr_url: ` ${qrOk} ` }).settings.pix_qr_url).toBe(qrOk);
    expect(S.normalizeFinance({ ...AJUSTES }).settings.pix_qr_url).toBe('');
    expect(S.normalizeFinance({ ...AJUSTES, pix_qr_url: 'https://evil.com/qr.png' }).error).toMatch(/QR/);
    const cfg = S.normalizeFinance(AJUSTES).settings;
    const escolhas = [
      { lines: [{ cat: 'joga', qty: 1 }, { cat: 'joga', qty: 2 }, { cat: 'crianca', qty: 1 }], extras: [{ id: 'camisa', option: 'M', qty: 2 }] },
      { lines: [] }, { lines: [{ cat: 'nada', qty: 1 }] }, { lines: [{ cat: 'joga', qty: 0 }] },
      { lines: [{ cat: 'joga', qty: 1 }], extras: [{ id: 'camisa', option: 'XG', qty: 1 }] },
    ];
    escolhas.forEach((e) => expect(S.normalizeSelection(cfg, e)).toEqual(C.normalizeSelection(cfg, e)));
    escolhas.forEach((e) => expect(S.normalizeExtras(cfg, e.extras)).toEqual(C.normalizeExtras(cfg, e.extras)));
    const linhas = [{ cat: 'joga', qty: 2 }, { cat: 'crianca', qty: 1 }];
    [[], [{ cat: 'joga', uid: 'u1' }, { cat: 'joga', name: ' Leo  ', email: 'LEO@x.com', id: 'zz' }], [{ cat: 'joga', uid: 'u1' }, { cat: 'joga', uid: 'u1' }],
      [{ cat: 'crianca', name: 'A' }, { cat: 'crianca', name: 'B' }], [{ cat: 'nada', name: 'A' }], [{ cat: 'joga', name: '' }], [{ cat: 'joga', name: 'L', email: 'x@' }],
      [{ cat: 'joga', uid: 'a/b' }], [{ cat: 'joga', name: 'A', id: 'k' }, { cat: 'joga', name: 'B', id: 'k' }]]
      .forEach((pp) => expect(S.normalizePeople(linhas, pp)).toEqual(C.normalizePeople(linhas, pp)));
    const cob = { payer_uid: 'u1', people: [{ uid: 'u1' }, { uid: 'u2' }, { name: 'x' }, { uid: 'u2' }] };
    expect(S.coveredUids(cob)).toEqual(['u2']);
    expect(C.coveredUids(cob)).toEqual(['u2']);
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
    // O prazo em Brasília: o dia do prazo (até a hora) é o último; depois, fechado.
    const prazo = Date.parse('2026-12-20T23:59:00-03:00');
    [[null, 'none'], [prazo, 'open', Date.parse('2026-12-19T12:00:00-03:00')], [prazo, 'last_day', Date.parse('2026-12-20T00:30:00-03:00')],
      [prazo, 'last_day', Date.parse('2026-12-20T23:00:00-03:00')], [prazo, 'closed', Date.parse('2026-12-21T00:00:00-03:00')]]
      .forEach(([p, esperado, agora = NOW]) => {
        expect(S.payWindow(p, agora)).toBe(esperado);
        expect(C.payWindow(p, agora)).toBe(esperado);
      });
    expect(S.sortDues(dues.map((d, i) => ({ ...d, payer_name: `p${i}` })))).toEqual(C.sortDues(dues.map((d, i) => ({ ...d, payer_name: `p${i}` }))));
  });

  it('cliente e servidor têm a mesma conta das contas, do rateio e do fechamento', () => {
    ['CLOSE_DESTINATIONS', 'SPLIT_WEIGHT_MAX', 'CLOSE_NOTE_MAX'].forEach((k) => expect(S[k], k).toEqual(C[k]));
    const cfg = S.normalizeFinance(AJUSTES).settings;
    const ledger = [
      { kind: 'expense', category: 'court', amount_cents: 30000, status: 'posted' },
      { kind: 'expense', category: 'food', amount_cents: 5000, status: 'posted', planned: true },
      { kind: 'income', category: 'sponsorship', amount_cents: 7000, status: 'posted' },
      { kind: 'income', category: 'sales', amount_cents: 1000, status: 'posted', planned: true },
      { kind: 'expense', category: 'court', amount_cents: 99999, status: 'void' },
    ];
    const dues = [
      { id: 'a', lines: [{ cat: 'joga', qty: 2, price_cents: 0 }, { cat: 'crianca', qty: 1, price_cents: 0 }], split_cents: 300, payments: [{ amount_cents: 300 }] },
      { id: 'b', lines: [{ cat: 'joga', qty: 1, price_cents: 6000 }] },
      { id: 'c', lines: [{ cat: 'naojoga', qty: 1, price_cents: 0 }], waived: true },
      { id: 'd', lines: [{ cat: 'joga', qty: 1, price_cents: 0 }], cancelled: true },
    ];
    expect(S.ledgerTotals(ledger)).toEqual(C.ledgerTotals(ledger));
    expect(S.accountsSummary(dues, ledger, cfg, NOW)).toEqual(C.accountsSummary(dues, ledger, cfg, NOW));
    [false, true].forEach((p) => expect(S.splitBase(ledger, p)).toEqual(C.splitBase(ledger, p)));
    [{}, { crianca: 50, joga: '70' }, { joga: 101, naojoga: -1, crianca: 1.5 }].forEach((w) => expect(S.normalizeWeights(cfg.categories, w)).toEqual(C.normalizeWeights(cfg.categories, w)));
    [[0, {}], [10001, { joga: 100, crianca: 50 }], [7, { joga: 0, crianca: 0 }], [12345, { joga: 30, crianca: 70 }]].forEach(([b, w]) => {
      const r = S.splitShares(dues, b, w);
      expect(r).toEqual(C.splitShares(dues, b, w));
      if (r.units) expect(Object.values(r.shares).reduce((x, y) => x + y, 0)).toBe(b);
      expect(r.shares.c).toBe(0);
      expect(r.shares.d).toBe(0);
    });
    const sm = S.accountsSummary(dues, ledger, cfg, NOW);
    [{}, { destination: 'kept' }, { destination: 'other', note: 'x' }, { destination: 'none' }, { destination: 'returned', note: '  devolvido  ' }]
      .forEach((x) => [sm, { ...sm, balance_cents: -5 }].forEach((s) => expect(S.normalizeClosing(x, s)).toEqual(C.normalizeClosing(x, s))));
    expect(S.dueAmount(dues[0])).toBe(300);
    expect(S.dueStatus(dues[0])).toBe('paid');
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
    // Acompanhante adulto que só acompanha vai para a categoria de quem não joga.
    const grupo = [{ kind: 'adult', plays: false, name: 'Leo' }, { kind: 'adult', uid: 'bia', name: 'Bia' }, { kind: 'child' }];
    expect(C.suggestSelection(cfg, grupo).lines).toEqual([{ cat: 'joga', qty: 2 }, { cat: 'naojoga', qty: 1 }, { cat: 'crianca', qty: 1 }]);
    expect(C.suggestPeople(cfg, grupo, { uid: 'ana', name: 'Você' })).toEqual([
      { cat: 'joga', uid: 'ana', name: 'Você' }, { cat: 'naojoga', name: 'Leo' }, { cat: 'joga', uid: 'bia', name: 'Bia' },
    ]);
    // A categoria escolhida na confirmação vale (a de quem paga e a de cada acompanhante).
    const comCat = [{ cat: 'joga', kind: 'adult', plays: false, name: 'Leo' }, { cat: 'sumiu', kind: 'child' }];
    const eu = { cat: 'naojoga', kind: 'adult', plays: false };
    expect(C.suggestSelection(cfg, comCat, eu).lines).toEqual([{ cat: 'naojoga', qty: 1 }, { cat: 'joga', qty: 1 }, { cat: 'crianca', qty: 1 }]);
    expect(C.suggestPeople(cfg, comCat, { ...eu, uid: 'ana', name: 'Você' })[0]).toEqual({ cat: 'naojoga', uid: 'ana', name: 'Você' });
    // O que vai ao servidor: sem linha em branco e só até a quantidade.
    expect(C.peoplePayload([{ cat: 'joga', uid: 'ana', name: 'Você' }, { cat: 'joga', name: ' ' }, { cat: 'joga', name: 'Leo', email: ' l@x.com ' }, { cat: 'joga', name: 'Zé' }], [{ cat: 'joga', qty: 2 }]))
      .toEqual([{ cat: 'joga', uid: 'ana', name: 'Você' }, { cat: 'joga', name: 'Leo', email: 'l@x.com' }]);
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

  it('quem paga diz quem é cada pessoa; ninguém paga duas vezes (docs/59 §6.1)', async () => {
    const db = cenario();
    await ligar(db);
    // Mais pessoas que a quantidade, categoria não escolhida e e-mail errado são recusados.
    await expect(chamar(db, { uid: 'ana' }, { action: 'choose', lines: [{ cat: 'joga', qty: 1 }], people: [{ cat: 'joga', name: 'A' }, { cat: 'joga', name: 'B' }] })).rejects.toThrow(/mais pessoas/);
    await expect(chamar(db, { uid: 'ana' }, { action: 'choose', lines: [{ cat: 'joga', qty: 1 }], people: [{ cat: 'crianca', name: 'A' }] })).rejects.toThrow(/categoria/);
    await expect(chamar(db, { uid: 'ana' }, { action: 'choose', lines: [{ cat: 'joga', qty: 2 }], people: [{ cat: 'joga', name: 'Leo', email: 'leo@' }] })).rejects.toThrow(/E-mail/);
    await expect(chamar(db, { uid: 'ana' }, { action: 'choose', lines: [{ cat: 'joga', qty: 2 }], people: [{ cat: 'joga', uid: 'ninguem' }] })).rejects.toThrow(/não foi encontrada/);
    // Ana paga por ela, pela Bia (conta) e pelo Leo (nome + e-mail); a criança fica sem nome.
    const r = await chamar(db, { uid: 'ana' }, {
      action: 'choose',
      lines: [{ cat: 'joga', qty: 2 }, { cat: 'naojoga', qty: 1 }, { cat: 'crianca', qty: 1 }],
      people: [{ cat: 'joga', uid: 'ana' }, { cat: 'joga', uid: 'bia', name: 'qualquer' }, { cat: 'naojoga', name: 'Leo', email: 'Leo@Mail.com' }],
    });
    expect(r.due.people.map((x) => [x.cat, x.name, x.email])).toEqual([['joga', 'ANA', ''], ['joga', 'BIA', ''], ['naojoga', 'Leo', 'leo@mail.com']]);
    expect(db.store.docs.get('event_dues/club_event_ev1__ana').covered_uids).toEqual(['bia']);
    // A Bia é avisada (uma vez) e vê que a parte dela está na da Ana — sem o valor.
    expect(avisos(db, 'bia').map((a) => a.title)).toEqual(['ANA incluiu você no pagamento do evento "Churrasco"']);
    const vb = await chamar(db, { uid: 'bia' }, { action: 'get' });
    expect(vb.covered_by).toEqual({ payer_name: 'ANA', status: 'open' });
    expect(vb.my).toBeNull();
    // A Bia não escolhe a própria; a organização também não monta uma para ela.
    await expect(chamar(db, { uid: 'bia' }, { action: 'choose', lines: [{ cat: 'joga', qty: 1 }] })).rejects.toThrow(/já está na de ANA/);
    await expect(chamar(db, ORG, { action: 'staff_set', payer_uid: 'bia', lines: [{ cat: 'joga', qty: 1 }] })).rejects.toThrow(/já está na participação de ANA/);
    // Salvar de novo sem `people` mantém quem cabe; reduzir a quantidade tira quem sobrou.
    await chamar(db, { uid: 'ana' }, { action: 'choose', lines: [{ cat: 'joga', qty: 2 }, { cat: 'naojoga', qty: 1 }] });
    expect(avisos(db, 'bia')).toHaveLength(1);
    const menor = await chamar(db, { uid: 'ana' }, { action: 'choose', lines: [{ cat: 'joga', qty: 1 }] });
    expect(menor.due.people.map((x) => x.name)).toEqual(['ANA']);
    expect((await chamar(db, { uid: 'bia' }, { action: 'get' })).covered_by).toBeNull();
    // Quem já tem a própria participação não entra na de outra pessoa.
    await chamar(db, { uid: 'bia' }, { action: 'choose', lines: [{ cat: 'joga', qty: 1 }] });
    await expect(chamar(db, { uid: 'ana' }, { action: 'choose', lines: [{ cat: 'joga', qty: 2 }], people: [{ cat: 'joga', uid: 'bia' }] })).rejects.toThrow(/BIA já tem a própria participação/);
    // Cancelada a da Bia, a Ana a inclui; reabrir a da Bia é recusado (ficaria paga duas vezes).
    await chamar(db, ORG, { action: 'cancel', dueId: 'club_event_ev1__bia', reason: 'vai com a Ana' });
    await chamar(db, { uid: 'ana' }, { action: 'choose', lines: [{ cat: 'joga', qty: 2 }], people: [{ cat: 'joga', uid: 'bia' }] });
    await expect(chamar(db, ORG, { action: 'reopen', dueId: 'club_event_ev1__bia' })).rejects.toThrow(/já está na participação de ANA/);
    // A organização vê os nomes na lista.
    const g = await chamar(db, ORG, { action: 'get' });
    expect(g.dues.find((d) => d.id === 'club_event_ev1__ana').people.map((x) => x.name)).toEqual(['BIA']);
  });

  it('transparência: quem participa vê só os totais, nunca a lista', async () => {
    const db = cenario();
    await ligar(db, { transparency: 'participants' });
    await chamar(db, { uid: 'ana' }, { action: 'choose', lines: [{ cat: 'joga', qty: 1 }] });
    const v = await chamar(db, { uid: 'bia' }, { action: 'get' });
    expect(v.summary).toEqual({ people: 1, expected_cents: 6000, received_cents: 0 });
    expect(v.dues).toBeUndefined();
  });

  it('"Precisa de você": só o que falta, sem "Já paguei", com o financeiro ligado', async () => {
    const db = cenario();
    const pend = () => F.finance(ctx(db), { uid: 'ana' }, { action: 'pending' });
    expect((await pend()).items).toEqual([]);
    await ligar(db);
    await chamar(db, { uid: 'ana' }, { action: 'choose', lines: [{ cat: 'joga', qty: 1 }] });
    const r = await pend();
    expect(r.items).toEqual([expect.objectContaining({ title: 'Churrasco', balance_cents: 6000, link: '/clubes/c1/eventos/ev1?aba=financeiro', pay_by_ms: AJUSTES.pay_by_ms })]);
    await chamar(db, { uid: 'ana' }, { action: 'declare' });
    expect((await pend()).items).toEqual([]);
    await chamar(db, ORG, { action: 'save', settings: { ...AJUSTES, enabled: false } });
    expect((await F.finance(ctx(db), { uid: 'bia' }, { action: 'pending' })).items).toEqual([]);
  });

  it('exportação e limpeza', async () => {
    const db = cenario();
    await ligar(db);
    await chamar(db, { uid: 'ana' }, { action: 'choose', lines: [{ cat: 'joga', qty: 1 }] });
    const m = await F.finance(ctx(db), { uid: 'ana' }, { action: 'mine' });
    expect(m.dues).toHaveLength(1);
    await chamar(db, ORG, { action: 'entry_add', entry: { kind: 'expense', category: 'court', date: '2026-11-29', amount_cents: 100, description: 'Quadra' } });
    await F.cleanupFinance(ctx(db), 'club_event_ev1');
    expect([...db.store.docs.keys()].filter((k) => k.startsWith('event_dues/') || k.startsWith('event_finance/') || k.startsWith('event_ledger/'))).toEqual([]);
    expect(apagados).toContain('evento-contas-oficial/club_event_ev1/');
  });
});

describe('contas do evento no servidor', () => {
  const lancar = (db, actor, entry) => chamar(db, actor, { action: 'entry_add', entry });
  const ver = (db, actor = ORG) => chamar(db, actor, { action: 'get' });

  it('receitas e despesas com as categorias do evento; o previsto pode ser futuro e vira realizado; estorno com motivo', async () => {
    const db = cenario();
    await ligar(db);
    const quadra = { kind: 'expense', category: 'court', date: '2026-12-05', amount_cents: 30000, description: 'Quadra' };
    await expect(lancar(db, { uid: 'ana' }, quadra)).rejects.toThrow(/Só a organização/);
    await expect(lancar(db, ORG, { ...quadra, category: 'travel' })).rejects.toThrow(/categoria/);
    await expect(lancar(db, ORG, quadra)).rejects.toThrow(/futuro/);
    const q = await lancar(db, ORG, { ...quadra, planned: true });
    await lancar(db, { uid: 'tes' }, { kind: 'income', category: 'sponsorship', date: '2026-11-29', amount_cents: 10000, description: 'Patrocínio da loja' });
    await expect(lancar(db, ORG, { kind: 'expense', category: 'food', date: '2026-11-29', amount_cents: 100, description: 'Gelo', document: { name: 'n.pdf', path: 'evento-contas/bia/x.pdf', size: 3, content_type: 'application/pdf' } }))
      .rejects.toThrow(/não foi enviado por você/);
    let g = await ver(db);
    expect(g.ledger).toHaveLength(2);
    expect(g.accounts).toMatchObject({ other_income_cents: 10000, expense_cents: 0, planned_expense_cents: 30000, balance_cents: 10000, expected_balance_cents: -20000 });
    await chamar(db, ORG, { action: 'entry_settle', entryId: q.entryId, date: '2026-11-30', amount_cents: 28000 });
    g = await ver(db);
    expect(g.accounts.expense_cents).toBe(28000);
    expect(g.ledger.find((x) => x.id === q.entryId)).toMatchObject({ planned: false, planned_amount_cents: 30000, date: '2026-11-30' });
    await expect(chamar(db, ORG, { action: 'entry_void', entryId: q.entryId, reason: 'curto' })).rejects.toThrow(/motivo/);
    await chamar(db, ORG, { action: 'entry_void', entryId: q.entryId, reason: 'lançado no evento errado' });
    expect((await ver(db)).accounts.expense_cents).toBe(0);
    await expect(chamar(db, ORG, { action: 'file', entryId: q.entryId })).rejects.toThrow(/não tem anexo/);
    expect(auditorias(db)).toEqual(expect.arrayContaining(['event_ledger_add', 'event_ledger_settle', 'event_ledger_void']));
    expect((await ver(db, { uid: 'ana' })).ledger).toBeUndefined();
  });

  it('corrigir um lançamento: com motivo, guarda a versão de antes, recusa estornado, previsto segue previsto e fechado congela (docs/59 §7.1)', async () => {
    const db = cenario();
    await ligar(db);
    const { entryId } = await lancar(db, ORG, { kind: 'expense', category: 'court', date: '2026-11-29', amount_cents: 30000, description: 'Quadra', counterparty: 'Arena X' });
    const corrigir = (actor, extra) => chamar(db, actor, { action: 'entry_edit', entryId, entry: { kind: 'expense', category: 'court', date: '2026-11-29', amount_cents: 28000, description: 'Quadra coberta', counterparty: 'Arena X' }, reason: 'valor da nota fiscal', ...extra });
    await expect(corrigir({ uid: 'ana' })).rejects.toThrow(/Só a organização/);
    await expect(corrigir(ORG, { reason: 'curto' })).rejects.toThrow(/motivo/);
    await expect(corrigir(ORG, { entry: { kind: 'expense', category: 'court', date: '2026-12-10', amount_cents: 28000, description: 'Quadra' } })).rejects.toThrow(/futuro/);
    await expect(chamar(db, ORG, { action: 'entry_edit', entryId, entry: { kind: 'expense', category: 'court', date: '2026-11-29', amount_cents: 30000, description: 'Quadra', counterparty: 'Arena X' }, reason: 'nada mudou aqui' })).rejects.toThrow(/Nada mudou/);
    await corrigir({ uid: 'tes' });
    let g = await ver(db);
    const x = g.ledger.find((l) => l.id === entryId);
    expect(x).toMatchObject({ amount_cents: 28000, description: 'Quadra coberta', status: 'posted' });
    expect(x.edits).toHaveLength(1);
    expect(x.edits[0]).toMatchObject({ by_name: 'TES', reason: 'valor da nota fiscal', changed: ['amount_cents', 'description'], before: { amount_cents: 30000, description: 'Quadra' } });
    expect(g.accounts.expense_cents).toBe(28000);
    expect(auditorias(db)).toContain('event_ledger_edit');
    // Previsto segue previsto: pode ter data futura, e a correção não o torna realizado.
    const p = await lancar(db, ORG, { kind: 'income', category: 'sponsorship', date: '2026-12-20', amount_cents: 5000, description: 'Patrocínio', planned: true });
    await chamar(db, ORG, { action: 'entry_edit', entryId: p.entryId, entry: { kind: 'income', category: 'sponsorship', date: '2026-12-22', amount_cents: 7000, description: 'Patrocínio' }, reason: 'o patrocinador aumentou' });
    g = await ver(db);
    expect(g.ledger.find((l) => l.id === p.entryId)).toMatchObject({ planned: true, amount_cents: 7000, date: '2026-12-22' });
    expect(g.accounts.planned_income_cents).toBe(7000);
    await chamar(db, ORG, { action: 'entry_void', entryId: p.entryId, reason: 'patrocínio cancelado' });
    await expect(chamar(db, ORG, { action: 'entry_edit', entryId: p.entryId, entry: { kind: 'income', category: 'sponsorship', date: '2026-12-22', amount_cents: 8000, description: 'Patrocínio' }, reason: 'tentando corrigir' })).rejects.toThrow(/estornado/);
    await chamar(db, ORG, { action: 'close', destination: 'club' });
    await expect(corrigir(ORG, { reason: 'depois de fechar' })).rejects.toThrow(/fechad/);
    // Nada disso chega a quem participa.
    expect((await ver(db, { uid: 'ana' })).ledger).toBeUndefined();
  });

  it('corrigir um pagamento: com motivo, refaz a situação, guarda o de antes e avisa quem pagou', async () => {
    const db = cenario();
    await ligar(db);
    await chamar(db, { uid: 'ana' }, { action: 'choose', lines: [{ cat: 'joga', qty: 1 }] });
    let due = (await chamar(db, ORG, { action: 'get' })).dues[0];
    due = (await chamar(db, ORG, { action: 'pay', dueId: due.id, amount_cents: 600, method: 'cash' })).due;
    expect(due.status).toBe('partial');
    const pid = due.payments[0].id;
    const corrigir = (actor, extra) => chamar(db, actor, { action: 'pay_edit', dueId: due.id, paymentId: pid, amount_cents: 6000, method: 'pix', note: '', reason: 'digitei sem um zero', ...extra });
    await expect(corrigir({ uid: 'ana' })).rejects.toThrow(/Só a organização/);
    await expect(corrigir(ORG, { reason: '' })).rejects.toThrow(/motivo/);
    await expect(corrigir(ORG, { amount_cents: 600, method: 'cash' })).rejects.toThrow(/Nada mudou/);
    await expect(corrigir(ORG, { method: 'boleto' })).rejects.toThrow(/Forma/);
    const r = await corrigir(ORG);
    expect(r.due).toMatchObject({ status: 'paid', paid_cents: 6000, balance_cents: 0 });
    expect(r.due.payments).toHaveLength(1);
    expect(r.due.payments[0]).toMatchObject({ amount_cents: 6000, method: 'pix' });
    expect(r.due.payments[0].edits[0]).toMatchObject({ reason: 'digitei sem um zero', before: { amount_cents: 600, method: 'cash' } });
    expect(avisos(db, 'ana').some((a) => /corrigido/i.test(a.title))).toBe(true);
    expect(auditorias(db)).toContain('event_finance_payment_edited');
    await chamar(db, ORG, { action: 'revert', dueId: due.id, paymentId: pid, reason: 'pagamento duplicado' });
    await expect(corrigir(ORG, { amount_cents: 5000 })).rejects.toThrow(/não encontrado/);
  });

  it('rateio: divide pelo peso, soma exata, avisa quem mudou, recusa conta desatualizada e se desfaz', async () => {
    const db = cenario();
    await ligar(db, { categories: AJUSTES.categories.map((c) => ({ ...c, price_cents: 0 })) });
    await chamar(db, { uid: 'ana' }, { action: 'choose', lines: [{ cat: 'joga', qty: 1 }, { cat: 'crianca', qty: 1 }] });
    await chamar(db, { uid: 'bia' }, { action: 'choose', lines: [{ cat: 'joga', qty: 1 }] });
    await chamar(db, ORG, { action: 'staff_set', payer_name: 'Tio Zé', lines: [{ cat: 'naojoga', qty: 1 }] });
    await expect(chamar(db, ORG, { action: 'split_apply' })).rejects.toThrow(/Não há despesa/);
    await lancar(db, ORG, { kind: 'expense', category: 'court', date: '2026-11-29', amount_cents: 10000, description: 'Quadra' });
    await expect(chamar(db, ORG, { action: 'split_apply', weights: { crianca: 50 }, expected_base_cents: 9999 })).rejects.toThrow(/mudaram/);
    const r = await chamar(db, ORG, { action: 'split_apply', weights: { crianca: 50 }, expected_base_cents: 10000 });
    expect(r.changed).toBe(3);
    const g = await ver(db);
    expect(Object.fromEntries(g.dues.map((d) => [d.payer_name, d.amount_cents]))).toEqual({ ANA: 4286, BIA: 2857, 'Tio Zé': 2857 });
    expect(g.split).toMatchObject({ base_cents: 10000, units: 350, weights: { joga: 100, naojoga: 100, crianca: 50 } });
    expect(avisos(db, 'ana').some((a) => /mudou/.test(a.title))).toBe(true);
    await chamar(db, ORG, { action: 'split_clear' });
    const z = await ver(db);
    expect(z.dues.every((d) => d.split_cents === 0)).toBe(true);
    expect(z.split).toBeNull();
  });

  it('fechar as contas: destino da sobra, tudo congela, quem participa vê a prestação sem nomes; reabrir com motivo', async () => {
    const db = cenario();
    await ligar(db, { transparency: 'participants' });
    await chamar(db, { uid: 'ana' }, { action: 'choose', lines: [{ cat: 'joga', qty: 1 }] });
    await chamar(db, ORG, { action: 'pay', dueId: 'club_event_ev1__ana', amount_cents: 6000, method: 'pix' });
    await lancar(db, ORG, { kind: 'expense', category: 'food', date: '2026-11-29', amount_cents: 2000, description: 'Carvão' });
    await expect(chamar(db, { uid: 'tes' }, { action: 'close', destination: 'kept' })).rejects.toThrow(/Só quem organiza/);
    await expect(chamar(db, ORG, { action: 'close' })).rejects.toThrow(/Sobrou dinheiro/);
    const c = await chamar(db, ORG, { action: 'close', destination: 'kept', note: 'Fica para o próximo churrasco.' });
    expect(c.closing).toMatchObject({ participations_cents: 6000, expense_cents: 2000, balance_cents: 4000, destination: 'kept' });
    await expect(lancar(db, ORG, { kind: 'expense', category: 'food', date: '2026-11-29', amount_cents: 100, description: 'Gelo' })).rejects.toThrow(/fechadas/);
    await expect(chamar(db, ORG, { action: 'pay', dueId: 'club_event_ev1__ana', amount_cents: 1, method: 'pix' })).rejects.toThrow(/fechadas/);
    await expect(chamar(db, { uid: 'bia' }, { action: 'choose', lines: [{ cat: 'joga', qty: 1 }] })).rejects.toThrow(/fechadas/);
    const v = await ver(db, { uid: 'bia' });
    expect(v.closing).toMatchObject({ balance_cents: 4000, destination: 'kept', note: 'Fica para o próximo churrasco.' });
    expect(JSON.stringify(v.closing)).not.toMatch(/ANA|Organizador/);
    expect(avisos(db, 'ana').some((a) => /fechadas/.test(a.title))).toBe(true);
    await expect(chamar(db, ORG, { action: 'reopen_accounts', reason: 'curto' })).rejects.toThrow(/motivo/);
    await chamar(db, ORG, { action: 'reopen_accounts', reason: 'faltou lançar o gelo' });
    let g = await ver(db);
    expect(g.closing).toBeNull();
    expect(g.closing_history.map((h) => h.kind)).toEqual(['closed', 'reopened']);
    // Salvar os ajustes não apaga o histórico do fechamento.
    await ligar(db, { transparency: 'participants' });
    g = await ver(db);
    expect(g.closing_history).toHaveLength(2);
  });
});
