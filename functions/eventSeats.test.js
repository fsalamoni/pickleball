/**
 * Vagas, acompanhantes e prazo do evento de clube no SERVIDOR contra um
 * Firestore falso: a régua tem a mesma cópia na tela, quem já vai mantém o
 * lugar, a fila anda quando alguém sai (pelo servidor ou pelo navegador, via
 * gatilho) e avisa quem entrou, o grupo que não cabe é recusado a quem já
 * vai, o prazo recusa resposta nova, e diminuir as vagas manda os últimos
 * para a fila.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import * as C from '@/modules/events/domain/seats.js';

const require = createRequire(import.meta.url);
const I = require('./eventInvite.js');
const Seats = require('./eventSeats.js');
const S = require('./eventSeatsPolicy.js');
const { createFakeDb, FakeFieldValue } = require('../tests/fakes/fakeFirestore.cjs');

const NOW = Date.UTC(2026, 10, 30, 15, 0, 0);
const ORG = { uid: 'org' };
const membro = (uid) => ({ [`club_members/c1_${uid}`]: { club_id: 'c1', user_id: uid, role: 'member' }, [`users/${uid}`]: { full_name: uid.toUpperCase() } });

function cenario() {
  return createFakeDb({
    'platform_settings/global': { feature_flags: { event_invite_links: true } },
    'users/org': { platform_name: 'Organizador' },
    'clubs/c1': { name: 'Clube Azul' },
    'club_events/ev1': { club_id: 'c1', created_by: 'org', title: 'Churrasco', visibility: 'public' },
    'club_members/c1_org': { club_id: 'c1', user_id: 'org', role: 'member' },
    ...membro('ana'), ...membro('bia'), ...membro('caio'), ...membro('davi'),
  });
}
const ctx = (db, now = NOW) => ({ db, now, FieldValue: FakeFieldValue, Timestamp: { fromMillis: (ms) => ({ ms }) }, logger: { info() {}, warn() {} } });
const chamar = (db, actor, data, now = NOW) => I.invite(ctx(db, now), actor, { id: 'ev1', ...data });
const convite = (db, uid) => db.store.docs.get(`event_invites/ev1_${uid}`);
const avisos = (db, uid) => [...db.store.docs.entries()].filter(([p, d]) => p.startsWith('notifications/') && d.user_id === uid).map(([, d]) => d);

describe('régua das vagas', () => {
  it('cliente e servidor têm a mesma régua', () => {
    ['COMPANIONS_MAX', 'CAPACITY_MAX', 'COMPANION_KINDS', 'WANTS_SEAT'].forEach((k) => expect(S[k], k).toEqual(C[k]));
    const casos = [
      [{ capacity: 10, companions_max: 3, respond_by_ms: 5 }],
      [{ capacity: '0', companions_max: 99 }],
      [{ capacity: 2001 }],
    ];
    casos.forEach(([s]) => expect(S.normalizeSettings(s)).toEqual(C.normalizeSettings(s)));
    const grupos = [[[{ kind: 'adult', name: '  Zé  da   Silva ' }], 2], [[{ kind: 'pet' }], 2], [[{ kind: 'child' }, { kind: 'child' }], 1], [null, 0], [[{ kind: 'adult' }], 0]];
    grupos.forEach(([p, m]) => expect(S.normalizeParty(p, m)).toEqual(C.normalizeParty(p, m)));
    const contas = [
      [[{ kind: 'adult', uid: 'x' }, { kind: 'child', name: 'L', email: 'L@ex.com', plays: false }, { kind: 'adult', has_email: true, id: 'c9' }], 3, 'h'],
      [[{ kind: 'adult', uid: 'h' }], 2, 'h'], [[{ kind: 'adult', uid: 'x' }, { kind: 'adult', uid: 'x' }], 2, 'h'],
      [[{ kind: 'adult', email: 'nao' }], 2, 'h'], [[{ kind: 'adult', id: 'c1' }, { kind: 'adult', id: 'c1' }], 2, 'h'],
    ];
    contas.forEach(([p, m, h]) => expect(S.normalizeParty(p, m, h)).toEqual(C.normalizeParty(p, m, h)));
    // Categorias da confirmação: as do financeiro ou as três padrão.
    expect(S.DEFAULT_ATTEND_CATEGORIES).toEqual(C.DEFAULT_ATTEND_CATEGORIES);
    const fin = [
      { id: 'a', name: 'Adulto', price_cents: 5000, kind: 'adult', plays: true },
      { id: 'k', name: 'Criança que joga', price_cents: 0, kind: 'child', plays: true },
      { id: 'x', name: 'Torta', kind: 'pet' }, null,
    ];
    [null, [], fin].forEach((f) => expect(S.attendCategories(f)).toEqual(C.attendCategories(f)));
    const cats = S.attendCategories(fin);
    [['adult', true], ['child', false], ['child', true], ['adult', false]].forEach(([k, pl]) => expect(S.categoryFor(cats, k, pl)).toEqual(C.categoryFor(cats, k, pl)));
    [['k', {}], ['sumiu', { self_kind: 'child', self_plays: false }], [null, {}]].forEach(([c, a]) => expect(S.selfCategory(c, cats, a)).toEqual(C.selfCategory(c, cats, a)));
    const comCat = [[{ cat: 'k', kind: 'adult', plays: false, name: 'Léo' }, { cat: 'sumiu', kind: 'child', plays: false }], 3, 'h', cats];
    expect(S.normalizeParty(...comCat)).toEqual(C.normalizeParty(...comCat));
    expect(S.normalizeParty(...comCat).party).toEqual([
      { id: 'c1', kind: 'child', name: 'Léo', cat: 'k', plays: true },
      { id: 'c2', kind: 'child', name: '', plays: false },
    ]);
    const comConta = [
      { uid: 'a', status: 'going', party: [{ uid: 'b' }, {}], queue_ms: 1 },
      { uid: 'b', status: 'going', party: [], queue_ms: 2 },
      { uid: 'c', status: 'waitlist', party: [], queue_ms: 3 },
    ];
    [3, 4].forEach((cap) => {
      expect(S.allocateSeats(comConta, cap)).toEqual(C.allocateSeats(comConta, cap));
      expect(S.seatSummary(comConta, cap)).toEqual(C.seatSummary(comConta, cap));
    });
    expect(S.allocateSeats(comConta, 4)).toEqual({ a: 'going', b: 'going', c: 'going' });
    const entradas = [
      { uid: 'a', status: 'going', party: [{}, {}], queue_ms: 1 },
      { uid: 'b', status: 'waitlist', party: [{}, {}, {}], queue_ms: 2 },
      { uid: 'c', status: 'waitlist', party: [], queue_ms: 3 },
      { uid: 'd', status: 'going', party: [], queue_ms: 4 },
      { uid: 'e', status: 'maybe', party: [], queue_ms: 0 },
    ];
    [null, 3, 4, 5, 9].forEach((cap) => {
      expect(S.allocateSeats(entradas, cap)).toEqual(C.allocateSeats(entradas, cap));
      expect(S.seatSummary(entradas, cap)).toEqual(C.seatSummary(entradas, cap));
    });
  });

  it('quem já vai mantém o lugar; a família grande não segura a fila; diminuir manda os últimos para a fila', () => {
    const e = [
      { uid: 'a', status: 'going', party: [{}], queue_ms: 1 },
      { uid: 'b', status: 'waitlist', party: [{}, {}, {}], queue_ms: 2 },
      { uid: 'c', status: 'waitlist', party: [], queue_ms: 3 },
      { uid: 'd', status: 'going', party: [], queue_ms: 4 },
    ];
    expect(S.allocateSeats(e, 5)).toEqual({ a: 'going', d: 'going', b: 'waitlist', c: 'going' });
    expect(S.allocateSeats(e, 7)).toEqual({ a: 'going', d: 'going', b: 'going', c: 'waitlist' });
    expect(S.allocateSeats(e, 2)).toEqual({ a: 'going', d: 'waitlist', b: 'waitlist', c: 'waitlist' });
    expect(S.allocateSeats(e, null)).toEqual({ a: 'going', b: 'going', c: 'going', d: 'going' });
  });
});

describe('vagas no servidor', () => {
  it('só quem organiza muda; lotou vai para a fila; quem sai libera e o primeiro da fila é avisado', async () => {
    const db = cenario();
    await expect(chamar(db, { uid: 'ana' }, { action: 'seats_save', capacity: 3 })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(chamar(db, ORG, { action: 'seats_save', capacity: 0 })).rejects.toMatchObject({ code: 'invalid-argument' });
    const v = await chamar(db, ORG, { action: 'seats_save', capacity: 3, companions_max: 2 });
    expect(v.settings).toEqual({ capacity: 3, companions_max: 2, respond_by_ms: null });

    expect((await chamar(db, { uid: 'ana' }, { action: 'attend', answer: 'going', party: [{ kind: 'child', name: 'Lia' }] })).status).toBe('going');
    expect(convite(db, 'ana')).toMatchObject({ source: 'club', party: [{ kind: 'child', name: 'Lia' }], queue_ms: NOW });
    await expect(chamar(db, { uid: 'bia' }, { action: 'attend', answer: 'going', party: [{ kind: 'adult' }, { kind: 'adult' }, { kind: 'adult' }] }))
      .rejects.toMatchObject({ code: 'invalid-argument' });
    expect((await chamar(db, { uid: 'bia' }, { action: 'attend', answer: 'going', party: [{ kind: 'adult' }] }, NOW + 1)).status).toBe('waitlist');
    expect((await chamar(db, { uid: 'caio' }, { action: 'attend', answer: 'going' }, NOW + 2)).status).toBe('going');
    expect((await chamar(db, { uid: 'davi' }, { action: 'attend', answer: 'going' }, NOW + 3)).status).toBe('waitlist');
    const vista = await chamar(db, { uid: 'davi' }, { action: 'seats_get' });
    expect(vista.summary).toEqual({ taken: 3, waiting: 2, capacity: 3, left: 0 });
    expect(vista.position).toBe(2);

    // Quem já vai não aumenta o grupo sem vaga.
    await expect(chamar(db, { uid: 'caio' }, { action: 'attend', answer: 'going', party: [{ kind: 'adult' }] }))
      .rejects.toMatchObject({ code: 'failed-precondition' });
    expect(convite(db, 'caio').status).toBe('going');

    // Ana sai: Bia (+1) entra, Davi segue na fila.
    expect((await chamar(db, { uid: 'ana' }, { action: 'attend', answer: 'not_going' })).status).toBe('not_going');
    expect(convite(db, 'ana').party).toEqual([]);
    expect(convite(db, 'bia').status).toBe('going');
    expect(convite(db, 'davi').status).toBe('waitlist');
    expect(avisos(db, 'bia').map((a) => a.title)).toEqual(['Abriu uma vaga: você está confirmado']);
  });

  it('o gatilho refaz a conta quando o navegador grava o convite direto', async () => {
    const db = cenario();
    await chamar(db, ORG, { action: 'seats_save', capacity: 1 });
    await chamar(db, { uid: 'ana' }, { action: 'attend', answer: 'going' });
    await chamar(db, { uid: 'bia' }, { action: 'attend', answer: 'going' }, NOW + 1);
    expect(convite(db, 'bia').status).toBe('waitlist');
    // Ana apaga o próprio convite pelo navegador ("Sair do evento").
    const antes = convite(db, 'ana');
    db.store.docs.delete('event_invites/ev1_ana');
    expect(await Seats.onInviteWritten(ctx(db), antes, null)).toBe(1);
    expect(convite(db, 'bia').status).toBe('going');
    // Caio grava "vou" direto, sem passar pelo servidor: vai para a fila.
    db.store.docs.set('event_invites/ev1_caio', { event_id: 'ev1', user_id: 'caio', status: 'going', updated_at_ms: NOW + 5 });
    expect(await Seats.onInviteWritten(ctx(db), null, convite(db, 'caio'))).toBe(1);
    expect(convite(db, 'caio')).toMatchObject({ status: 'waitlist', queue_ms: NOW + 5 });
    // Sem mudança que mexa nas vagas, nada acontece.
    expect(await Seats.onInviteWritten(ctx(db), convite(db, 'bia'), convite(db, 'bia'))).toBe(0);
  });

  it('o prazo recusa resposta nova, mas "não vou" e manter o lugar passam; diminuir as vagas avisa quem voltou à fila', async () => {
    const db = cenario();
    await chamar(db, ORG, { action: 'seats_save', capacity: 5, companions_max: 1, respond_by_ms: NOW + 10 });
    await chamar(db, { uid: 'ana' }, { action: 'attend', answer: 'going', party: [{ kind: 'adult' }] });
    await chamar(db, { uid: 'bia' }, { action: 'attend', answer: 'going' }, NOW + 1);
    const depois = NOW + 20;
    await expect(chamar(db, { uid: 'caio' }, { action: 'attend', answer: 'going' }, depois)).rejects.toMatchObject({ code: 'failed-precondition' });
    await expect(chamar(db, { uid: 'caio' }, { action: 'attend', answer: 'maybe' }, depois)).rejects.toMatchObject({ code: 'failed-precondition' });
    expect((await chamar(db, { uid: 'ana' }, { action: 'attend', answer: 'going', party: [] }, depois)).status).toBe('going');
    expect((await chamar(db, { uid: 'davi' }, { action: 'attend', answer: 'not_going' }, depois)).status).toBe('not_going');

    await chamar(db, { uid: 'ana' }, { action: 'attend', answer: 'going', party: [] });
    await chamar(db, ORG, { action: 'seats_save', capacity: 1, companions_max: 1 });
    expect(convite(db, 'ana').status).toBe('going');
    expect(convite(db, 'bia').status).toBe('waitlist');
    expect(avisos(db, 'bia').map((a) => a.title)).toEqual(['Você está na lista de espera']);
  });

  it('acompanhante: conta da plataforma (nome do cadastro, convite e aviso) ou nome + e-mail guardado só no servidor', async () => {
    const db = cenario();
    await chamar(db, ORG, { action: 'seats_save', capacity: 10, companions_max: 3 });
    const r = await chamar(db, { uid: 'ana' }, {
      action: 'attend', answer: 'going',
      party: [{ kind: 'adult', uid: 'bia', name: 'digitado' }, { kind: 'child', name: 'Léo', email: ' LEO@ex.com ', plays: false }],
    });
    expect(r.party).toEqual([
      { id: 'c1', kind: 'adult', name: 'BIA', uid: 'bia' },
      { id: 'c2', kind: 'child', name: 'Léo', plays: false, has_email: true },
    ]);
    expect(JSON.stringify(convite(db, 'ana'))).not.toContain('leo@ex.com');
    expect(db.store.docs.get('event_email_invites/club_event_ev1')).toMatchObject({
      pending_emails: ['leo@ex.com'], people: [{ email: 'leo@ex.com', host: 'ana', party_id: 'c2', name: 'Léo' }],
    });
    expect(convite(db, 'bia')).toMatchObject({ status: 'invited', source: 'party', invited_by: 'ana' });
    expect(avisos(db, 'bia')).toHaveLength(1);
    // Bia responde por conta própria: ela ocupa UM lugar, não dois.
    await chamar(db, { uid: 'bia' }, { action: 'attend', answer: 'going' }, NOW + 1);
    expect((await chamar(db, ORG, { action: 'seats_get' })).summary.taken).toBe(3);
    // Responder de novo mantém o e-mail ("has_email") e tirar o e-mail o apaga.
    await chamar(db, { uid: 'ana' }, { action: 'attend', answer: 'going', party: r.party });
    expect(db.store.docs.get('event_email_invites/club_event_ev1').pending_emails).toEqual(['leo@ex.com']);
    await chamar(db, { uid: 'ana' }, { action: 'attend', answer: 'going', party: [r.party[0], { ...r.party[1], has_email: false }] });
    expect(db.store.docs.get('event_email_invites/club_event_ev1').pending_emails).toEqual([]);
    expect(convite(db, 'ana').party[1].has_email).toBeUndefined();
    // Conta que não existe, a própria pessoa e e-mail torto são recusados.
    await expect(chamar(db, { uid: 'ana' }, { action: 'attend', answer: 'going', party: [{ kind: 'adult', uid: 'ninguem' }] }))
      .rejects.toMatchObject({ code: 'not-found' });
    await expect(chamar(db, { uid: 'ana' }, { action: 'attend', answer: 'going', party: [{ kind: 'adult', uid: 'ana' }] }))
      .rejects.toMatchObject({ code: 'invalid-argument' });
    await expect(chamar(db, { uid: 'ana' }, { action: 'attend', answer: 'going', party: [{ kind: 'adult', email: 'x@' }] }))
      .rejects.toMatchObject({ code: 'invalid-argument' });
  });

  it('a conta criada com o e-mail CONFIRMADO vira o acompanhante; sem confirmação, só o convite', async () => {
    const M = require('./eventEmailInvites.js');
    const db = cenario();
    await chamar(db, ORG, { action: 'seats_save', companions_max: 2 });
    await chamar(db, { uid: 'ana' }, { action: 'attend', answer: 'going', party: [{ kind: 'adult', name: 'Léo', email: 'leo@ex.com' }] });
    const auth = (verified) => ({ async getUser(uid) { return { uid, email: 'leo@ex.com', emailVerified: verified }; } });
    db.store.docs.set('users/leo', { full_name: 'Leonardo' });
    await M.onUserCreated({ ...ctx(db), auth: auth(true) }, 'leo', {}, { gravarAdmins: async () => {} });
    expect(convite(db, 'ana').party).toEqual([{ id: 'c1', kind: 'adult', name: 'Leonardo', uid: 'leo' }]);
    expect(convite(db, 'leo')).toMatchObject({ status: 'invited', source: 'party', invited_by: 'ana' });
    expect(db.store.docs.get('event_email_invites/club_event_ev1').pending_emails).toEqual([]);

    const db2 = cenario();
    await chamar(db2, ORG, { action: 'seats_save', companions_max: 2 });
    await chamar(db2, { uid: 'ana' }, { action: 'attend', answer: 'going', party: [{ kind: 'adult', name: 'Léo', email: 'leo@ex.com' }] });
    await M.onUserCreated({ ...ctx(db2), auth: auth(false) }, 'leo', {}, { gravarAdmins: async () => {} });
    expect(convite(db2, 'ana').party[0].uid).toBeUndefined();
    expect(convite(db2, 'leo')).toMatchObject({ status: 'invited' });

    // O convite de quem levou some (saiu, foi removido): o e-mail sai junto.
    const db3 = cenario();
    await chamar(db3, ORG, { action: 'seats_save', companions_max: 2 });
    await chamar(db3, { uid: 'ana' }, { action: 'attend', answer: 'going', party: [{ kind: 'adult', name: 'Léo', email: 'leo@ex.com' }] });
    const antes = convite(db3, 'ana');
    db3.store.docs.delete('event_invites/ev1_ana');
    await Seats.onInviteWritten(ctx(db3), antes, null);
    expect(db3.store.docs.get('event_email_invites/club_event_ev1').pending_emails).toEqual([]);
  });

  it('a confirmação escolhe a categoria do evento: a do financeiro manda no tipo e em quem joga; a que saiu não é gravada', async () => {
    const db = cenario();
    await chamar(db, ORG, { action: 'seats_save', companions_max: 2 });
    // Sem financeiro: as três padrão.
    let r = await chamar(db, { uid: 'ana' }, { action: 'attend', answer: 'going', self_cat: 'adult_watch' });
    expect(r.self_cat).toBe('adult_watch');
    expect(convite(db, 'ana')).toMatchObject({ self_cat: 'adult_watch', self_kind: 'adult', self_plays: false });
    expect((await chamar(db, ORG, { action: 'seats_get' })).categories.map((c) => c.id)).toEqual(['adult_play', 'adult_watch', 'child']);
    // Com o financeiro ligado: as categorias dele, com o preço.
    db.store.docs.set('platform_settings/global', { feature_flags: { event_invite_links: true, event_finance: true } });
    db.store.docs.set('event_finance/club_event_ev1', { enabled: true, categories: [
      { id: 'a', name: 'Adulto', price_cents: 5000, kind: 'adult', plays: true },
      { id: 'k', name: 'Criança que joga', price_cents: 0, kind: 'child', plays: true },
    ] });
    expect((await chamar(db, ORG, { action: 'seats_get' })).categories).toEqual([
      { id: 'a', name: 'Adulto', kind: 'adult', plays: true, price_cents: 5000 },
      { id: 'k', name: 'Criança que joga', kind: 'child', plays: true, price_cents: 0 },
    ]);
    r = await chamar(db, { uid: 'ana' }, { action: 'attend', answer: 'going', self_cat: 'k', party: [{ cat: 'k', kind: 'adult', name: 'Léo' }] });
    expect(convite(db, 'ana')).toMatchObject({ self_cat: 'k', self_kind: 'child', self_plays: true });
    expect(r.party).toEqual([{ id: 'c1', kind: 'child', name: 'Léo', cat: 'k', plays: true }]);
    // Responder sem dizer a categoria mantém a de antes; a que não existe não é gravada.
    await chamar(db, { uid: 'ana' }, { action: 'attend', answer: 'maybe' });
    expect(convite(db, 'ana').self_cat).toBe('k');
    await chamar(db, { uid: 'ana' }, { action: 'attend', answer: 'going', self_cat: 'sumiu' });
    expect(convite(db, 'ana')).toMatchObject({ self_cat: null, self_kind: 'child', self_plays: true });
    // Quem organiza também escolhe a categoria ao responder por alguém.
    db.store.docs.set('event_invites/ev1_bia', { event_id: 'ev1', user_id: 'bia', user_name: 'BIA', status: 'invited' });
    await chamar(db, ORG, { action: 'attend_for', uid: 'bia', answer: 'going', self_cat: 'a' });
    expect(convite(db, 'bia')).toMatchObject({ self_cat: 'a', self_kind: 'adult', self_plays: true });
    expect(avisos(db, 'bia').map((a) => a.message)).toEqual(['Como "Adulto". Se não for assim, abra o evento e responda — a sua resposta vale.']);
  });

  it('quem organiza responde por um convidado: prazo não barra, vaga sim; a pessoa é avisada e a resposta dela vale por cima', async () => {
    const db = cenario();
    await chamar(db, ORG, { action: 'seats_save', capacity: 2, companions_max: 2, respond_by_ms: NOW - 1 });
    db.store.docs.set('event_invites/ev1_bia', { event_id: 'ev1', user_id: 'bia', user_name: 'BIA', status: 'invited' });
    db.store.docs.set('event_invites/ev1_caio', { event_id: 'ev1', user_id: 'caio', user_name: 'CAIO', status: 'invited' });
    await expect(chamar(db, { uid: 'ana' }, { action: 'attend_for', uid: 'bia', answer: 'going' })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(chamar(db, ORG, { action: 'attend_for', uid: 'davi', answer: 'going' })).rejects.toMatchObject({ code: 'not-found' });
    const r = await chamar(db, ORG, { action: 'attend_for', uid: 'bia', answer: 'going', party: [{ kind: 'child', name: 'Lia', plays: true }] });
    expect(r.status).toBe('going');
    expect(convite(db, 'bia')).toMatchObject({ answered_by: 'org', answered_by_name: 'Organizador', party: [{ name: 'Lia', plays: true }] });
    expect(avisos(db, 'bia').map((a) => a.title)).toEqual(['Organizador confirmou a sua presença no evento "Churrasco"']);
    expect((await chamar(db, ORG, { action: 'attend_for', uid: 'caio', answer: 'going' }, NOW + 1)).status).toBe('waitlist');
    // A própria pessoa, depois: a marca sai.
    await chamar(db, { uid: 'bia' }, { action: 'attend', answer: 'not_going' }, NOW + 2);
    expect(convite(db, 'bia')).toMatchObject({ status: 'not_going', answered_by: null });
    expect(convite(db, 'caio').status).toBe('going');
  });

  it('o link usa a mesma conta e o peek mostra as vagas e a posição', async () => {
    const db = cenario();
    await chamar(db, ORG, { action: 'seats_save', capacity: 1 });
    const { link } = await I.invite(ctx(db), ORG, { action: 'link_create', kind: 'club_event', id: 'ev1' });
    await chamar(db, { uid: 'ana' }, { action: 'attend', answer: 'going' });
    const r = await I.invite(ctx(db, NOW + 1), { uid: 'fora' }, { action: 'respond', token: link.token, answer: 'going' });
    expect(r.status).toBe('waitlist');
    expect(convite(db, 'fora')).toMatchObject({ source: 'link', invited_by: 'org', status: 'waitlist' });
    const p = await I.invite(ctx(db), { uid: 'fora' }, { action: 'peek', token: link.token });
    expect(p.seats).toMatchObject({ summary: { taken: 1, waiting: 1, capacity: 1, left: 0 }, position: 1 });
    expect(p.my).toMatchObject({ status: 'waitlist', party: [] });
    // Na fila, a pessoa ainda não entra nos dias de jogo do evento.
    db.store.docs.set('club_events/ev1/dates/d1', { date_time: '2026-12-05T09:00' });
    await expect(I.invite(ctx(db), { uid: 'fora' }, { action: 'date_join', token: link.token, dateId: 'd1' }))
      .rejects.toMatchObject({ code: 'failed-precondition' });
    // Sem conta, o link mostra as vagas, nunca quem está nelas.
    const anon = await I.invite(ctx(db), null, { action: 'peek', token: link.token });
    expect(anon.seats.position).toBeNull();
    expect(anon.my).toBeNull();
  });
});
