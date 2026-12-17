/**
 * Operação do evento de clube no SERVIDOR (docs/59 §9): só quem organiza,
 * com a flag; presença só de quem confirmou; aviso por grupo com intervalo;
 * tarefas em transação; lembretes sem repetir; duplicar copia ajustes e nada
 * de quem participou. Paridade dos limites com a tela.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { EVENT_OPS_LIMITS, EVENT_NOTICE_SEGMENTS } from '../src/modules/events/domain/ops.js';

const require = createRequire(import.meta.url);
const M = require('./eventManage.js');
const O = require('./eventOps.js');
const { createFakeDb, FakeFieldValue } = require('../tests/fakes/fakeFirestore.cjs');

const NOW = Date.UTC(2026, 10, 30, 15, 0, 0); // 30/11 12h em Brasília
const HORA = 3600000;
const membro = (uid, role = 'member') => ({ [`club_members/c1_${uid}`]: { club_id: 'c1', user_id: uid, role }, [`users/${uid}`]: { full_name: uid.toUpperCase() } });
const convite = (uid, status, extra = {}) => ({ [`event_invites/ev1_${uid}`]: { event_id: 'ev1', club_id: 'c1', user_id: uid, status, ...extra } });

function cenario({ flag = true } = {}) {
  return createFakeDb({
    'platform_settings/global': { feature_flags: { event_operations: flag, event_admins: true } },
    'club_events/ev1': { club_id: 'c1', created_by: 'org', title: 'Churrasco', visibility: 'public' },
    'club_events/ev2': { club_id: 'c1', created_by: 'org', title: 'Churrasco 2', visibility: 'public' },
    ...membro('org'), ...membro('ana'), ...membro('bia'), ...membro('cai'), ...membro('dan'),
    ...convite('org', 'going'), ...convite('ana', 'going'), ...convite('bia', 'invited'), ...convite('cai', 'waitlist'), ...convite('dan', 'not_going'),
  });
}
const ctx = (db, now = NOW) => ({ db, now, FieldValue: FakeFieldValue, Timestamp: { fromMillis: (ms) => ({ ms }) }, logger: { info() {}, warn() {}, error() {} } });
const chamar = (db, uid, data, now) => M.manage(ctx(db, now), { uid }, { id: 'ev1', ...data });
const doc = (db, p) => db.store.docs.get(p);
const avisos = (db) => [...db.store.docs.entries()].filter(([p]) => p.startsWith('notifications/')).map(([id, d]) => ({ id, ...d }));

describe('operação do evento', () => {
  it('limites e grupos são os mesmos na tela e no servidor', () => {
    expect(EVENT_OPS_LIMITS).toEqual({ ...O.LIMITS });
    expect([...EVENT_NOTICE_SEGMENTS]).toEqual([...O.SEGMENTS]);
  });

  it('só quem organiza, e só com a flag', async () => {
    await expect(chamar(cenario(), 'ana', { action: 'ops' })).rejects.toThrow(/organiza/);
    await expect(chamar(cenario({ flag: false }), 'org', { action: 'ops' })).rejects.toThrow(/disponível/);
    expect(await chamar(cenario(), 'org', { action: 'ops' })).toMatchObject({ ok: true, tasks: [], reminders_on: false });
  });

  it('presença: só quem confirmou; desmarcar tira; a lista de uids acompanha', async () => {
    const db = cenario();
    await expect(chamar(db, 'org', { action: 'checkin', uid: 'bia' })).rejects.toThrow(/confirmou/);
    const r = await chamar(db, 'org', { action: 'checkin', uid: 'ana' });
    expect(Object.keys(r.checkins)).toEqual(['ana']);
    expect(doc(db, 'event_ops/club_event_ev1').checkin_uids).toEqual(['ana']);
    await chamar(db, 'org', { action: 'checkin', uid: 'ana', present: false });
    expect(doc(db, 'event_ops/club_event_ev1').checkin_uids).toEqual([]);
  });

  it('aviso por grupo: conta antes, não manda para zero nem a quem organiza, espera entre um e outro', async () => {
    const db = cenario();
    const prev = await chamar(db, 'org', { action: 'notice_preview' });
    expect(prev.counts).toMatchObject({ all: 4, going: 2, invited: 1, waitlist: 1, maybe: 0, unpaid: 0 });
    await expect(chamar(db, 'org', { action: 'notify', segment: 'maybe', message: 'Oi pessoal' })).rejects.toThrow(/Ninguém/);
    const r = await chamar(db, 'org', { action: 'notify', segment: 'going', message: 'Tragam água' });
    expect(r.count).toBe(1);
    const a = avisos(db);
    expect(a.map((x) => x.user_id)).toEqual(['ana']);
    expect(a[0]).toMatchObject({ message: 'Tragam água', sent_by: 'org', link: '/clubes/c1/eventos/ev1' });
    expect(a[0].origin).toBeUndefined();
    await expect(chamar(db, 'org', { action: 'notify', segment: 'all', message: 'De novo' }, NOW + 60000)).rejects.toThrow(/Espere/);
    expect((await chamar(db, 'org', { action: 'ops' })).notices).toEqual([{ ms: NOW, segment: 'going', count: 1 }]);
  });

  it('"não pagou" só com o financeiro ligado', async () => {
    const db = cenario();
    db.store.docs.set('event_dues/club_event_ev1__ana', { target_key: 'club_event_ev1', payer_uid: 'ana', lines: [{ price_cents: 5000, qty: 1 }], payments: [] });
    expect((await chamar(db, 'org', { action: 'notice_preview' })).counts.unpaid).toBe(0);
    db.store.docs.set('event_finance/club_event_ev1', { enabled: true });
    expect((await chamar(db, 'org', { action: 'notice_preview' })).counts.unpaid).toBe(1);
  });

  it('tarefas: adicionar, marcar, apagar', async () => {
    const db = cenario();
    const a = await chamar(db, 'org', { action: 'task_add', text: '  Levar   bolas ', who: 'Ana' });
    expect(a.tasks).toEqual([{ id: a.tasks[0].id, text: 'Levar bolas', who: 'Ana', done: false }]);
    const b = await chamar(db, 'org', { action: 'task_toggle', task_id: a.tasks[0].id });
    expect(b.tasks[0].done).toBe(true);
    await expect(chamar(db, 'org', { action: 'task_add', text: '' })).rejects.toThrow(/Escreva/);
    expect((await chamar(db, 'org', { action: 'task_remove', task_id: a.tasks[0].id })).tasks).toEqual([]);
  });

  it('lembretes: amanhã para quem vai (menos quem recusou a data), sem repetir', async () => {
    const db = cenario();
    // 01/12 às 12h de Brasília = 24 h daqui.
    db.store.docs.set('club_events/ev1/dates/d1', { date_time: '2026-12-01T12:00' });
    db.store.docs.set('club_events/ev1/date_rsvps/d1_org', { date_id: 'd1', user_id: 'org', status: 'not_going' });
    await chamar(db, 'org', { action: 'reminders_set', on: true });
    expect((await O.reminders(ctx(db))).avisos).toBe(1);
    expect(avisos(db).map((x) => x.id)).toEqual(['notifications/evr_ev1_d1_ana_amanha']);
    expect((await O.reminders(ctx(db, NOW + HORA))).avisos).toBe(0);
  });

  it('lembretes: prazo de resposta e de pagamento', () => {
    const fila = O.lembretesDoEvento({
      alvo: { id: 'ev1', title: 'X', link: '/clubes/c1/eventos/ev1' }, now: NOW, dates: [],
      invites: [{ user_id: 'bia', status: 'invited' }, { user_id: 'ana', status: 'going' }],
      settings: { respond_by_ms: NOW + 24 * HORA },
      finance: { enabled: true, pay_by_ms: NOW + 48 * HORA },
      dues: [{ payer_uid: 'ana', lines: [{ price_cents: 100, qty: 1 }] }, { payer_uid: 'cai', lines: [{ price_cents: 100, qty: 1 }], declared_ms: 1 }],
    });
    expect(fila.map((a) => a.uid)).toEqual(['bia', 'ana']);
    expect(fila[1].link).toBe('/clubes/c1/eventos/ev1?aba=financeiro');
    expect(O.msDaData('2026-12-01T12:00')).toBe(Date.UTC(2026, 11, 1, 15, 0));
    // Desligado um a um (docs/65 §8.1): só o "pagar" fica.
    const so = O.lembretesDoEvento({
      alvo: { id: 'ev1', title: 'X', link: '/e' }, now: NOW, dates: [{ id: 'd1', ms: NOW + 20 * HORA }],
      invites: [{ user_id: 'bia', status: 'invited' }, { user_id: 'ana', status: 'going' }],
      settings: { respond_by_ms: NOW + 24 * HORA },
      finance: { enabled: true, pay_by_ms: NOW + 48 * HORA },
      dues: [{ payer_uid: 'ana', lines: [{ price_cents: 100, qty: 1 }] }],
      off: ['amanha', 'responder', 'lixo'],
    });
    expect(so.map((a) => a.id.replace(/_\d+$/, ''))).toEqual(['evr_ev1_ana_pagar']);
  });

  it('reminders_set guarda só os tipos conhecidos e mantém a escolha sem `off`', async () => {
    const db = cenario();
    await chamar(db, 'org', { action: 'reminders_set', on: true, off: ['pagar', 'x'] });
    expect(doc(db, 'event_ops/club_event_ev1').reminders_off).toEqual(['pagar']);
    await chamar(db, 'org', { action: 'reminders_set', on: false });
    expect(doc(db, 'event_ops/club_event_ev1').reminders_off).toEqual(['pagar']);
    await expect(chamar(db, 'org', { action: 'reminders_set', on: true, off: 'pagar' })).rejects.toThrow(/lembretes/);
  });

  it('duplicar copia os ajustes, sem prazos nem quem participou', async () => {
    const db = cenario();
    db.store.docs.set('event_settings/club_event_ev1', { capacity: 20, companions_max: 2, respond_by_ms: NOW });
    db.store.docs.set('event_finance/club_event_ev1', {
      enabled: true, categories: [{ id: 'adulto', name: 'Adulto', price_cents: 5000 }], extras: [], pay_by_ms: NOW, pix_key: 'x@y.com', split: { a: 1 },
    });
    db.store.docs.set('event_admins/club_event_ev1', { uids: ['ana', 'saiu'] });
    db.store.docs.set('walls/club_event_ev1', { enabled: true, post_mode: 'organizers', comments: false });
    db.store.docs.set('wall_posts/p1', { wall: 'club_event_ev1', text: 'foto' });
    await chamar(db, 'org', { action: 'task_add', text: 'Gelo' });
    await chamar(db, 'org', { action: 'task_toggle', task_id: doc(db, 'event_ops/club_event_ev1').tasks[0].id });
    await expect(M.manage(ctx(db), { uid: 'ana' }, { action: 'copy_from', id: 'ev2', from: 'ev1' })).rejects.toThrow(/organiza/);
    const r = await M.manage(ctx(db), { uid: 'org' }, { action: 'copy_from', id: 'ev2', from: 'ev1' });
    expect(r.copied).toEqual(['wall', 'seats', 'finance', 'admins', 'ops']);
    expect(doc(db, 'walls/club_event_ev2')).toMatchObject({ enabled: true, post_mode: 'organizers', comments: false });
    expect(doc(db, 'club_events/ev2').wall_on).toBe(true);
    expect([...db.store.docs.keys()].filter((k) => k.startsWith('wall_posts/'))).toEqual(['wall_posts/p1']);
    expect(doc(db, 'event_settings/club_event_ev2')).toMatchObject({ capacity: 20, companions_max: 2, respond_by_ms: null });
    const fin = doc(db, 'event_finance/club_event_ev2');
    expect(fin).toMatchObject({ enabled: true, pay_by_ms: null, pix_key: 'x@y.com' });
    expect(fin.split).toBeUndefined();
    expect(doc(db, 'club_events/ev2').finance_on).toBe(true);
    expect(doc(db, 'event_admins/club_event_ev2').uids).toEqual(['ana']);
    expect(doc(db, 'event_ops/club_event_ev2').tasks[0]).toMatchObject({ text: 'Gelo', done: false });
  });
});
