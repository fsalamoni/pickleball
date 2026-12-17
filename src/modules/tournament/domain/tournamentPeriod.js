/**
 * O período do torneio para mostrar ("10 de mar. de 2027 a 11 de mar. de
 * 2027"), a partir de `starts_at`/`ends_at`. O texto 'AAAA-MM-DD' é o DIA
 * local (`instanteDoDiaEmMs`): `new Date('2027-03-10')` seria meia-noite de
 * Greenwich, a véspera no Brasil. Sem data nenhuma, `null`.
 */
import { t, fmtData } from '@/core/i18n';
import { instanteDoDiaEmMs } from '@/core/domain/instant';

function dia(v) {
  if (!v) return null;
  const ms = instanteDoDiaEmMs(v);
  return Number.isFinite(ms) && ms > 0 ? fmtData(new Date(ms), { day: '2-digit', month: 'short', year: 'numeric' }) : null;
}

export function tournamentPeriodLabel(tournament) {
  const ini = dia(tournament?.starts_at);
  const fim = dia(tournament?.ends_at);
  if (ini && fim && ini !== fim) return t('{inicio} a {fim}', { inicio: ini, fim });
  return ini || fim || null;
}
