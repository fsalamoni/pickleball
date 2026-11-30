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
