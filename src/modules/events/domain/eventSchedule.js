/**
 * A PROGRAMAÇÃO do evento de pessoa (docs/65 §3.4): as atividades fora das
 * competições (abertura, credenciamento, congresso técnico, clínica…). Cópia
 * de `functions/personEventPolicy.js` (`normalizeSchedule`), com paridade em
 * `functions/personEventPolicy.parity.test.js`. Os ids de tipo são GRAVADOS:
 * nunca renomeie. Tipo próprio = `other` com o nome em `kind_label`.
 */
import { t, tk } from '@/core/i18n';

export const SCHEDULE_KINDS = Object.freeze(['opening', 'accreditation', 'technical_meeting', 'clinic', 'talk', 'party', 'awards', 'social', 'other']);
export const SCHEDULE_LIMITS = Object.freeze({ max: 40, title: 100, kindLabel: 40, place: 120, notes: 300 });

export const SCHEDULE_KIND_LABELS = Object.freeze({
  opening: tk('Abertura'),
  accreditation: tk('Credenciamento'),
  technical_meeting: tk('Congresso técnico'),
  clinic: tk('Clínica'),
  talk: tk('Palestra'),
  party: tk('Festa'),
  awards: tk('Premiação'),
  social: tk('Confraternização'),
  other: tk('Outro'),
});

const texto = (v, max) => String(v == null ? '' : v).replace(/[ \t]+/g, ' ').trim().slice(0, max);
const ID_ATIV = /^[a-z0-9]{1,12}$/;

/** A mesma conta do servidor: `{ value }` (ordenada pelo começo) ou `{ error }`. */
export function normalizeSchedule(raw) {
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

/** O nome do tipo de uma atividade (o próprio, quando é `other` com nome). */
export const activityKindLabel = (a) => (a?.kind === 'other' && a.kind_label ? a.kind_label : t(SCHEDULE_KIND_LABELS[a?.kind] || SCHEDULE_KIND_LABELS.other));

/** Os tipos próprios já usados no evento (para oferecer de novo). */
export const customKinds = (lista) => [...new Set((lista || []).filter((a) => a?.kind === 'other' && a.kind_label).map((a) => a.kind_label))].sort();

/** Um id novo que não existe na lista. */
export function newActivityId(lista) {
  const usados = new Set((lista || []).map((a) => a.id));
  let n = (lista || []).length;
  while (usados.has(`a${n}`)) n += 1;
  return `a${n}`;
}
