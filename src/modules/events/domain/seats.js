/**
 * VAGAS, ACOMPANHANTES E PRAZO DO EVENTO — a régua do lado da tela
 * (docs/59 §5). Cópia em `functions/eventSeatsPolicy.js`, com paridade em
 * `functions/eventSeats.test.js`.
 */
import { tk } from '@/core/i18n';

export const COMPANIONS_MAX = 10;
export const CAPACITY_MAX = 2000;
/** Gravado: nunca renomeie. */
export const COMPANION_KINDS = Object.freeze(['adult', 'child']);
export const COMPANION_KIND_LABELS = Object.freeze({ adult: tk('Adulto'), child: tk('Criança') });
const NAME_MAX = 40;
export const WANTS_SEAT = Object.freeze(['going', 'waitlist']);

export function normalizeSettings(s = {}) {
  const cap = Math.floor(Number(s.capacity));
  const comp = Math.floor(Number(s.companions_max));
  const prazo = Number(s.respond_by_ms);
  return {
    capacity: cap >= 1 && cap <= CAPACITY_MAX ? cap : null,
    companions_max: comp >= 1 ? Math.min(comp, COMPANIONS_MAX) : 0,
    respond_by_ms: Number.isFinite(prazo) && prazo > 0 ? prazo : null,
  };
}

export function normalizeParty(party, max) {
  if (party == null) return { party: [] };
  if (!Array.isArray(party)) return { error: 'Acompanhantes inválidos.' };
  if (party.length > max) {
    return { error: max ? 'Acompanhantes demais para este evento.' : 'Este evento não aceita acompanhantes.' };
  }
  const out = [];
  for (const p of party) {
    if (!p || !COMPANION_KINDS.includes(p.kind)) return { error: 'Acompanhantes inválidos.' };
    out.push({ kind: p.kind, name: String(p.name || '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX) });
  }
  return { party: out };
}

export const seatsOf = (entry) => 1 + (Array.isArray(entry?.party) ? entry.party.length : 0);

export const deadlinePassed = (settings, now) => Boolean(settings.respond_by_ms) && now > settings.respond_by_ms;

export function allocateSeats(entries, capacity) {
  const querem = (entries || [])
    .filter((e) => e && e.uid && WANTS_SEAT.includes(e.status))
    .sort((a, b) => (Number(a.queue_ms) || 0) - (Number(b.queue_ms) || 0) || String(a.uid).localeCompare(String(b.uid)));
  const out = {};
  if (!capacity) {
    querem.forEach((e) => { out[e.uid] = 'going'; });
    return out;
  }
  let livres = capacity;
  for (const e of querem.filter((x) => x.status === 'going')) {
    if (seatsOf(e) <= livres) { out[e.uid] = 'going'; livres -= seatsOf(e); } else out[e.uid] = 'waitlist';
  }
  for (const e of querem.filter((x) => !out[x.uid])) {
    if (seatsOf(e) <= livres) { out[e.uid] = 'going'; livres -= seatsOf(e); } else out[e.uid] = 'waitlist';
  }
  return out;
}

export function seatSummary(entries, capacity) {
  const lista = (entries || []).filter((e) => e && WANTS_SEAT.includes(e.status));
  const taken = lista.filter((e) => e.status === 'going').reduce((s, e) => s + seatsOf(e), 0);
  const waiting = lista.filter((e) => e.status === 'waitlist').length;
  return { taken, waiting, capacity: capacity || null, left: capacity ? Math.max(0, capacity - taken) : null };
}

/** A fila, na ordem em que será chamada (para a lista de participantes). */
export function waitlistOrder(invites) {
  return (invites || [])
    .filter((i) => i?.status === 'waitlist')
    .sort((a, b) => (Number(a.queue_ms) || 0) - (Number(b.queue_ms) || 0) || String(a.user_id).localeCompare(String(b.user_id)));
}

/** "+2 (1 criança)" — o resumo dos acompanhantes; vazio sem nenhum. */
export function partyCounts(party) {
  const lista = Array.isArray(party) ? party : [];
  return { total: lista.length, children: lista.filter((p) => p?.kind === 'child').length };
}

const dois = (n) => String(n).padStart(2, '0');
/** Instante → valor de `<input type="datetime-local">` (hora do aparelho). */
export function msToLocalInput(ms) {
  if (!Number(ms)) return '';
  const d = new Date(Number(ms));
  return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}T${dois(d.getHours())}:${dois(d.getMinutes())}`;
}
/** Valor de `<input type="datetime-local">` → instante, ou `null`. */
export function localInputToMs(valor) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(String(valor || ''))) return null;
  const ms = new Date(String(valor)).getTime();
  return Number.isFinite(ms) ? ms : null;
}

/**
 * O que a pessoa pode responder agora: depois do prazo só "não vou" (e quem
 * já vai mantém o lugar, sem aumentar o grupo).
 */
export function answerState(settings, myStatus, now = Date.now()) {
  const s = normalizeSettings(settings || {});
  const passou = deadlinePassed(s, now);
  const jaVai = WANTS_SEAT.includes(myStatus);
  return { closed: passou, canGo: !passou || jaVai, canMaybe: !passou, canGrowParty: !passou };
}
