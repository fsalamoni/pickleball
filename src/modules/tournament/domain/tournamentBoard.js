/**
 * Domínio puro do "telão" (modo TV) do torneio — flag tournament_tv_mode.
 *
 * Recebe os jogos já normalizados (com status, horário e rótulos dos lados) e os
 * separa em três faixas para exibição no telão: em andamento, próximos e
 * resultados recentes. Sem I/O — a coleta dos dados é feita na camada de página.
 */

import { MATCH_STATUS } from './constants.js';

export function toTime(value) {
  if (!value) return NaN;
  const d = typeof value === 'object' && value.toDate ? value.toDate() : new Date(value);
  return Number.isNaN(d.getTime()) ? NaN : d.getTime();
}

const FINISHED = [MATCH_STATUS.FINISHED, MATCH_STATUS.WALKOVER];

/**
 * Separa os jogos para o telão.
 * @param {Array} matches jogos com { status, scheduled_at, result_recorded_at, updated_at, ... }
 * Com `windowMinutes` (> 0) e `now`, "próximos" são só os jogos marcados até
 * `now + janela` (docs/14 §6.2) — os atrasados entram, porque ainda vão
 * acontecer. O que ficou para depois vira `later` (quantos) e `laterFrom`
 * (o horário do primeiro), para a tela DIZER que há mais, em vez de sumir com
 * eles. Torneio sem horário nenhum segue como antes: não há o que recortar.
 *
 * @param {{ upcomingLimit?: number, recentLimit?: number, now?: number, windowMinutes?: number }} [opts]
 * @returns {{ inProgress: Array, upcoming: Array, recent: Array, later: number, laterFrom: number|null }}
 */
export function categorizeBoardMatches(matches = [], opts = {}) {
  const upcomingLimit = Number.isFinite(opts.upcomingLimit) ? opts.upcomingLimit : 8;
  const recentLimit = Number.isFinite(opts.recentLimit) ? opts.recentLimit : 8;
  const list = Array.isArray(matches) ? matches : [];

  // O agendamento grava `court` como NOME ("Quadra 2") e o número em `court_index`.
  const courtNo = (m) => Number(m.court_index) || Number(m.court) || 999;
  const inProgress = list
    .filter((m) => m.status === MATCH_STATUS.IN_PROGRESS)
    .sort((a, b) => courtNo(a) - courtNo(b));

  let pendentes = list
    .filter((m) => m.status === MATCH_STATUS.SCHEDULED)
    .sort((a, b) => {
      const ta = toTime(a.scheduled_at);
      const tb = toTime(b.scheduled_at);
      if (Number.isNaN(ta) && Number.isNaN(tb)) return 0;
      if (Number.isNaN(ta)) return 1;
      if (Number.isNaN(tb)) return -1;
      return ta - tb;
    });

  let later = 0;
  let laterFrom = null;
  const janela = Number(opts.windowMinutes);
  const now = Number(opts.now);
  if (janela > 0 && Number.isFinite(now) && pendentes.some((m) => !Number.isNaN(toTime(m.scheduled_at)))) {
    const limite = now + janela * 60000;
    // Sem horário, num torneio que tem horários, é "a definir": fica para depois.
    const depois = pendentes.filter((m) => { const tm = toTime(m.scheduled_at); return Number.isNaN(tm) || tm > limite; });
    pendentes = pendentes.filter((m) => !depois.includes(m));
    later = depois.length;
    const primeiro = toTime(depois[0]?.scheduled_at);
    laterFrom = Number.isNaN(primeiro) ? null : primeiro;
  }
  const upcoming = pendentes.slice(0, upcomingLimit);

  const recent = list
    .filter((m) => FINISHED.includes(m.status))
    .sort((a, b) => {
      const ta = toTime(a.result_recorded_at) || toTime(a.updated_at) || 0;
      const tb = toTime(b.result_recorded_at) || toTime(b.updated_at) || 0;
      return (Number.isNaN(tb) ? 0 : tb) - (Number.isNaN(ta) ? 0 : ta);
    })
    .slice(0, recentLimit);

  return { inProgress, upcoming, recent, later, laterFrom };
}
