/**
 * Campos de "de onde vem quem forma os grupos da próxima fase" (docs/26 §34).
 * Arquivo-folha (sem import de `phases.js`): a normalização da fase o usa.
 */

export const GROUP_COMPOSITION = Object.freeze({
  BALANCED: 'balanced',
  POTS: 'pots',
  MANUAL: 'manual',
});

export const SEAT_KIND = Object.freeze({ GROUP: 'group', BEST: 'best' });

/** Limites do que se grava (a fase não tem lista fechada de campos). */
export const SEAT_LIMITS = Object.freeze({ groups: 16, perGroup: 16 });

const inteiro = (v, min) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n >= min ? n : null;
};

/** Uma vaga: `{ kind: 'group', group, pos }` ou `{ kind: 'best', pos, rank }`. */
export function normalizeSeat(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const pos = inteiro(raw.pos, 1);
  if (pos == null) return null;
  if (raw.kind === SEAT_KIND.GROUP) {
    const group = inteiro(raw.group, 0);
    return group == null ? null : { kind: SEAT_KIND.GROUP, group, pos };
  }
  if (raw.kind === SEAT_KIND.BEST) {
    const rank = inteiro(raw.rank, 1);
    return rank == null ? null : { kind: SEAT_KIND.BEST, pos, rank };
  }
  return null;
}

/**
 * As vagas por grupo, limpas, como lista de listas (vaga vazia vira `null`:
 * "sorteada"). Gravado é `[{ seats: [...] }, …]` — o Firestore não aceita
 * lista dentro de lista —; aceita as duas formas.
 */
export function normalizeSeats(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, SEAT_LIMITS.groups).map((g) => {
    const lista = Array.isArray(g) ? g : (Array.isArray(g?.seats) ? g.seats : []);
    return lista.slice(0, SEAT_LIMITS.perGroup).map(normalizeSeat);
  });
}

/** A forma gravada das vagas. */
export function seatsForStorage(seats) {
  return normalizeSeats(seats).map((g) => ({ seats: g }));
}

/** O modo gravado, com o padrão. */
export function compositionOf(phase) {
  const m = phase?.group_composition;
  return Object.values(GROUP_COMPOSITION).includes(m) ? m : GROUP_COMPOSITION.BALANCED;
}

/**
 * Os campos que a fase normalizada leva — só quando fogem do padrão (fase
 * antiga e fase no sorteio equilibrado não ganham campo nenhum).
 */
export function compositionFields(raw, { isFirst = false } = {}) {
  if (isFirst) return {};
  const modo = compositionOf(raw);
  if (modo === GROUP_COMPOSITION.BALANCED) return {};
  if (modo === GROUP_COMPOSITION.POTS) return { group_composition: modo };
  return { group_composition: modo, group_seats: seatsForStorage(raw.group_seats) };
}
