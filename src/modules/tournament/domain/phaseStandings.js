/**
 * As TABELAS de classificação de uma fase de torneio — fonte ÚNICA.
 *
 * 🐞 A tabela que a tela mostrava (`computeModalityRankingStructured`) e a
 * colocação que dava o pódio, os troféus, o ranking da casa e o histórico do
 * atleta eram contas DIFERENTES: a tabela classificava grupo a grupo, com os
 * critérios de equipes quando a modalidade é de equipes; o pódio juntava
 * todos os grupos numa tabela só e usava sempre os critérios individuais. O
 * campeão do pódio podia não ser o 1º da tabela. Agora as duas perguntam aqui.
 *
 * - Grupo único definido na modalidade (`division_mode: 'single'`) e
 *   Americano em etapas ⇒ UMA tabela com todos os jogos da fase.
 * - Grupos gravados (`tournament_groups`) ⇒ uma tabela por grupo, com os
 *   participantes do grupo.
 * - Sem grupos gravados ⇒ uma tabela por `m.group` dos jogos; sem marcação,
 *   uma tabela só.
 *
 * Os participantes saem dos LADOS dos jogos. Nos formatos de rotação
 * (americana, mexicano, americano em etapas) cada inscrição é um participante;
 * nos demais, um lado é um participante — a dupla formada por classificação
 * (`[a, b]`) é UMA linha, e as duas inscrições dividem a mesma colocação.
 *
 * A ordem dos jogos é fixada aqui (rodada, posição, id): num empate absoluto
 * (todos os critérios iguais) quem decide é a ordem de entrada, e ela não
 * pode depender da consulta que trouxe os jogos.
 *
 * PURO. Sem React, sem Firebase.
 */
import { headToHeadFromMatches } from './ranking.js';
import { rankEntrantsInGroup } from './phaseProgression.js';
import { rankAcrossGroups, withoutLastPlaced, normalizeCrossGroupMethod, CROSS_GROUP_METHOD } from './crossGroup.js';
import { resolveStageScoringConfig } from './scoring.js';
import { normalizePhase, normalizePhases } from './phases.js';
import { effectiveTiebreakOrder } from './tournamentTiebreak.js';
import { PHASE_DIVISION_MODE, TOURNAMENT_STAGE_TYPE } from './constants.js';
import { phaseExceptionOptions, phaseSkip } from './phaseExceptions.js';
import { isConsolationMatch } from './luckyLoser.js';

const ROTACAO = new Set([
  TOURNAMENT_STAGE_TYPE.AMERICANO,
  TOURNAMENT_STAGE_TYPE.MEXICANO,
  TOURNAMENT_STAGE_TYPE.AMERICANO_ETAPAS,
]);

/** Os ids (inscrições) de um lado do jogo. */
export function sideIds(m, lado) {
  const ids = m?.[lado === 'a' ? 'side_a_ids' : 'side_b_ids'];
  if (Array.isArray(ids) && ids.length > 0) return ids.map(String).filter(Boolean);
  const bruto = m?.[lado === 'a' ? 'side_a' : 'side_b'];
  if (bruto == null) return [];
  if (Array.isArray(bruto)) return bruto.map(String).filter(Boolean);
  return String(bruto).split('+').map((s) => s.trim()).filter(Boolean);
}

const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** Ordem fixa dos jogos: fase, rodada, posição, id. */
export function sortMatchesStable(matches) {
  return (matches || []).slice().sort((a, b) => n(a.stage_index) - n(b.stage_index)
    || n(a.round) - n(b.round)
    || n(a.position) - n(b.position)
    || String(a.id ?? '').localeCompare(String(b.id ?? '')));
}

/** Participantes a partir dos lados dos jogos (ver o topo do arquivo). */
export function entrantsFromMatches(matches, type) {
  const lados = [];
  (matches || []).forEach((m) => {
    [sideIds(m, 'a'), sideIds(m, 'b')].forEach((l) => { if (l.length) lados.push(l); });
  });
  let porLado = !ROTACAO.has(type);
  if (porLado) {
    // Uma inscrição em dois lados diferentes não é dupla fixa: cai no individual.
    const chaveDe = new Map();
    lados.forEach((l) => {
      const k = l.join('+');
      l.forEach((id) => {
        if (chaveDe.has(id) && chaveDe.get(id) !== k) porLado = false;
        chaveDe.set(id, k);
      });
    });
  }
  const vistos = new Map();
  lados.forEach((l) => {
    if (porLado) {
      const k = l.join('+');
      if (!vistos.has(k)) vistos.set(k, { id: l.length === 1 ? l[0] : k, members: l });
    } else {
      l.forEach((id) => { if (!vistos.has(id)) vistos.set(id, { id, members: [id] }); });
    }
  });
  return [...vistos.values()];
}

/**
 * As tabelas de UMA fase.
 *
 * @param {object} params
 * @param {object} params.modality
 * @param {object|null} [params.tournament]
 * @param {number} params.stageIndex
 * @param {Array<object>} params.matches jogos da modalidade (qualquer fase; filtra aqui)
 * @param {Array<object>} [params.storedGroups] `tournament_groups` da fase, se lidos
 * @returns {{ phase: object, groups: Array<{ name: string|null, ranked: Array<object>, headToHead: Map }> }}
 *   `ranked` é a saída de `rankEntrantsInGroup` (entrants com `rank` e `stats`).
 */
