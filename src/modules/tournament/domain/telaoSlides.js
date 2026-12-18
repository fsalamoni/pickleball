/**
 * As TELAS do telão do torneio quando ele roda sozinho (docs/14 §6): jogos em
 * andamento, próximos, resultados, a classificação de cada fase (grupos) e a
 * chave de cada mata-mata. Puro: recebe o que o telão já leu
 * (`loadTournamentTelao`) e devolve a lista de telas.
 *
 * Regras:
 * - **Tela vazia não entra.** Sem jogo em andamento, a tela "Em andamento" não
 *   aparece; a fase que ainda não teve jogo não tem tabela.
 * - **Cabe na TV.** Muitos jogos ou muitos grupos viram várias páginas, cada
 *   uma uma tela (`page`/`pages`), para a letra continuar grande.
 * - **Mata-mata é chave, nunca tabela** — a mesma separação da página pública
 *   (`modalityBrackets`: a mesma resposta das outras telas).
 * - **Classificação que não carregou é dita** (`error`), nunca some calada.
 * - A chave (`key`) de cada tela é estável entre as atualizações: é por ela
 *   que o telão sabe em que tela está.
 */
import { categorizeBoardMatches, toTime } from './tournamentBoard.js';
import { MATCH_STATUS } from './constants.js';
import { normalizeCourtNumbers } from '@/core/domain/courtNumbers';
import { telaoSponsors } from '@/core/domain/sponsors';
import { modalityBrackets } from './modalityBrackets.js';
import { normalizePhases } from './phases.js';

export const TELAO_PAGE = Object.freeze({
  andamento: 6, // cartões grandes, com placar
  proximos: 10,
  resultados: 10,
  grupos: 4, // grupos por tela
  linhas: 20, // linhas de tabela por tela (somando os grupos); grupo maior continua na seguinte
});

function chunk(lista, n) {
  const out = [];
  for (let i = 0; i < lista.length; i += n) out.push(lista.slice(i, i + n));
  return out;
}

function paginas(kind, matches, porPagina) {
  const partes = chunk(matches, porPagina);
  return partes.map((m, i) => ({ key: `${kind}:${i + 1}`, kind, page: i + 1, pages: partes.length, matches: m }));
}

/** Grupos (já com as linhas) repartidos em telas que cabem na TV. */
function paginarGrupos(groups) {
  // Grupo grande vira pedaços, o 2º em diante marcado como continuação.
  const pedacos = groups.flatMap((g) => chunk(g.rows, TELAO_PAGE.linhas)
    .map((rows, i) => ({ name: g.name || null, rows, cont: i > 0 })));
  const telas = [];
  let atual = [];
  let linhas = 0;
  pedacos.forEach((p) => {
    if (atual.length && (atual.length >= TELAO_PAGE.grupos || linhas + p.rows.length > TELAO_PAGE.linhas)) {
      telas.push(atual);
      atual = [];
      linhas = 0;
    }
    atual.push(p);
    linhas += p.rows.length;
  });
  if (atual.length) telas.push(atual);
  return telas;
}

const COMECOU = new Set([MATCH_STATUS.IN_PROGRESS, MATCH_STATUS.FINISHED, MATCH_STATUS.WALKOVER]);
const ACABOU = new Set([MATCH_STATUS.FINISHED, MATCH_STATUS.WALKOVER, MATCH_STATUS.CANCELLED]);

/**
 * Quando a modalidade começa (ms): o primeiro jogo marcado; sem jogo marcado,
 * a data e a hora de início configuradas. `null` quando ela já começou (algum
 * jogo em andamento ou encerrado) ou não há horário nenhum.
 */
export function modalityStartsAt(modality, matches = []) {
  if ((matches || []).some((m) => COMECOU.has(m.status))) return null;
  const horas = (matches || []).map((m) => toTime(m.scheduled_at)).filter((x) => !Number.isNaN(x));
  if (horas.length) return Math.min(...horas);
  const d = modality?.play_date;
  const h = modality?.play_start_time;
  if (!d || !h) return null;
  const ms = Date.parse(`${d}T${h}:00`); // hora local do aparelho, como o agendamento
  return Number.isNaN(ms) ? null : ms;
}

/**
 * A PROGRAMAÇÃO do torneio (docs/14 §6.4): uma linha por modalidade, com a
 * hora de início, as quadras do local e a situação. As quadras só aparecem
 * quando são conhecidas — as escolhidas (`court_numbers`) ou as dos jogos já
 * marcados —, nunca um "Quadra 1" de padrão.
 * @returns {Array<{ key, name, startsAt, courts: number[], status: 'a_comecar'|'andamento'|'encerrada' }>}
 */
export function tournamentAgendaRows(board = {}) {
  return (board?.modalities || []).filter((m) => m?.modality?.id).map(({ modality, matches = [] }) => {
    const lista = matches || [];
    const status = lista.length && lista.every((m) => ACABOU.has(m.status)) ? 'encerrada'
      : lista.some((m) => COMECOU.has(m.status)) ? 'andamento' : 'a_comecar';
    const dosJogos = [...new Set(lista.map((m) => Number(m.court_index)).filter((n) => n > 0))].sort((a, b) => a - b);
    const horas = lista.map((m) => toTime(m.scheduled_at)).filter((x) => !Number.isNaN(x));
    return {
      key: `m:${modality.id}`,
      name: modality.name || '',
      startsAt: modalityStartsAt(modality, lista) ?? (horas.length ? Math.min(...horas) : null),
      courts: normalizeCourtNumbers(modality.court_numbers) || dosJogos,
      status,
    };
  });
}

