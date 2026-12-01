/**
 * Pessoas de FORA da plataforma no evento de clube (docs/59 §4.1 e §8.1):
 * nome + e-mail guardados pelo servidor, reconhecidos quando a conta nasce.
 * O administrador só assume com o e-mail confirmado; o convidado vira o
 * convite de sempre. Só quem organiza convida pelo e-mail.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const M = require('./eventManage.js');
const { resolveTarget } = require('./eventTargets.js');
const { createFakeDb, FakeFieldValue } = require('../tests/fakes/fakeFirestore.cjs');

const NOW = Date.UTC(2026, 11, 1, 15, 0, 0);
const membro = (uid, role = 'member') => ({ [`club_members/c1_${uid}`]: { club_id: 'c1', user_id: uid, role }, [`users/${uid}`]: { full_name: uid.toUpperCase() } });

function cenario({ admins = true, links = true } = {}) {
  return createFakeDb({
    'platform_settings/global': { feature_flags: { event_admins: admins, event_invite_links: links } },
    'club_events/ev1': { club_id: 'c1', created_by: 'org', title: 'Churrasco', visibility: 'public' },
    ...membro('org'), ...membro('ana'),
    'game_days/gd1': { club_event_id: 'ev1', club_id: 'c1', created_by: 'org', admin_uids: [] },
  });
}

/** Auth falso: as contas por e-mail. */
function fakeAuth(contas = {}) {
  return {
    async getUserByEmail(email) {
      const c = Object.entries(contas).find(([, v]) => v.email === email);
      if (!c) throw new Error('auth/user-not-found');
      return { uid: c[0], email: c[1].email, emailVerified: Boolean(c[1].verified) };
    },
    async getUser(uid) {
      if (!contas[uid]) throw new Error('auth/user-not-found');
      return { uid, email: contas[uid].email, emailVerified: Boolean(contas[uid].verified) };
    },
  };
}
const ctx = (db, contas) => ({ db, now: NOW, auth: fakeAuth(contas), FieldValue: FakeFieldValue, Timestamp: { fromMillis: (ms) => ({ ms }) }, logger: { info() {}, warn() {} } });
const chamar = (db, actor, data, contas = {}) => M.manage(ctx(db, contas), typeof actor === 'string' ? { uid: actor } : actor, { id: 'ev1', ...data });
const doc = (db, p) => db.store.docs.get(p);
const avisos = (db, uid) => [...db.store.docs.entries()].filter(([p, d]) => p.startsWith('notifications/') && d.user_id === uid).map(([, d]) => d);
const organiza = async (db, uid) => (await resolveTarget(ctx(db), { uid }, { kind: 'club_event', id: 'ev1' })).canModerate;

