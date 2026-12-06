/**
 * Ranking do dia (classificação interna de UM dia de jogo). Sem I/O.
 *
 * Agrega os resultados dos jogos do dia por PARTICIPANTE, calculando jogos,
 * vitórias, derrotas, pontos pró/contra e saldo. É independente do ranking
 * geral da plataforma (`club_event_games`): serve para mostrar, ali mesmo no
 * dia de jogo, como cada atleta se saiu.
 *
 * Chaveado pelo `id` do participante (o mesmo id guardado em `side_a`/`side_b`
 * de cada jogo). Só contam jogos DECIDIDOS (ambos os placares preenchidos).
 *
 * Ordenação (do 1º ao último):
 *  1. maior número de VITÓRIAS;
 *  2. menor número de DERROTAS;
 *  3. melhor SALDO de pontos (pró − contra);
 *  4. menor número de pontos SOFRIDOS (contra);
 *  5. nome — só a ordem da lista: empatados em 1–4 DIVIDEM a posição.
 *
 * Quem ainda não jogou fica no fim, sem posição (`position: null`). Cada linha
 * traz `position`: a tabela do organizador, o telão e o ranking da casa
 * mostram esse número, e nunca o índice da linha.
 */

import {
  GAME_KIND, GAME_KIND_LABELS, gameKindsIn, splitGamesByKind,
} from '@/modules/games/domain/gameKind.js';
import { gamePoints } from '@/modules/games/domain/gameSets.js';
import { t } from '@/core/i18n';

function makeRow(id, name) {
  return {
    id,
    name: name || 'Jogador',
    games: 0,
    wins: 0,
    losses: 0,
    pointsFor: 0,
    pointsAgainst: 0,
  };
}

/**
 * @param {Array<{id:string,name?:string}>} participants  participantes do dia
 * @param {Array} games  jogos do dia (com side_a/side_b/score_a/score_b)
 * @returns {Array<{id,name,games,wins,losses,pointsFor,pointsAgainst,diff,position:number|null}>}
 */
export function computeGameDayLeaderboard(participants, games) {
  const rows = new Map();

  const ensure = (id, name) => {
    if (!id) return null;
    if (!rows.has(id)) rows.set(id, makeRow(id, name));
    const row = rows.get(id);
    // Preenche/melhora o nome se estava genérico.
    if (name && (!row.name || row.name === 'Jogador')) row.name = name;
    return row;
  };

  // Todos os participantes aparecem, mesmo sem jogos.
  (participants || []).forEach((p) => ensure(p?.id, p?.name));

  (games || []).forEach((g) => {
    if (!g) return;
    const a = Number(g.score_a);
    const b = Number(g.score_b);
    const decided = g.score_a != null && g.score_b != null
      && Number.isFinite(a) && Number.isFinite(b);
    if (!decided) return;

    // O vencedor sai do placar (sets vencidos, num jogo por sets); o saldo,
    // dos PONTOS — num jogo por sets, o total dos sets.
    const aWin = a > b;
    const bWin = b > a;
    const pts = gamePoints(g);

    (g.side_a || []).forEach((p) => {
      const row = ensure(p?.id, p?.name);
      if (!row) return;
      row.games += 1;
      row.pointsFor += pts.a;
      row.pointsAgainst += pts.b;
      if (aWin) row.wins += 1;
      else if (bWin) row.losses += 1;
    });
    (g.side_b || []).forEach((p) => {
      const row = ensure(p?.id, p?.name);
      if (!row) return;
      row.games += 1;
      row.pointsFor += pts.b;
      row.pointsAgainst += pts.a;
      if (bWin) row.wins += 1;
      else if (aWin) row.losses += 1;
    });
  });

  const ordenadas = Array.from(rows.values())
    .map((r) => ({ ...r, diff: r.pointsFor - r.pointsAgainst }))
    .sort((x, y) => {
      // Quem ainda não jogou vai para o fim. 🐞 Antes "0 V · 0 D" ficava ACIMA
      // de quem jogou e perdeu (menos derrotas), e a tabela do organizador
      // dava a esse atleta uma posição diferente da do telão e do ranking da
      // casa, que já tiravam quem não jogou.
      if ((x.games > 0) !== (y.games > 0)) return x.games > 0 ? -1 : 1;
      return compararCampanha(x, y)
        || String(x.name || '').localeCompare(String(y.name || ''), 'pt-BR');
    });

  // A POSIÇÃO é da própria função — toda tela mostra `position`, nunca o
  // índice da linha. Mesma campanha ⇒ mesma posição (o nome só ordena a
  // lista, não separa empatados); quem não jogou fica sem posição.
  let anterior = null;
  return ordenadas.map((r, i) => {
    let position = null;
    if (r.games > 0) {
      position = anterior && compararCampanha(anterior.row, r) === 0 ? anterior.position : i + 1;
      anterior = { row: r, position };
    }
    return { ...r, position };
  });
}

/** Os critérios do ranking do dia (0 = mesma campanha). */
function compararCampanha(x, y) {
  if (y.wins !== x.wins) return y.wins - x.wins;
  if (x.losses !== y.losses) return x.losses - y.losses;
  if (y.diff !== x.diff) return y.diff - x.diff;
  return x.pointsAgainst - y.pointsAgainst;
}

/**
 * O RANKING DO DIA SEPARADO POR TIPO DE JOGO (Onda CF).
 *
 * Um dia com jogos simples e em duplas tem DOIS rankings do dia,
 * independentes: vitória no simples não se soma a vitória nas duplas — são
 * disputas diferentes, e a própria plataforma as leva a ratings diferentes
 * (o servidor decide pelo número de atletas de cada lado).
 *
 * - Um tipo só (ou nenhum jogo): UMA tabela, exatamente a de sempre — com
 *   TODOS os participantes, inclusive quem ainda não jogou. Nenhum dia de jogo
 *   existente muda.
 * - Os dois tipos: uma tabela por tipo, cada uma com quem jogou AQUELE tipo.
 *   Quem ainda não jogou nada aparece na de duplas (o padrão da plataforma),
 *   para "todo mundo aparece" continuar valendo em exatamente um lugar.
 *
 * @param {Array<{id:string,name?:string}>} participants
 * @param {Array} games
 * @returns {Array<{ kind: 'doubles'|'singles', label: string, rows: Array }>}
 */
export function computeGameDayLeaderboards(participants, games) {
  const lista = (participants || []).filter(Boolean);
  const kinds = gameKindsIn(games);
  if (kinds.length <= 1) {
    const kind = kinds[0] || GAME_KIND.DOUBLES;
    return [{ kind, label: t(GAME_KIND_LABELS[kind]), rows: computeGameDayLeaderboard(lista, games) }];
  }

  const porTipo = splitGamesByKind(games);
  const idsDe = (jogos) => {
    const set = new Set();
    jogos.forEach((g) => [...(g.side_a || []), ...(g.side_b || [])].forEach((p) => {
      const id = p && typeof p === 'object' ? p.id : p;
      if (id) set.add(id);
    }));
    return set;
  };
  const emAlgumJogo = idsDe((games || []).filter(Boolean));

  return kinds.map((kind) => {
    const jogaram = idsDe(porTipo[kind]);
    const doTipo = lista.filter((p) => jogaram.has(p.id)
      || (kind === GAME_KIND.DOUBLES && !emAlgumJogo.has(p.id)));
    return { kind, label: t(GAME_KIND_LABELS[kind]), rows: computeGameDayLeaderboard(doTipo, porTipo[kind]) };
  });
}
