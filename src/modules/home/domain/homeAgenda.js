/**
 * A AGENDA da tela inicial — todos os compromissos da pessoa numa linha do
 * tempo só (lógica pura).
 *
 * Antes, para saber "o que eu tenho essa semana", a pessoa abria cinco telas:
 * o torneio (próximo jogo), o dia de jogo, Minhas reservas, Minhas aulas e o
 * clube. Cada uma sabia a sua parte, e nenhuma respondia a pergunta. Aqui as
 * fontes viram o MESMO formato de item e se juntam por data.
 *
 * Três regras que valem para toda fonte:
 *
 *  1. **Só o que ainda vai acontecer** (ou está acontecendo). Compromisso
 *     vencido na tela inicial é o defeito que esta tela existe para não ter.
 *  2. **Cancelado, recusado e arquivado não entram.** Um "pedido recusado"
 *     não é compromisso.
 *  3. **O que depende de ALGUÉM AGIR vem marcado** (`acao`): o pedido de aula
 *     esperando a resposta do professor, o convite do clube sem resposta.
 *
 * Sem I/O: cada construtor recebe o que a tela já carregou. A tela junta as
 * listas com `mergeAgenda` — e é ela que diz quando uma fonte FALHOU, porque
 * agenda vazia só pode ser afirmada com todas as fontes carregadas.
 */
import { t, tk, tn } from '@/core/i18n';
import { formatDateShortBR } from '../../arenas/domain/calendar.js';
import { bookingSlots, sortSlots } from '../../arenas/domain/booking.js';
import { BOOKING_STATUS } from '../../arenas/domain/constants.js';
import { CLASS_STATUS } from '../../arenas/domain/classes.js';
import { OPEN_SLOT_STATUS } from '../../arenas/domain/openMatch.js';
import { lessonFormatLabel } from '../../coaches/domain/lesson.js';
import { INVITE_STATUS } from '../../clubs/domain/constants.js';
import { diaLocal, diasAte, hojeLocal, instanteLocal } from './freshness.js';

/** Tipos de compromisso. */
export const AGENDA_KIND = Object.freeze({
  JOGO_TORNEIO: 'jogo_torneio',
  DIA_DE_JOGO: 'dia_de_jogo',
  RESERVA: 'reserva',
  AULA: 'aula',                     // eu sou o aluno
  AULA_PROFESSOR: 'aula_professor', // eu dou a aula
  AULA_ARENA: 'aula_arena',         // aula de arena em que estou matriculado
  JOGO_ABERTO: 'jogo_aberto',
  EVENTO_CLUBE: 'evento_clube',
  CARREIRA: 'carreira',             // torneio de fora planejado (Carreira)
});

/** Rótulo curto do tipo, para o selo do item. */
export const AGENDA_KIND_LABEL = Object.freeze({
  [AGENDA_KIND.JOGO_TORNEIO]: tk('Torneio'),
  [AGENDA_KIND.DIA_DE_JOGO]: tk('Dia de jogo'),
  [AGENDA_KIND.RESERVA]: tk('Reserva'),
  [AGENDA_KIND.AULA]: tk('Aula'),
  [AGENDA_KIND.AULA_PROFESSOR]: tk('Você dá aula'),
  [AGENDA_KIND.AULA_ARENA]: tk('Aula'),
  [AGENDA_KIND.JOGO_ABERTO]: tk('Jogo aberto'),
  [AGENDA_KIND.EVENTO_CLUBE]: tk('Clube'),
  [AGENDA_KIND.CARREIRA]: tk('Planejado'),
});

/** Quanto tempo um compromisso sem hora de fim "dura", para sair da tela. */
const DURACAO_PADRAO_MS = 2 * 60 * 60 * 1000;
/** Um dia de jogo sem fim informado pode durar a tarde toda. */
const DURACAO_DIA_DE_JOGO_MS = 6 * 60 * 60 * 1000;

const ATIVOS = new Set([BOOKING_STATUS.REQUESTED, BOOKING_STATUS.NEGOTIATING, BOOKING_STATUS.CONFIRMED]);

function str(v) {
  return String(v ?? '').trim();
}

function horaOuNull(h) {
  const v = str(h);
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : null;
}

/**
 * Monta um item e decide se ele ainda vale.
 * @returns {object|null} o item, ou `null` quando já passou
 */
