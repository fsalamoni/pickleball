/**
 * Resumo operacional do torneio — os números do Painel (docs/65).
 *
 * Agrega inscrições e jogos em contadores acionáveis para o organizador
 * ("como está meu torneio?"), inclusive alertas de pendências, cada um com a
 * `secao` da aba que o resolve. Puro — sem Firebase, totalmente testável.
 */

import { MATCH_STATUS, REGISTRATION_STATUS, TOURNAMENT_STATUS } from './constants.js';
import { t, tn } from '@/core/i18n';

const DONE_MATCH_STATUSES = new Set([MATCH_STATUS.FINISHED, MATCH_STATUS.WALKOVER]);

function countRegistrations(registrations) {
  const counters = {
    total: 0,
    confirmed: 0,
    checkedIn: 0,
    pendingPayment: 0,
    waitlist: 0,
    cancelled: 0,
    paymentDeclared: 0,
  };
  registrations.forEach((registration) => {
    if (registration.is_placeholder) return;
    counters.total += 1;
    switch (registration.status) {
      case REGISTRATION_STATUS.CONFIRMED:
        counters.confirmed += 1;
        break;
      case REGISTRATION_STATUS.CHECKED_IN:
        counters.confirmed += 1;
        counters.checkedIn += 1;
        break;
      case REGISTRATION_STATUS.PENDING_PAYMENT:
        counters.pendingPayment += 1;
        if (registration.payment_declared_at) counters.paymentDeclared += 1;
        break;
      case REGISTRATION_STATUS.WAITLIST:
        counters.waitlist += 1;
        break;
      case REGISTRATION_STATUS.CANCELLED:
        counters.cancelled += 1;
        break;
      default:
        break;
    }
  });
  return counters;
}

function countMatches(matches) {
  const counters = { total: 0, done: 0, inProgress: 0, pending: 0, unscheduled: 0, withSchedule: 0 };
  matches.forEach((match) => {
    if (match.status === MATCH_STATUS.CANCELLED) return;
    counters.total += 1;
    // Horário OU quadra marcados = agendado (a mesma conta da aba Sorteio).
    const agendado = Boolean(match.scheduled_at || match.court);
    if (agendado) counters.withSchedule += 1;
    if (DONE_MATCH_STATUSES.has(match.status)) counters.done += 1;
    else if (match.status === MATCH_STATUS.IN_PROGRESS) counters.inProgress += 1;
    else {
      counters.pending += 1;
      // Só o que ainda vai ser jogado: jogo encerrado sem horário não pede nada.
      if (!agendado) counters.unscheduled += 1;
    }
  });
  counters.completionPct = counters.total > 0
    ? Math.round((counters.done / counters.total) * 100)
    : 0;
  return counters;
}

/**
 * Consolida a visão operacional do torneio.
 *
 * @param {{
 *   tournament?: { status?: string },
 *   modalities?: Array<{ id: string, name?: string }>,
 *   registrations?: Array<object>,
 *   matches?: Array<object>,
 * }} input
 * @returns {{
 *   registrations: object,
 *   matches: object,
 *   perModality: Array<{ id: string, name: string, registrations: object, matches: object }>,
 *   alerts: Array<{ id: string, severity: 'amber'|'red'|'blue', text: string, secao: string, foco?: string }>,
 * }}
 */
export function computeTournamentOps({ tournament = {}, modalities = [], registrations = [], matches = [] } = {}) {
  const perModality = modalities.map((modality) => ({
    id: modality.id,
    name: modality.name || t('Modalidade'),
    registrations: countRegistrations(registrations.filter((r) => r.modality_id === modality.id)),
    matches: countMatches(matches.filter((m) => m.modality_id === modality.id)),
  }));

  const totals = {
    registrations: countRegistrations(registrations),
    matches: countMatches(matches),
  };

  const alerts = [];
  if (totals.registrations.pendingPayment > 0) {
    const declared = totals.registrations.paymentDeclared;
    alerts.push({
      id: 'pending_payment',
      severity: 'amber',
      secao: 'inscricoes',
      // `foco`: a aba abre já filtrada no que pede ação (docs/65 §1).
      foco: 'pagamento',
      text: tn(totals.registrations.pendingPayment, '{n} inscrição aguardando confirmação de pagamento', '{n} inscrições aguardando confirmação de pagamento')
        + (declared > 0 ? tn(declared, ' — {n} já declarou ter pago', ' — {n} já declararam ter pago') : ''),
    });
  }
  if (totals.registrations.waitlist > 0) {
    alerts.push({ id: 'waitlist', severity: 'blue', secao: 'inscricoes', foco: 'espera', text: tn(totals.registrations.waitlist, '{n} inscrição na lista de espera', '{n} inscrições na lista de espera') });
  }
  // Torneio que não usa horário (comum no amador) não tem pendência nenhuma:
  // o alerta vale quando parte dos jogos tem horário ou quadra e parte não.
  if (totals.matches.unscheduled > 0 && totals.matches.withSchedule > 0) {
    alerts.push({ id: 'unscheduled', severity: 'amber', secao: 'sorteio', text: tn(totals.matches.unscheduled, '{n} jogo sem data e horário', '{n} jogos sem data e horário') });
  }
  // Começou sem sorteio é urgente; com as inscrições encerradas, é a hora de sortear.
  const started = tournament.status === TOURNAMENT_STATUS.IN_PROGRESS;
  const closed = tournament.status === TOURNAMENT_STATUS.REGISTRATIONS_CLOSED;
  perModality.forEach((entry) => {
    if (entry.matches.total === 0 && entry.registrations.confirmed > 0 && (started || closed)) {
      alerts.push({
        id: `undrawn_${entry.id}`,
        severity: started ? 'red' : 'amber',
        secao: 'sorteio',
        text: t('Modalidade "{name}" ainda sem sorteio', { name: entry.name }),
      });
    }
  });

  return { ...totals, perModality, alerts };
}
