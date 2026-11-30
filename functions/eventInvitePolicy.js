/**
 * CONVITE POR LINK DO EVENTO — a régua (lado do SERVIDOR). Cópia de
 * `src/modules/events/domain/invite.js`, com paridade em
 * `eventInvite.parity.test.js`: mudar num lado só reprova.
 */
/** Por quanto tempo o link vale (dias). O primeiro é o padrão da tela. */
const INVITE_LINK_DAYS = Object.freeze([30, 7, 90]);
/** O que a pessoa responde ao evento pelo link. */
const INVITE_LINK_ANSWERS = Object.freeze(['going', 'maybe', 'not_going']);
/** O token: 24 bytes em base64url (32 caracteres). */
const INVITE_TOKEN_PATTERN = '^[A-Za-z0-9_-]{32}$';

const tokenOk = (token) => typeof token === 'string' && new RegExp(INVITE_TOKEN_PATTERN).test(token);
const diasOk = (dias) => INVITE_LINK_DAYS.includes(Number(dias));

module.exports = { INVITE_LINK_DAYS, INVITE_LINK_ANSWERS, INVITE_TOKEN_PATTERN, tokenOk, diasOk };
