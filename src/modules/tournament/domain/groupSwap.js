/**
 * TROCAR duas pessoas de grupo numa fase já sorteada (docs/26 §18).
 *
 * A vai para o grupo de B e B para o de A, cada um no LUGAR do outro. Os jogos
 * dos dois grupos são refeitos trocando um pelo outro: o jogo "A × X" do grupo
 * de A vira "B × X", no MESMO horário e na MESMA quadra. Por que dá certo: num
 * grupo todos se enfrentam, então trocar um nome por outro devolve exatamente
 * os jogos da nova composição — e como A e B passam a jogar só no novo grupo,
 * a agenda não ganha conflito.
 *
 * O que acontece com os placares:
 *  - jogo em que A ou B estavam é REFEITO: volta a "agendado", sem placar
 *    (o resultado foi de outra pessoa — não vale para quem entra);
 *  - jogo dos dois grupos SEM A nem B fica como está, com o placar;
 *  - os demais grupos não são tocados.
 *
 * Puro: sem React nem Firebase. O serviço (`swapGroupEntrants`) lê, pergunta
 * aqui e grava.
 */

import { MATCH_STATUS } from './constants.js';
import { t } from '@/core/i18n';

/** Os participantes de um grupo gravado, no formato de entrant. */
export function groupEntrantsOf(group) {
  if (Array.isArray(group?.entrants) && group.entrants.length > 0) {
    return group.entrants.map((e) => ({ ...e, members: e.members || [e.id] }));
  }
  return (group?.participants || []).map((id) => ({ id, members: [id] }));
}

/** O jogo já tem resultado (ou começou)? É o que se perde ao refazê-lo. */
export function matchHasResult(m) {
  return [MATCH_STATUS.FINISHED, MATCH_STATUS.WALKOVER, MATCH_STATUS.IN_PROGRESS].includes(m?.status)
    || (Array.isArray(m?.games) && m.games.length > 0)
    || (Array.isArray(m?.etapas) && m.etapas.length > 0);
}

/**
 * O que o jogo refeito mantém. Tudo o mais (placar, W.O., vencedor,
 * escalação, substituto, lucky loser…) sai: o jogo nasce de novo.
 */
const KEEP_FIELDS = [
  'id', 'tournament_id', 'modality_id', 'stage_index', 'stage_type', 'group', 'bracket',
  'round', 'position', 'scheduled_at', 'court', 'court_index', 'slot', 'exception',
  'created_at', 'sport',
];

function serializeIds(ids) {
  if (!ids || ids.length === 0) return null;
  return ids.length === 1 ? ids[0] : ids.join('+');
}

/**
 * O jogo refeito com os novos lados (sem os campos de servidor `updated_at`,
 * que o serviço acrescenta).
 */
export function rebuiltSwapMatch(old, sideAIds, sideBIds) {
  const novo = {};
  KEEP_FIELDS.forEach((k) => { if (old[k] !== undefined) novo[k] = old[k]; });
  Object.assign(novo, {
    side_a_ids: sideAIds,
    side_b_ids: sideBIds,
    side_a: serializeIds(sideAIds),
    side_b: serializeIds(sideBIds),
    games: [],
    walkover: null,
    status: MATCH_STATUS.SCHEDULED,
    result_recorded_at: null,
  });
  if (old.team_confrontation) {
    Object.assign(novo, {
      team_confrontation: true, etapas: [], etapa_wins_a: 0, etapa_wins_b: 0, points_a: 0, points_b: 0,
    });
  }
  return novo;
}

/**
 * Planeja a troca.
 *
 * @param {Array<{ name: string, entrants?: object[], participants?: string[] }>} groups grupos da fase
 * @param {object[]} matches jogos DESTA fase
 * @param {string} aId id do entrant A
 * @param {string} bId id do entrant B
 * @returns {{ ok: false, error: string } | {
 *   ok: true, from: string, to: string, a: object, b: object,
 *   groups: Array<{ name: string, entrants: object[], participants: string[] }>,
 *   changed: string[], matches: Array<{ old: object, side_a_ids: string[], side_b_ids: string[] }>,
 *   reset: number, kept: number,
 * }}
 *   `groups` traz só os DOIS grupos alterados; `reset` é quantos jogos com
 *   placar voltam a zero; `kept` quantos jogos dos dois grupos seguem intactos.
 */
export function planGroupSwap(groups, matches, aId, bId) {
  if (!aId || !bId || aId === bId) return { ok: false, error: t('Escolha duas pessoas diferentes para trocar.') };
  const lista = (groups || []).map((g) => ({ name: g.name, entrants: groupEntrantsOf(g) }));
  const gA = lista.find((g) => g.entrants.some((e) => e.id === aId));
  const gB = lista.find((g) => g.entrants.some((e) => e.id === bId));
  if (!gA || !gB) return { ok: false, error: t('Participante não encontrado nos grupos desta fase.') };
  if (gA.name === gB.name) return { ok: false, error: t('As duas pessoas já estão no mesmo grupo.') };

  const a = gA.entrants.find((e) => e.id === aId);
  const b = gB.entrants.find((e) => e.id === bId);
  if (a.members.length !== b.members.length) {
    return { ok: false, error: t('Só dá para trocar participantes do mesmo tipo (dupla por dupla, atleta por atleta).') };
  }

  // Cada id de A vira o correspondente de B, e vice-versa (o entrant e os membros).
  const mapa = new Map([[a.id, b.id], [b.id, a.id]]);
  a.members.forEach((m, i) => {
    if (m !== a.id) mapa.set(m, b.members[i]);
    if (b.members[i] !== b.id) mapa.set(b.members[i], m);
  });
  const troca = (id) => (mapa.has(id) ? mapa.get(id) : id);

  const novos = [gA, gB].map((g) => {
    const entrants = g.entrants.map((e) => (e.id === aId ? b : e.id === bId ? a : e));
    return { name: g.name, entrants, participants: entrants.flatMap((e) => e.members) };
  });

  const nomes = new Set([gA.name, gB.name]);
  const dosGrupos = (matches || []).filter((m) => nomes.has(m.group));
  const refeitos = [];
  let kept = 0;
  dosGrupos.forEach((m) => {
    const ladoA = m.side_a_ids || [];
    const ladoB = m.side_b_ids || [];
    if (![...ladoA, ...ladoB].some((id) => mapa.has(id))) { kept += 1; return; }
    refeitos.push({ old: m, side_a_ids: ladoA.map(troca), side_b_ids: ladoB.map(troca) });
  });

  return {
    ok: true,
    from: gA.name,
    to: gB.name,
    a,
    b,
    groups: novos,
    changed: refeitos.map((r) => r.old.id),
    matches: refeitos,
    reset: refeitos.filter((r) => matchHasResult(r.old)).length,
    kept,
  };
}
