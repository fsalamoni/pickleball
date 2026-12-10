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

const ENTRY_ID = /^[a-z0-9]{1,16}$/;
const UID_MAX = 128;
const EMAIL = /^[^\s@/]+@[^\s@/]+\.[^\s@/]{2,}$/;

/** O id de um acompanhante (o gravado antes de existir id é a posição: `c1`, `c2`…). */
const partyEntryId = (p, i) => (p && ENTRY_ID.test(String(p.id || '')) ? String(p.id) : `c${i + 1}`);

/**
 * Os acompanhantes que a pessoa mandou → a lista que vale, ou `{ error }`.
 * Cada um: `id`, adulto ou criança, nome, e — opcionais — se JOGA (`plays`)
 * e QUEM É: a conta da plataforma (`uid`) ou só o nome. O e-mail de quem não
 * tem conta volta à parte (`emails`, por id): ele nunca entra no convite, que
 * quem participa lê (docs/59 §5.1). `host` é quem responde (não acompanha a
 * si mesmo).
 */
function normalizeParty(party, max, host = '', cats = null) {
  if (party == null) return { party: [], emails: {}, keep: [] };
  if (!Array.isArray(party)) return { error: 'Acompanhantes inválidos.' };
  if (party.length > max) {
    return { error: max ? 'Acompanhantes demais para este evento.' : 'Este evento não aceita acompanhantes.' };
  }
  const out = [];
  const emails = {};
  const keep = [];
  const ids = new Set();
  const uids = new Set();
  for (let i = 0; i < party.length; i += 1) {
    const p = party[i];
    // A categoria do evento manda no tipo e em quem joga; a que não existe mais é esquecida.
    const c = p && p.cat && Array.isArray(cats) ? cats.find((x) => x.id === p.cat) : null;
    const kind = c ? c.kind : p && p.kind;
    if (!p || !COMPANION_KINDS.includes(kind)) return { error: 'Acompanhantes inválidos.' };
    let id = partyEntryId(p, i);
    for (let n = 2; ids.has(id); n += 1) id = `c${i + 1}x${n}`;
    ids.add(id);
    const e = { id, kind, name: String(p.name || '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX) };
    if (c) { e.cat = c.id; e.plays = c.plays; } else if (typeof p.plays === 'boolean') e.plays = p.plays;
    const uid = typeof p.uid === 'string' ? p.uid.trim().slice(0, UID_MAX) : '';
    if (uid) {
      if (uid.includes('/') || uid === host || uids.has(uid)) return { error: 'A mesma pessoa aparece duas vezes no grupo.' };
      uids.add(uid);
      e.uid = uid;
    } else {
      const email = String(p.email || '').trim().toLowerCase().slice(0, 200);
      if (email && !EMAIL.test(email)) return { error: 'E-mail de acompanhante inválido.' };
      if (email) emails[id] = email;
      else if (p.has_email === true) keep.push(id);
    }
    out.push(e);
  }
  return { party: out, emails, keep };
}

/**
 * Quem tem lugar próprio: a conta que respondeu "vou" (ou está na fila) por
 * conta própria. Um acompanhante que é uma dessas contas não ocupa um segundo
 * lugar no grupo de quem o levou — a mesma pessoa nunca conta duas vezes.
 */
const ownSeatUids = (entries) => new Set((entries || []).filter((e) => e && e.uid && WANTS_SEAT.includes(e.status)).map((e) => e.uid));

/** Quantos lugares a resposta ocupa: a pessoa e quem vai com ela (sem quem já tem lugar próprio). */
const seatsOf = (entry, own = new Set()) => 1
  + (Array.isArray(entry?.party) ? entry.party.filter((p) => !(p && p.uid && own.has(p.uid))).length : 0);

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
  const own = ownSeatUids(querem);
  let livres = capacity;
  for (const e of querem.filter((x) => x.status === 'going')) {
    const n = seatsOf(e, own);
    if (n <= livres) { out[e.uid] = 'going'; livres -= n; } else out[e.uid] = 'waitlist';
  }
  for (const e of querem.filter((x) => !out[x.uid])) {
    const n = seatsOf(e, own);
    if (n <= livres) { out[e.uid] = 'going'; livres -= n; } else out[e.uid] = 'waitlist';
  }
  return out;
}

/** Vagas ocupadas, livres e o tamanho da fila (para a tela). */
function seatSummary(entries, capacity) {
  const lista = (entries || []).filter((e) => e && WANTS_SEAT.includes(e.status));
  const own = ownSeatUids(lista);
  const taken = lista.filter((e) => e.status === 'going').reduce((s, e) => s + seatsOf(e, own), 0);
  const waiting = lista.filter((e) => e.status === 'waitlist').length;
  return { taken, waiting, capacity: capacity || null, left: capacity ? Math.max(0, capacity - taken) : null };
}

/**
 * As categorias em que se confirma presença quando o evento não tem as dele
 * (financeiro desligado ou sem categorias) — docs/59 §5.3. Ids gravados no
 * convite: nunca renomeie.
 */
const DEFAULT_ATTEND_CATEGORIES = Object.freeze([
  Object.freeze({ id: 'adult_play', name: 'Adulto que joga', kind: 'adult', plays: true }),
  Object.freeze({ id: 'adult_watch', name: 'Adulto que não joga', kind: 'adult', plays: false }),
  Object.freeze({ id: 'child', name: 'Criança', kind: 'child', plays: false }),
]);

/**
 * As categorias do evento para confirmar: as do financeiro (ligado e com
 * categorias), com o valor; sem elas, as três de sempre.
 */
function attendCategories(financeCats) {
  const lista = (Array.isArray(financeCats) ? financeCats : [])
    .filter((c) => c && typeof c.id === 'string' && c.id && String(c.name || '').trim())
    .map((c) => ({
      id: c.id,
      name: String(c.name).trim().slice(0, 60),
      kind: c.kind === 'child' ? 'child' : 'adult',
      plays: c.plays !== false,
      ...(Number.isInteger(c.price_cents) ? { price_cents: c.price_cents } : {}),
    }));
  return lista.length ? lista : DEFAULT_ATTEND_CATEGORIES.map((c) => ({ ...c }));
}

/** A categoria de quem é deste tipo e joga (ou não): a exata; sem ela, a do tipo; sem ela, a primeira. */
function categoryFor(cats, kind, plays) {
  const lista = Array.isArray(cats) ? cats : [];
  return lista.find((c) => c.kind === kind && c.plays === plays) || lista.find((c) => c.kind === kind) || lista[0] || null;
}

/**
 * A categoria que a pessoa escolheu para si → os campos do convite. A que não
 * existe (removida do evento) fica em branco, mas o tipo e se joga de antes
 * continuam valendo.
 */
function selfCategory(cat, cats, antes = {}) {
  const c = cat && Array.isArray(cats) ? cats.find((x) => x.id === cat) : null;
  if (c) return { self_cat: c.id, self_kind: c.kind, self_plays: c.plays };
  return {
    self_cat: null,
    self_kind: COMPANION_KINDS.includes(antes.self_kind) ? antes.self_kind : null,
    self_plays: typeof antes.self_plays === 'boolean' ? antes.self_plays : null,
  };
}

module.exports = {
  COMPANIONS_MAX, CAPACITY_MAX, COMPANION_KINDS, WANTS_SEAT, DEFAULT_ATTEND_CATEGORIES,
  normalizeSettings, normalizeParty, partyEntryId, ownSeatUids, seatsOf, deadlinePassed, allocateSeats, seatSummary,
  attendCategories, categoryFor, selfCategory,
};