export function phaseStandings({ modality = null, tournament = null, stageIndex = 0, matches = [], storedGroups = [] } = {}) {
  const i = Number(stageIndex) || 0;
  // A chave de consolação (docs/61) nunca entra na classificação da fase.
  const daFase = sortMatchesStable((matches || []).filter((m) => (Number(m.stage_index ?? 0) || 0) === i
    && !isConsolationMatch(m)));
  const phase = normalizePhases(modality?.stages)[i] || normalizePhase({ type: daFase[0]?.stage_type });
  if (daFase.length === 0) return { phase, groups: [] };

  const scoring = resolveStageScoringConfig(modality, tournament, i);
  const opcoes = {
    teamConfig: modality?.team_config || null,
    // A ordem de desempate do TORNEIO (regras gerais) — a mesma do avanço.
    tiebreakOrder: effectiveTiebreakOrder(tournament, phase),
    // Exceções da fase (docs/61): complemento do Americano e desistência.
    ...phaseExceptionOptions(phase),
  };
  const tabela = (name, jogos, entrants = entrantsFromMatches(jogos, phase.type)) => ({
    name,
    ranked: rankEntrantsInGroup(entrants, jogos, scoring, opcoes),
    headToHead: headToHeadFromMatches(jogos, scoring, { skip: phaseSkip(jogos, scoring, opcoes) }),
  });

  // Americano em etapas: os grupos de cada etapa só organizam os jogos.
  const tabelaUnica = phase.type === TOURNAMENT_STAGE_TYPE.AMERICANO_ETAPAS
    || modality?.stages?.[i]?.division_mode === PHASE_DIVISION_MODE.SINGLE;
  if (tabelaUnica) return { phase, groups: [tabela(null, daFase)] };

  const gravados = (storedGroups || []).slice().sort((a, b) => n(a.group_index) - n(b.group_index));
  if (gravados.length > 0) {
    return {
      phase,
      groups: gravados.map((g) => {
        const gravados = (Array.isArray(g.entrants) && g.entrants.length
          ? g.entrants
          : (g.participants || []).map((id) => ({ id, members: [id] })))
          .map((e) => ({ ...e, members: e.members?.length ? e.members : [e.id] }));
        const membros = new Set(gravados.flatMap((e) => e.members.map(String)));
        const jogos = daFase.filter((m) => (m.group ? m.group === g.name : sideIds(m, 'a').some((id) => membros.has(id))));
        // Só quem está nos jogos do grupo entra na tabela — o mesmo conjunto
        // que a conta sem grupos gravados (o pódio) enxerga. Senão alguém
        // gravado no grupo e sem jogo nenhum mudaria a colocação dos outros
        // numa tela e não na outra.
        const nosJogos = new Set(jogos.flatMap((m) => [...sideIds(m, 'a'), ...sideIds(m, 'b')]));
        const entrants = jogos.length > 0
          ? gravados.filter((e) => e.members.some((id) => nosJogos.has(String(id))))
          : gravados;
        return tabela(g.name, jogos, entrants);
      }),
    };
  }

  const nomes = [...new Set(daFase.map((m) => m.group).filter(Boolean))]
    .sort((a, b) => String(a).localeCompare(String(b), 'pt-BR'));
  if (nomes.length === 0) return { phase, groups: [tabela(null, daFase)] };
  return { phase, groups: nomes.map((nome) => tabela(nome, daFase.filter((m) => m.group === nome))) };
}

/**
 * As tabelas da fase no formato do AVANÇO (`previewPhaseAdvance`, o
 * mata-mata montado por etapas): `{ index, name, ranked, headToHead }`.
 *
 * É a MESMA conta da tabela que a tela mostra (`phaseStandings`) — 🐞 antes o
 * avanço, a prévia e a montagem por etapas reconstruíam os grupos cada um do
 * seu jeito, e quem a tabela mostrava em 2º podia avançar como 3º. Os dados
 * da inscrição (gênero, nível, rótulo) vêm de `entrantById` quando a tabela
 * só tem os ids dos jogos.
 *
 * @param {object} params `phaseStandings` + `entrantById` (Map id → entrant)
 *   e `matches` só da fase (sem `stage_index`, vale `stageIndex`)
 */
export function rankedGroupsForAdvance({
  modality, tournament = null, stageIndex = 0, matches = [], storedGroups = [], entrantById = null,
} = {}) {
  const i = Number(stageIndex) || 0;
  const daFase = (matches || []).map((m) => (m?.stage_index == null ? { ...m, stage_index: i } : m));
  const { groups } = phaseStandings({ modality, tournament, stageIndex: i, matches: daFase, storedGroups });
  return groups.map((g, index) => ({
    index,
    name: g.name ?? 'Grupo único',
    headToHead: g.headToHead,
    ranked: g.ranked.map((e) => {
      const base = entrantById?.get?.(String(e.id));
      return base ? { ...base, ...e } : e;
    }),
  }));
}

/**
 * A ordem FINAL de uma fase com vários grupos: por colocação no grupo (todos
 * os 1ºs, depois os 2ºs…) e, dentro dela, pelo método de comparação entre
 * grupos da fase (`cross_group_method`) — a mesma régua da progressão.
 * Com um grupo só, é a própria tabela. Quem não jogou fica de fora.
 *
 * @returns {Array<object>} entrants (com `rank` do grupo e `stats`), na ordem final
 */
export function phaseFinalOrder({ phase, groups }) {
  const jogaram = (e) => n(e?.stats?.played) > 0;
  if (!groups || groups.length === 0) return [];
  if (groups.length === 1) return groups[0].ranked.filter(jogaram);
  const metodo = normalizeCrossGroupMethod(phase?.cross_group_method);
  const entradas = groups.flatMap((g) => g.ranked.filter(jogaram).map((e) => {
    const base = { ...e, __orig: e };
    return metodo === CROSS_GROUP_METHOD.DROP_LAST ? withoutLastPlaced(base, g) : base;
  }));
  return rankAcrossGroups(entradas, { byPosition: true, method: metodo }).map((e) => e.__orig);
}
