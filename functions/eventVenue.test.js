/**
 * LOCAL E RESERVAS do evento (docs/65 §6): só quem organiza cuida do local;
 * o pedido de quadras vai à arena, que confirma (grava os bloqueios no
 * calendário e, com valor, cria a locação) ou recusa; cancelar devolve as
 * quadras; o evento apagado leva tudo junto.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const M = require('./eventManage.js');
const Ve = require('./eventVenue.js');
const { createFakeDb, FakeFieldValue } = require('../tests/fakes/fakeFirestore.cjs');

const NOW = Date.UTC(2026, 11, 16, 15, 0, 0);
const HORA = 60 * 60 * 1000;
const PE = 'person_event';

function cenario(flags = { events_for_all: true, event_venue: true, event_partners: true }) {
  return createFakeDb({
    'platform_settings/global': { feature_flags: flags },
    'users/dono': { full_name: 'Dona Ana' },
    'users/bia': { full_name: 'Bia' },
    'arenas/ar1': { name: 'Arena Sol', city: 'Porto Alegre', address: 'Rua 1' },
    'arena_managers/ar1_gil': { arena_id: 'ar1', user_id: 'gil' },
    'arena_courts/q1': { arena_id: 'ar1', name: 'Quadra 1' },
    'arena_courts/q2': { arena_id: 'ar1', name: 'Quadra 2' },
    'arena_courts/x9': { arena_id: 'outra', name: 'De fora' },
  });
}
const ctx = (db, now = NOW) => ({ db, now, FieldValue: FakeFieldValue, Timestamp: { fromMillis: (ms) => ({ ms }) }, logger: { info() {}, warn() {}, error() {} } });
const chamar = (db, uid, data) => M.manage(ctx(db), { uid }, data);

async function evento(db) {
  const { id } = await chamar(db, 'dono', { action: 'pe_create', event: { title: 'Open de verão', starts_ms: NOW + 30 * 24 * HORA, venue: 'Clube Central', city: 'Porto Alegre', state: 'rs' } });
  return id;
}
const PEDIDO = { slots: [{ date: '2027-01-20', start_time: '08:00', end_time: '12:00', court_ids: ['q1', 'q2'] }], price_cents: 80000, note: 'Combinado com o Gil' };
const docs = (db, prefixo) => [...db.store.docs.entries()].filter(([k]) => k.startsWith(prefixo)).map(([k, v]) => ({ k, ...v }));

describe('local do evento', () => {
  it('só quem organiza e só com a flag; o que vai à página é o público', async () => {
    const db = cenario();
    const id = await evento(db);
    await expect(chamar(db, 'bia', { action: 'venue_get', kind: PE, id })).rejects.toThrow(/organiza/);
    const venue = {
      kind: 'arena', arena_id: 'ar1', show_public: true, instructions: 'Entrada pelo portão 2',
      areas: [{ name: 'Credenciamento', note: 'na recepção' }], materials: [{ name: 'Rede', qty: 4, cost_cents: 2000 }],
    };
    const r = await chamar(db, 'dono', { action: 'venue_save', kind: PE, id, venue });
    expect(r.venue).toMatchObject({ arena_name: 'Arena Sol', city: 'Porto Alegre', address: 'Rua 1' });
    const pub = db.store.docs.get(`person_events/${id}`).venue_public;
    expect(pub).toMatchObject({ kind: 'arena', name: 'Arena Sol', instructions: 'Entrada pelo portão 2' });
    expect(pub.materials).toBeUndefined();
    // `venue` é o nome do lugar no evento de pessoa: o local nunca o sobrescreve.
    expect(db.store.docs.get(`person_events/${id}`).venue).toBe('Clube Central');
    await chamar(db, 'dono', { action: 'venue_save', kind: PE, id, venue: { ...venue, show_public: false } });
    expect(db.store.docs.get(`person_events/${id}`).venue_public?.kind).toBeUndefined();
    db.store.docs.set('platform_settings/global', { feature_flags: { events_for_all: true } });
    await expect(chamar(db, 'dono', { action: 'venue_get', kind: PE, id })).rejects.toThrow(/disponível/);
  });

  it('pedido à arena: só quadras dela; a arena é avisada e confirma — bloqueios e locação', async () => {
    const db = cenario();
    const id = await evento(db);
    await expect(chamar(db, 'dono', { action: 'court_request', kind: PE, id, arena_id: 'ar1', request: { ...PEDIDO, slots: [{ ...PEDIDO.slots[0], court_ids: ['x9'] }] } }))
      .rejects.toThrow(/só quadras/);
    const { request_id: rid } = await chamar(db, 'dono', { action: 'court_request', kind: PE, id, arena_id: 'ar1', request: PEDIDO });
    expect(docs(db, 'notifications/').some((n) => n.user_id === 'gil' && n.link === '/arenas/ar1/gerir?aba=eventos')).toBe(true);
    await expect(chamar(db, 'bia', { action: 'arena_court_requests', arena_id: 'ar1' })).rejects.toThrow(/gere a arena/);
    const lista = await chamar(db, 'gil', { action: 'arena_court_requests', arena_id: 'ar1' });
    expect(lista.requests[0]).toMatchObject({ id: rid, status: 'pending', event_title: 'Open de verão' });
    // Recusar exige motivo.
    await expect(chamar(db, 'gil', { action: 'arena_court_decide', request_id: rid, decision: 'decline' })).rejects.toThrow(/motivo/);
    await chamar(db, 'gil', { action: 'arena_court_decide', request_id: rid, decision: 'confirm' });
    const bloqueios = docs(db, 'arena_unavailabilities/');
    expect(bloqueios).toHaveLength(2);
    expect(bloqueios[0]).toMatchObject({ arena_id: 'ar1', source: 'event', date: '2027-01-20', event_court_request_id: rid });
    const loc = docs(db, `event_partners/person_event_${id}__`);
    expect(loc).toHaveLength(1);
    expect(loc[0]).toMatchObject({ type: 'rental', money: 'pay', court_request_id: rid });
    expect(loc[0].installments[0]).toMatchObject({ due: '2027-01-20', amount_cents: 80000 });
    expect(docs(db, 'notifications/').some((n) => n.user_id === 'dono' && /confirmou/.test(n.message))).toBe(true);
    await expect(chamar(db, 'gil', { action: 'arena_court_decide', request_id: rid, decision: 'confirm' })).rejects.toThrow(/respondido/);
    // Cancelar o confirmado: motivo, quadras devolvidas, locação sem pagamento sai.
    await expect(chamar(db, 'dono', { action: 'court_request_cancel', kind: PE, id, request_id: rid })).rejects.toThrow(/motivo/);
    await chamar(db, 'dono', { action: 'court_request_cancel', kind: PE, id, request_id: rid, reason: 'Mudamos de data' });
    expect(docs(db, 'arena_unavailabilities/')).toHaveLength(0);
    expect(docs(db, `event_partners/person_event_${id}__`)).toHaveLength(0);
    expect(db.store.docs.get(`event_court_requests/${rid}`)).toMatchObject({ status: 'cancelled', cancel_reason: 'Mudamos de data' });
  });

  it('choque com reserva da quadra: a arena vê o conflito e decide confirmar mesmo assim', async () => {
    const db = cenario();
    db.store.docs.set('arena_bookings/b1', { arena_id: 'ar1', court_id: 'q2', status: 'confirmed', slots: [{ date: '2027-01-20', start: '11:00', end: '12:00' }] });
    db.store.docs.set('arena_bookings/b2', { arena_id: 'ar1', court_id: 'q1', status: 'confirmed', slots: [{ date: '2027-01-20', start: '12:00', end: '13:00' }] });
    const id = await evento(db);
    const { request_id: rid } = await chamar(db, 'dono', { action: 'court_request', kind: PE, id, arena_id: 'ar1', request: PEDIDO });
    const r = await chamar(db, 'gil', { action: 'arena_court_decide', request_id: rid, decision: 'confirm' });
    expect(r.ok).toBe(false);
    expect(r.conflicts).toEqual([{ date: '2027-01-20', start_time: '08:00', end_time: '12:00', court_id: 'q2' }]);
    expect(docs(db, 'arena_unavailabilities/')).toHaveLength(0);
    await chamar(db, 'gil', { action: 'arena_court_decide', request_id: rid, decision: 'confirm', force: true });
    expect(docs(db, 'arena_unavailabilities/')).toHaveLength(2);
  });

  it('o evento apagado leva o local e devolve as quadras', async () => {
    const db = cenario({ events_for_all: true, event_venue: true });
    const id = await evento(db);
    await chamar(db, 'dono', { action: 'venue_save', kind: PE, id, venue: { kind: 'outside', name: 'Ginásio' } });
    const { request_id: rid } = await chamar(db, 'dono', { action: 'court_request', kind: PE, id, arena_id: 'ar1', request: PEDIDO });
    await chamar(db, 'gil', { action: 'arena_court_decide', request_id: rid, decision: 'confirm' });
    // Sem os parceiros ligados, nenhuma locação nasce.
    expect(docs(db, 'event_partners/')).toHaveLength(0);
    await Ve.cleanupVenue(ctx(db), `person_event_${id}`);
    expect(db.store.docs.get(`event_venue/person_event_${id}`)).toBeUndefined();
    expect(docs(db, 'arena_unavailabilities/')).toHaveLength(0);
    expect(db.store.docs.get(`event_court_requests/${rid}`).status).toBe('cancelled');
  });
});
