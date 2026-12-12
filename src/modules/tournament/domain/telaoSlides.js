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
 *   (`isKnockoutStage`).
 * - **Classificação que não carregou é dita** (`error`), nunca some calada.
 * - A chave (`key`) de cada tela é estável entre as atualizações: é por ela
 *   que o telão sabe em que tela está.
 */
import { categorizeBoardMatches } from './tournamentBoard.js';
import { isKnockoutStage } from './bracketLayout.js';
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

/**
 * @param {{ modalities?: Array<{ modality: object, matches: Array, phases?: Array|null, standingsFailed?: boolean }> }} board
 * @returns {Array<object>} telas na ordem de exibição
 */
export function buildTournamentTelaoSlides(board = {}) {
  const modalidades = board?.modalities || [];
  const todos = modalidades.flatMap((m) => m.matches || []);
  const { inProgress, upcoming, recent } = categorizeBoardMatches(todos, {
    upcomingLimit: TELAO_PAGE.proximos * 2,
    recentLimit: TELAO_PAGE.resultados,
  });

  const telas = [
    ...paginas('andamento', inProgress, TELAO_PAGE.andamento),
    ...paginas('proximos', upcoming, TELAO_PAGE.proximos),
    ...paginas('resultados', recent, TELAO_PAGE.resultados),
  ];

  modalidades.forEach(({ modality, matches = [], phases, standingsFailed }) => {
    if (!modality?.id) return;
    const base = { modalityId: modality.id, modalityName: modality.name || '' };
    const config = normalizePhases(modality.stages);
    const porFase = new Map();
    matches.forEach((m) => {
      const k = Number(m.stage_index ?? 0);
      if (!porFase.has(k)) porFase.set(k, []);
      porFase.get(k).push(m);
    });
    const chaves = new Set(
      [...porFase.entries()]
        .filter(([k, lista]) => isKnockoutStage(config[k] || { type: lista[0]?.stage_type }, lista))
        .map(([k]) => k),
    );
    const variasFases = [...porFase.keys()].some((k) => k > 0);
    const tabelas = new Map((phases || []).map((p) => [Number(p.stageIndex), p]));

    if (standingsFailed && matches.some((m) => !chaves.has(Number(m.stage_index ?? 0)))) {
      telas.push({ key: `classificacao:${modality.id}:erro`, kind: 'classificacao', ...base, error: true });
    }

    [...porFase.keys()].sort((a, b) => a - b).forEach((k) => {
      const fase = { stageIndex: k, phaseNumber: variasFases ? k + 1 : null };
      if (chaves.has(k)) {
        telas.push({
          key: `chave:${modality.id}:${k}`,
          kind: 'chave',
          ...base,
          ...fase,
          matches: porFase.get(k),
          thirdPlace: Boolean(config[k]?.third_place),
          double: config[k]?.type === 'double_knockout',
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

  return telas;
}
