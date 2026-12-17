/**
 * SACOLA DO TORNEIO (docs/64) contra um Firestore falso: a régua tem a mesma
 * cópia na tela; o exemplo do dono (100 + 75 + 50 + 40…), cada atleta da
 * dupla na sua sacola, o pagamento parcial confirmando as inscrições mais
 * antigas, o cancelamento virando valor a devolver, a tabela que só baixa, o
 * limite por atleta, o prazo de devolução e o pagamento que acompanha o
 * atleta provisório quando ele ganha conta.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import * as C from '@/modules/tournament/domain/bag.js';

const require = createRequire(import.meta.url);
const S = require('./tournamentBagPolicy.js');
const F = require('./eventFinance.js');
const T = require('./tournamentBag.js');
const { createFakeDb, FakeFieldValue } = require('../tests/fakes/fakeFirestore.cjs');

const NOW = Date.UTC(2026, 11, 16, 15, 0, 0);
const ORG = { uid: 'org' };
const TABELA = [10000, 7500, 5000, 4000];
const ctx = (db, now = NOW) => ({ db, now, FieldValue: FakeFieldValue, Timestamp: { fromMillis: (ms) => ({ ms }) }, logger: { info() {}, warn() {} } });
const chamar = (db, actor, data, now = NOW) => F.finance(ctx(db, now), actor, { kind: 'tournament', id: 't1', ...data });
const due = (db, pessoa) => db.store.docs.get(`event_dues/tournament_t1__${pessoa}`);
const reg = (db, id) => db.store.docs.get(`tournament_registrations/${id}`);
const sync = (db, opts) => T.sincronizar(ctx(db), 't1', opts);

let seq = 0;
function inscricao(id, modality, a, b = null, extra = {}) {
  seq += 1;
  return {
    [`tournament_registrations/${id}`]: {
      tournament_id: 't1', modality_id: modality, status: 'pending_payment', created_at: NOW - 100000 + seq,
      player_a_user_id: a, player_a_name: a ? a.toUpperCase() : 'Provisório',
      ...(b ? { player_b_user_id: b, player_b_name: b.toUpperCase() } : {}),
      created_by: a || 'org', ...extra,
    },
  };
}

function cenario(regs = {}, { flag = true, pricing = { mode: 'count', tiers: TABELA }, ligado = true } = {}) {
  seq = 0;
  return createFakeDb({
    'platform_settings/global': { feature_flags: { tournament_bag: flag } },
    'users/org': { platform_name: 'Organizador' },
    'users/ana': { full_name: 'Ana' },
    'tournaments/t1': { name: 'Aberto de Verão', creator_uid: 'org', status: 'open_registration', payment_pix_key: 'org@pix.com', payment_pix_name: 'Org', payment_pix_city: 'Recife' },
    'tournament_admins/t1_org': { tournament_id: 't1', user_id: 'org' },
    ...['m1', 'm2', 'm3', 'm4', 'm5'].reduce((o, m) => ({ ...o, [`tournament_modalities/${m}`]: { tournament_id: 't1', name: `Categoria ${m}`, entry_fee_cents: 12000 } }), {}),
    ...(ligado ? { 'event_finance/tournament_t1': { enabled: true, pricing, target_kind: 'tournament', target_id: 't1' } } : {}),
    ...regs,
  });
}

describe('régua da sacola', () => {
  it('cliente e servidor têm a mesma régua', () => {
    ['PRICE_MAX_CENTS', 'PRICING_MODES', 'MODALITY_PRICING', 'REFUND_MODES', 'TIERS_MAX', 'MAX_PER_ATHLETE_MAX', 'CHARGED_STATUSES'].forEach((k) => expect(S[k], k).toEqual(C[k]));
    const entradas = [{}, { mode: 'count', tiers: TABELA }, { mode: 'count' }, { mode: 'count', tiers: [-1] }, { mode: 'count', tiers: TABELA, max_per_athlete: 0 },
      { mode: 'count', tiers: [100], modality_kinds: { m1: 'free', m2: 'count', m3: 'x' } }, { mode: 'count', tiers: [100], refund: 'credit', no_refund_after_ms: NOW }];
    entradas.forEach((e) => expect(S.normalizePricing(e)).toEqual(C.normalizePricing(e)));
    [0, 1, 2, 3, 4, 7].forEach((n) => expect(S.tierTotal(TABELA, n)).toBe(C.tierTotal(TABELA, n)));
    const regs = [{ id: 'a', modality_id: 'm1', status: 'confirmed', player_a_user_id: 'x', player_b_name: 'Y', created_ms: 1 }, { id: 'b', modality_id: 'm2', status: 'pending_payment', player_a_user_id: 'x', created_ms: 2, payment_confirmed_at: 5 }];
    const keyOf = (r, s) => ({ key: s === 'a' ? r.player_a_user_id : 'y', uid: null, name: '' });
    const args = { pricing: { mode: 'count', tiers: TABELA, modality_kinds: {} }, regs, modalities: { m1: { name: 'A' }, m2: { name: 'B' } }, keyOf };
    expect([...S.buildBag(args).entries()]).toEqual([...C.buildBag(args).entries()]);
    const d = { lines: [{ cat: 'a', qty: 1, price_cents: 100 }, { cat: 'b', qty: 1, price_cents: 50 }], adjust_cents: -20 };
    [0, 79, 80, 130].forEach((p) => expect([...S.coveredRegs(d, p)]).toEqual([...C.coveredRegs(d, p)]));
    const estados = [null, { status: 'pending_payment' }, { status: 'confirmed' }, { status: 'confirmed', bag_provisional: true }, { status: 'confirmed', bag_provisional: true, payment_confirmed_at: 1 }, { status: 'cancelled', bag_provisional: true }, { status: 'waitlist' }];
    estados.forEach((r) => [true, false].forEach((covered) => [true, false].forEach((provisional) => [true, false].forEach((entering) => {
      expect(S.nextRegPatch(r, { covered, provisional, entering })).toEqual(C.nextRegPatch(r, { covered, provisional, entering }));
    }))));
  });

  it('a situação da inscrição com o comprovante a verificar', () => {
    const p = (r, o) => S.nextRegPatch(r, o);
    expect(p({ status: 'pending_payment' }, { provisional: true })).toEqual({ status: 'confirmed', bag_provisional: true });
    expect(p({ status: 'pending_payment' }, { covered: true, provisional: true })).toEqual({ status: 'confirmed', bag_provisional: false });
    expect(p({ status: 'confirmed', bag_provisional: true }, { provisional: true })).toBeNull();
    expect(p({ status: 'confirmed', bag_provisional: true }, {})).toEqual({ status: 'pending_payment', bag_provisional: false });
    // A organização confirmou à mão: recusar o comprovante não a derruba.
    expect(p({ status: 'confirmed', bag_provisional: true, payment_confirmed_at: 1 }, {})).toEqual({ bag_provisional: false });
    // Confirmada pelo dinheiro nunca volta.
    expect(p({ status: 'confirmed' }, {})).toBeNull();
    expect(p({ status: 'confirmed' }, { entering: true, provisional: true })).toEqual({ bag_provisional: true });
  });

  it('o exemplo do dono: 100 + 75 + 50 e, com mais duas, + 40 + 40 — a ordem não importa', () => {
    expect(S.tierTotal(TABELA, 1)).toBe(10000);
    expect(S.tierTotal(TABELA, 3)).toBe(22500);
    expect(S.tierTotal(TABELA, 5)).toBe(30500);
    expect(S.tierPrice(TABELA, 9)).toBe(4000);
  });
});

describe('sacola no servidor', () => {
  it('cada atleta paga a própria sacola, e a dupla conta para os dois', async () => {
    const db = cenario({ ...inscricao('r1', 'm1', 'ana', 'bia'), ...inscricao('r2', 'm2', 'ana'), ...inscricao('r3', 'm3', 'ana', 'caio') });
    await sync(db);
    expect(due(db, 'ana').amount_cents).toBe(22500);
    expect(due(db, 'ana').lines.map((l) => [l.cat, l.tier, l.price_cents])).toEqual([['r1', 1, 10000], ['r2', 2, 7500], ['r3', 3, 5000]]);
    expect(due(db, 'bia').amount_cents).toBe(10000);
    expect(due(db, 'caio').amount_cents).toBe(10000);
    expect(due(db, 'ana').lines[0].with).toBe('BIA');
  });

  it('pagamento parcial confirma as inscrições mais antigas que ele cobre (a dupla, quando os dois pagaram)', async () => {
    const db = cenario({ ...inscricao('r1', 'm1', 'ana'), ...inscricao('r2', 'm2', 'ana', 'bia') });
    await chamar(db, ORG, { action: 'get' });
    await sync(db);
    await chamar(db, ORG, { action: 'pay', dueId: 'tournament_t1__ana', amount_cents: 10000, method: 'pix' });
    expect(reg(db, 'r1').status).toBe('confirmed');
    expect(reg(db, 'r1').bag_paid_ms).toBe(NOW);
    expect(reg(db, 'r2').status).toBe('pending_payment');
    await chamar(db, ORG, { action: 'pay', dueId: 'tournament_t1__ana', amount_cents: 7500, method: 'cash' });
    expect(reg(db, 'r2').status).toBe('pending_payment'); // falta a Bia
    await chamar(db, ORG, { action: 'pay', dueId: 'tournament_t1__bia', amount_cents: 10000, method: 'pix' });
    expect(reg(db, 'r2').status).toBe('confirmed');
  });

  it('comprovante a verificar confirma provisório; aceito vira pagamento; recusado volta a aguardar (docs/64 §8)', async () => {
    const db = cenario({ ...inscricao('r1', 'm1', 'ana'), ...inscricao('r2', 'm2', 'ana') });
    await sync(db);
    const ANA = { uid: 'ana' };
    const arq = (n) => `uploads/ana/private/evento/${n}.pdf`;
    // Cada comprovante com o valor que a pessoa diz; o primeiro cobre r1 (100), os dois juntos r1 + r2 (175).
    let r = await chamar(db, ANA, { action: 'declare', note: '', proofs: [{ path: arq('a'), name: 'a.pdf', amount_cents: 10000 }] });
    expect(r.due.proofs).toHaveLength(1);
    expect(r.due.proofs[0]).not.toHaveProperty('path');
    expect(r.due.proof_pending_cents).toBe(10000);
    expect(reg(db, 'r1')).toMatchObject({ status: 'confirmed', bag_provisional: true });
    expect(reg(db, 'r1').bag_paid_ms).toBeUndefined();
    expect(reg(db, 'r2').status).toBe('pending_payment');
    expect([...db.store.docs.values()].some((d) => d.user_id === 'org' && /Comprovante a verificar/.test(d.title))).toBe(true);
    r = await chamar(db, ANA, { action: 'declare', note: '', proofs: [{ path: arq('b'), name: 'b.pdf', amount_cents: 7500 }] });
    expect(reg(db, 'r2')).toMatchObject({ status: 'confirmed', bag_provisional: true });
    // O mesmo arquivo de novo é recusado; valor zero também; e só a organização confere.
    await expect(chamar(db, ANA, { action: 'declare', proofs: [{ path: arq('a'), amount_cents: 100 }] })).rejects.toThrow(/já foi enviado/);
    await expect(chamar(db, ANA, { action: 'declare', proofs: [{ path: arq('c'), amount_cents: 0 }] })).rejects.toThrow(/valor/);
    const [pa, pb] = r.due.proofs;
    await expect(chamar(db, ANA, { action: 'proof_review', dueId: 'tournament_t1__ana', proofId: pa.id, decision: 'accept' })).rejects.toThrow(/organização/);
    // Aceitar: vira pagamento de Pix e a r1 perde o selo, com a data do pagamento.
    r = await chamar(db, ORG, { action: 'proof_review', dueId: 'tournament_t1__ana', proofId: pa.id, decision: 'accept' });
    expect(r.due.paid_cents).toBe(10000);
    expect(r.due.proofs.find((p) => p.id === pa.id).status).toBe('accepted');
    expect(reg(db, 'r1')).toMatchObject({ status: 'confirmed', bag_provisional: false, bag_paid_ms: NOW });
    await expect(chamar(db, ORG, { action: 'proof_review', dueId: 'tournament_t1__ana', proofId: pa.id, decision: 'reject', reason: 'xx' })).rejects.toThrow(/já foi conferido/);
    // Recusar exige motivo, avisa a Ana, e a r2 volta a aguardar pagamento.
    await expect(chamar(db, ORG, { action: 'proof_review', dueId: 'tournament_t1__ana', proofId: pb.id, decision: 'reject' })).rejects.toThrow(/motivo/);
    r = await chamar(db, ORG, { action: 'proof_review', dueId: 'tournament_t1__ana', proofId: pb.id, decision: 'reject', reason: 'Valor não caiu na conta' });
    expect(r.due.proofs.find((p) => p.id === pb.id)).toMatchObject({ status: 'rejected', reason: 'Valor não caiu na conta' });
    expect(reg(db, 'r2')).toMatchObject({ status: 'pending_payment', bag_provisional: false });
    expect([...db.store.docs.values()].some((d) => d.user_id === 'ana' && /Comprovante recusado/.test(d.title))).toBe(true);
    // A pessoa tira o que mandou por engano só enquanto ninguém conferiu.
    r = await chamar(db, ANA, { action: 'declare', proofs: [{ path: arq('d'), amount_cents: 7500 }] });
    const pd = r.due.proofs.find((p) => p.status === 'pending');
    expect(reg(db, 'r2').bag_provisional).toBe(true);
    await expect(chamar(db, ANA, { action: 'proof_remove', proofId: pa.id })).rejects.toThrow(/conferido/);
    r = await chamar(db, ANA, { action: 'proof_remove', proofId: pd.id });
    expect(r.due.proofs.some((p) => p.id === pd.id)).toBe(false);
    expect(reg(db, 'r2')).toMatchObject({ status: 'pending_payment', bag_provisional: false });
  });

  it('comprovante obrigatório: "Já paguei" sem arquivo é recusado; o mesmo arquivo não paga duas vezes na plataforma', async () => {
    const db = cenario({ ...inscricao('r1', 'm1', 'ana'), ...inscricao('r2', 'm1', 'bia') });
    db.store.docs.get('event_finance/tournament_t1').proof_mode = 'required';
    await sync(db);
    await expect(chamar(db, { uid: 'ana' }, { action: 'declare', note: 'paguei' })).rejects.toThrow(/comprovante/);
    const g = await chamar(db, { uid: 'ana' }, { action: 'get' });
    expect(g.settings.proof_mode).toBe('required');
    // Com o Storage: a impressão do arquivo (md5) não se repete em outra participação.
    const bucket = { file: () => ({ getMetadata: async () => [{ size: 2000, md5Hash: 'mesmo' }], delete: async () => {} }) };
    const comBucket = (actor, data) => F.finance({ ...ctx(db), bucket }, actor, { kind: 'tournament', id: 't1', ...data });
    await comBucket({ uid: 'ana' }, { action: 'declare', proofs: [{ path: 'uploads/ana/private/evento/x.png', amount_cents: 10000 }] });
    await expect(comBucket({ uid: 'bia' }, { action: 'declare', proofs: [{ path: 'uploads/bia/private/evento/y.png', amount_cents: 10000 }] })).rejects.toThrow(/já foi enviado/);
    // Arquivo de outra pessoa nunca.
    await expect(chamar(db, { uid: 'bia' }, { action: 'declare', proofs: [{ path: 'uploads/ana/private/evento/z.png', amount_cents: 10000 }] })).rejects.toThrow(/inválido/);
  });

  it('cancelar uma inscrição devolve o valor do último degrau, qualquer que seja ela', async () => {
    const db = cenario({ ...inscricao('r1', 'm1', 'ana'), ...inscricao('r2', 'm2', 'ana'), ...inscricao('r3', 'm3', 'ana') });
    await sync(db);
    await chamar(db, ORG, { action: 'pay', dueId: 'tournament_t1__ana', amount_cents: 22500, method: 'pix' });
    await db.collection('tournament_registrations').doc('r1').update({ status: 'cancelled' });
    await sync(db);
    const d = due(db, 'ana');
    expect(d.amount_cents).toBe(17500);
    expect(d.status).toBe('credit');
    expect(S.tierTotal(TABELA, 3) - d.amount_cents).toBe(5000);
    const r = await chamar(db, ORG, { action: 'refund', dueId: 'tournament_t1__ana', amount_cents: 5000, method: 'pix', note: 'Devolvido' });
    expect(r.due.status).toBe('paid');
    await expect(chamar(db, ORG, { action: 'refund', dueId: 'tournament_t1__ana', amount_cents: 1, method: 'pix' })).rejects.toThrow(/Não há valor/);
  });

  it('depois do prazo de devolução, a inscrição cancelada continua contando', async () => {
    const db = cenario({ ...inscricao('r1', 'm1', 'ana'), ...inscricao('r2', 'm2', 'ana') }, { pricing: { mode: 'count', tiers: TABELA, no_refund_after_ms: NOW - 1 } });
    const antes = { ...reg(db, 'r2') };
    await db.collection('tournament_registrations').doc('r2').update({ status: 'cancelled' });
    const r = await T.onRegistrationWritten(ctx(db), antes, reg(db, 'r2'), 'r2');
    expect(r).toEqual({ kept: true });
    expect(reg(db, 'r2').bag_kept).toBe(true);
    await sync(db);
    expect(due(db, 'ana').amount_cents).toBe(17500);
  });

  it('quem acaba de entrar confirmado sem pagar volta a aguardar pagamento; e o limite por atleta recusa a que passou', async () => {
    const db = cenario({ ...inscricao('r1', 'm1', 'ana'), ...inscricao('r2', 'm2', 'ana', null, { status: 'confirmed' }) }, { pricing: { mode: 'count', tiers: TABELA, max_per_athlete: 1 } });
    await sync(db, { entering: ['r2'] });
    expect(reg(db, 'r2').status).toBe('cancelled');
    expect(reg(db, 'r2').bag_over_max).toBe(true);
    expect(due(db, 'ana').amount_cents).toBe(10000);
    const db2 = cenario({ ...inscricao('r1', 'm1', 'ana', null, { status: 'confirmed' }) });
    await sync(db2, { entering: ['r1'] });
    expect(reg(db2, 'r1').status).toBe('pending_payment');
  });

  it('modalidade gratuita ou com valor próprio fica fora da contagem; inscrição paga fora da sacola aparece e não soma', async () => {
    const db = cenario({ ...inscricao('r1', 'm1', 'ana'), ...inscricao('r2', 'm2', 'ana'), ...inscricao('r3', 'm3', 'ana', null, { payment_confirmed_at: NOW - 5 }) },
      { pricing: { mode: 'count', tiers: TABELA, modality_kinds: { m1: 'free', m2: 'own' } } });
    await sync(db);
    const d = due(db, 'ana');
    expect(d.lines.map((l) => [l.cat, l.price_cents, l.tier, Boolean(l.outside)])).toEqual([['r1', 0, null, false], ['r2', 12000, null, false], ['r3', 10000, 1, true]]);
    expect(d.amount_cents).toBe(12000);
    expect(reg(db, 'r1').status).toBe('confirmed');
  });

  it('valor por modalidade: uma linha por inscrição, paga por quem joga do lado A', async () => {
    const db = cenario({ ...inscricao('r1', 'm1', 'ana', 'bia'), ...inscricao('r2', 'm2', 'ana') }, { pricing: { mode: 'modality' } });
    await sync(db);
    expect(due(db, 'ana').amount_cents).toBe(24000);
    expect(due(db, 'bia')).toBeUndefined();
  });

  it('o atleta provisório paga, ganha conta, e o pagamento vai junto', async () => {
    const db = cenario({
      ...inscricao('r1', 'm1', null, null, { player_a_name: 'Zé', created_by: 'org' }),
      'tournament_registrations/r1/private/contact': { player_a_email: 'ZE@mail.com' },
    });
    await sync(db);
    const prov = [...db.store.docs.keys()].find((k) => k.startsWith('event_dues/tournament_t1__e'));
    expect(prov).toBeTruthy();
    await chamar(db, ORG, { action: 'pay', dueId: prov.split('/')[1], amount_cents: 10000, method: 'cash' });
    expect(reg(db, 'r1').status).toBe('confirmed');
    await db.collection('tournament_registrations').doc('r1').update({ player_a_user_id: 'ze' });
    await sync(db);
    expect(due(db, 'ze').paid_cents).toBe(10000);
    expect(db.store.docs.get(prov).merged_into).toBe('tournament_t1__ze');
    expect(db.store.docs.get(prov).paid_cents).toBe(0);
  });

  it('depois de ligada, a tabela só baixa', async () => {
    const db = cenario({ ...inscricao('r1', 'm1', 'ana'), ...inscricao('r2', 'm2', 'ana') });
    await sync(db);
    await expect(chamar(db, ORG, { action: 'save', settings: { enabled: true, pricing: { mode: 'count', tiers: [10000, 9000] } } })).rejects.toThrow(/só pode baixar/);
    const r = await chamar(db, ORG, { action: 'save', settings: { enabled: true, pricing: { mode: 'count', tiers: [9000, 6000] } } });
    expect(r.ok).toBe(true);
    expect(due(db, 'ana').amount_cents).toBe(15000);
    expect(db.store.docs.get('tournaments/t1').bag).toMatchObject({ on: true, mode: 'count', tiers: [9000, 6000] });
  });

  it('o atleta vê a própria sacola, com o Pix do torneio; não escolhe linhas; e a organização não cancela pela sacola', async () => {
    const db = cenario({ ...inscricao('r1', 'm1', 'ana') });
    await sync(db);
    const g = await chamar(db, { uid: 'ana' }, { action: 'get' });
    expect(g.my.amount_cents).toBe(10000);
    expect(g.settings.pix_key).toBe('org@pix.com');
    expect(g.settings.pricing.tiers).toEqual(TABELA);
    expect(g.dues).toBeUndefined();
    await expect(chamar(db, { uid: 'ana' }, { action: 'choose', lines: [{ cat: 'r1', qty: 1 }] })).rejects.toThrow(/sacola/);
    await expect(chamar(db, { uid: 'ana' }, { action: 'choose', extras: [] })).rejects.toThrow(/itens extras/);
    await expect(chamar(db, ORG, { action: 'cancel', dueId: 'tournament_t1__ana', reason: 'teste' })).rejects.toThrow(/Inscrições/);
  });

  it('com a flag desligada nada funciona, e o gatilho sai sem fazer nada', async () => {
    const db = cenario({ ...inscricao('r1', 'm1', 'ana') }, { flag: false });
    await expect(chamar(db, ORG, { action: 'get' })).rejects.toThrow(/não está disponível/);
    expect(await T.onRegistrationWritten(ctx(db), null, reg(db, 'r1'), 'r1')).toBeNull();
    expect(due(db, 'ana')).toBeUndefined();
  });

  it('os extras do torneio: o atleta escolhe na própria sacola, eles somam ao valor e o pagamento cobre primeiro as inscrições', async () => {
    const db = cenario({ ...inscricao('r1', 'm1', 'ana') });
    await sync(db);
    await chamar(db, ORG, { action: 'save', settings: { enabled: true, pricing: { mode: 'count', tiers: TABELA }, extras: [{ id: 'camisa', name: 'Camiseta', price_cents: 6000, options: ['P', 'M'] }] } });
    await expect(chamar(db, { uid: 'bia' }, { action: 'choose', extras: [{ id: 'camisa', option: 'M', qty: 1 }] })).rejects.toThrow(/Inscreva-se/);
    await expect(chamar(db, { uid: 'ana' }, { action: 'choose', extras: [{ id: 'camisa', option: 'XG', qty: 1 }] })).rejects.toThrow(/Opção/);
    const r = await chamar(db, { uid: 'ana' }, { action: 'choose', extras: [{ id: 'camisa', option: 'M', qty: 2 }] });
    expect(r.due.amount_cents).toBe(22000);
    expect(due(db, 'ana').lines.map((l) => l.cat)).toEqual(['r1']);
    await chamar(db, ORG, { action: 'pay', dueId: 'tournament_t1__ana', amount_cents: 10000, method: 'pix' });
    expect(reg(db, 'r1').status).toBe('confirmed');
    expect(due(db, 'ana').status).toBe('partial');
    // A sacola refeita (outra inscrição) mantém os extras escolhidos.
    await sync(db);
    expect(due(db, 'ana').extras).toEqual([{ id: 'camisa', name: 'Camiseta', option: 'M', qty: 2, price_cents: 6000 }]);
  });

  it('o lançamento do torneio pode levar a modalidade (só uma deste torneio) e ela se corrige com motivo', async () => {
    const db = cenario({ 'tournament_modalities/fora': { tournament_id: 't2', name: 'Outra' } });
    const lancar = (modality_id) => chamar(db, ORG, { action: 'entry_add', entry: { kind: 'expense', category: 'court', date: '2026-12-10', amount_cents: 5000, description: 'Bolas da Mista', modality_id } });
    await expect(lancar('fora')).rejects.toThrow(/não é deste torneio/);
    await expect(lancar('nada')).rejects.toThrow(/não é deste torneio/);
    const { entryId } = await lancar('m1');
    expect(db.store.docs.get(`event_ledger/${entryId}`).modality_id).toBe('m1');
    const g = await chamar(db, ORG, { action: 'get' });
    expect(g.ledger.find((x) => x.id === entryId).modality_id).toBe('m1');
    await chamar(db, ORG, { action: 'entry_edit', entryId, entry: { kind: 'expense', category: 'court', date: '2026-12-10', amount_cents: 5000, description: 'Bolas da Mista', modality_id: 'm2' }, reason: 'era da outra categoria' });
    const e = db.store.docs.get(`event_ledger/${entryId}`);
    expect(e.modality_id).toBe('m2');
    expect(e.edits[0].changed).toEqual(['modality_id']);
    expect(e.edits[0].before.modality_id).toBe('m1');
  });

  it('o gatilho ignora o que não muda a sacola (check-in, nível)', async () => {
    const db = cenario({ ...inscricao('r1', 'm1', 'ana') });
    const a = reg(db, 'r1');
    expect(await T.onRegistrationWritten(ctx(db), a, { ...a, checkin_at: NOW }, 'r1')).toBeNull();
  });
});
