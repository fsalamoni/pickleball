/**
 * A PROGRAMAÇÃO DO EVENTO DE PESSOA (docs/65 §3.4–3.5): as atividades (o que
 * vai para a página) e os dias de jogo do evento (só os do próprio criador,
 * nada gravado no dia de jogo).
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const M = require('./eventManage.js');
const { createFakeDb, FakeFieldValue } = require('../tests/fakes/fakeFirestore.cjs');

const NOW = Date.UTC(2026, 11, 17, 15, 0, 0);
const DIA = 24 * 60 * 60 * 1000;

function cenario() {
  return createFakeDb({
    'platform_settings/global': { feature_flags: { events_for_all: true } },
    'users/dono': { full_name: 'Dona Ana' },
    'users/bia': { full_name: 'Bia' },
    'game_days/g1': { title: 'Play de sábado', created_by: 'dono', date: '2027-01-20', time: '09:00', visibility: 'public', status: 'active', format: 'play' },
    'game_days/g2': { title: 'Treino fechado', created_by: 'dono', date: '2027-01-19', visibility: 'private', status: 'active' },
    'game_days/gbia': { title: 'Da Bia', created_by: 'bia', date: '2027-01-20', visibility: 'public', status: 'active' },
    'game_days/gclube': { title: 'Do clube', created_by: 'dono', club_id: 'c1', date: '2027-01-20', visibility: 'private', status: 'active' },
    'game_days/garq': { title: 'Arquivado', created_by: 'dono', date: '2027-01-20', visibility: 'public', status: 'archived' },
  });
}
const ctx = (db) => ({ db, now: NOW, FieldValue: FakeFieldValue, Timestamp: { fromMillis: (ms) => ({ ms }) }, logger: { info() {}, warn() {} } });
const pe = (db, uid, data) => M.manage(ctx(db), { uid }, data);

async function evento(db) {
  const { id } = await pe(db, 'dono', { action: 'pe_create', event: { title: 'Festival de verão', starts_ms: NOW + 7 * DIA } });
  await pe(db, 'dono', { action: 'pe_publish', id });
  return id;
}

describe('programação do evento', () => {
  it('quem organiza grava a lista; quem visita vê só o que vai para a página', async () => {
    const db = cenario();
    const id = await evento(db);
    const r = await pe(db, 'dono', {
      action: 'pe_schedule', id,
      schedule: [
        { title: 'Congresso técnico', kind: 'technical_meeting', starts_ms: NOW + 7 * DIA - 3600000, public: false },
        { title: 'Abertura', kind: 'opening', starts_ms: NOW + 7 * DIA, place: 'Quadra central' },
      ],
    });
    expect(r.schedule.map((a) => a.title)).toEqual(['Congresso técnico', 'Abertura']);
    expect((await pe(db, 'dono', { action: 'pe_get', id })).event.schedule).toHaveLength(2);
    expect((await pe(db, 'bia', { action: 'pe_get', id })).event.schedule.map((a) => a.title)).toEqual(['Abertura']);
  });

  it('só quem organiza, e a régua recusa o que não serve', async () => {
    const db = cenario();
    const id = await evento(db);
    await expect(pe(db, 'bia', { action: 'pe_schedule', id, schedule: [] })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(pe(db, 'dono', { action: 'pe_schedule', id, schedule: [{ title: 'Festa' }] })).rejects.toMatchObject({ code: 'invalid-argument' });
  });
});

describe('dias de jogo do evento', () => {
  it('liga só o dia de jogo que a pessoa criou, ativo e que não é de clube', async () => {
    const db = cenario();
    const id = await evento(db);
    await pe(db, 'dono', { action: 'pe_game_day_link', id, game_day_id: 'g1' });
    await pe(db, 'dono', { action: 'pe_game_day_link', id, game_day_id: 'g2' });
    expect((await pe(db, 'dono', { action: 'pe_game_day_link', id, game_day_id: 'g1' })).already).toBe(true);
    await expect(pe(db, 'dono', { action: 'pe_game_day_link', id, game_day_id: 'gbia' })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(pe(db, 'dono', { action: 'pe_game_day_link', id, game_day_id: 'gclube' })).rejects.toMatchObject({ code: 'failed-precondition' });
    await expect(pe(db, 'dono', { action: 'pe_game_day_link', id, game_day_id: 'garq' })).rejects.toMatchObject({ code: 'failed-precondition' });
    await expect(pe(db, 'bia', { action: 'pe_game_day_link', id, game_day_id: 'gbia' })).rejects.toMatchObject({ code: 'permission-denied' });
    // Nada é gravado no dia de jogo.
    expect(db.store.docs.get('game_days/g1').person_event_id).toBeUndefined();
  });

  it('quem organiza vê todos; quem visita, só os públicos; tirar não apaga nada', async () => {
    const db = cenario();
    const id = await evento(db);
    await pe(db, 'dono', { action: 'pe_game_day_link', id, game_day_id: 'g1' });
    await pe(db, 'dono', { action: 'pe_game_day_link', id, game_day_id: 'g2' });
    expect((await pe(db, 'dono', { action: 'pe_get', id })).game_days.map((g) => g.id)).toEqual(['g2', 'g1']);
    expect((await pe(db, 'bia', { action: 'pe_get', id })).game_days.map((g) => g.id)).toEqual(['g1']);
    await pe(db, 'dono', { action: 'pe_game_day_unlink', id, game_day_id: 'g2' });
    expect((await pe(db, 'dono', { action: 'pe_get', id })).game_days.map((g) => g.id)).toEqual(['g1']);
    expect(db.store.docs.get('game_days/g2')).toBeTruthy();
  });
});