function item({ key, kind, dia, hora = null, fim = null, duracaoMs = DURACAO_PADRAO_MS, agora, ...resto }) {
  const d = diaLocal(dia);
  if (!d || !key) return null;
  const h = horaOuNull(hora);
  const hoje = hojeLocal(new Date(agora));
  if (d < hoje) return null;
  const inicioMs = h ? instanteLocal(d, h) : instanteLocal(d, '00:00');
  if (h && d === hoje) {
    const f = horaOuNull(fim);
    const fimMs = f ? instanteLocal(d, f) : inicioMs + duracaoMs;
    if (fimMs < agora) return null;
  }
  return { key, kind, dia: d, hora: h, inicioMs, acao: false, ...resto };
}

/* ------------------------------------------------------------------ */
/*  Construtores, um por fonte                                        */
/* ------------------------------------------------------------------ */

/**
 * Jogos de torneio (de `getMyUpcomingMatches`: `{ matchId, tournamentId,
 * tournamentName, scheduledAt(ms), court, opponent }`).
 */
export function agendaFromTournamentMatches(matches = [], { agora = Date.now() } = {}) {
  return (matches || []).map((m) => {
    const ms = Number(m?.scheduledAt);
    if (!Number.isFinite(ms) || ms + DURACAO_PADRAO_MS < agora) return null;
    const d = new Date(ms);
    const hora = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    return item({
      key: `torneio:${m.matchId}`,
      kind: AGENDA_KIND.JOGO_TORNEIO,
      dia: ms,
      hora,
      agora,
      title: m.opponent ? t('vs {nome}', { nome: m.opponent }) : t('Jogo de torneio'),
      subtitle: [m.tournamentName, m.court].filter(Boolean).join(' · '),
      link: m.tournamentId ? `/torneios/${m.tournamentId}` : '/torneios',
      // Lido por `mergeAgenda`: o plano da Carreira deste torneio não se repete.
      tournamentId: m.tournamentId || null,
    });
  }).filter(Boolean);
}

/** A hora de começo e de fim de um dia de jogo de ARENA (pelas quadras reservadas). */
function horarioDaArena(gd) {
  const slots = Array.isArray(gd?.arena_slots) ? gd.arena_slots : [];
  const inicios = slots.map((s) => horaOuNull(s?.start_time)).filter(Boolean).sort();
  const fins = slots.map((s) => horaOuNull(s?.end_time)).filter(Boolean).sort();
  return { inicio: inicios[0] || null, fim: fins[fins.length - 1] || null };
}

/**
 * O selo de um compromisso que nasceu num CLUBE: para quem é membro, é do
 * clube ("Clube"); para quem não é (o convidado de fora), é um dia de jogo
 * como outro qualquer — "Clube" diria que ele faz parte de algo de que não
 * faz. Sem a lista de clubes em mãos (`meusClubes` ausente), `semLista`.
 */
function tipoDoClube(clubId, meusClubes, semLista) {
  if (!clubId || !meusClubes) return semLista;
  return meusClubes.has(clubId) ? AGENDA_KIND.EVENTO_CLUBE : AGENDA_KIND.DIA_DE_JOGO;
}

/**
 * Dias de jogo em que estou (`useMyGameDays`). Arquivado não entra.
 * @param {object[]} gameDays
 * @param {{ agora?: number, meusClubes?: Set<string> }} [opts] `meusClubes` —
 *   ids dos clubes de que a pessoa é membro: o dia de um deles vira "Clube".
 */
export function agendaFromGameDays(gameDays = [], { agora = Date.now(), meusClubes = null } = {}) {
  return (gameDays || []).map((gd) => {
    if (!gd?.id || gd.status === 'archived' || gd.archived === true) return null;
    const arena = horarioDaArena(gd);
    const origem = gd.club_id
      ? [gd.club_name, gd.location].filter(Boolean).join(' · ')
      : gd.arena_name || gd.club_name || gd.location || '';
    return item({
      key: `dia:${gd.id}`,
      kind: tipoDoClube(gd.club_id, meusClubes, AGENDA_KIND.DIA_DE_JOGO),
      dia: gd.date,
      hora: arena.inicio || gd.time,
      fim: arena.fim,
      duracaoMs: DURACAO_DIA_DE_JOGO_MS,
      agora,
      title: str(gd.title) || t('Dia de jogo'),
      subtitle: origem,
      link: `/dia-de-jogo/${gd.id}`,
      gameDayId: gd.id,
      clubEventId: gd.club_id ? gd.club_event_id || null : null,
    });
  }).filter(Boolean);
}

