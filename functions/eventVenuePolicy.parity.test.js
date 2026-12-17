/**
 * PARIDADE cliente × servidor do LOCAL do evento (docs/65 §6): o que a tela
 * valida antes é o que `eventVenue.js` confere depois.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import * as c from '@/modules/events/domain/venue.js';

const require = createRequire(import.meta.url);
const s = require('./eventVenuePolicy.js');

const LOCAIS = [
  undefined, {}, { kind: 'arena' }, { kind: 'arena', arena_id: 'ar1', arena_name: ' Arena  X ', show_public: true },
  { kind: 'outside' }, { kind: 'outside', name: 'Ginásio', address: 'Rua 1', city: 'Porto Alegre', instructions: 'Entrada\r\nlateral' },
  { kind: 'lixo', name: 'x', areas: [{ name: 'Credenciamento', note: 'portão 2' }, { id: 'zz', name: 'Médico' }] },
  { kind: 'outside', name: 'A', areas: [{ name: '' }] },
  { kind: 'outside', name: 'A', materials: [{ name: 'Rede', qty: '4', provider: 'Clube', cost_cents: 5000, status: 'ok', loan: true }, { name: 'Bola' }] },
  { kind: 'outside', name: 'A', materials: [{ name: 'Rede', qty: 0 }] },
  { kind: 'outside', name: 'A', materials: [{ name: 'Rede', cost_cents: -1 }] },
  { kind: 'outside', name: 'A', areas: Array.from({ length: 21 }, (_, i) => ({ name: `a${i}` })) },
];
const PEDIDOS = [
  {}, { slots: [] }, { slots: [{ date: '2027-02-30x', start_time: '08:00', end_time: '10:00', court_ids: ['c1'] }] },
  { slots: [{ date: '2027-03-10', start_time: '10:00', end_time: '08:00', court_ids: ['c1'] }] },
  { slots: [{ date: '2027-03-10', start_time: '08:00', end_time: '10:00', court_ids: [] }] },
  { slots: [{ date: '2027-03-11', start_time: '08:00', end_time: '12:00', court_ids: ['c1', 'c1', 'c2'] }, { date: '2027-03-10', start_time: '18:00', end_time: '22:00', court_ids: ['c3'] }], price_cents: 120000, note: ' combinado ' },
  { slots: [{ date: '2027-03-10', start_time: '08:00', end_time: '10:00', court_ids: ['c1'] }], price_cents: -5 },
];
const CHOQUES = [
  [{ date: 'd', start_time: '08:00', end_time: '10:00', court_id: 'c1' }, { date: 'd', start_time: '10:00', end_time: '12:00', court_id: 'c1' }],
  [{ date: 'd', start_time: '08:00', end_time: '10:00', court_id: 'c1' }, { date: 'd', start_time: '09:00', end_time: '12:00', court_id: 'c1' }],
  [{ date: 'd', start_time: '08:00', end_time: '10:00', court_id: 'c1' }, { date: 'd', start_time: '09:00', end_time: '12:00', court_id: 'c2' }],
  [{ date: 'd', start_time: '08:00', end_time: '10:00', court_id: 'c1' }, { date: 'd', start_time: '09:00', end_time: '12:00', court_id: '' }],
  [{ date: 'd', start_time: '08:00', end_time: '10:00' }, { date: 'e', start_time: '08:00', end_time: '10:00' }],
];

describe('paridade do local do evento', () => {
  it('as mesmas listas e limites', () => {
    ['VENUE_KINDS', 'MATERIAL_STATUS', 'REQUEST_STATUS', 'AREAS_MAX', 'MATERIALS_MAX', 'SLOTS_MAX', 'COURTS_MAX', 'PRICE_MAX_CENTS']
      .forEach((k) => expect(s[k]).toEqual(c[k]));
  });

  it('normalizar o local e a versão pública', () => {
    LOCAIS.forEach((l) => {
      const a = s.normalizeVenue(l);
      expect(a).toEqual(c.normalizeVenue(l));
      if (a.value) expect(s.publicVenue(a.value)).toEqual(c.publicVenue(a.value));
    });
  });

  it('o pedido de quadras, os bloqueios e o choque de horário', () => {
    PEDIDOS.forEach((p) => {
      const a = s.normalizeCourtRequest(p);
      expect(a).toEqual(c.normalizeCourtRequest(p));
      if (a.value) {
        const req = { ...a.value, id: 'r1', arena_id: 'ar1' };
        expect(s.requestBlocks(req, 'Copa')).toEqual(c.requestBlocks(req, 'Copa'));
      }
    });
    CHOQUES.forEach(([x, y]) => expect(s.slotsOverlap(x, y)).toBe(c.slotsOverlap(x, y)));
  });

  it('a régua faz o que promete', () => {
    expect(s.normalizeVenue({ kind: 'arena' }).error).toBeTruthy();
    expect(s.publicVenue({ kind: 'outside', name: 'A' })).toBeNull();
    const pub = s.publicVenue({ kind: 'outside', name: 'A', show_public: true, materials: [{ name: 'Rede', cost_cents: 9 }] });
    expect(pub.materials).toBeUndefined();
    const ped = s.normalizeCourtRequest(PEDIDOS[5]).value;
    expect(ped.slots[0].date).toBe('2027-03-10');
    expect(ped.slots[1].court_ids).toEqual(['c1', 'c2']);
    expect(s.requestBlocks({ ...ped, id: 'r1', arena_id: 'ar1' }, 'Copa')).toHaveLength(3);
    expect(CHOQUES.map(([x, y]) => s.slotsOverlap(x, y))).toEqual([false, true, false, true, false]);
  });
});
