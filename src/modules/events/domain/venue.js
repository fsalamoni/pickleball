/**
 * LOCAL E RESERVAS do evento e do torneio (docs/65 §6) — a régua, pura.
 * Cópia de `functions/eventVenuePolicy.js` (paridade em
 * `eventVenuePolicy.parity.test.js`): mexeu num lado, mexa no outro.
 *
 *   - `normalizeVenue`: onde vai ser (arena da plataforma, outro lugar ou
 *     ainda não se sabe), endereço, instruções, áreas e materiais;
 *   - `publicVenue`: o que vai à página (só com `show_public`): nunca os
 *     materiais nem os custos;
 *   - `normalizeCourtRequest`: o pedido de quadras à arena (dias, horários,
 *     quais quadras, valor combinado);
 *   - `requestBlocks`: os bloqueios no calendário da arena quando ela
 *     confirma (`arena_unavailabilities`, `source: 'event'`);
 *   - `slotsOverlap`: o choque de horário, para não vender a quadra duas vezes.
 *
 * Ids gravados (`arena`/`outside`, `needed`/`ok`/`returned`,
 * `pending`/`confirmed`/`declined`/`cancelled`): nunca renomeie.
 */
import { tk } from '@/core/i18n';

export const VENUE_KINDS =Object.freeze(['', 'arena', 'outside']);
export const MATERIAL_STATUS = Object.freeze(['needed', 'ok', 'returned']);
export const REQUEST_STATUS = Object.freeze(['pending', 'confirmed', 'declined', 'cancelled']);
export const AREAS_MAX = 20;
export const MATERIALS_MAX = 60;
export const SLOTS_MAX = 20;
export const COURTS_MAX = 30;
export const PRICE_MAX_CENTS = 10000000; // R$ 100.000,00

