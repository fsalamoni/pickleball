/**
 * JOGOS DO EVENTO DE CLUBE (docs/59 §12, flag `event_games`) — regra pura.
 *
 * Um evento pode ter vários jogos: dias de jogo (o módulo de dia de jogo, uma
 * data cada) e as modalidades de UM torneio do evento (o torneio da
 * plataforma, com `club_event_id`, criado só pelo servidor). Quem joga sai
 * dos participantes do evento.
 */

import { companionPlays, selfPlays } from './seats';
import { sportLevelsOf } from '@/core/domain/sports';

/** O que "Novo jogo" cria. Os valores são de tela (não vão ao banco). */
export const EVENT_GAME_KIND = Object.freeze({
  GAME_DAY: 'dia_de_jogo',
  MODALITY: 'modalidade',
  DATE: 'data',
});

/** Ordem da lista: quem confirmou primeiro, depois talvez, depois só convidado. */
const PESO = { going: 0, maybe: 1, waitlist: 2, invited: 3 };

/**
 * Os participantes do evento que podem ser inscritos numa modalidade: os
 * convidados (menos quem disse que não vai) e quem respondeu "vou"/"talvez"
 * numa data. Um por conta, com o melhor status e os dados do diretório
 * (nível, categoria, cidade, foto) quando a pessoa está nele. `plays` diz se
 * a pessoa joga: falso só quando ela confirmou numa categoria que não joga
 * (docs/59 §5.3) — a sugestão de modalidades a deixa desmarcada.
 *
 * @param {{ invites?: object[], rsvps?: object[], athletes?: object[] }} fontes
 * @returns {Array<{ uid: string, name: string, status: string, plays: boolean, leveling_level: string, competition_gender: string, photo_url: string, city: string, state: string }>}
 */
export function eventPlayerPool({ invites = [], rsvps = [], athletes = [], dues = [] } = {}) {
  const diretorio = new Map((athletes || []).map((a) => [a.user_id || a.uid || a.id, a]));
  const pessoas = new Map();
  const juntar = (uid, nome, foto, status, plays = true) => {
    if (!uid || !(status in PESO)) return;
    const atual = pessoas.get(uid);
    if (atual && PESO[atual.status] <= PESO[status]) return;
    const a = diretorio.get(uid) || {};
    const name = String(a.display_name || a.platform_name || a.full_name || nome || 'Atleta').trim();
    // `platform_name` é o nome que o seletor da inscrição mostra e grava.
    pessoas.set(uid, {
      uid,
      name,
      platform_name: name,
      status,
      plays,
      leveling_level: a.leveling_level || a.level || '',
      // O nível de OUTRO esporte sai daqui (`declaredLevelIn`); só existem em
      // quem escolheu esportes no perfil.
      ...(a.sports ? { sports: a.sports, sport_levels: sportLevelsOf(a) } : {}),
      competition_gender: a.competition_gender || '',
      photo_url: a.photo_url || foto || '',
      city: a.city || '',
      state: a.state || '',
    });
  };
  (invites || []).forEach((i) => juntar(i.user_id, i.user_name, i.user_photo, i.status || 'invited', selfPlays(i)));
  (rsvps || []).forEach((r) => juntar(r.user_id, r.user_name, null, r.status));
  // O acompanhante que é uma conta e JOGA vai com o status de quem o levou —
  // menos quando ele mesmo disse que não vai (a resposta dele vale).
  const naoVai = new Set((invites || []).filter((i) => i.status === 'not_going').map((i) => i.user_id));
  (invites || []).filter((i) => i.status in PESO && i.status !== 'invited').forEach((i) => (Array.isArray(i.party) ? i.party : [])
    .filter((c) => c?.uid && companionPlays(c) && !naoVai.has(c.uid))
    .forEach((c) => juntar(c.uid, c.name, null, i.status)));
  // Quem está na participação paga de alguém e JOGA (docs/59 §6.1) também vem:
  // quem pagou já decidiu ir — menos quando a própria pessoa disse que não vai.
  pagas(dues).forEach(({ x, linha }) => {
    if (x.uid && linha.plays !== false && !naoVai.has(x.uid)) juntar(x.uid, x.name, null, 'going');
  });
  return [...pessoas.values()].sort((a, b) => PESO[a.status] - PESO[b.status] || a.name.localeCompare(b.name, 'pt-BR'));
}

