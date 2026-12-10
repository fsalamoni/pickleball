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

const ENTRY_ID = /^[a-z0-9]{1,16}$/;
const UID_MAX = 128;
const EMAIL = /^[^\s@/]+@[^\s@/]+\.[^\s@/]{2,}$/;

/** O id de um acompanhante (o gravado antes de existir id é a posição: `c1`, `c2`…). */
export const partyEntryId = (p, i) => (p && ENTRY_ID.test(String(p.id || '')) ? String(p.id) : `c${i + 1}`);

/**
 * Os acompanhantes → a lista que vale, ou `{ error }`: id, adulto ou criança,
 * nome e, opcionais, se joga (`plays`) e quem é (`uid` da conta, ou só o
 * nome — o e-mail de quem não tem conta sai à parte, em `emails`).
 */
export function normalizeParty(party, max, host = '', cats = null) {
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

/** Quem tem lugar próprio (respondeu "vou" ou está na fila por conta própria). */
export const ownSeatUids = (entries) => new Set((entries || []).filter((e) => e && e.uid && WANTS_SEAT.includes(e.status)).map((e) => e.uid));

/** Lugares da resposta: a pessoa e quem vai com ela, sem quem já tem lugar próprio. */
export const seatsOf = (entry, own = new Set()) => 1
  + (Array.isArray(entry?.party) ? entry.party.filter((p) => !(p && p.uid && own.has(p.uid))).length : 0);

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

export function seatSummary(entries, capacity) {
  const lista = (entries || []).filter((e) => e && WANTS_SEAT.includes(e.status));
  const own = ownSeatUids(lista);
  const taken = lista.filter((e) => e.status === 'going').reduce((s, e) => s + seatsOf(e, own), 0);
  const waiting = lista.filter((e) => e.status === 'waitlist').length;
  return { taken, waiting, capacity: capacity || null, left: capacity ? Math.max(0, capacity - taken) : null };
}

/** A fila, na ordem em que será chamada (para a lista de participantes). */
export function waitlistOrder(invites) {
  return (invites || [])
    .filter((i) => i?.status === 'waitlist')
    .sort((a, b) => (Number(a.queue_ms) || 0) - (Number(b.queue_ms) || 0) || String(a.user_id).localeCompare(String(b.user_id)));
}

/**
 * Quem foi levado por outra pessoa: a conta (`uid`) que está no grupo de quem
 * respondeu "vou" (ou está na fila) → `{ host, status }`. A lista de
 * participantes mostra "Vai com Fulano" para quem ainda não respondeu por si;
 * a resposta própria sempre vale mais.
 */
export function companionHosts(invites) {
  const out = new Map();
  (invites || [])
    .filter((i) => i && WANTS_SEAT.includes(i.status))
    .sort((a, b) => (Number(a.queue_ms) || 0) - (Number(b.queue_ms) || 0))
    .forEach((i) => (Array.isArray(i.party) ? i.party : []).forEach((p) => {
      if (p?.uid && !out.has(p.uid)) out.set(p.uid, { host: i, status: i.status });
    }));
  return out;
}

/** Joga? O que a pessoa disse; sem resposta, adulto joga e criança não. */
export const companionPlays = (p) => (typeof p?.plays === 'boolean' ? p.plays : p?.kind !== 'child');

/**
 * As categorias em que se confirma presença quando o evento não tem as dele
 * (docs/59 §5.3). Ids gravados no convite: nunca renomeie.
 */
export const DEFAULT_ATTEND_CATEGORIES = Object.freeze([
  Object.freeze({ id: 'adult_play', name: tk('Adulto que joga'), kind: 'adult', plays: true }),
  Object.freeze({ id: 'adult_watch', name: tk('Adulto que não joga'), kind: 'adult', plays: false }),
  Object.freeze({ id: 'child', name: tk('Criança'), kind: 'child', plays: false }),
]);

/** As categorias do evento para confirmar: as do financeiro (com o valor); sem elas, as três de sempre. */
export function attendCategories(financeCats) {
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
export function categoryFor(cats, kind, plays) {
  const lista = Array.isArray(cats) ? cats : [];
  return lista.find((c) => c.kind === kind && c.plays === plays) || lista.find((c) => c.kind === kind) || lista[0] || null;
}

/** A categoria escolhida para si → os campos do convite (a removida fica em branco; tipo e "joga" de antes valem). */
export function selfCategory(cat, cats, antes = {}) {
  const c = cat && Array.isArray(cats) ? cats.find((x) => x.id === cat) : null;
  if (c) return { self_cat: c.id, self_kind: c.kind, self_plays: c.plays };
  return {
    self_cat: null,
    self_kind: COMPANION_KINDS.includes(antes.self_kind) ? antes.self_kind : null,
    self_plays: typeof antes.self_plays === 'boolean' ? antes.self_plays : null,
  };
}

/** Joga quem respondeu? O que a categoria dele disse; sem ela, sim. */
export const selfPlays = (invite) => invite?.self_plays !== false;

/**
 * Em que categoria está uma pessoa da resposta: a que ela escolheu, se ainda
 * existe; senão a que bate com o tipo e com "joga" (a categoria removida cai
 * na equivalente — o total não perde ninguém). `quem` é um acompanhante ou
 * `{ cat, kind, plays }` da própria pessoa.
 */
export function categoryOf(quem, cats) {
  const lista = Array.isArray(cats) ? cats : [];
  return lista.find((c) => c.id === quem?.cat)
    || categoryFor(lista, quem?.kind === 'child' ? 'child' : 'adult', companionPlays(quem));
}

/** A própria pessoa do convite no formato de quem vai: `{ cat, kind, plays }`. */
export const selfEntry = (invite) => ({ cat: invite?.self_cat || null, kind: invite?.self_kind || 'adult', plays: selfPlays(invite) });

/**
 * Quantas pessoas CONFIRMADAS em cada categoria (a própria e quem vai junto;
 * o acompanhante que tem resposta própria conta uma vez só) → na ordem das
 * categorias, com quantas de cada.
 */
export function attendTotals(invites, cats) {
  const lista = (invites || []).filter((i) => i && i.status === 'going');
  const own = ownSeatUids((invites || []).map((i) => ({ uid: i?.user_id, status: i?.status })));
  const conta = new Map();
  const soma = (quem) => { const c = categoryOf(quem, cats); if (c) conta.set(c.id, (conta.get(c.id) || 0) + 1); };
  lista.forEach((i) => {
    soma(selfEntry(i));
    (Array.isArray(i.party) ? i.party : []).filter((p) => !(p?.uid && own.has(p.uid))).forEach(soma);
  });
  return (cats || []).map((c) => ({ id: c.id, name: c.name, count: conta.get(c.id) || 0 })).filter((x) => x.count > 0);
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
