/**
 * CONVITE POR LINK DO EVENTO — a régua do lado da tela (docs/59 §4). Cópia em
 * `functions/eventInvitePolicy.js`, com paridade.
 */
import { tk } from '@/core/i18n';

/** Por quanto tempo o link vale (dias). O primeiro é o padrão da tela. */
export const INVITE_LINK_DAYS = Object.freeze([30, 7, 90]);
/** O que a pessoa responde ao evento pelo link. */
export const INVITE_LINK_ANSWERS = Object.freeze(['going', 'maybe', 'not_going']);
export const INVITE_TOKEN_PATTERN = '^[A-Za-z0-9_-]{32}$';

export const INVITE_ANSWER_LABELS = Object.freeze({
  going: tk('Vou'),
  maybe: tk('Talvez'),
  not_going: tk('Não vou'),
});

/** O endereço que vai no WhatsApp (o token só existe aqui e no servidor). */
export const inviteLinkPath = (token) => `/convite/evento/${token}`;
export const inviteLinkUrl = (token, origin = (typeof window !== 'undefined' ? window.location.origin : '')) => `${origin}${inviteLinkPath(token)}`;

/** O texto do WhatsApp: `wa.me/?text=` sem número — quem manda escolhe o contato. */
export const inviteWhatsappUrl = (text) => `https://wa.me/?text=${encodeURIComponent(text)}`;

/** `'2026-12-05T09:00'` (a data do evento) → `{ date, time }`; `null` sem data válida. */
export function eventDateParts(dateTime) {
  const m = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/.exec(String(dateTime || ''));
  return m ? { date: m[1], time: m[2] || '' } : null;
}

/** Até quando o link vale e quantas pessoas responderam por ele. */
export function inviteLinkState(link, now = Date.now()) {
  if (!link?.token) return { active: false };
  const expires = Number(link.expires_ms) || 0;
  return { active: expires > now, expires, uses: Number(link.uses) || 0, daysLeft: Math.max(0, Math.ceil((expires - now) / 86400000)) };
}