describe('administrador de fora da plataforma', () => {
  it('fica esperando o cadastro e assume quando a conta nasce com o e-mail confirmado', async () => {
    const db = cenario();
    const r = await chamar(db, 'org', { action: 'admin_email_add', name: 'Carla Souza', email: ' Carla@Ex.com ' });
    expect(r.status).toBe('pending');
    expect((await chamar(db, 'org', { action: 'role' })).pending_admins).toEqual([{ id: r.id, name: 'Carla Souza', email: 'carla@ex.com' }]);
    db.store.docs.set('users/carla', { full_name: 'Carla' });
    const contas = { carla: { email: 'carla@ex.com', verified: true } };
    expect(await M.onUserCreated(ctx(db, contas), 'carla', { email: 'carla@ex.com' })).toMatchObject({ admins: 1 });
    expect(await organiza(db, 'carla')).toBe(true);
    expect(doc(db, 'event_admins/club_event_ev1')).toMatchObject({ uids: ['carla'], pending: [], pending_emails: [] });
    expect(doc(db, 'event_invites/ev1_carla')).toMatchObject({ status: 'invited' });
    expect(doc(db, 'game_days/gd1').admin_uids).toEqual(['carla']);
    expect(avisos(db, 'carla').some((a) => a.link === '/clubes/c1/eventos/ev1/gerir')).toBe(true);
  });

  it('conta com o e-mail NÃO confirmado: só o convite; assume ao abrir Gerir depois de confirmar', async () => {
    const db = cenario();
    await chamar(db, 'org', { action: 'admin_email_add', name: 'Duda', email: 'duda@ex.com' });
    db.store.docs.set('users/duda', { full_name: 'Duda' });
    const naoConfirmado = { duda: { email: 'duda@ex.com', verified: false } };
    expect(await M.onUserCreated(ctx(db, naoConfirmado), 'duda', {})).toMatchObject({ admins: 0 });
    expect(await organiza(db, 'duda')).toBe(false);
    expect(doc(db, 'event_invites/ev1_duda')).toMatchObject({ status: 'invited', source: 'email' });
    // Sem o e-mail confirmado, abrir Gerir não dá poder.
    expect(await chamar(db, { uid: 'duda', email: 'duda@ex.com', emailVerified: false }, { action: 'role' })).toMatchObject({ organizer: false });
    expect(await chamar(db, { uid: 'duda', email: 'duda@ex.com', emailVerified: true }, { action: 'role' })).toMatchObject({ organizer: true });
    expect(doc(db, 'event_admins/club_event_ev1').pending_emails).toEqual([]);
  });

  it('e-mail de uma conta confirmada daqui: nomeia na hora', async () => {
    const db = cenario();
    db.store.docs.set('users/eva', { full_name: 'Eva' });
    const contas = { eva: { email: 'eva@ex.com', verified: true } };
    expect(await chamar(db, 'org', { action: 'admin_email_add', name: 'Eva', email: 'eva@ex.com' }, contas)).toMatchObject({ status: 'admin' });
    expect(await organiza(db, 'eva')).toBe(true);
  });

  it('login do outro aplicativo sem cadastro daqui conta como "sem conta"', async () => {
    const db = cenario();
    const contas = { zoe: { email: 'zoe@ex.com', verified: true } };
    expect(await chamar(db, 'org', { action: 'admin_email_add', name: 'Zoe', email: 'zoe@ex.com' }, contas)).toMatchObject({ status: 'pending' });
  });

  it('só o dono, com a flag, e-mail válido, sem repetir, até 10 contando os pendentes', async () => {
    const db = cenario();
    await chamar(db, 'org', { action: 'admins_set', uids: ['ana'] });
    await expect(chamar(db, 'ana', { action: 'admin_email_add', name: 'X', email: 'x@ex.com' })).rejects.toThrow(/criou o evento/);
    await expect(chamar(cenario({ admins: false }), 'org', { action: 'admin_email_add', name: 'X', email: 'x@ex.com' })).rejects.toThrow(/disponíveis/);
    await expect(chamar(db, 'org', { action: 'admin_email_add', name: 'X', email: 'x@' })).rejects.toThrow(/e-mail válido/);
    await expect(chamar(db, 'org', { action: 'admin_email_add', name: '', email: 'x@ex.com' })).rejects.toThrow(/nome/);
    for (let i = 0; i < 9; i += 1) await chamar(db, 'org', { action: 'admin_email_add', name: `P${i}`, email: `p${i}@ex.com` });
    await expect(chamar(db, 'org', { action: 'admin_email_add', name: 'P0', email: 'p0@ex.com' })).rejects.toThrow(/já foi chamada/);
    await expect(chamar(db, 'org', { action: 'admin_email_add', name: 'Q', email: 'q@ex.com' })).rejects.toThrow(/10/);
    await expect(chamar(db, 'org', { action: 'admins_set', uids: ['ana', 'org'] })).resolves.toBeTruthy();
    await expect(chamar(db, 'org', { action: 'admins_set', uids: ['ana', 'u2'] })).rejects.toThrow(/10/);
  });

  it('o dono tira o chamado; vencido em 90 dias some', async () => {
    const db = cenario();
    const r = await chamar(db, 'org', { action: 'admin_email_add', name: 'Fê', email: 'fe@ex.com' });
    await chamar(db, 'org', { action: 'admin_email_remove', pendingId: r.id });
    expect((await chamar(db, 'org', { action: 'role' })).pending_admins).toEqual([]);
    const r2 = await chamar(db, 'org', { action: 'admin_email_add', name: 'Gil', email: 'gil@ex.com' });
    expect(r2.status).toBe('pending');
    const depois = { ...ctx(db), now: NOW + 91 * 24 * 60 * 60 * 1000 };
    expect(await M.manage(depois, { uid: 'org' }, { id: 'ev1', action: 'role' })).toMatchObject({ pending_admins: [] });
  });
});

