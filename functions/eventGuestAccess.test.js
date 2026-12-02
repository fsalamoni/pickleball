/**
 * O convidado de FORA do clube nos dias de jogo do evento (docs/59 §4.2):
 * convite criado ⇒ lê os dias de jogo; convite apagado ⇒ perde só o que o
 * evento deu; dia de jogo novo já nasce com ele; abrir o evento conserta o
 * convite antigo. Quem é do clube não é tocado.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const G = require('./eventGuestAccess.js');
const M = require('./eventManage.js');
const { createFakeDb, FakeFieldValue } = require('../tests/fakes/fakeFirestore.cjs');

function cenario() {
  return createFakeDb({
    'platform_settings/global': { feature_flags: {} },
    'club_events/ev1': { club_id: 'c1', created_by: 'org', title: 'Churrasco', visibility: 'private' },
    'club_members/c1_org': { club_id: 'c1', user_id: 'org', role: 'admin' },
    'club_members/c1_ana': { club_id: 'c1', user_id: 'ana', role: 'member' },
    'users/fora': { full_name: 'Fora' },
    'game_days/gd1': { club_event_id: 'ev1', club_id: 'c1', created_by: 'org', member_uids: ['org'], admin_uids: [] },
    'game_days/gd9': { club_event_id: 'outro', club_id: 'c1', created_by: 'org', member_uids: ['org'] },
  });
}
const ctx = (db) => ({ db, now: Date.UTC(2026, 11, 2), FieldValue: FakeFieldValue, logger: { info() {}, warn() {} } });
const dia = (db, id) => db.store.docs.get(`game_days/${id}`);
const convite = (uid) => ({ event_id: 'ev1', user_id: uid, status: 'pending' });

describe('acesso do convidado de fora do clube aos dias de jogo do evento', () => {
  it('regras puras: conceder é idempotente; revogar só desfaz o que o evento deu', () => {
    const gd = { created_by: 'org', member_uids: ['org'] };
    const p = G.concederNoDia(gd, ['fora']);
    expect(p).toEqual({ member_uids: ['org', 'fora'], invited_uids: ['fora'], event_guest_uids: ['fora'] });
    expect(G.concederNoDia({ ...gd, ...p }, ['fora'])).toBeNull();
    expect(G.concederNoDia(gd, ['org'])).toBeNull();
    expect(G.revogarNoDia({ ...gd, ...p }, 'fora')).toEqual({ event_guest_uids: [], invited_uids: [], member_uids: ['org'] });
    expect(G.revogarNoDia({ ...gd, ...p }, 'fora', { joga: true }).member_uids).toBeUndefined();
    expect(G.revogarNoDia({ ...gd, member_uids: ['org', 'x'], invited_uids: ['x'] }, 'x')).toBeNull();
  });

  it('convite criado dá o acesso a quem é de fora, e só nos dias deste evento', async () => {
    const db = cenario();
    expect(await G.onInviteWritten(ctx(db), null, convite('fora'))).toBe(1);
    expect(dia(db, 'gd1')).toMatchObject({ member_uids: ['org', 'fora'], invited_uids: ['fora'], event_guest_uids: ['fora'] });
    expect(dia(db, 'gd9').member_uids).toEqual(['org']);
    expect(await G.onInviteWritten(ctx(db), convite('fora'), { ...convite('fora'), status: 'accepted' })).toBe(0);
  });

  it('quem é do clube não é tocado (já lê pelo clube)', async () => {
    const db = cenario();
    expect(await G.onInviteWritten(ctx(db), null, convite('ana'))).toBe(0);
    expect(dia(db, 'gd1').member_uids).toEqual(['org']);
  });

  it('convite apagado tira o acesso, mas quem está jogando no dia continua', async () => {
    const db = cenario();
    await G.onInviteWritten(ctx(db), null, convite('fora'));
    await G.onInviteWritten(ctx(db), null, convite('bia'));
    db.store.docs.set('game_days/gd1/participants/p1', { user_id: 'bia' });
    await G.onInviteWritten(ctx(db), convite('fora'), null);
    await G.onInviteWritten(ctx(db), convite('bia'), null);
    const gd = dia(db, 'gd1');
    expect(gd.member_uids).toEqual(['org', 'bia']);
    expect(gd.event_guest_uids).toEqual([]);
    expect(gd.invited_uids).toEqual([]);
  });

  it('dia de jogo novo do evento já nasce com os convidados de fora', async () => {
    const db = cenario();
    db.store.docs.set('event_invites/ev1_fora', convite('fora'));
    db.store.docs.set('event_invites/ev1_ana', convite('ana'));
    const gd2 = { club_event_id: 'ev1', club_id: 'c1', created_by: 'org', member_uids: ['org'] };
    db.store.docs.set('game_days/gd2', gd2);
    expect(await G.onGameDayCreated(ctx(db), 'gd2', gd2)).toBe(true);
    expect(dia(db, 'gd2').member_uids).toEqual(['org', 'fora']);
    expect(await G.onGameDayCreated(ctx(db), 'gd2', dia(db, 'gd2'))).toBe(false);
  });

  it('abrir o evento conserta o convite anterior a esta regra, sem flag nenhuma', async () => {
    const db = cenario();
    db.store.docs.set('event_invites/ev1_fora', convite('fora'));
    await M.manage(ctx(db), { uid: 'fora' }, { id: 'ev1', action: 'role' });
    expect(dia(db, 'gd1').member_uids).toContain('fora');
  });
});
