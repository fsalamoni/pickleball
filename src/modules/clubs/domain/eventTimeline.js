/**
 * Em aberto × encerrado: a situação de cada evento do clube (lógica pura).
 *
 * 🐞 A aba Eventos do clube listava tudo junto, do mais antigo para o mais
 * novo, sem dizer o que já tinha acontecido — o churrasco de junho aparecia
 * antes do dia de jogo de amanhã, com o mesmo botão "Ingressar no evento".
 *
 * Um evento tem a data do cadastro (`starts_at`, a primeira) e as datas da
 * subcoleção `club_events/{id}/dates` (`date_time`). Ele só está ENCERRADO
 * quando NENHUMA delas é de hoje em diante. A conta é por DIA local: o evento
 * das 10h de hoje continua "Hoje" à noite — ninguém lança o placar no minuto
 * em que o jogo começa.
 *
 * Duas exceções, para não afirmar o que não se sabe (docs/27):
 *  - `dates === undefined` (as datas não foram lidas ou a leitura falhou) e a
 *    data do cadastro já passou ⇒ `desconhecido`, que fica entre os EM ABERTO;
 *  - evento RECORRENTE sem data futura marcada segue em aberto por
 *    `RECURRING_GRACE_DAYS` depois da última data (o organizador costuma
 *    marcar a semana seguinte depois desta). Passado isso, encerrou.
 */

/** Dias que um evento recorrente sem próxima data segue "em aberto". */
export const RECURRING_GRACE_DAYS = 60;

/** @typedef {'hoje'|'proximo'|'recorrente'|'sem_data'|'desconhecido'|'encerrado'} EventState */

const DAY_MS = 24 * 60 * 60 * 1000;

/** "2026-06-18T19:00" / "2026-06-18" / Timestamp → ms no fuso LOCAL. */
function instant(value) {
  if (value == null || value === '') return NaN;
  if (typeof value === 'string') {
    // Data sem hora: `Date.parse` a leria como meia-noite UTC (21h do dia
    // anterior no Brasil). Vale o dia local, ao meio-dia.
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
    if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12).getTime();
    return new Date(value).getTime();
  }
  if (typeof value === 'number') return value;
  if (value instanceof Date) return value.getTime();
  if (typeof value.toMillis === 'function') return value.toMillis();
  if (Number.isFinite(value.seconds)) return value.seconds * 1000;
  return NaN;
}

function startOfDay(ms) {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/**
 * Ler as datas da subcoleção só faz diferença quando a data do cadastro já
 * passou (ou não existe): com ela no futuro o evento já está em aberto.
 */
export function needsEventDates(event, now = Date.now()) {
  const ms = instant(event?.starts_at);
  return !Number.isFinite(ms) || ms < startOfDay(now);
}

/**
 * @param {object} event `club_events/{id}`
 * @param {Array<{date_time?: string}>|undefined} dates as datas da subcoleção;
 *   `undefined` = não se sabe (não lidas ou falharam)
 * @param {number} [now]
 * @returns {{ state: EventState, next: number|null, last: number|null }}
 */
export function clubEventState(event, dates, now = Date.now()) {
  const today = startOfDay(now);
  const all = [event?.starts_at, ...(Array.isArray(dates) ? dates.map((d) => d?.date_time) : [])]
    .map(instant)
    .filter(Number.isFinite);
  const future = all.filter((ms) => ms >= today);
  const last = all.length ? Math.max(...all) : null;

  if (future.length) {
    const next = Math.min(...future);
    return { state: startOfDay(next) === today ? 'hoje' : 'proximo', next, last };
  }
  if (!all.length) {
    // Sem data nenhuma: ainda não foi marcado. Só é "sem data" com as datas
    // lidas; sem elas, pode haver datas que não vimos.
    return { state: dates === undefined ? 'desconhecido' : 'sem_data', next: null, last: null };
  }
  if (dates === undefined) return { state: 'desconhecido', next: null, last };
  if (event?.recurring && today - startOfDay(last) <= RECURRING_GRACE_DAYS * DAY_MS) {
    return { state: 'recorrente', next: null, last };
  }
  return { state: 'encerrado', next: null, last };
}

const OPEN_ORDER = { hoje: 0, proximo: 0, recorrente: 1, sem_data: 2, desconhecido: 3 };

/**
 * Separa os eventos do clube em EM ABERTO (o mais próximo primeiro) e
 * ENCERRADOS (o mais recente primeiro).
 *
 * @param {object[]} events
 * @param {(eventId: string) => (object[]|undefined)} datesOf as datas lidas de
 *   cada evento, ou `undefined` quando não se sabe
 * @param {number} [now]
 */
export function splitClubEvents(events, datesOf, now = Date.now()) {
  const open = [];
  const closed = [];
  for (const event of events || []) {
    const info = clubEventState(event, needsEventDates(event, now) ? datesOf(event.id) : [], now);
    (info.state === 'encerrado' ? closed : open).push({ event, ...info });
  }
  open.sort((a, b) => (OPEN_ORDER[a.state] - OPEN_ORDER[b.state])
    || ((a.next ?? Infinity) - (b.next ?? Infinity))
    || ((b.last ?? 0) - (a.last ?? 0)));
  closed.sort((a, b) => b.last - a.last);
  return { open, closed };
}