describe('convidado de fora da plataforma', () => {
  it('quem organiza convida por nome e e-mail; a conta nova vira o convite de sempre', async () => {
    const db = cenario();
    const r = await chamar(db, 'org', { action: 'guest_email_add', name: 'Hugo', email: 'hugo@ex.com' });
    expect(r.status).toBe('pending');
    expect((await chamar(db, 'org', { action: 'guest_email_list' })).people).toEqual([expect.objectContaining({ name: 'Hugo', email: 'hugo@ex.com' })]);
    db.store.docs.set('users/hugo', { full_name: 'Hugo' });
    expect(await M.onUserCreated(ctx(db, {}), 'hugo', { email: 'HUGO@ex.com' })).toMatchObject({ invited: 1 });
    expect(doc(db, 'event_invites/ev1_hugo')).toMatchObject({ status: 'invited', source: 'email', invited_by: 'org', user_name: 'Hugo' });
    expect(avisos(db, 'hugo')[0].link).toBe('/clubes/c1/eventos/ev1');
    expect((await chamar(db, 'org', { action: 'guest_email_list' })).people).toEqual([]);
  });

  it('e-mail que já tem conta daqui: convite na hora, sem guardar o e-mail', async () => {
    const db = cenario();
    db.store.docs.set('users/ivo', { full_name: 'Ivo' });
    const contas = { ivo: { email: 'ivo@ex.com' } };
    expect(await chamar(db, 'org', { action: 'guest_email_add', name: 'Ivo', email: 'ivo@ex.com' }, contas)).toMatchObject({ status: 'invited' });
    expect(doc(db, 'event_invites/ev1_ivo')).toMatchObject({ source: 'email' });
    expect(doc(db, 'event_email_invites/club_event_ev1')).toBeUndefined();
    expect(await chamar(db, 'org', { action: 'guest_email_add', name: 'Ivo', email: 'ivo@ex.com' }, contas)).toMatchObject({ status: 'already' });
  });

  it('só quem organiza, com a flag do convite; tirar e apagar o evento limpam', async () => {
    const db = cenario();
    await expect(chamar(db, 'ana', { action: 'guest_email_add', name: 'J', email: 'j@ex.com' })).rejects.toThrow(/organiza/);
    await expect(chamar(db, 'ana', { action: 'guest_email_list' })).rejects.toThrow(/organiza/);
    await expect(chamar(cenario({ links: false }), 'org', { action: 'guest_email_add', name: 'J', email: 'j@ex.com' })).rejects.toThrow(/disponível/);
    const r = await chamar(db, 'org', { action: 'guest_email_add', name: 'J', email: 'j@ex.com' });
    await chamar(db, 'org', { action: 'guest_email_remove', pendingId: r.id });
    expect((await chamar(db, 'org', { action: 'guest_email_list' })).people).toEqual([]);
    await chamar(db, 'org', { action: 'guest_email_add', name: 'K', email: 'k@ex.com' });
    await M.cleanupAdmins(ctx(db), 'ev1');
    expect(doc(db, 'event_email_invites/club_event_ev1')).toBeUndefined();
    // Evento apagado: a conta nova não ganha nada.
    expect(await M.onUserCreated(ctx(db, {}), 'k', { email: 'k@ex.com' })).toMatchObject({ invited: 0 });
  });
});
