/**
 * Cálculo de ranking ao vivo a partir dos jogos persistidos.
 * Não persiste nada — é consumido pelos hooks para exibição.
 */

import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '@/core/config/firebase';
import { listAllMatchesForModality } from './matchService.js';
import { listRegistrations } from './registrationService.js';
import { getModality } from './modalityService.js';
import { getTournament } from './tournamentService.js';
import { phaseStandings } from '../domain/phaseStandings.js';
import { resolveStageScoringConfig } from '../domain/scoring.js';
import { normalizePhase, normalizePhases, supportsGroups } from '../domain/phases.js';
import { TOURNAMENT_STAGE_TYPE, TOURNAMENT_STAGE_TYPE_LABELS, PHASE_DIVISION_MODE } from '../domain/constants.js';
import { withdrawalOf } from '../domain/phaseExceptions.js';
import { effectiveTiebreakOrder } from '../domain/tournamentTiebreak.js';

/* --------------------- Ranking estruturado (por fase/grupo) -------------- */

/** Lê os grupos persistidos de uma fase (com a estrutura de entrants).
 * Tolerante a falhas: se a leitura falhar (regras/índice), devolve [] para que
 * o ranking caia no modo "grupo único" em vez de quebrar por completo. */
async function readPhaseGroups(modalityId, stageIndex) {
  try {
    const q = query(
      collection(db, 'tournament_groups'),
      where('modality_id', '==', modalityId),
      where('stage_index', '==', Number(stageIndex)),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data()).sort((a, b) => (a.group_index ?? 0) - (b.group_index ?? 0));
  } catch {
    return [];
  }
}

/**
 * Atletas de uma inscrição, para os avatares: os dois jogadores de uma dupla —
 * ou TODO o elenco, quando a inscrição é uma equipe.
 */
function registrationPeople(reg) {
  if (!reg) return [];
  if (reg.kind === 'team') {
    return (reg.members || []).map((m) => ({ name: m.name, photoUrl: m.photo_url || null }));
  }
  return [
    { name: reg.player_a_name, photoUrl: reg.player_a_photo || null },
    ...(reg.player_b_name ? [{ name: reg.player_b_name, photoUrl: reg.player_b_photo || null }] : []),
  ];
}

/** Monta rótulo e fotos de um entrant a partir das inscrições dos seus membros. */
function describeEntrant(entrant, regById) {
  const members = entrant.members || [entrant.id];
  const players = [];
  const names = [];
  members.forEach((mid) => {
    const reg = regById.get(mid);
    if (!reg) {
      names.push(entrant.label || mid);
      return;
    }
    names.push(reg.team_name || reg.label || reg.player_a_name || mid);
    registrationPeople(reg).forEach((p) => players.push(p));
  });
  return { label: names.join(' + '), players };
}

/** Converte um entrant classificado em uma linha de ranking para o front. */
function rowFromRanked(ranked, regById) {
  const { label, players } = describeEntrant(ranked, regById);
  const s = ranked.stats || {};
  return {
    key: ranked.id,
    position: ranked.rank,
    label,
    players,
    played: Math.round(s.played || 0),
    wins: Math.round(s.wins || 0),
    losses: Math.round(s.losses || 0),
    sets_won: Math.round(s.sets_won || 0),
    sets_lost: Math.round(s.sets_lost || 0),
    points_for: Math.round(s.points_for || 0),
    points_against: Math.round(s.points_against || 0),
    // O critério que pôs esta linha à frente da seguinte (`TiebreakNotes`).
    tiebreak_next: ranked.tiebreak_next || null,
  };
}

/**
 * Ranking ESTRUTURADO de uma modalidade, condizente com a estrutura do torneio:
 * uma seção por fase e, dentro dela, uma classificação por grupo (ou uma única
 * tabela quando não há subdivisão). Duplas formadas são classificadas como uma
 * unidade (não divididas em jogadores).
 *
 * `preloaded` ({ modality, tournament, registrations, matches }): quem já leu
 * tudo isso (o telão, que atualiza a cada 20 s) não paga a leitura duas vezes.
 * A conta é a mesma.
 *
 * @param {string} modalityId
 * @param {{ modality: object, tournament: object|null, registrations: Array, matches: Array }|null} [preloaded]
 * @returns {Promise<{ structured: boolean, phases: Array<object> }>}
 */
