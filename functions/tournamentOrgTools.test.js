/**
 * O TORNEIO É O EVENTO (docs/65 §10): as ferramentas de organização
 * (equipe, tarefas, avisos, parceiros, local) valem com o alvo `tournament`,
 * sem evento em volta, atrás da flag `tournament_org_tools`. Quem organiza é
 * quem criou e os administradores do torneio; "quem vai" são os inscritos.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const M = require('./eventManage.js');
const Ops = require('./eventOps.js');
const { createFakeDb, FakeFieldValue } = require('../tests/fakes/fakeFirestore.cjs');

const NOW = Date.UTC(2026, 11, 17, 15, 0, 0);
const T = { kind: 'tournament', id: 't1' };

function cenario(flags = { tournament_org_tools: true }) {
  return createFakeDb({
    'platform_settings/global': { feature_flags: flags },
    'users/dono': { full_name: 'Dona Ana' },
    'users/bia': { full_name: 'Bia' },
    'athlete_profiles/bia': { name: 'Bia' },
    'tournaments/t1': { name: 'Open de Verão', creator_uid: 'dono', status: 'published', starts_at: '2027-01-20' },
    'tournament_admins/t1_adm': { tournament_id: 't1', user_id: 'adm' },
    'tournament_modalities/m1': { tournament_id: 't1', name: 'Dupla Mista 4.0' },
    'tournament_modalities/m2': { tournament_id: 't1', name: 'Simples 3.5' },
    'tournament_modalities/fora': { tournament_id: 'outro', name: 'De outro torneio' },
    'tournament_registrations/r1': { tournament_id: 't1', modality_id: 'm1', status: 'confirmed', player_a_user_id: 'ana', player_b_user_id: 'bia' },
    'tournament_registrations/r2': { tournament_id: 't1', modality_id: 'm2', status: 'pending_payment', player_a_user_id: 'caio' },
    'tournament_registrations/r3': { tournament_id: 't1', modality_id: 'm2', status: 'cancelled', player_a_user_id: 'davi' },
    'tournament_registrations/r4': { tournament_id: 't1', modality_id: 'm2', status: 'waitlist', player_a_user_id: 'edu' },
    'arenas/ar1': { name: 'Arena Sol', city: 'Porto Alegre', address: 'Rua 1' },
  });
}
const ctx = (db) => ({ db, now: NOW, FieldValue: FakeFieldValue, Timestamp: { fromMillis: (ms) => ({ ms }) }, logger: { info() {}, warn() {}, error() {} } });
const call = (db, uid, data) => M.manage(ctx(db), { uid }, data);
const docs = (db, prefixo) => [...db.store.docs.entries()].filter(([k]) => k.startsWith(prefixo)).map(([k, v]) => ({ k, ...v }));

describe('ferramentas de organização do torneio', () => {
  it('só com a flag e só quem organiza (criador e administradores do torneio)', async () => {
    const db = cenario({});
    await expect(call(db, 'dono', { action: 'team_get', ...T })).rejects.toMatchObject({ code: 'failed-precondition' });
    db.store.docs.set('platform_settings/global', { feature_flags: { tournament_org_tools: true } });
    await expect(call(db, 'bia', { action: 'partners_list', ...T })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(call(db, 'bia', { action: 'venue_get', ...T })).rejects.toMatchObject({ code: 'permission-denied' });
    expect((await call(db, 'adm', { action: 'team_get', ...T })).org).toBe(true);
    expect((await call(db, 'dono', { action: 'partners_list', ...T })).ok).toBe(true);
  });

  it('equipe e tarefas: o dia do torneio conta os prazos, a tarefa liga a modalidade DELE e o link volta à gestão', async () => {
    const db = cenario();
    await call(db, 'dono', { action: 'team_member_save', ...T, member: { uid: 'bia', name: 'Bia', roles: ['referee'] } });
    expect(docs(db, 'notifications/').find((n) => n.user_id === 'bia').link).toBe('/torneios/t1/gerenciar?secao=equipe');
    await call(db, 'bia', { action: 'team_respond', ...T, accept: true });
    const g = await call(db, 'dono', { action: 'team_get', ...T });
    expect(g.event_day).toBe('2027-01-20');
    expect(g.modalities.map((m) => m.id).sort()).toEqual(['m1', 'm2']);
    await expect(call(db, 'dono', { action: 'team_task_save', ...T, task: { title: 'Mesa', modality_id: 'fora' } }))
      .rejects.toMatchObject({ code: 'invalid-argument' });
    await call(db, 'dono', { action: 'team_task_save', ...T, task: { title: 'Bolas da final', assignees: ['u_bia'], modality_id: 'm1' } });
    // Quem é da equipe e não administra o torneio vê a tarefa na Minha área.
    const mine = await call(db, 'bia', { action: 'team_mine' });
    expect(mine.tasks).toEqual([expect.objectContaining({ title: 'Bolas da final', event: 'Open de Verão', link: '/torneios/t1/gerenciar?secao=tarefas' })]);
  });

  it('avisos aos inscritos: todos, por modalidade, lista de espera; presença é o check-in das inscrições', async () => {
    const db = cenario();
    const p = await call(db, 'dono', { action: 'notice_preview', ...T });
    expect(p.counts).toMatchObject({ all: 4, going: 3, waitlist: 1, invited: 0 });
    const m = await call(db, 'dono', { action: 'notice_preview', ...T, modality_id: 'm2' });
    expect(m.counts).toMatchObject({ all: 2, going: 1, waitlist: 1 });
    await expect(call(db, 'dono', { action: 'notice_preview', ...T, modality_id: 'fora' })).rejects.toMatchObject({ code: 'invalid-argument' });
    const r = await call(db, 'dono', { action: 'notify', ...T, segment: 'going', modality_id: 'm1', message: 'Chegue 30 min antes.' });
    expect(r.count).toBe(2);
    const avisos = docs(db, 'notifications/').filter((n) => n.message === 'Chegue 30 min antes.');
    expect(avisos.map((n) => n.user_id).sort()).toEqual(['ana', 'bia']);
    expect(avisos[0]).toMatchObject({ title: 'Aviso do torneio "Open de Verão"', link: '/torneios/t1', sent_by: 'dono' });
    await expect(call(db, 'dono', { action: 'checkin', ...T, uid: 'ana' })).rejects.toThrow(/check-in das inscrições/);
    await expect(call(db, 'dono', { action: 'copy_from', ...T, from: 't0' })).rejects.toMatchObject({ code: 'failed-precondition' });
  });

  it('lembrete "é amanhã" para os inscritos, pela varredura de sempre', async () => {
    const db = cenario();
    await call(db, 'dono', { action: 'reminders_set', ...T, on: true });
    const vespera = Date.parse('2027-01-19T09:00:00-03:00');
    const r = await Ops.reminders({ ...ctx(db), now: vespera });
    expect(r.avisos).toBe(3); // ana, bia e caio (a lista de espera não joga)
    const n = docs(db, 'notifications/').find((x) => x.user_id === 'caio');
    expect(n).toMatchObject({ link: '/torneios/t1', origin: 'server' });
  });

  it('patrocínio vai à vitrine do próprio torneio; o local guarda a arena escolhida', async () => {
    const db = cenario();
    await call(db, 'dono', {
      action: 'partner_save', ...T,
      partner: { name: 'Loja do Saque', type: 'sponsor', status: 'closed', show_public: true, installments: [{ due: '2027-01-10', amount_cents: 50000 }] },
    });
    expect(db.store.docs.get('tournaments/t1').sponsors).toEqual([expect.objectContaining({ name: 'Loja do Saque' })]);
    await call(db, 'dono', { action: 'venue_save', ...T, venue: { kind: 'arena', arena_id: 'ar1', show_public: true } });
    expect(db.store.docs.get('event_venue/tournament_t1')).toMatchObject({ kind: 'arena', target_kind: 'tournament' });
    const g = await call(db, 'dono', { action: 'venue_get', ...T });
    expect(g.venue).toMatchObject({ kind: 'arena', arena_id: 'ar1', arena_name: 'Arena Sol' });
    expect(db.store.docs.get('tournaments/t1').venue_public).toMatchObject({ kind: 'arena', name: 'Arena Sol' });
  });

  it('🐞 local gravado antes da correção (tipo do alvo por cima do tipo do local) volta a abrir', async () => {
    const db = cenario({ events_for_all: true, event_venue: true });
    db.store.docs.set('person_events/pe1', { title: 'Festa', owner_uid: 'dono', status: 'published' });
    db.store.docs.set('event_venue/person_event_pe1', { kind: 'person_event', arena_id: 'ar1', arena_name: 'Arena Sol', target_key: 'person_event_pe1' });
    const g = await call(db, 'dono', { action: 'venue_get', kind: 'person_event', id: 'pe1' });
    expect(g.venue).toMatchObject({ kind: 'arena', arena_id: 'ar1' });
  });
});
