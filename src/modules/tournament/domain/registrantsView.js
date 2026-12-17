/**
 * Quem se inscreveu em cada modalidade — o que cada pessoa VÊ (docs/26 §23).
 *
 * Três respostas num lugar só, para o cartão da modalidade, a página dela e a
 * página pública não fazerem a conta cada uma do seu jeito:
 *  - as VAGAS (`modalitySeats`): ocupadas, livres, confirmadas, aguardando e
 *    lista de espera. "Ocupada" é a mesma conta que decide "lotado"
 *    (`countOccupiedRegistrations`): a inscrição aguardando pagamento já
 *    segura a vaga.
 *  - a ESCOLHA do torneio (`registrantsVisibilityOf`): o que o público vê.
 *  - a LISTA que cada um vê (`registrantsFor`): quem organiza vê todas; a
 *    própria pessoa vê a dela; o público, conforme a escolha.
 *
 * ⚠️ É uma escolha do que as TELAS mostram: o documento da inscrição é de
 * leitura pública no banco (chave, jogos e telão dependem dele) e, depois do
 * sorteio, os nomes aparecem nos jogos.
 *
 * Puro — sem Firebase.
 */

import { tk } from '@/core/i18n';
import { REGISTRATION_STATUS } from './constants.js';
import { countOccupiedRegistrations, hasUnlimitedEntries } from './capacity.js';
import { ACTIVE_REGISTRATION_STATUSES, hasCheckedIn, isActiveRegistration } from './checkin.js';
import { registrationIncludesUid } from './teamFormat.js';
import { instanteEmMs } from '@/core/domain/instant.js';

/** Ids gravados em `tournaments.registrants_visibility` — nunca renomeie. */
export const REGISTRANTS_VISIBILITY = Object.freeze({
  /** Nomes só dos confirmados; os demais só em número (o de sempre). */
  CONFIRMED: 'confirmed',
  /** Nomes de todos os inscritos, com a situação de cada um. */
  ALL: 'all',
  /** Nenhum nome: só os números. */
  COUNT: 'count',
});

export const DEFAULT_REGISTRANTS_VISIBILITY = REGISTRANTS_VISIBILITY.CONFIRMED;

export const REGISTRANTS_VISIBILITY_LABELS = Object.freeze({
  [REGISTRANTS_VISIBILITY.CONFIRMED]: tk('Nomes só dos confirmados'),
  [REGISTRANTS_VISIBILITY.ALL]: tk('Nomes de todos os inscritos, com a situação'),
  [REGISTRANTS_VISIBILITY.COUNT]: tk('Só os números, sem nomes'),
});

export const REGISTRANTS_VISIBILITY_HINTS = Object.freeze({
  [REGISTRANTS_VISIBILITY.CONFIRMED]: tk('Como sempre foi: o público vê quem já está confirmado; quem aguarda pagamento ou está na lista de espera aparece só no número.'),
  [REGISTRANTS_VISIBILITY.ALL]: tk('Bom para quem procura dupla ou adversário: o público vê todos, cada um com a situação (confirmada, aguardando pagamento, lista de espera).'),
  [REGISTRANTS_VISIBILITY.COUNT]: tk('Ninguém de fora vê nomes antes do sorteio: só quantas duplas ou atletas se inscreveram e quantas vagas sobram. Cada pessoa continua vendo a própria inscrição.'),
});

const VALORES = Object.values(REGISTRANTS_VISIBILITY);

/**
 * A escolha que VALE no torneio. Com a flag desligada (ou sem escolha), o de
 * sempre: nomes dos confirmados.
 */
export function registrantsVisibilityOf(tournament, flagOn = true) {
  const v = tournament?.registrants_visibility;
  return flagOn && VALORES.includes(v) ? v : DEFAULT_REGISTRANTS_VISIBILITY;
}

/** Situação de uma inscrição para mostrar (código; a tela traduz). */
export function registrantSituation(r) {
  if (hasCheckedIn(r)) return 'checked_in';
  if (isActiveRegistration(r)) return 'confirmed';
  if (r?.status === REGISTRATION_STATUS.WAITLIST) return 'waitlist';
  if (r?.status === REGISTRATION_STATUS.PENDING_PAYMENT) return r.payment_declared_at ? 'declared' : 'pending';
  return 'other';
}

const VISIVEIS = new Set([
  ...ACTIVE_REGISTRATION_STATUSES,
  REGISTRATION_STATUS.PENDING_PAYMENT,
  REGISTRATION_STATUS.WAITLIST,
]);

const quando = (r) => {
  const ms = instanteEmMs(r?.created_at);
  if (Number.isFinite(ms)) return ms;
  const alt = Number(r?.created_at_ms);
  return Number.isFinite(alt) ? alt : 0;
};

/** As inscrições que contam para a lista (sem canceladas, desistências e vagas reservadas). */
function vivas(registrations) {
  return (registrations || []).filter((r) => r && !r.is_placeholder && VISIVEIS.has(r.status));
}

/**
 * As vagas da modalidade. `free`/`max` são `null` quando não há limite.
 */
export function modalitySeats(registrations, maxEntries) {
  const lista = vivas(registrations);
  const occupied = countOccupiedRegistrations(registrations || []);
  const confirmed = lista.filter(isActiveRegistration).length;
  const waitlist = lista.filter((r) => r.status === REGISTRATION_STATUS.WAITLIST).length;
  const unlimited = hasUnlimitedEntries(maxEntries);
  const max = unlimited ? null : Number(maxEntries);
  return {
    occupied,
    confirmed,
    pending: Math.max(occupied - confirmed, 0),
    waitlist,
    unlimited,
    max,
    free: unlimited ? null : Math.max(max - occupied, 0),
    full: !unlimited && occupied >= max,
  };
}

/**
 * A lista que esta pessoa vê.
 *
 * @param {object[]} registrations as inscrições DA modalidade
 * @param {{ visibility?: string, organizer?: boolean, uid?: string|null }} opts
 * @returns {{
 *   items: { registration: object, situation: string, mine: boolean, waitPosition: number|null }[],
 *   hidden: number,      // inscrições vivas que esta pessoa não vê pelo nome
 *   showsNames: boolean, // o público vê nomes (a escolha não é "só números")
 * }}
 */
export function registrantsFor(registrations, { visibility = DEFAULT_REGISTRANTS_VISIBILITY, organizer = false, uid = null } = {}) {
  const lista = vivas(registrations).sort((a, b) => quando(a) - quando(b));
  const espera = lista.filter((r) => r.status === REGISTRATION_STATUS.WAITLIST);
  const pos = new Map(espera.map((r, i) => [r.id, i + 1]));
  const ve = (r) => {
    if (organizer) return true;
    if (uid && registrationIncludesUid(r, uid)) return true;
    if (visibility === REGISTRANTS_VISIBILITY.ALL) return true;
    if (visibility === REGISTRANTS_VISIBILITY.CONFIRMED) return isActiveRegistration(r);
    return false;
  };
  const ordem = { checked_in: 0, confirmed: 0, declared: 1, pending: 1, waitlist: 2, other: 3 };
  const items = lista
    .filter(ve)
    .map((r) => ({
      registration: r,
      situation: registrantSituation(r),
      mine: Boolean(uid && registrationIncludesUid(r, uid)),
      waitPosition: pos.get(r.id) ?? null,
    }))
    .sort((a, b) => ordem[a.situation] - ordem[b.situation]);
  return {
    items,
    hidden: lista.length - items.length,
    showsNames: visibility !== REGISTRANTS_VISIBILITY.COUNT,
  };
}