const str = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
const longo = (v, max) => String(v == null ? '' : v).replace(/\r\n/g, '\n').trim().slice(0, max);
const idOk = (v) => (typeof v === 'string' && /^[A-Za-z0-9_-]{1,24}$/.test(v) ? v : '');
const inteiro = (v) => (Number.isInteger(Number(v)) ? Number(v) : NaN);
const dataOk = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`));
const horaOk = (v) => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

/** O local como quem organiza salvou. → `{ value }` ou `{ error }`. */
export function normalizeVenue(input = {}) {
  const kind = VENUE_KINDS.includes(input.kind) ? input.kind : '';
  const arenaId = kind === 'arena' ? str(input.arena_id, 60) : '';
  if (kind === 'arena' && !arenaId) return { error: 'Escolha a arena.' };
  const name = str(input.name, 120);
  if (kind === 'outside' && !name) return { error: 'Diga o nome do local.' };
  const areasIn = Array.isArray(input.areas) ? input.areas : [];
  if (areasIn.length > AREAS_MAX) return { error: `No máximo ${AREAS_MAX} áreas.` };
  const areas = [];
  for (let i = 0; i < areasIn.length; i += 1) {
    const a = areasIn[i] || {};
    const nome = str(a.name, 60);
    if (!nome) return { error: 'Toda área precisa de um nome.' };
    areas.push({ id: idOk(a.id) || `a${i + 1}`, name: nome, note: str(a.note, 200) });
  }
  const matsIn = Array.isArray(input.materials) ? input.materials : [];
  if (matsIn.length > MATERIALS_MAX) return { error: `No máximo ${MATERIALS_MAX} materiais.` };
  const materials = [];
  for (let i = 0; i < matsIn.length; i += 1) {
    const m = matsIn[i] || {};
    const nome = str(m.name, 80);
    if (!nome) return { error: 'Todo material precisa de um nome.' };
    const qty = inteiro(m.qty == null || m.qty === '' ? 1 : m.qty);
    if (!(qty >= 1 && qty <= 9999)) return { error: `Quantidade inválida em "${nome}".` };
    const cost = inteiro(m.cost_cents || 0);
    if (!(cost >= 0 && cost <= PRICE_MAX_CENTS)) return { error: `Custo inválido em "${nome}".` };
    materials.push({
      id: idOk(m.id) || `m${i + 1}`, name: nome, qty, provider: str(m.provider, 80), cost_cents: cost,
      status: MATERIAL_STATUS.includes(m.status) ? m.status : 'needed', loan: m.loan === true,
    });
  }
  return {
    value: {
      kind, arena_id: arenaId, arena_name: kind === 'arena' ? str(input.arena_name, 120) : '',
      name, address: str(input.address, 200), city: str(input.city, 80),
      instructions: longo(input.instructions, 1000), show_public: input.show_public === true,
      areas, materials,
    },
  };
}

/** O que a página mostra: só com "Mostrar na página", sem materiais nem custos. */
export function publicVenue(v) {
  if (!v || v.show_public !== true) return null;
  return {
    kind: VENUE_KINDS.includes(v.kind) ? v.kind : '',
    arena_id: v.kind === 'arena' ? str(v.arena_id, 60) : '',
    name: str(v.kind === 'arena' ? (v.arena_name || v.name) : v.name, 120),
    address: str(v.address, 200), city: str(v.city, 80), instructions: longo(v.instructions, 1000),
    areas: (Array.isArray(v.areas) ? v.areas : []).slice(0, AREAS_MAX).map((a) => ({ name: str(a.name, 60), note: str(a.note, 200) })),
  };
}

/** O pedido de quadras. → `{ value }` ou `{ error }`. */
export function normalizeCourtRequest(input = {}) {
  const slotsIn = Array.isArray(input.slots) ? input.slots : [];
  if (!slotsIn.length) return { error: 'Diga ao menos um dia e horário.' };
  if (slotsIn.length > SLOTS_MAX) return { error: `No máximo ${SLOTS_MAX} faixas de horário por pedido.` };
  const slots = [];
  for (const s of slotsIn) {
    if (!s || !dataOk(s.date)) return { error: 'Data inválida.' };
    if (!horaOk(s.start_time) || !horaOk(s.end_time)) return { error: 'Horário inválido.' };
    if (s.end_time <= s.start_time) return { error: 'O fim tem de ser depois do começo.' };
    const courts = [...new Set((Array.isArray(s.court_ids) ? s.court_ids : []).map((c) => str(c, 60)).filter(Boolean))];
    if (!courts.length) return { error: 'Escolha as quadras de cada faixa.' };
    if (courts.length > COURTS_MAX) return { error: `No máximo ${COURTS_MAX} quadras por faixa.` };
    slots.push({ date: s.date, start_time: s.start_time, end_time: s.end_time, court_ids: courts });
  }
  slots.sort((a, b) => (a.date + a.start_time).localeCompare(b.date + b.start_time));
  const price = inteiro(input.price_cents || 0);
  if (!(price >= 0 && price <= PRICE_MAX_CENTS)) return { error: 'Valor inválido.' };
  return { value: { slots, price_cents: price, note: longo(input.note, 500) } };
}

/** Os bloqueios que o pedido CONFIRMADO grava no calendário da arena. */
export function requestBlocks(req = {}, title = '') {
  const nome = str(title, 80) || 'evento';
  return (Array.isArray(req.slots) ? req.slots : []).flatMap((s) => (s.court_ids || []).map((court) => ({
    arena_id: req.arena_id, court_id: court, date: s.date, start_time: s.start_time, end_time: s.end_time,
    source: 'event', event_court_request_id: req.id, notes: `Evento: ${nome}`,
  })));
}

/**
 * Dois horários se chocam no mesmo dia quando um começa antes do outro
 * acabar (encostar não é sobrepor). Quadra vazia = a arena inteira.
 */
export function slotsOverlap(a = {}, b = {}) {
  if (a.date !== b.date) return false;
  if (a.court_id && b.court_id && a.court_id !== b.court_id) return false;
  return a.start_time < b.end_time && b.start_time < a.end_time;
}

// ── Só da tela ──
export const MATERIAL_STATUS_LABELS = Object.freeze({ needed: tk('Falta providenciar'), ok: tk('Garantido'), returned: tk('Devolvido') });
export const REQUEST_STATUS_LABELS = Object.freeze({ pending: tk('Aguardando a arena'), confirmed: tk('Confirmado'), declined: tk('Recusado'), cancelled: tk('Cancelado') });
