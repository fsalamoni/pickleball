/**
 * Convite por link do evento no SERVIDOR contra um Firestore falso: só quem
 * organiza gera e revoga, gerar de novo derruba o link anterior, o link
 * mostra o evento até a quem não entrou, a resposta grava o convite de
 * sempre e avisa quem organiza, a data com dia de jogo põe a pessoa no dia
 * (participante + passagem), o dia de arena não aceita link, e vencido,
 * revogado ou de evento apagado respondem igual.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import * as C from '@/modules/events/domain/invite.js';

const require = createRequire(import.meta.url);
const I = require('./eventInvite.js');
const S = require('./eventInvitePolicy.js');
const { createFakeDb, FakeFieldValue } = require('../tests/fakes/fakeFirestore.cjs');

const NOW = Date.UTC(2026, 10, 30, 15, 0, 0);
const ORG = { uid: 'org' };
const ANA = { uid: 'ana' };
const FORA = { uid: 'fora' };

function cenario({ flag = true } = {}) {
  return createFakeDb({
    'platform_settings/global': { feature_flags: { event_invite_links: flag } },
    'users/org': { platform_name: 'Organizador' },
    'users/fora': { full_name: 'Fora do Clube', competition_gender: 'female', photo_url: 'https://x/f.jpg' },
    'clubs/c1': { name: 'Clube Azul' },
    'club_events/ev1': { club_id: 'c1', created_by: 'org', title: 'Confraternização', visibility: 'private', location: 'Sede' },
    'club_events/ev1/dates/d1': { date_time: '2026-12-05T09:00', location: 'Quadra 1', game_day_id: 'gdc' },
    'club_events/ev1/dates/d2': { date_time: '2026-12-12T09:00', location: '' },
    'club_events/ev1/dates/dvelha': { date_time: '2026-11-01T09:00' },
    'club_members/c1_org': { club_id: 'c1', user_id: 'org', role: 'member' },
    'club_members/c1_ana': { club_id: 'c1', user_id: 'ana', role: 'member' },
    'game_days/gdc': { club_id: 'c1', club_event_id: 'ev1', created_by: 'org', member_uids: ['org'], visibility: 'private' },
    'game_days/gd1': { created_by: 'org', member_uids: ['org'], visibility: 'private', title: 'Play de sábado', date: '2026-12-06', time: '08:00' },
    'game_days/gda': { created_by: 'org', arena_id: 'a1', member_uids: ['org'], visibility: 'public', title: 'Dia da arena' },
  });
}
const ctx = (db, now = NOW) => ({ db, now, FieldValue: FakeFieldValue, Timestamp: { fromMillis: (ms) => ({ ms }) }, logger: { info() {}, warn() {} } });
const chamar = (db, actor, data, now) => I.invite(ctx(db, now), actor, data);
const docs = (db, col) => [...db.store.docs.entries()].filter(([p]) => p.startsWith(`${col}/`) && p.split('/').length === 2).map(([p, d]) => ({ id: p.split('/')[1], ...d }));
const sub = (db, prefix) => [...db.store.docs.entries()].filter(([p]) => p.startsWith(prefix)).map(([p, d]) => ({ path: p, ...d }));
const EV = { kind: 'club_event', id: 'ev1' };

describe('régua do convite', () => {
  it('cliente e servidor têm a mesma régua', () => {
    ['INVITE_LINK_DAYS', 'INVITE_LINK_ANSWERS', 'INVITE_TOKEN_PATTERN'].forEach((k) => expect(S[k], k).toEqual(C[k]));
    expect(Object.keys(C.INVITE_ANSWER_LABELS)).toEqual([...S.INVITE_LINK_ANSWERS]);
  });
});

describe('link: quem organiza', () => {
  it('só quem organiza gera; gerar de novo derruba o anterior; o id é o hash do token', async () => {
    const db = cenario();
    await expect(chamar(db, ANA, { action: 'link_create', ...EV })).rejects.toMatchObject({ code: 'permission-denied' });
    const a = await chamar(db, ORG, { action: 'link_create', ...EV, days: 7 });
    expect(a.link.token).toMatch(new RegExp(S.INVITE_TOKEN_PATTERN));
    expect(a.link.expires_ms).toBe(NOW + 7 * 86400000);
    expect(docs(db, 'event_invite_links').map((d) => d.id)).toEqual([I.hashToken(a.link.token)]);
    const b = await chamar(db, ORG, { action: 'link_create', ...EV, days: 999 });
    expect(b.link.days).toBe(30);
    expect(docs(db, 'event_invite_links').map((d) => d.id)).toEqual([I.hashToken(b.link.token)]);
    expect((await chamar(db, ORG, { action: 'link_get', ...EV })).link.token).toBe(b.link.token);
    await chamar(db, ORG, { action: 'link_revoke', ...EV });
    expect((await chamar(db, ORG, { action: 'link_get', ...EV })).link).toBeNull();
    expect((await chamar(db, FORA, { action: 'peek', token: b.link.token })).valid).toBe(false);
  });

  it('o dia de jogo de um evento de clube vira o link do evento; o de arena não aceita link', async () => {
    const db = cenario();
    const r = await chamar(db, ORG, { action: 'link_create', kind: 'game_day', id: 'gdc' });
    expect(r).toMatchObject({ kind: 'club_event', id: 'ev1' });
    await expect(chamar(db, ORG, { action: 'link_create', kind: 'game_day', id: 'gda' })).rejects.toMatchObject({ code: 'failed-precondition' });
  });

  it('com a flag desligada, nada; e o peek diz só que está fora', async () => {
    const db = cenario({ flag: false });
    await expect(chamar(db, ORG, { action: 'link_create', ...EV })).rejects.toMatchObject({ code: 'failed-precondition' });
    expect(await chamar(db, null, { action: 'peek', token: 'x'.repeat(32) })).toEqual({ valid: false, off: true });
  });
});

describe('link: quem recebe', () => {
  it('sem conta vê o evento e as próximas datas; sem conta não responde', async () => {
    const db = cenario();
    const { link } = await chamar(db, ORG, { action: 'link_create', ...EV });
    const p = await chamar(db, null, { action: 'peek', token: link.token });
    expect(p).toMatchObject({ valid: true, kind: 'club_event', title: 'Confraternização', club_name: 'Clube Azul', invited_by: 'Organizador', my: null });
    expect(p.dates.map((d) => [d.id, d.game_day])).toEqual([['d1', true], ['d2', false]]);
    await expect(chamar(db, null, { action: 'respond', token: link.token, answer: 'going' })).rejects.toMatchObject({ code: 'unauthenticated' });
  });

  it('"vou" grava o convite de sempre (source link), conta o uso e avisa quem organiza uma vez', async () => {
    const db = cenario();
    const { link } = await chamar(db, ORG, { action: 'link_create', ...EV });
    await chamar(db, FORA, { action: 'respond', token: link.token, answer: 'going' });
    expect(docs(db, 'event_invites')[0]).toMatchObject({ id: 'ev1_fora', event_id: 'ev1', user_id: 'fora', status: 'going', source: 'link', invited_by: 'org', user_name: 'Fora do Clube' });
    expect(docs(db, 'event_invite_links')[0].uses).toBe(1);
    expect(docs(db, 'notifications').map((n) => n.user_id)).toEqual(['org']);
    await chamar(db, FORA, { action: 'respond', token: link.token, answer: 'maybe' });
    expect(docs(db, 'event_invites')[0].status).toBe('maybe');
    expect(docs(db, 'event_invite_links')[0].uses).toBe(1);
    expect(docs(db, 'notifications')).toHaveLength(1);
    const p = await chamar(db, FORA, { action: 'peek', token: link.token });
    expect(p.my).toMatchObject({ status: 'maybe', organizer: false });
  });

  it('⭐ o nível do cadastro (de pickleball) só entra no dia de pickleball; no de outro esporte fica vazio', async () => {
    const entrar = async (diaExtra) => {
      const db = cenario();
      db.store.docs.set('users/fora', { ...db.store.docs.get('users/fora'), level: 'advanced' });
      db.store.docs.set('game_days/gdc', { ...db.store.docs.get('game_days/gdc'), ...diaExtra });
      const { link } = await chamar(db, ORG, { action: 'link_create', ...EV });
      await chamar(db, FORA, { action: 'date_join', token: link.token, dateId: 'd1' });
      return sub(db, 'game_days/gdc/participants/')[0].play_level;
    };
    expect(await entrar({})).toBe('advanced');
    expect(await entrar({ sport: 'padel' })).toBeNull();
  });

  it('na data com dia de jogo: presença + participante + passagem; sem dia de jogo, só a presença', async () => {
    const db = cenario();
    const { link } = await chamar(db, ORG, { action: 'link_create', ...EV });
    await chamar(db, FORA, { action: 'respond', token: link.token, answer: 'going' });
    const r = await chamar(db, FORA, { action: 'date_join', token: link.token, dateId: 'd1' });
    expect(r).toMatchObject({ joined: true, game_day_id: 'gdc', rsvp: 'going' });
    const gd = db.store.docs.get('game_days/gdc');
    expect(gd.member_uids).toEqual(['org', 'fora']);
    expect(gd.invited_uids).toEqual(['fora']);
    const parts = sub(db, 'game_days/gdc/participants/');
    expect(parts).toHaveLength(1);
    expect(parts[0]).toMatchObject({ user_id: 'fora', name: 'Fora do Clube', source: 'joined', play_gender: 'female', skip_remaining: 0, partner_id: null });
    // De novo: não duplica.
    await chamar(db, FORA, { action: 'date_join', token: link.token, dateId: 'd1' });
    expect(sub(db, 'game_days/gdc/participants/')).toHaveLength(1);
    expect(db.store.docs.get('club_events/ev1/date_rsvps/d1_fora')).toMatchObject({ status: 'going', user_id: 'fora', date_id: 'd1' });
    const r2 = await chamar(db, FORA, { action: 'date_join', token: link.token, dateId: 'd2', join: false });
    expect(r2).toMatchObject({ joined: false, rsvp: 'not_going', game_day_id: null });
    const p = await chamar(db, FORA, { action: 'peek', token: link.token });
    expect(p.my.dates).toEqual({ d1: { rsvp: 'going', joined: true }, d2: { rsvp: 'not_going', joined: false } });
  });

  it('o link basta: quem abre com a conta passa a ver o evento, mesmo fora da lista; responder depois avisa uma vez', async () => {
    const db = cenario();
    const { link } = await chamar(db, ORG, { action: 'link_create', ...EV });
    const p = await chamar(db, FORA, { action: 'peek', token: link.token });
    expect(p.my).toMatchObject({ status: 'invited', organizer: false });
    expect(db.store.docs.get('event_invites/ev1_fora')).toMatchObject({ status: 'invited', source: 'link', invited_by: 'org', user_id: 'fora' });
    expect(docs(db, 'event_invite_links')[0].uses).toBe(1);
    // Abrir de novo não conta outro uso nem mexe no convite.
    await chamar(db, FORA, { action: 'peek', token: link.token });
    expect(docs(db, 'event_invite_links')[0].uses).toBe(1);
    // Quem organiza não ganha convite.
    await chamar(db, ORG, { action: 'peek', token: link.token });
    expect(db.store.docs.get('event_invites/ev1_org')).toBeUndefined();
    await chamar(db, FORA, { action: 'respond', token: link.token, answer: 'going' });
    expect(db.store.docs.get('event_invites/ev1_fora').status).toBe('going');
    expect(docs(db, 'event_invite_links')[0].uses).toBe(1);
    expect(docs(db, 'notifications').map((n) => n.user_id)).toEqual(['org']);
  });

  it('o link basta também para a data: "vou jogar" sem ter respondido ao evento', async () => {
    const db = cenario();
    const { link } = await chamar(db, ORG, { action: 'link_create', ...EV });
    const r = await chamar(db, FORA, { action: 'date_join', token: link.token, dateId: 'd1' });
    expect(r).toMatchObject({ joined: true, game_day_id: 'gdc' });
    expect(db.store.docs.get('event_invites/ev1_fora').status).toBe('invited');
    expect(db.store.docs.get('game_days/gdc').member_uids).toContain('fora');
  });

  it('dia de jogo: abrir o link com a conta já deixa ler o dia; jogar segue no "Vou jogar"', async () => {
    const db = cenario();
    const { link } = await chamar(db, ORG, { action: 'link_create', kind: 'game_day', id: 'gd1' });
    const p = await chamar(db, FORA, { action: 'peek', token: link.token });
    expect(p.my).toMatchObject({ joined: false });
    expect(db.store.docs.get('game_days/gd1')).toMatchObject({ member_uids: ['org', 'fora'], invited_uids: ['fora'] });
    expect(sub(db, 'game_days/gd1/participants/')).toHaveLength(0);
    await chamar(db, FORA, { action: 'respond', token: link.token, answer: 'going' });
    expect(sub(db, 'game_days/gd1/participants/')).toHaveLength(1);
    expect(docs(db, 'event_invite_links')[0].uses).toBe(1);
  });

  it('convidado de fora sem o link (flag desligada): o "vou" da data passa pelo id; o token segue exigindo a flag', async () => {
    const db = cenario({ flag: false });
    await expect(chamar(db, FORA, { action: 'date_join', id: 'ev1', dateId: 'd1' })).rejects.toBeTruthy();
    db.store.docs.set('event_invites/ev1_fora', { event_id: 'ev1', user_id: 'fora', status: 'accepted' });
    const r = await chamar(db, FORA, { action: 'date_join', id: 'ev1', dateId: 'd1' });
    expect(r).toMatchObject({ joined: true, game_day_id: 'gdc' });
    expect(db.store.docs.get('game_days/gdc').member_uids).toContain('fora');
    await expect(chamar(db, FORA, { action: 'date_join', token: 'x'.repeat(32), dateId: 'd1' })).rejects.toMatchObject({ code: 'failed-precondition' });
  });

  it('dia de jogo do atleta: "vou" entra no dia e avisa o criador; outra resposta é recusada', async () => {
    const db = cenario();
    const { link } = await chamar(db, ORG, { action: 'link_create', kind: 'game_day', id: 'gd1' });
    const p = await chamar(db, null, { action: 'peek', token: link.token });
    expect(p).toMatchObject({ valid: true, kind: 'game_day', title: 'Play de sábado', date: '2026-12-06', time: '08:00' });
    await expect(chamar(db, FORA, { action: 'respond', token: link.token, answer: 'maybe' })).rejects.toMatchObject({ code: 'invalid-argument' });
    await chamar(db, FORA, { action: 'respond', token: link.token, answer: 'going' });
    expect(db.store.docs.get('game_days/gd1').member_uids).toEqual(['org', 'fora']);
    expect(docs(db, 'notifications').map((n) => n.user_id)).toEqual(['org']);
    expect((await chamar(db, FORA, { action: 'peek', token: link.token })).my).toEqual({ joined: true, organizer: false });
  });

  it('vencido, token malformado e evento apagado respondem igual; apagar o evento leva o link', async () => {
    const db = cenario();
    const { link } = await chamar(db, ORG, { action: 'link_create', ...EV, days: 7 });
    expect((await chamar(db, FORA, { action: 'peek', token: link.token }, NOW + 8 * 86400000)).valid).toBe(false);
    expect((await chamar(db, FORA, { action: 'peek', token: 'curto' })).valid).toBe(false);
    await expect(chamar(db, FORA, { action: 'respond', token: link.token, answer: 'going' }, NOW + 8 * 86400000)).rejects.toMatchObject({ code: 'failed-precondition' });
    db.store.docs.delete('club_events/ev1');
    expect((await chamar(db, FORA, { action: 'peek', token: link.token })).valid).toBe(false);
    expect(await I.cleanupLinks(ctx(db), 'club_event_ev1')).toBe(1);
    expect(docs(db, 'event_invite_links')).toHaveLength(0);
  });

  it('ação desconhecida e protótipo não passam', async () => {
    const db = cenario();
    await expect(chamar(db, ORG, { action: 'constructor' })).rejects.toMatchObject({ code: 'invalid-argument' });
  });
});