/** O próximo horário de uma reserva/aula que ainda não terminou. */
function proximoHorario(slots, agora) {
  const hoje = hojeLocal(new Date(agora));
  return sortSlots(slots || []).find((s) => {
    const d = diaLocal(s?.date);
    if (!d || d < hoje) return false;
    if (d > hoje) return true;
    const f = horaOuNull(s.end) || horaOuNull(s.start);
    return !f || instanteLocal(d, f) >= agora;
  }) || null;
}

/** Reservas de quadra (`useMyBookings`): só pedidas, em conversa ou confirmadas. */
export function agendaFromBookings(bookings = [], { agora = Date.now() } = {}) {
  return (bookings || []).map((b) => {
    if (!b?.id || !ATIVOS.has(b.status)) return null;
    const s = proximoHorario(bookingSlots(b), agora);
    if (!s) return null;
    const aguardando = b.status !== BOOKING_STATUS.CONFIRMED;
    return item({
      key: `reserva:${b.id}`,
      kind: AGENDA_KIND.RESERVA,
      dia: s.date,
      hora: s.start,
      fim: s.end,
      agora,
      title: str(b.arena_name) || t('Reserva de quadra'),
      subtitle: [b.court_name, s.start && s.end ? `${s.start}–${s.end}` : null].filter(Boolean).join(' · '),
      status: aguardando ? t('Aguardando a arena') : t('Confirmada'),
      link: '/minhas-reservas',
    });
  }).filter(Boolean);
}

/**
 * Aulas com professor (`coach_lessons`). `papel` diz de que lado a pessoa
 * está: o ALUNO espera a resposta; o PROFESSOR é quem precisa responder.
 */
export function agendaFromLessons(lessons = [], { papel = 'aluno', agora = Date.now() } = {}) {
  const professor = papel === 'professor';
  return (lessons || []).map((l) => {
    if (!l?.id || !ATIVOS.has(l.status)) return null;
    const s = proximoHorario(bookingSlots(l), agora);
    if (!s) return null;
    const pedido = l.status === BOOKING_STATUS.REQUESTED;
    return item({
      key: `aula:${l.id}`,
      kind: professor ? AGENDA_KIND.AULA_PROFESSOR : AGENDA_KIND.AULA,
      dia: s.date,
      hora: s.start,
      fim: s.end,
      agora,
      title: professor
        ? t('Aula com {nome}', { nome: str(l.student_name) || t('aluno') })
        : t('Aula {formato}', { formato: lessonFormatLabel(l.format).toLowerCase() }),
      subtitle: [l.location, s.start && s.end ? `${s.start}–${s.end}` : null].filter(Boolean).join(' · '),
      status: pedido ? (professor ? t('Pedido esperando você') : t('Aguardando o professor')) : t('Confirmada'),
      acao: professor && pedido,
      link: professor ? '/aulas' : '/minhas-aulas',
    });
  }).filter(Boolean);
}

/**
 * Aulas de arena em que estou matriculado (linhas de `enrollmentRows`:
 * `{ key, booking, aula, arenaName, cancelled }`).
 */
export function agendaFromArenaEnrollments(rows = [], { agora = Date.now() } = {}) {
  return (rows || []).map((r) => {
    const aula = r?.aula;
    if (!aula || r.cancelled || aula.status === CLASS_STATUS.CANCELLED) return null;
    if (aula.status === CLASS_STATUS.COMPLETED) return null;
    if (r.booking?.status === 'cancelled') return null;
    return item({
      key: `aula-arena:${r.key}`,
      kind: AGENDA_KIND.AULA_ARENA,
      dia: aula.date,
      hora: aula.start,
      fim: aula.end,
      agora,
      title: str(aula.title) || t('Aula na arena'),
      subtitle: [r.arenaName, aula.coach_name].filter(Boolean).join(' · '),
      link: '/minhas-aulas',
    });
  }).filter(Boolean);
}

/**
 * Jogos abertos em que entrei (`useMyOpenSlots`). O jogo aberto que já é um
 * dia de jogo (Onda CA) aparece UMA vez só — pelo dia de jogo — e por isso
 * recebe a lista de dias de jogo já na agenda.
 */
