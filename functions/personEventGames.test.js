/**
 * O TORNEIO DENTRO DO EVENTO DE PESSOA (docs/65 §3): criar pelo evento,
 * "Com ferramentas de evento"/"Gerir como evento" a partir do torneio, a
 * equipe que segue quem organiza, e voltar ao básico sem apagar nada.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const M = require('./eventManage.js');
const G = require('./personEventGames.js');
const { createFakeDb, FakeFieldValue } = require('../tests/fakes/fakeFirestore.cjs');

const NOW = Date.UTC(2026, 11, 17, 15, 0, 0);
const DIA = 24 * 60 * 60 * 1000;

function cenario(flag = true) {
  return createFakeDb({
    'platform_settings/global': { feature_flags: { events_for_all: flag } },
    'users/dono': { full_name: 'Dona Ana' },
    'users/bia': { full_name: 'Bia' },
    'tournaments/t1': { name: 'Open do Recife', creator_uid: 'dono', creator_name: 'Dona Ana', starts_at: '2027-01-20', ends_at: '2027-01-21', city: 'Recife', state: 'pe', venue: 'Arena Mar', visibility: 'public', status: 'draft' },
    'tournaments/tclube': { name: 'Copa do clube', creator_uid: 'dono', club_event_id: 'ce1', club_id: 'c1', status: 'published' },
  });
}
const ctx = (db) => ({ db, now: NOW, FieldValue: FakeFieldValue, Timestamp: { fromMillis: (ms) => ({ ms }) }, logger: { info() {}, warn() {} } });
const pe = (db, uid, data) => M.manage(ctx(db), { uid }, data);
const doc = (db, p) => db.store.docs.get(p);

async function evento(db) {
  const { id } = await pe(db, 'dono', { action: 'pe_create', event: { title: 'Festival de verão', starts_ms: NOW + 7 * DIA, city: 'Recife', state: 'PE', visibility: 'invite' } });
  return id;
}

describe('torneio criado pelo evento', () => {
  it('nasce rascunho, privado quando o evento é só para convidados, com o elo dos dois lados e a equipe', async () => {
    const db = cenario();
    const id = await evento(db);
    expect((await pe(db, 'dono', { action: 'pe_tournament', id })).tournament_id).toBeNull();
    const { tournament_id: tid } = await pe(db, 'dono', { action: 'pe_tournament', id, create: true });
    const t = doc(db, `tournaments/${tid}`);
    expect(t).toMatchObject({ status: 'draft', visibility: 'private', event_id: id, event_title: 'Festival de verão', origin: 'person_event', creator_uid: 'dono', club_id: null });
    expect(t.starts_at).toBe(G.diaEmBrasilia(NOW + 7 * DIA));
    expect(doc(db, `person_events/${id}`).tournament_id).toBe(tid);
    expect(doc(db, `tournament_admins/${tid}_dono`)).toMatchObject({ role: 'owner', source: 'person_event' });
    // De novo não cria outro.
    expect((await pe(db, 'dono', { action: 'pe_tournament', id, create: true })).tournament_id).toBe(tid);
  });

  it('só quem organiza; com a flag desligada não cria (o que existe segue)', async () => {
    const db = cenario(false);
    const { id } = await M.manage(ctx(db), { uid: 'dono', isPlatformAdmin: true }, { action: 'pe_create', event: { title: 'Encontro', starts_ms: NOW + DIA } });
    await expect(pe(db, 'bia', { action: 'pe_tournament', id, create: true })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(pe(db, 'dono', { action: 'pe_tournament', id, create: true })).rejects.toMatchObject({ code: 'failed-precondition' });
  });

  it('o resumo vai na página: rascunho só para quem organiza', async () => {
    const db = cenario();
    const id = await evento(db);
    await pe(db, 'dono', { action: 'pe_tournament', id, create: true });
    expect((await pe(db, 'dono', { action: 'pe_get', id })).tournament).toMatchObject({ name: 'Festival de verão', status: 'draft' });
  });

  it('renomear o evento acompanha no espelho do torneio', async () => {
    const db = cenario();
    const id = await evento(db);
    const { tournament_id: tid } = await pe(db, 'dono', { action: 'pe_tournament', id, create: true });
    await pe(db, 'dono', { action: 'pe_update', id, event: { title: 'Festival de inverno' } });
    expect(doc(db, `tournaments/${tid}`).event_title).toBe('Festival de inverno');
  });
});

describe('"Com ferramentas de evento" / "Gerir como evento"', () => {
  it('cria o evento em rascunho com os dados do torneio e liga os dois', async () => {
    const db = cenario();
    const r = await pe(db, 'dono', { action: 'pe_attach_tournament', tournament_id: 't1' });
    expect(r.already).toBe(false);
    const ev = doc(db, `person_events/${r.event_id}`);
    expect(ev).toMatchObject({ title: 'Open do Recife', status: 'draft', tournament_id: 't1', owner_uid: 'dono', venue: 'Arena Mar', state: 'PE', visibility: 'public' });
    expect(ev.starts_ms).toBe(Date.parse('2027-01-20T09:00:00-03:00'));
    expect(ev.ends_ms).toBe(Date.parse('2027-01-21T20:00:00-03:00'));
    expect(doc(db, 'tournaments/t1')).toMatchObject({ event_id: r.event_id, event_title: 'Open do Recife' });
    // Repetir devolve o mesmo evento.
    expect(await pe(db, 'dono', { action: 'pe_attach_tournament', tournament_id: 't1' })).toMatchObject({ event_id: r.event_id, already: true });
  });

  it('recusa quem não criou o torneio, o torneio de evento de clube e a flag desligada', async () => {
    await expect(pe(cenario(), 'bia', { action: 'pe_attach_tournament', tournament_id: 't1' })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(pe(cenario(), 'dono', { action: 'pe_attach_tournament', tournament_id: 'tclube' })).rejects.toMatchObject({ code: 'failed-precondition' });
    await expect(pe(cenario(false), 'dono', { action: 'pe_attach_tournament', tournament_id: 't1' })).rejects.toMatchObject({ code: 'failed-precondition' });
  });
});

describe('voltar ao básico', () => {
  it('desfaz o elo dos dois lados e não apaga o torneio nem a equipe', async () => {
    const db = cenario();
    const { event_id: id } = await pe(db, 'dono', { action: 'pe_attach_tournament', tournament_id: 't1' });
    await pe(db, 'dono', { action: 'pe_tournament', id });
    expect(await pe(db, 'dono', { action: 'pe_detach_tournament', id })).toMatchObject({ detached: true, tournament_id: 't1' });
    expect(doc(db, 'tournaments/t1').event_id).toBeUndefined();
    expect(doc(db, 'tournaments/t1').name).toBe('Open do Recife');
    expect(doc(db, `person_events/${id}`).tournament_id).toBeUndefined();
    expect(doc(db, 'tournament_admins/t1_dono')).toBeTruthy();
  });

  it('apagar o evento solta o torneio (que segue existindo)', async () => {
    const db = cenario();
    const { event_id: id } = await pe(db, 'dono', { action: 'pe_attach_tournament', tournament_id: 't1' });
    await pe(db, 'dono', { action: 'pe_delete', id });
    expect(doc(db, `person_events/${id}`)).toBeUndefined();
    expect(doc(db, 'tournaments/t1')).toMatchObject({ name: 'Open do Recife' });
    expect(doc(db, 'tournaments/t1').event_id).toBeUndefined();
  });
});
