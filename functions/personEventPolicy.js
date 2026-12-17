/**
 * EVENTO DE PESSOA — a régua (docs/65 §2). Cópia em
 * `src/modules/events/domain/personEvent.js`, com paridade em
 * `personEventPolicy.parity.test.js`: o que a tela aceita é o que o servidor
 * grava. Os ids (situação, visibilidade, quem organiza, motivo de denúncia)
 * são GRAVADOS: nunca renomeie.
 */
const STATUS = Object.freeze(['draft', 'published', 'cancelled']);
const VISIBILITY = Object.freeze(['public', 'invite']);
/** "Organizado por": só atribuição na página, não dá poder a ninguém (docs/65 §2.2). */
const ORGANIZER_TYPES = Object.freeze(['athlete', 'club', 'arena', 'coach', 'federation']);
const REPORT_REASONS = Object.freeze(['spam', 'inappropriate', 'fake', 'other']);
const PERSON_STATUS = Object.freeze(['going', 'not_going', 'invited']);

const LIMITS = Object.freeze({ titleMin: 3, title: 100, description: 5000, venue: 160, city: 80, capacity: 5000 });
/** Um dia: evento sem fim conta como acabado depois disso. */
const DIA = 24 * 60 * 60 * 1000;

const texto = (v, max) => String(v == null ? '' : v).replace(/[ \t]+/g, ' ').trim().slice(0, max);
const COR = /^#[0-9a-fA-F]{6}$/;

/**
 * Os campos que quem organiza escreve (lista fechada). Com `partial`, só o
 * que veio; sem, o evento inteiro (criação). Devolve `{ value }` ou `{ error }`.
 */
function normalizeEventInput(raw = {}, { partial = false } = {}) {
  const d = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  const tem = (k) => !partial || Object.hasOwn(d, k);
  if (tem('title')) {
    out.title = texto(d.title, LIMITS.title);
    if (out.title.length < LIMITS.titleMin) return { error: 'O nome do evento precisa de pelo menos 3 letras.' };
  }
  if (tem('description')) out.description = String(d.description == null ? '' : d.description).trim().slice(0, LIMITS.description);
  if (tem('starts_ms')) {
    const n = Number(d.starts_ms);
    if (!Number.isFinite(n) || n <= 0) return { error: 'Diga quando o evento começa.' };
    out.starts_ms = Math.floor(n);
  }
  if (tem('ends_ms')) {
    const n = Number(d.ends_ms);
    out.ends_ms = Number.isFinite(n) && n > 0 ? Math.floor(n) : null;
  }
  const inicio = out.starts_ms ?? Number(d.starts_ms);
  if (out.ends_ms && Number.isFinite(inicio) && out.ends_ms < inicio) return { error: 'O fim do evento vem depois do começo.' };
  if (tem('venue')) out.venue = texto(d.venue, LIMITS.venue);
  if (tem('city')) out.city = texto(d.city, LIMITS.city);
  if (tem('state')) out.state = texto(d.state, 2).toUpperCase();
  if (tem('visibility')) out.visibility = VISIBILITY.includes(d.visibility) ? d.visibility : 'public';
  if (tem('capacity')) {
    const n = Math.floor(Number(d.capacity));
    out.capacity = Number.isFinite(n) && n > 0 ? Math.min(n, LIMITS.capacity) : 0;
  }
  if (tem('page')) {
    const p = d.page && typeof d.page === 'object' ? d.page : {};
    out.page = { color: COR.test(String(p.color || '')) ? String(p.color).toLowerCase() : '', show_people: p.show_people !== false };
  }
  return { value: out };
}

/** Entra na lista "Da região": publicado, aberto a todos e não oculto pelo admin. */
const isListed = (ev) => Boolean(ev) && ev.status === 'published' && ev.visibility !== 'invite' && ev.hidden !== true;

/** Já acabou: passou do fim (ou um dia depois do começo, sem fim). */
function isOver(ev, now) {
  const fim = Number(ev && ev.ends_ms) || (Number(ev && ev.starts_ms) || 0) + DIA;
  return fim < now;
}

/** Ainda cabe mais um "Vou"? (0 = sem limite) */
const hasSeat = (ev) => !(Number(ev && ev.capacity) > 0) || (Number(ev.going_count) || 0) < Number(ev.capacity);

/**
 * A PROGRAMAÇÃO do evento (docs/65 §3.4): as atividades fora das competições.
 * Os ids de tipo são GRAVADOS: nunca renomeie. Tipo próprio = `other` com o
 * nome em `kind_label` (a tela oferece os nomes já usados).
 */
const SCHEDULE_KINDS = Object.freeze(['opening', 'accreditation', 'technical_meeting', 'clinic', 'talk', 'party', 'awards', 'social', 'other']);
const SCHEDULE_LIMITS = Object.freeze({ max: 40, title: 100, kindLabel: 40, place: 120, notes: 300 });
const ID_ATIV = /^[a-z0-9]{1,12}$/;

/** A lista inteira (quem organiza salva tudo de uma vez). `{ value }` ou `{ error }`; sai ordenada pelo começo. */
function normalizeSchedule(raw) {
  const lista = Array.isArray(raw) ? raw : [];
  if (lista.length > SCHEDULE_LIMITS.max) return { error: 'No máximo 40 atividades na programação.' };
  const out = [];
  const ids = new Set();
  for (let i = 0; i < lista.length; i += 1) {
    const x = lista[i] && typeof lista[i] === 'object' ? lista[i] : {};
    const title = texto(x.title, SCHEDULE_LIMITS.title);
    if (title.length < 2) return { error: 'Toda atividade precisa de um nome.' };
    const starts = Number(x.starts_ms);
    if (!Number.isFinite(starts) || starts <= 0) return { error: 'Toda atividade precisa de dia e hora.' };
    const fim = Number(x.ends_ms);
    const ends = Number.isFinite(fim) && fim > 0 ? Math.floor(fim) : null;
    if (ends && ends < starts) return { error: 'Uma atividade termina antes de começar.' };
    const kind = SCHEDULE_KINDS.includes(x.kind) ? x.kind : 'other';
    let id = ID_ATIV.test(String(x.id || '')) ? String(x.id) : '';
    for (let n = i; !id || ids.has(id); n += 1) id = `a${n}`;
    ids.add(id);
    out.push({
      id, kind, title,
      kind_label: kind === 'other' ? texto(x.kind_label, SCHEDULE_LIMITS.kindLabel) : '',
      starts_ms: Math.floor(starts),
      ends_ms: ends,
      place: texto(x.place, SCHEDULE_LIMITS.place),
      notes: texto(x.notes, SCHEDULE_LIMITS.notes),
      public: x.public !== false,
    });
  }
  out.sort((a, b) => a.starts_ms - b.starts_ms || a.title.localeCompare(b.title));
  return { value: out };
}

/** O que quem não organiza vê: só o que vai para a página. */
const publicSchedule = (lista) => (Array.isArray(lista) ? lista.filter((a) => a && a.public !== false) : []);

module.exports = {
  STATUS, VISIBILITY, ORGANIZER_TYPES, REPORT_REASONS, PERSON_STATUS, LIMITS, DIA,
  normalizeEventInput, isListed, isOver, hasSeat,
  SCHEDULE_KINDS, SCHEDULE_LIMITS, normalizeSchedule, publicSchedule,
};
