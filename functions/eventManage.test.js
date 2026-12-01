/**
 * Administradores do evento de clube no SERVIDOR (docs/59 §8): só o dono
 * nomeia, qualquer conta da plataforma (do clube ou não), a lista dá poder em
 * TODAS as ferramentas do evento (pelo `eventTargets`), os dias de jogo seguem
 * a lista sem perder quem o dia nomeou, e só o dono tira alguém da lista.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const M = require('./eventManage.js');
const { resolveTarget, organizerUids } = require('./eventTargets.js');
const { createFakeDb, FakeFieldValue } = require('../tests/fakes/fakeFirestore.cjs');

const NOW = Date.UTC(2026, 10, 30, 15, 0, 0);
const membro = (uid, role = 'member') => ({ [`club_members/c1_${uid}`]: { club_id: 'c1', user_id: uid, role }, [`users/${uid}`]: { full_name: uid.toUpperCase() } });

function cenario({ flag = true, visibility = 'public' } = {}) {
  return createFakeDb({
    'platform_settings/global': { feature_flags: { event_admins: flag } },
    'club_events/ev1': { club_id: 'c1', created_by: 'org', title: 'Churrasco', visibility },
    ...membro('org'), ...membro('ana'), ...membro('bia'), ...membro('chefe', 'admin'),
    'users/fora': { full_name: 'Fora' },
    'game_days/gd1': { club_event_id: 'ev1', club_id: 'c1', created_by: 'org', admin_uids: ['bia'] },
    'game_days/gd2': { club_event_id: 'outro', club_id: 'c1', created_by: 'org', admin_uids: [] },
  });
}
const ctx = (db) => ({ db, now: NOW, FieldValue: FakeFieldValue, Timestamp: { fromMillis: (ms) => ({ ms }) }, logger: { info() {}, warn() {} } });
const chamar = (db, uid, data) => M.manage(ctx(db), { uid }, { id: 'ev1', ...data });
const doc = (db, p) => db.store.docs.get(p);
const avisos = (db, uid) => [...db.store.docs.entries()].filter(([p, d]) => p.startsWith('notifications/') && d.user_id === uid).map(([, d]) => d);

describe('administradores do evento', () => {
  it('o dono nomeia; o administrador passa a organizar e é avisado', async () => {
    const db = cenario();
    expect((await resolveTarget(ctx(db), { uid: 'ana' }, { kind: 'club_event', id: 'ev1' })).canModerate).toBe(false);
    const r = await chamar(db, 'org', { action: 'admins_set', uids: ['ana'] });
    expect(r.admins.map((a) => a.uid)).toEqual(['ana']);
    const alvo = await resolveTarget(ctx(db), { uid: 'ana' }, { kind: 'club_event', id: 'ev1' });
    expect(alvo.canModerate).toBe(true);
    expect(alvo.owner).toBe(false);
    expect(await organizerUids(ctx(db), alvo)).toContain('ana');
    expect(avisos(db, 'ana')[0].link).toBe('/clubes/c1/eventos/ev1/gerir');
    expect([...db.store.docs.values()].some((d) => d.action === 'event_admins_set')).toBe(true);
  });

  it('o papel: dono, administrador, tesoureiro e quem só participa', async () => {
    const db = cenario();
    await chamar(db, 'org', { action: 'admins_set', uids: ['ana'] });
    db.store.docs.set('event_finance/club_event_ev1', { treasurers: ['bia'] });
    expect(await chamar(db, 'org', { action: 'role' })).toMatchObject({ organizer: true, owner: true, treasurer: false, admins: [{ uid: 'ana', name: 'ANA' }] });
    expect(await chamar(db, 'chefe', { action: 'role' })).toMatchObject({ organizer: true, owner: true });
    expect(await chamar(db, 'ana', { action: 'role' })).toMatchObject({ organizer: true, owner: false });
    const tes = await chamar(db, 'bia', { action: 'role' });
    expect(tes).toMatchObject({ organizer: false, treasurer: true });
    expect(tes.admins).toBeUndefined();
    await expect(chamar(db, 'fora', { action: 'role' })).rejects.toThrow(/acesso/);
  });

  it('só o dono nomeia, só conta da plataforma, até 10, com a flag', async () => {
    const db = cenario();
    await chamar(db, 'org', { action: 'admins_set', uids: ['ana'] });
    await expect(chamar(db, 'ana', { action: 'admins_set', uids: ['ana', 'bia'] })).rejects.toThrow(/criou o evento/);
    await expect(chamar(db, 'org', { action: 'admins_set', uids: ['naoexiste'] })).rejects.toThrow(/conta da plataforma/);
    await expect(chamar(db, 'org', { action: 'admins_set', uids: Array.from({ length: 11 }, (_, i) => `u${i}`) })).rejects.toThrow(/10/);
    await expect(chamar(cenario({ flag: false }), 'org', { action: 'admins_set', uids: ['ana'] })).rejects.toThrow(/disponíveis/);
    // O papel não depende da flag: a área de gestão existe sem ela.
    expect(await chamar(cenario({ flag: false }), 'org', { action: 'role' })).toMatchObject({ organizer: true });
  });

  it('administrador de FORA do clube: organiza, ganha o convite e entra nos dias de jogo', async () => {
    const db = cenario();
    await chamar(db, 'org', { action: 'admins_set', uids: ['fora'] });
    expect((await resolveTarget(ctx(db), { uid: 'fora' }, { kind: 'club_event', id: 'ev1' })).canModerate).toBe(true);
    expect(doc(db, 'event_invites/ev1_fora')).toMatchObject({ status: 'invited', source: 'platform' });
    expect(doc(db, 'game_days/gd1')).toMatchObject({ admin_uids: ['bia', 'fora'], member_uids: ['fora'] });
    // Membro do clube num evento público não precisa de convite.
    await chamar(db, 'org', { action: 'admins_set', uids: ['fora', 'ana'] });
    expect(doc(db, 'event_invites/ev1_ana')).toBeUndefined();
  });

  it('sair do clube não tira do evento: só o dono tira', async () => {
    const db = cenario();
    await chamar(db, 'org', { action: 'admins_set', uids: ['ana'] });
    db.store.docs.delete('club_members/c1_ana');
    expect((await resolveTarget(ctx(db), { uid: 'ana' }, { kind: 'club_event', id: 'ev1' })).canModerate).toBe(true);
    await chamar(db, 'org', { action: 'admins_set', uids: [] });
    expect((await resolveTarget(ctx(db), { uid: 'ana' }, { kind: 'club_event', id: 'ev1' })).canModerate).toBe(false);
  });

  it('evento privado: o administrador ganha o convite (sem apagar uma resposta que já existe)', async () => {
    const db = cenario({ visibility: 'private' });
    db.store.docs.set('event_invites/ev1_bia', { event_id: 'ev1', user_id: 'bia', status: 'going' });
    await chamar(db, 'org', { action: 'admins_set', uids: ['ana', 'bia'] });
    expect(doc(db, 'event_invites/ev1_ana')).toMatchObject({ status: 'invited', user_name: 'ANA', event_id: 'ev1' });
    expect(doc(db, 'event_invites/ev1_bia').status).toBe('going');
  });

  it('os dias de jogo do evento seguem a lista e mantêm quem o dia nomeou', async () => {
    const db = cenario();
    await chamar(db, 'org', { action: 'admins_set', uids: ['ana'] });
    expect(doc(db, 'game_days/gd1')).toMatchObject({ admin_uids: ['bia', 'ana'], event_admin_uids: ['ana'] });
    expect(doc(db, 'game_days/gd2').admin_uids).toEqual([]);
    await chamar(db, 'org', { action: 'admins_set', uids: [] });
    expect(doc(db, 'game_days/gd1')).toMatchObject({ admin_uids: ['bia'], event_admin_uids: [] });
  });

  it('dia de jogo NOVO do evento nasce com os administradores', async () => {
    const db = cenario();
    await chamar(db, 'org', { action: 'admins_set', uids: ['ana'] });
    const gd = { club_event_id: 'ev1', admin_uids: [] };
    db.store.docs.set('game_days/gd9', gd);
    expect(await M.onGameDayCreated(ctx(db), 'gd9', gd)).toBe(true);
    expect(doc(db, 'game_days/gd9')).toMatchObject({ admin_uids: ['ana'], event_admin_uids: ['ana'] });
    expect(await M.onGameDayCreated(ctx(db), 'gd2', doc(db, 'game_days/gd2'))).toBe(false);
  });

  it('apagar o evento apaga a lista', async () => {
    const db = cenario();
    await chamar(db, 'org', { action: 'admins_set', uids: ['ana'] });
    await M.cleanupAdmins(ctx(db), 'ev1');
    expect(doc(db, 'event_admins/club_event_ev1')).toBeUndefined();
  });
});
