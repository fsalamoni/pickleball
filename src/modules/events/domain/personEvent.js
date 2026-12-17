/**
 * EVENTO DE PESSOA (docs/65 §2) — o lado da tela. A régua tem cópia no
 * servidor (`functions/personEventPolicy.js`), com paridade em
 * `functions/personEventPolicy.parity.test.js`: o que a tela aceita é o que o
 * servidor grava. Os ids são GRAVADOS: nunca renomeie.
 */
import { tk } from '@/core/i18n';

export const PERSON_EVENT_STATUS = Object.freeze(['draft', 'published', 'cancelled']);
export const PERSON_EVENT_VISIBILITY = Object.freeze(['public', 'invite']);
export const PERSON_EVENT_ORGANIZER_TYPES = Object.freeze(['athlete', 'club', 'arena', 'coach', 'federation']);
export const PERSON_EVENT_REPORT_REASONS = Object.freeze(['spam', 'inappropriate', 'fake', 'other']);
export const PERSON_EVENT_LIMITS = Object.freeze({ titleMin: 3, title: 100, description: 5000, venue: 160, city: 80, capacity: 5000 });
const DIA = 24 * 60 * 60 * 1000;

export const PERSON_EVENT_STATUS_LABELS = Object.freeze({
  draft: tk('Rascunho'),
  published: tk('Publicado'),
  cancelled: tk('Cancelado'),
});

export const PERSON_EVENT_VISIBILITY_LABELS = Object.freeze({
  public: tk('Aberto a todos'),
  invite: tk('Só para convidados'),
});

export const PERSON_EVENT_REPORT_LABELS = Object.freeze({
  spam: tk('Propaganda ou spam'),
  inappropriate: tk('Conteúdo impróprio'),
  fake: tk('Evento falso ou enganoso'),
  other: tk('Outro motivo'),
});

/** "Organizado por": o rótulo de cada tipo (só atribuição, não dá poder). */
export const PERSON_EVENT_ORGANIZER_LABELS = Object.freeze({
  athlete: tk('Você'),
  club: tk('Clube'),
  arena: tk('Arena'),
  coach: tk('Professor'),
  federation: tk('Federação'),
});

const texto = (v, max) => String(v == null ? '' : v).replace(/[ \t]+/g, ' ').trim().slice(0, max);
const COR = /^#[0-9a-fA-F]{6}$/;

/** A mesma conta de `normalizeEventInput` do servidor: `{ value }` ou `{ error }`. */
export function normalizePersonEventInput(raw = {}, { partial = false } = {}) {
  const d = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  const tem = (k) => !partial || Object.hasOwn(d, k);
  if (tem('title')) {
    out.title = texto(d.title, PERSON_EVENT_LIMITS.title);
    if (out.title.length < PERSON_EVENT_LIMITS.titleMin) return { error: tk('O nome do evento precisa de pelo menos 3 letras.') };
  }
  if (tem('description')) out.description = String(d.description == null ? '' : d.description).trim().slice(0, PERSON_EVENT_LIMITS.description);
  if (tem('starts_ms')) {
    const n = Number(d.starts_ms);
    if (!Number.isFinite(n) || n <= 0) return { error: tk('Diga quando o evento começa.') };
    out.starts_ms = Math.floor(n);
  }
  if (tem('ends_ms')) {
    const n = Number(d.ends_ms);
    out.ends_ms = Number.isFinite(n) && n > 0 ? Math.floor(n) : null;
  }
  const inicio = out.starts_ms ?? Number(d.starts_ms);
  if (out.ends_ms && Number.isFinite(inicio) && out.ends_ms < inicio) return { error: tk('O fim do evento vem depois do começo.') };
  if (tem('venue')) out.venue = texto(d.venue, PERSON_EVENT_LIMITS.venue);
  if (tem('city')) out.city = texto(d.city, PERSON_EVENT_LIMITS.city);
  if (tem('state')) out.state = texto(d.state, 2).toUpperCase();
  if (tem('visibility')) out.visibility = PERSON_EVENT_VISIBILITY.includes(d.visibility) ? d.visibility : 'public';
  if (tem('capacity')) {
    const n = Math.floor(Number(d.capacity));
    out.capacity = Number.isFinite(n) && n > 0 ? Math.min(n, PERSON_EVENT_LIMITS.capacity) : 0;
  }
  if (tem('page')) {
    const p = d.page && typeof d.page === 'object' ? d.page : {};
    out.page = { color: COR.test(String(p.color || '')) ? String(p.color).toLowerCase() : '', show_people: p.show_people !== false };
  }
  return { value: out };
}

/** Entra na lista "Da região": publicado, aberto a todos e não oculto pelo admin. */
export const isListedPersonEvent = (ev) => Boolean(ev) && ev.status === 'published' && ev.visibility !== 'invite' && ev.hidden !== true;

/** Já acabou: passou do fim (ou um dia depois do começo, sem fim). */
export function isPersonEventOver(ev, now = Date.now()) {
  const fim = Number(ev && ev.ends_ms) || (Number(ev && ev.starts_ms) || 0) + DIA;
  return fim < now;
}

/** Ainda cabe mais um "Vou"? (0 = sem limite) */
export const personEventHasSeat = (ev) => !(Number(ev && ev.capacity) > 0) || (Number(ev.going_count) || 0) < Number(ev.capacity);

/**
 * O que o botão de participar diz e faz. `null` = não mostra (rascunho,
 * cancelado, já passou, oculto).
 */
export function attendState(ev, me, now = Date.now()) {
  if (!ev || ev.status !== 'published' || ev.hidden || isPersonEventOver(ev, now)) return null;
  const vou = me?.status === 'going';
  if (vou) return { going: true, canGo: true };
  return { going: false, canGo: personEventHasSeat(ev) };
}

/** A data do evento, ISO local de `<input type="datetime-local">` ↔ ms. */
export function toLocalInput(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function fromLocalInput(v) {
  if (!v) return null;
  const ms = new Date(v).getTime();
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Os eventos que a pessoa organiza, para "Organizar" na Minha área (docs/65
 * §3.6): os que ainda vão acontecer, do mais perto ao mais longe (cancelado
 * fica de fora), quantos já passaram e quantos esperam por ela (rascunho).
 */
export function organizerEventsView(events, now = Date.now()) {
  const vivos = (Array.isArray(events) ? events : []).filter((e) => e && e.status !== 'cancelled');
  const proximos = vivos.filter((e) => !isPersonEventOver(e, now))
    .sort((a, b) => (Number(a.starts_ms) || Infinity) - (Number(b.starts_ms) || Infinity));
  return { proximos, passados: vivos.length - proximos.length, rascunhos: proximos.filter((e) => e.status === 'draft').length };
}