/**
 * Os acompanhantes SEM conta de quem respondeu "vou"/"talvez"/fila (docs/59
 * §5.1): entram na sugestão de modalidades como gente que vem, mas não podem
 * ser inscritos (não têm conta). O id é estável (`party_{quem levou}_{id}`)
 * para a escolha de incluir/categoria/turno ficar guardada.
 *
 * @param {object[]} invites
 * @returns {Array<{ id: string, name: string, kind: string, plays: boolean, status: string, host_uid: string, host_name: string }>}
 */
export function eventGuestCompanions(invites = []) {
  return (invites || [])
    .filter((i) => i?.user_id && i.status in PESO && i.status !== 'invited')
    .flatMap((i) => (Array.isArray(i.party) ? i.party : [])
      .filter((c) => c && !c.uid)
      .map((c, n) => ({
        id: `party_${i.user_id}_${c.id || `c${n + 1}`}`,
        name: String(c.name || '').trim(),
        kind: c.kind,
        plays: companionPlays(c),
        status: i.status,
        host_uid: i.user_id,
        host_name: i.user_name || '',
      })))
    .sort((a, b) => PESO[a.status] - PESO[b.status] || a.host_name.localeCompare(b.host_name, 'pt-BR'));
}

/** As pessoas das participações que valem (não canceladas), com a linha da categoria delas. */
function pagas(dues) {
  return (dues || []).filter((d) => d && d.status !== 'cancelled').flatMap((d) => {
    const linhas = new Map((d.lines || []).map((l) => [l.cat, l]));
    return (d.people || []).filter(Boolean).map((x) => ({ x, linha: linhas.get(x.cat) || {}, due: d }));
  });
}

const chaveDoNome = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

/**
 * Quem aparece SÓ numa participação paga, sem conta (docs/59 §6.1): entra na
 * sugestão de modalidades como os acompanhantes sem conta. Quem já está entre
 * os acompanhantes (mesmo nome) não entra de novo.
 *
 * @param {object[]} dues as participações como a organização as recebe
 * @param {object[]} ja os acompanhantes sem conta que já estão na conta
 */
export function eventDueGuests(dues = [], ja = []) {
  const vistos = new Set((ja || []).map((g) => chaveDoNome(g.name)).filter(Boolean));
  const out = [];
  pagas(dues).forEach(({ x, linha, due }) => {
    const k = chaveDoNome(x.name);
    if (x.uid || !k || vistos.has(k)) return;
    vistos.add(k);
    out.push({
      id: `due_${due.id}_${x.id}`, name: String(x.name).trim(), kind: linha.kind === 'child' ? 'child' : 'adult',
      plays: linha.plays !== false, status: 'going', host_uid: '', host_name: due.payer_name || '',
    });
  });
  return out;
}

/**
 * O torneio do evento numa lista de torneios: o mais antigo com o
 * `club_event_id` E o `club_id` do evento — a mesma conta do servidor
 * (`functions/eventGames.js`). Conferir o clube impede que um torneio
 * qualquer apareça como o do evento.
 */
export function pickEventTournament(tournaments, event) {
  if (!event) return null;
  const doEvento = (tournaments || [])
    .filter((t) => t && t.club_event_id === event.id && t.club_id === event.club_id && t.archived !== true)
    .sort((a, b) => Number(a.created_at_ms || 0) - Number(b.created_at_ms || 0));
  return doEvento[0] || null;
}

/**
 * Onde se gere e onde se vê o torneio de um evento (`null` se ele não é de
 * evento). Evento de PESSOA (`event_id`, só o servidor grava — docs/65 §3):
 * o torneio é o evento (docs/65 §10), então ele se gere no próprio console
 * (`manage: null`) e a página do evento fica como atalho. Evento de CLUBE
 * (`club_event_id` com `origin: 'club_event'`, docs/59 §12): na aba Jogos.
 */
