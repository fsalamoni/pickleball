/**
 * VAGAS, ACOMPANHANTES E PRAZO DO EVENTO — a régua (lado do SERVIDOR).
 * Cópia de `src/modules/events/domain/seats.js`, com paridade em
 * `eventSeats.test.js`: mudar num lado só reprova. Doc: docs/59 §5.
 */
/** No máximo quantos acompanhantes uma pessoa leva (o organizador escolhe até isto). */
const COMPANIONS_MAX = 10;
/** Vagas: de 1 a isto (sem número = sem limite). */
const CAPACITY_MAX = 2000;
/** Quem acompanha: adulto ou criança. Gravado: nunca renomeie. */
const COMPANION_KINDS = Object.freeze(['adult', 'child']);
const NAME_MAX = 40;

/** Quem ocupa lugar: confirmado (`going`) ou na fila (`waitlist`). */
const WANTS_SEAT = Object.freeze(['going', 'waitlist']);

/** Os ajustes gravados → os que valem (ausente = sem limite, sem acompanhantes, sem prazo). */
function normalizeSettings(s = {}) {
  const cap = Math.floor(Number(s.capacity));
  const comp = Math.floor(Number(s.companions_max));
  const prazo = Number(s.respond_by_ms);
  return {
    capacity: cap >= 1 && cap <= CAPACITY_MAX ? cap : null,
    companions_max: comp >= 1 ? Math.min(comp, COMPANIONS_MAX) : 0,
    respond_by_ms: Number.isFinite(prazo) && prazo > 0 ? prazo : null,
  };
}

/**
 * Os acompanhantes que a pessoa mandou → a lista que vale, ou `{ error }`.
 * Nome é opcional (só o primeiro nome; nenhum outro dado).
 */
function normalizeParty(party, max) {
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

/** Quantos lugares a resposta ocupa: a pessoa e quem vai com ela. */
const seatsOf = (entry) => 1 + (Array.isArray(entry?.party) ? entry.party.length : 0);

/** Prazo para responder passou? (sem prazo, nunca) */
const deadlinePassed = (settings, now) => Boolean(settings.respond_by_ms) && now > settings.respond_by_ms;

/**
 * Quem fica com as vagas. Entra quem quer lugar (`going`/`waitlist`), na ordem
 * de chegada (`queue_ms`, depois o uid para desempatar):
 * 1. quem JÁ está confirmado mantém o lugar enquanto couber (só sai se o
 *    organizador DIMINUIR as vagas — e saem os últimos a chegar);
 * 2. a fila ocupa o que sobra, na ordem, e uma família grande que não cabe
 *    não segura a fila: quem cabe entra.
 * Sem limite, todos estão confirmados. Devolve `{ uid: 'going'|'waitlist' }`.
 */
function allocateSeats(entries, capacity) {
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

/** Vagas ocupadas, livres e o tamanho da fila (para a tela). */
function seatSummary(entries, capacity) {
  const lista = (entries || []).filter((e) => e && WANTS_SEAT.includes(e.status));
  const taken = lista.filter((e) => e.status === 'going').reduce((s, e) => s + seatsOf(e), 0);
  const waiting = lista.filter((e) => e.status === 'waitlist').length;
  return { taken, waiting, capacity: capacity || null, left: capacity ? Math.max(0, capacity - taken) : null };
}

module.exports = {
  COMPANIONS_MAX, CAPACITY_MAX, COMPANION_KINDS, WANTS_SEAT,
  normalizeSettings, normalizeParty, seatsOf, deadlinePassed, allocateSeats, seatSummary,
};
