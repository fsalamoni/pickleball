/**
 * A CREDENCIAL do torneio (docs/26 §27): o cartão que a página do torneio
 * mostra primeiro — o momento das inscrições, quanto falta, quanto sobra de
 * vaga e qual é o próximo passo. A conta mora aqui; a tela só desenha.
 *
 * Os momentos saem de `registrationWindow` (a MESMA conta da regra do banco)
 * e do status do torneio; nada novo é gravado.
 */
import { REG_WINDOW, effectiveTournamentStatus, instante, registrationWindow } from './registrationWindow.js';
import { TOURNAMENT_STATUS } from './constants.js';
import { instanteDoDiaEmMs } from '@/core/domain/instant';

export const PASS_MOMENT = Object.freeze({
  DRAFT: 'draft',
  SOON: 'soon', // publicado, inscrições ainda não abriram
  OPEN: 'open',
  CLOSED: 'closed', // inscrições encerradas, torneio ainda não começou
  LIVE: 'live',
  FINISHED: 'finished',
  CANCELLED: 'cancelled',
});

/** O momento do torneio para quem chega na página. */
export function passMoment(tournament, agora = Date.now()) {
  const janela = registrationWindow(tournament, agora);
  if (janela === REG_WINDOW.DRAFT) return PASS_MOMENT.DRAFT;
  if (janela === REG_WINDOW.SOON) return PASS_MOMENT.SOON;
  if (janela === REG_WINDOW.OPEN) return PASS_MOMENT.OPEN;
  if (janela === REG_WINDOW.CLOSED) return PASS_MOMENT.CLOSED;
  const status = effectiveTournamentStatus(tournament, agora);
  if (status === TOURNAMENT_STATUS.IN_PROGRESS) return PASS_MOMENT.LIVE;
  if (status === TOURNAMENT_STATUS.CANCELLED) return PASS_MOMENT.CANCELLED;
  return PASS_MOMENT.FINISHED;
}

/**
 * Quanto falta até `alvo` (ms): dias inteiros, ou horas no último dia, ou
 * minutos na última hora. `null` sem alvo ou com ele já passado — a tela
 * nunca mostra "0 dias" nem um número negativo.
 */
export function countdown(alvo, agora = Date.now()) {
  const v = instante(alvo);
  if (v == null || v <= agora) return null;
  const diff = v - agora;
  const minutos = Math.ceil(diff / 60000);
  if (minutos < 60) return { value: minutos, unit: 'minutes' };
  const horas = Math.floor(diff / 3600000);
  if (horas < 24) return { value: horas, unit: 'hours' };
  return { value: Math.floor(diff / 86400000), unit: 'days' };
}

/** Dias de CALENDÁRIO até o dia de início (0 = hoje). `null` sem data ou já passado. */
export function daysUntilStart(tournament, agora = Date.now()) {
  const ms = instanteDoDiaEmMs(tournament?.starts_at);
  if (!Number.isFinite(ms)) return null;
  const dia = (x) => { const d = new Date(x); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
  const dias = Math.round((dia(ms) - dia(agora)) / 86400000);
  return dias >= 0 ? dias : null;
}

/** O contador do cartão para o momento: abre em / encerra em / começa em. */
export function passCountdown(tournament, moment, agora = Date.now()) {
  if (moment === PASS_MOMENT.SOON) {
    const c = countdown(tournament?.registration_opens_ms, agora);
    return c && { kind: 'opens', at: tournament.registration_opens_ms, ...c };
  }
  if (moment === PASS_MOMENT.OPEN) {
    const c = countdown(tournament?.registration_closes_ms, agora);
    return c && { kind: 'closes', at: tournament.registration_closes_ms, ...c };
  }
  if (moment === PASS_MOMENT.CLOSED) {
    const dias = daysUntilStart(tournament, agora);
    return dias == null ? null : { kind: 'starts', value: dias, unit: 'days' };
  }
  return null;
}

/**
 * As vagas somadas das modalidades, a partir dos números de `finderStatsFrom`.
 * `null` quando os números não vieram (consulta falhou): a credencial não
 * afirma "com vaga" nem "lotado" sem saber (docs/27). Com alguma modalidade
 * sem limite, não há total de vagas — só quantas inscrições já há.
 */
export function passSeats(modalities = [], stats = {}) {
  if (!modalities.length) return null;
  const linhas = modalities.map((m) => stats?.[m.id]).filter(Boolean);
  if (linhas.length !== modalities.length) return null;
  const occupied = linhas.reduce((s, x) => s + (Number(x.occupied) || 0), 0);
  const fullCount = linhas.filter((x) => x.full).length;
  if (linhas.some((x) => x.unlimited || !(Number(x.max) > 0))) return { unlimited: true, occupied, fullCount };
  const max = linhas.reduce((s, x) => s + Number(x.max), 0);
  const free = linhas.reduce((s, x) => s + Math.max(Number(x.max) - (Number(x.occupied) || 0), 0), 0);
  return { unlimited: false, occupied, max, free, fullCount, allFull: fullCount === linhas.length };
}

/**
 * O próximo passo da credencial — um só. Inscrito vê a própria
 * participação; com inscrições abertas, escolher a modalidade; com o torneio
 * rolando, os jogos; encerrado, a classificação.
 * @returns {'participation'|'register'|'games'|'standings'|'modalities'|null}
 */
export function passAction(moment, { registered = false, hasModalities = false } = {}) {
  if (registered) return 'participation';
  if (moment === PASS_MOMENT.OPEN && hasModalities) return 'register';
  if (moment === PASS_MOMENT.LIVE) return 'games';
  if (moment === PASS_MOMENT.FINISHED) return 'standings';
  return hasModalities ? 'modalities' : null;
}