export function eventTournamentLinks(tournament) {
  if (tournament?.event_id) {
    const base = `/eventos/${tournament.event_id}`;
    return { manage: null, page: base, telao: null, title: tournament.event_title || '' };
  }
  if (tournament?.origin !== 'club_event' || !tournament?.club_event_id || !tournament?.club_id) return null;
  const base = `/clubes/${tournament.club_id}/eventos/${tournament.club_event_id}`;
  return { manage: `${base}/gerir?aba=jogos`, page: base, telao: `${base}/telao` };
}

/**
 * As telas do TELÃO do evento: o torneio (quando há) e cada data que é um
 * dia de jogo, em ordem de data. A tela que abre primeiro é o dia de jogo de
 * HOJE (o que está acontecendo); sem ele, o torneio; sem os dois, a primeira.
 *
 * @param {{ tournament?: object|null, dates?: object[], now?: number }} fontes
 * @returns {{ screens: Array<{ key: string, kind: 'tournament'|'game_day', id: string, at: number|null }>, initial: number }}
 */
export function eventTelaoScreens({ tournament = null, dates = [], now = Date.now() } = {}) {
  const screens = [];
  if (tournament?.id) screens.push({ key: `t:${tournament.id}`, kind: 'tournament', id: tournament.id, at: null });
  (dates || [])
    .filter((d) => typeof d?.game_day_id === 'string' && d.game_day_id)
    .map((d) => ({ d, at: Date.parse(d.date_time) }))
    .sort((a, b) => (Number.isNaN(a.at) ? Infinity : a.at) - (Number.isNaN(b.at) ? Infinity : b.at))
    .forEach(({ d, at }) => screens.push({
      key: `g:${d.game_day_id}`, kind: 'game_day', id: d.game_day_id, at: Number.isNaN(at) ? null : at, name: d.note || null,
    }));
  const dia = (ms) => new Date(ms).toDateString();
  const hoje = screens.findIndex((x) => x.kind === 'game_day' && x.at != null && dia(x.at) === dia(now));
  return { screens, initial: hoje >= 0 ? hoje : 0 };
}

/**
 * A sequência do telão do evento quando ele RODA AS TELAS sozinho (docs/59
 * §12.1): as telas do torneio (`buildTournamentTelaoSlides`, já sem as
 * vazias) e, depois, o telão de cada dia de jogo de HOJE — o que está
 * acontecendo. Dia de jogo de outra data fica nos botões, fora da rotação.
 *
 * A PROGRAMAÇÃO do dia (docs/14 §6.4) junta as modalidades do torneio
 * (`agendaRows`, de `tournamentAgendaRows`) e os dias de jogo de hoje, e só
 * aparece com duas partes ou mais.
 *
 * @param {{ tournamentSlides?: object[], agendaRows?: object[], screens?: object[], now?: number }} fontes
 *   `screens`: as telas de `eventTelaoScreens`.
 * @returns {object[]} telas `{ key, kind, … }`; dia de jogo é `kind: 'dia_de_jogo'`
 */
export function eventTelaoPlaylist({ tournamentSlides = [], agendaRows = [], screens = [], now = Date.now() } = {}) {
  const dia = (ms) => new Date(ms).toDateString();
  const deHoje = (screens || []).filter((s) => s.kind === 'game_day' && s.at != null && dia(s.at) === dia(now));
  const hoje = deHoje.map((s) => ({ key: s.key, kind: 'dia_de_jogo', id: s.id, at: s.at }));
  const linhas = [
    ...(agendaRows || []),
    ...deHoje.map((s) => ({
      key: s.key, name: s.name || null, gameDay: true, startsAt: s.at, courts: [],
      // O telão do evento não lê os jogos do dia: começado não é "em andamento".
      status: s.at > now ? 'a_comecar' : 'comecou',
    })),
  ].sort((a, b) => (a.startsAt ?? Infinity) - (b.startsAt ?? Infinity));
  const agenda = linhas.length >= 2 ? [{ key: 'agenda', kind: 'agenda', rows: linhas }] : [];
  return [...(tournamentSlides || []).filter((s) => s.kind !== 'agenda'), ...hoje, ...agenda];
}