export async function computeModalityRankingStructured(modalityId, preloaded = null) {
  const modality = preloaded?.modality || await getModality(modalityId);
  if (!modality) return { structured: false, phases: [] };
  const tournament = preloaded
    ? (preloaded.tournament || null)
    : (modality.tournament_id ? await getTournament(modality.tournament_id) : null);

  const phases = normalizePhases(modality.stages);
  const registrations = preloaded?.registrations || await listRegistrations(modalityId);
  const regById = new Map(registrations.map((r) => [r.id, r]));
  // Fonte única de jogos (igual à aba "Jogos"): lê tudo por modality_id e
  // separa por fase no cliente. Evita depender de igualdade estrita de
  // stage_index no servidor, garantindo que o ranking reflita os resultados já
  // lançados mesmo enquanto a fase está em andamento.
  const allMatches = preloaded?.matches || await listAllMatchesForModality(modalityId);

  // Fases a exibir: as configuradas em `stages` MAIS qualquer stage_index que
  // realmente apareça nos jogos. Assim, se houver jogos lançados, o ranking
  // sempre carrega — mesmo que `stages` esteja vazio/desalinhado ou o
  // stage_index tenha sido gravado fora do padrão.
  const stageIndices = new Set(phases.map((_, i) => i));
  allMatches.forEach((m) => {
    const si = Number(m.stage_index ?? 0);
    if (Number.isFinite(si)) stageIndices.add(si);
  });
  const orderedStages = [...stageIndices].sort((a, b) => a - b);

  const result = [];
  for (const i of orderedStages) {
    const matches = allMatches.filter((m) => Number(m.stage_index ?? 0) === i);
    // Fase configurada quando existir; senão, deriva o tipo a partir dos jogos.
    const phase = phases[i] || normalizePhase({ type: matches[0]?.stage_type });
    if (matches.length === 0) {
      result.push({
        stageIndex: i,
        type: phase.type,
        typeLabel: TOURNAMENT_STAGE_TYPE_LABELS[phase.type] || phase.type,
        groups: [],
        played: false,
      });
      continue;
    }
    // A tabela sai de `phaseStandings` — a MESMA conta do pódio, dos troféus,
    // do ranking da casa e do histórico do atleta. Americano em etapas e
    // "grupo único" viram uma tabela só; grupos gravados, uma por grupo; sem
    // eles, uma por `m.group`. A ordem de desempate é a do TORNEIO.
    const tabelaUnica = phase.type === TOURNAMENT_STAGE_TYPE.AMERICANO_ETAPAS
      || modality.stages?.[i]?.division_mode === PHASE_DIVISION_MODE.SINGLE;
    const storedGroups = tabelaUnica ? [] : await readPhaseGroups(modalityId, i);
    const { groups: tabelas } = phaseStandings({ modality, tournament, stageIndex: i, matches, storedGroups });
    const groups = tabelas.map((g) => ({ name: g.name, rows: g.ranked.map((r) => rowFromRanked(r, regById)) }));

    result.push({
      stageIndex: i,
      type: phase.type,
      typeLabel: TOURNAMENT_STAGE_TYPE_LABELS[phase.type] || phase.type,
      isGrouped: supportsGroups(phase.type) && groups.length > 1,
      groups,
      played: true,
      // A ordem que valeu nesta fase — `TiebreakNotes` não explica o 1º critério.
      tiebreakOrder: modality.team_config ? null : effectiveTiebreakOrder(tournament, phase),
      // Outro esporte (docs/62 §5J): o que as colunas contam — games ou
      // pontos, sets ou games. O texto sai na tela (`standingsWords`).
      scoring: (({ unit, piece } = {}) => (unit ? { unit, piece } : null))(
        resolveStageScoringConfig(modality, tournament, i).sport_scoring,
      ),
      // Exceção à regra da fase (docs/61): as telas mostram o aviso inteiro.
      // O texto sai na tela (`PhaseExceptionNotes` → `describePhaseExceptions`),
      // no idioma de quem lê; aqui vai só o que ele precisa.
      exceptionInfo: {
        phase,
        groupSizes: groups.map((g) => g.rows.length),
        isLast: i >= phases.length - 1,
        names: Object.fromEntries((withdrawalOf(phase)?.entrants || [])
          .map((id) => [id, describeEntrant({ id }, regById).label])),
      },
    });
  }

  const structured = phases.length > 1 || result.some((p) => p.groups.length > 1);
  return { structured, phases: result };
}