/** A tela da programação — só com duas partes ou mais (uma só já está nas outras telas). */
export function agendaSlide(rows = []) {
  if ((rows || []).length < 2) return null;
  const ordem = [...rows].sort((a, b) => (a.startsAt ?? Infinity) - (b.startsAt ?? Infinity));
  return { key: 'agenda', kind: 'agenda', rows: ordem };
}

/**
 * @param {{ modalities?: Array<{ modality: object, matches: Array, phases?: Array|null, standingsFailed?: boolean }> }} board
 * @param {{ now?: number, windowMinutes?: number, agenda?: boolean }} [opts] a janela dos
 *   próximos (docs/14 §6.2); `agenda: false` deixa a programação para quem
 *   chama (o evento junta os dias de jogo nela)
 * @returns {Array<object>} telas na ordem de exibição
 */
export function buildTournamentTelaoSlides(board = {}, { now, windowMinutes, agenda = true } = {}) {
  const modalidades = board?.modalities || [];
  const todos = modalidades.flatMap((m) => m.matches || []);
  const { inProgress, upcoming, recent, later, laterFrom } = categorizeBoardMatches(todos, {
    upcomingLimit: TELAO_PAGE.proximos * 2,
    recentLimit: TELAO_PAGE.resultados,
    now,
    windowMinutes,
  });

  // "Próximos" diz o que ficou para depois; sem nenhum na janela, a tela
  // continua, dizendo a que horas o próximo começa.
  const proximos = upcoming.length
    ? paginas('proximos', upcoming, TELAO_PAGE.proximos)
    : later > 0 ? [{ key: 'proximos:1', kind: 'proximos', page: 1, pages: 1, matches: [] }] : [];
  if (proximos.length && later > 0) {
    Object.assign(proximos[proximos.length - 1], { later, laterFrom, windowMinutes: Number(windowMinutes) || 0 });
  }

  const telas = [
    ...paginas('andamento', inProgress, TELAO_PAGE.andamento),
    ...proximos,
    ...paginas('resultados', recent, TELAO_PAGE.resultados),
  ];

  modalidades.forEach(({ modality, matches = [], phases, standingsFailed }) => {
    if (!modality?.id) return;
    // `startsAt`: a modalidade que ainda não começou é uma parte que pode
    // estar DISTANTE — o telão a mostra de tempos em tempos (docs/14 §6.3).
    const base = {
      modalityId: modality.id, modalityName: modality.name || '', startsAt: modalityStartsAt(modality, matches),
    };
    const config = normalizePhases(modality.stages);
    const porFase = new Map();
    matches.forEach((m) => {
      const k = Number(m.stage_index ?? 0);
      if (!porFase.has(k)) porFase.set(k, []);
      porFase.get(k).push(m);
    });
    // As chaves saem da MESMA resposta das outras telas (`modalityBrackets`):
    // na modalidade montada por etapas, todas as rodadas de mata-mata são UMA
    // chave ligada, que aparece já antes dos jogos (cada vaga diz de onde vem).
    const brackets = modalityBrackets(modality.stages, matches);
    const chavePorFase = new Map();
    brackets.forEach((b) => chavePorFase.set(b.stageIndexes[0], b));
    const chaves = new Set(brackets.flatMap((b) => b.stageIndexes));
    const variasFases = [...porFase.keys()].some((k) => k > 0);
    const tabelas = new Map((phases || []).map((p) => [Number(p.stageIndex), p]));

    if (standingsFailed && matches.some((m) => !chaves.has(Number(m.stage_index ?? 0)))) {
      telas.push({ key: `classificacao:${modality.id}:erro`, kind: 'classificacao', ...base, error: true });
    }

    [...new Set([...porFase.keys(), ...chavePorFase.keys()])].sort((a, b) => a - b).forEach((k) => {
      const fase = { stageIndex: k, phaseNumber: variasFases ? k + 1 : null };
      if (chaves.has(k)) {
        const b = chavePorFase.get(k);
        if (!b) return; // rodada seguinte de uma chave montada: já está na tela dela
        telas.push({
          key: `chave:${modality.id}:${k}`,
          kind: 'chave',
          ...base,
          ...fase,
          matches: b.matches,
          thirdPlace: Boolean(config[k]?.third_place),
          double: config[k]?.type === 'double_knockout',
          ...(b.diagram ? { diagram: b.diagram } : {}),
        });
        return;
      }
      const tabela = tabelas.get(k);
      const grupos = (tabela?.played ? tabela.groups : []).filter((g) => (g.rows || []).length > 0);
      const partes = paginarGrupos(grupos);
      partes.forEach((groups, i) => telas.push({
        key: `classificacao:${modality.id}:${k}:${i + 1}`,
        kind: 'classificacao',
        ...base,
        ...fase,
        typeLabel: tabela?.typeLabel || null,
        exceptionInfo: i === 0 ? tabela?.exceptionInfo || null : null,
        page: i + 1,
        pages: partes.length,
        groups,
      }));
    });
  });

  const prog = agenda ? agendaSlide(tournamentAgendaRows(board)) : null;
  if (prog) telas.push(prog);
  // Os patrocinadores com tela própria (docs/65 §5.5): a imagem do telão ou quem apresenta o evento.
  telaoSponsors(board?.tournament).forEach((s) => telas.push({ key: `patrocinio:${s.id || s.name}`, kind: 'patrocinio', sponsor: s }));
  return telas;
}