export function agendaFromOpenSlots(slots = [], { agora = Date.now(), gameDayIds = new Set() } = {}) {
  return (slots || []).map((s) => {
    if (!s?.id) return null;
    if (s.status === OPEN_SLOT_STATUS.CANCELLED || s.status === OPEN_SLOT_STATUS.COMPLETED) return null;
    if (s.game_day_id && gameDayIds.has(s.game_day_id)) return null;
    return item({
      key: `aberto:${s.id}`,
      kind: AGENDA_KIND.JOGO_ABERTO,
      dia: s.date,
      hora: s.start,
      fim: s.end,
      agora,
      title: t('Jogo aberto · {arena}', { arena: str(s.arena_name) || t('arena') }),
      subtitle: [s.court, s.start && s.end ? `${s.start}–${s.end}` : null].filter(Boolean).join(' · '),
      link: s.game_day_id ? `/dia-de-jogo/${s.game_day_id}` : `/arenas/${s.arena_id}`,
    });
  }).filter(Boolean);
}

/**
 * Eventos dos meus clubes (`listAvailableEvents`: `starts_at` como
 * 'AAAA-MM-DDTHH:mm' e `my_invite_status`). Entra quem vai e o convite ainda
 * sem resposta (que pede uma).
 */
export function agendaFromClubEvents(events = [], { agora = Date.now(), meusClubes = null } = {}) {
  return (events || []).map((e) => {
    const st = e?.my_invite_status;
    if (!e?.id || !(st === INVITE_STATUS.GOING || st === INVITE_STATUS.MAYBE || st === INVITE_STATUS.INVITED || st === INVITE_STATUS.WAITLIST)) return null;
    const [dia, horaBruta] = str(e.starts_at).split('T');
    return item({
      key: `evento:${e.id}`,
      kind: tipoDoClube(e.club_id, meusClubes, AGENDA_KIND.EVENTO_CLUBE),
      dia,
      hora: str(horaBruta).slice(0, 5),
      duracaoMs: DURACAO_DIA_DE_JOGO_MS,
      agora,
      title: str(e.title) || t('Evento do clube'),
      subtitle: [e.club_name, e.location].filter(Boolean).join(' · '),
      status: st === INVITE_STATUS.INVITED ? t('Convite sem resposta')
        : st === INVITE_STATUS.MAYBE ? t('Talvez')
          : st === INVITE_STATUS.WAITLIST ? t('Lista de espera') : t('Você vai'),
      acao: st === INVITE_STATUS.INVITED,
      link: e.club_id ? `/clubes/${e.club_id}/eventos/${e.id}` : '/clubes',
      eventId: e.id,
    });
  }).filter(Boolean);
}

/**
 * Os torneios de FORA planejados (Carreira, `career_events`): o dia
 * inteiro, sem hora. Inscrição fechando em até 3 dias sem "Já me inscrevi"
 * pede ação. O ligado a um torneio do PickleRush não entra (já vem pelos jogos),
 * nem o PLANO de um torneio daqui (`origin_ref: 'tor:<id>'`) que já está na
 * agenda: quem tira é `mergeAgenda`, que vê os jogos do torneio ao lado
 * (`originRef` × `tournamentId`). `torneios` (ids) é o atalho para quem já
 * sabe quais são — quem não passa, nada muda aqui.
 */
export function agendaFromCareerEvents(events = [], { agora = Date.now(), torneios = [] } = {}) {
  const hoje = hojeLocal(new Date(agora));
  // Texto inline de propósito: o domínio da carreira não entra no pacote do início.
  const jaNaAgenda = new Set([...(torneios || [])].map((id) => `tor:${id}`));
  return (events || []).map((e) => {
    if (!e?.id || e.status !== 'planned' || e.platform_tournament_id || jaNaAgenda.has(e.origin_ref)) return null;
    const prazo = diaLocal(e.registration_deadline);
    const dias = prazo ? diasAte(prazo, hoje) : null;
    const fechando = !e.registered && dias !== null && dias >= 0 && dias <= 3;
    return item({
      key: `carreira:${e.id}`,
      kind: AGENDA_KIND.CARREIRA,
      dia: e.start_date,
      agora,
      title: str(e.name) || t('Torneio'),
      subtitle: [e.city, e.state].filter(Boolean).join(' - '),
      status: fechando ? (dias === 0 ? t('Inscrição fecha hoje') : tn(dias, 'Inscrição fecha em {n} dia', 'Inscrição fecha em {n} dias')) : (e.registered ? t('Inscrito') : null),
      acao: fechando,
      link: `/carreira?aba=proximos&evento=${encodeURIComponent(e.id)}`,
      originRef: str(e.origin_ref) || null,
    });
  }).filter(Boolean);
}

