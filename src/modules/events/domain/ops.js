/**
 * Operação do evento de clube (docs/59 §9): os limites e os grupos de aviso.
 * Cópia de `functions/eventOps.js` (paridade em `functions/eventOps.test.js`).
 */
import { tk } from '@/core/i18n';

export const EVENT_OPS_LIMITS = Object.freeze({ TASKS_MAX: 60, TASK_TEXT_MAX: 120, WHO_MAX: 40, NOTICE_MAX: 500, NOTICE_GAP_MS: 10 * 60 * 1000, NOTICES_KEPT: 20 });

/** Para quem vai o aviso. Gravado no histórico: nunca renomeie. */
export const EVENT_NOTICE_SEGMENTS = Object.freeze(['all', 'going', 'invited', 'maybe', 'waitlist', 'unpaid']);

export const EVENT_NOTICE_SEGMENT_LABELS = Object.freeze({
  all: tk('Todos que responderam ou foram convidados'),
  going: tk('Quem confirmou'),
  invited: tk('Quem ainda não respondeu'),
  maybe: tk('Quem disse talvez'),
  waitlist: tk('Lista de espera'),
  unpaid: tk('Quem ainda não pagou'),
});

/**
 * Os lembretes automáticos que dá para desligar um a um (docs/65 §8.1).
 * Gravados em `event_ops.reminders_off`: nunca renomeie. O "responder" só
 * existe no evento de clube (o de pessoa e o torneio não têm prazo de resposta).
 */
export const EVENT_REMINDER_KINDS = Object.freeze(['amanha', 'responder', 'pagar']);

export const EVENT_REMINDER_LABELS = Object.freeze({
  amanha: tk('Na véspera: "é amanhã"'),
  responder: tk('Perto do prazo: quem não respondeu'),
  pagar: tk('Perto do prazo de pagamento: quem deve'),
});

/** Os tipos de lembrete que fazem sentido no evento. */
export const reminderKindsFor = (kind = 'club_event') => EVENT_REMINDER_KINDS.filter((k) => kind === 'club_event' || k !== 'responder');

/**
 * No torneio (docs/65 §10) quem recebe são os INSCRITOS: não há convite,
 * "talvez" nem "não respondeu". Os ids são os mesmos (gravados no histórico).
 */
export const TOURNAMENT_NOTICE_SEGMENT_LABELS = Object.freeze({
  all: tk('Todos os inscritos'),
  going: tk('Inscritos fora da lista de espera'),
  waitlist: tk('Lista de espera'),
  unpaid: tk('Quem ainda não pagou'),
});

/** Os grupos de aviso que fazem sentido em cada tipo de alvo. */
export function noticeSegmentsFor(kind = 'club_event', financeOn = false) {
  const fora = kind === 'tournament' ? ['invited', 'maybe'] : kind === 'person_event' ? ['maybe', 'waitlist'] : [];
  return EVENT_NOTICE_SEGMENTS.filter((s) => (s !== 'unpaid' || financeOn) && !fora.includes(s));
}

/**
 * A presença do dia: quem confirmou, quem chegou e quantos lugares isso soma
 * (a pessoa e quem vai com ela).
 */
export function checkinSummary(invites = [], checkins = {}) {
  const going = invites.filter((i) => i.status === 'going' && i.user_id);
  const seats = (i) => 1 + (Array.isArray(i.party) ? i.party.length : 0);
  const chegaram = going.filter((i) => checkins[i.user_id]);
  return {
    people: going.length,
    seats: going.reduce((s, i) => s + seats(i), 0),
    arrived: chegaram.length,
    arrivedSeats: chegaram.reduce((s, i) => s + seats(i), 0),
  };
}
