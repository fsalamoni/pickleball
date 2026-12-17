/**
 * O período do torneio para mostrar, a partir de `starts_at`/`ends_at`, sem
 * repetir mês e ano ("17 – 18 de jan. de 2027"; meses diferentes: "28 de fev.
 * – 2 de mar. de 2027"), pelo `formatRange` do navegador no idioma ativo. O
 * texto 'AAAA-MM-DD' é o DIA local (`instanteDoDiaEmMs`): `new Date('2027-03-10')`
 * seria meia-noite de Greenwich, a véspera no Brasil. Sem data nenhuma, `null`.
 */
import { localeAtivo } from '@/core/i18n';
import { instanteDoDiaEmMs } from '@/core/domain/instant';

const OPCOES = { day: 'numeric', month: 'short', year: 'numeric' };

function dia(v) {
  if (!v) return null;
  const ms = instanteDoDiaEmMs(v);
  return Number.isFinite(ms) && ms > 0 ? new Date(ms) : null;
}

export function tournamentPeriodLabel(tournament) {
  const ini = dia(tournament?.starts_at);
  const fim = dia(tournament?.ends_at);
  const fmt = new Intl.DateTimeFormat(localeAtivo(), OPCOES);
  if (ini && fim && fim > ini) return fmt.formatRange(ini, fim);
  const um = ini || fim;
  return um ? fmt.format(um) : null;
}