/**
 * O dia de jogo do clube e o evento do clube são o MESMO compromisso: a data
 * do evento nasce como um `game_days` (`club_event_id`). 🐞 A agenda listava
 * os dois — "Clube" pelo evento e "Dia de jogo" pelo dia —, e a pessoa via o
 * mesmo sábado duas vezes. Aqui eles viram UM item, o do dia de jogo (que já
 * leva o selo certo: "Clube" para o membro, "Dia de jogo" para o convidado),
 * com a resposta dada ao evento ("Você vai", "Talvez"). Convite ainda sem
 * resposta leva ao evento, que é onde se responde.
 *
 * A data decide: num evento que se repete, cada data é um dia de jogo, e o
 * evento só cobre a do `starts_at` dele.
 * @param {object[]} dias    itens de `agendaFromGameDays`
 * @param {object[]} eventos itens de `agendaFromClubEvents`
 * @returns {object[]} os dias (com a resposta) e os eventos sem dia de jogo
 */
export function juntarEventosAosDias(dias = [], eventos = []) {
  const chave = (id, dia) => `${id}|${dia}`;
  const doEvento = new Map((eventos || []).filter((e) => e?.eventId).map((e) => [chave(e.eventId, e.dia), e]));
  const usados = new Set();
  const juntos = (dias || []).map((d) => {
    const e = d?.clubEventId ? doEvento.get(chave(d.clubEventId, d.dia)) : null;
    if (!e) return d;
    usados.add(e.key);
    return e.acao ? { ...d, status: e.status, acao: true, link: e.link } : { ...d, status: e.status };
  });
  return [...juntos, ...(eventos || []).filter((e) => e && !usados.has(e.key))];
}

/* ------------------------------------------------------------------ */
/*  Junção e leitura                                                  */
/* ------------------------------------------------------------------ */

/**
 * Junta as listas numa agenda só: sem repetição, pela data, e o que pede ação
 * na frente dentro do mesmo dia.
 *
 * O plano da Carreira de um torneio daqui (`originRef: 'tor:<id>'`) sai quando
 * os jogos desse torneio (`tournamentId`) já estão na agenda: é o mesmo
 * compromisso, e vale o oficial. É aqui, e não em quem chama, para valer em
 * toda junção sem depender de alguém lembrar de passar os ids.
 * @param {Array<Array<object>>} listas
 * @param {{ limite?: number }} [opts]
 */
export function mergeAgenda(listas = [], { limite = Infinity } = {}) {
  const porChave = new Map();
  (listas || []).flat().filter(Boolean).forEach((i) => {
    if (!porChave.has(i.key)) porChave.set(i.key, i);
  });
  const todos = [...porChave.values()];
  const comJogos = new Set(todos.filter((i) => i.tournamentId).map((i) => `tor:${i.tournamentId}`));
  return todos
    .filter((i) => !(i.originRef && comJogos.has(i.originRef)))
    .sort((a, b) => (a.dia < b.dia ? -1 : a.dia > b.dia ? 1 : 0)
      || Number(b.acao) - Number(a.acao)
      || a.inicioMs - b.inicioMs
      || String(a.title).localeCompare(String(b.title)))
    .slice(0, limite);
}

/** "Hoje", "Amanhã" ou "Sáb, 27/09". */
export function agendaDayLabel(dia, hoje) {
  const n = diasAte(dia, hoje);
  if (n === 0) return t('Hoje');
  if (n === 1) return t('Amanhã');
  return formatDateShortBR(dia, { hoje });
}

/** A agenda agrupada por dia, na ordem, para a tela. */
export function groupAgendaByDay(itens = [], hoje) {
  const grupos = [];
  (itens || []).forEach((i) => {
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.dia === i.dia) ultimo.itens.push(i);
    else grupos.push({ dia: i.dia, label: agendaDayLabel(i.dia, hoje), itens: [i] });
  });
  return grupos;
}

/** Quantos compromissos caem HOJE (para a frase de abertura). */
export function countToday(itens = [], hoje) {
  return (itens || []).filter((i) => i.dia === hoje).length;
}
