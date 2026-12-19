/**
 * Jogos do torneio: persistência e lançamento de resultados.
 * Os jogos são gerados a partir do "draw" e gravados em lote.
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { db } from '@/core/config/firebase';
import { createAuditLog } from '@/core/services/auditService';
import { MATCH_STATUS } from '../domain/constants.js';
import { canDiscardStageMatches } from '../domain/drawSafety.js';
import { isStageBuilt } from '../domain/stageBuilderConfig.js';
import { getMatchResult, stampGames } from '../domain/scoring.js';
import { normalizeWoReason } from '@/modules/rating/domain/walkoverPolicy.js';
import { assignSchedule, remapMatchCourts } from '../domain/scheduling.js';
import {
  computeStageAdvance, knockoutNextRound, luckyLoserPlan, stageSupportsAdvance,
} from '../domain/progression.js';
import { isConsolationMatch } from '../domain/luckyLoser.js';
import { recommendedSwissRounds } from '../domain/swiss.js';
import { recommendedMexicanoRounds } from '../domain/mexicano.js';
import {
  matchesWithStaleSingleGroup, groupDocsInSingleGroupStages, normalizePhase, normalizePhases,
} from '../domain/phases.js';
import { isActiveRegistration } from '../domain/checkin.js';
import { consolationOf, stagesWithConsolation } from '../domain/americanoExceptions.js';
import { listRegistrations } from './registrationService.js';
import { getModality } from './modalityService.js';
import { logger } from '@/core/lib/logger';
import { t } from '@/core/i18n';
import { sportField, sportOf } from '@/core/domain/sports';

const COL = 'tournament_matches';
const GROUPS_COL = 'tournament_groups';

/**
 * Persiste os jogos gerados por um sorteio. Quando uma configuração de
 * agendamento é fornecida (`scheduleOptions.schedulingConfig`), cada jogo é
 * automaticamente alocado em uma quadra e horário, sem conflito de jogadores,
 * respeitando a duração média e a janela de horários da modalidade.
 *
 * @param {string} tournamentId
 * @param {string} modalityId
 * @param {number} stageIndex
 * @param {object} draw saída de generateDraw
 * @param {object} actor
 * @param {{
 *   schedulingConfig?: object, fallbackDate?: string|Date|null, slotOffset?: number,
 *   teamConfrontation?: boolean,
 * }} [scheduleOptions]
 *   `teamConfrontation`: a modalidade é de EQUIPES — cada jogo nasce marcado
 *   como confronto (com `etapas` vazias), para que a UI e o motor de
 *   classificação já o tratem como tal antes de qualquer resultado.
 * @returns {Promise<{ scheduleWarnings: string[] }>}
 */
export async function persistMatches(tournamentId, modalityId, stageIndex, draw, actor, scheduleOptions = {}) {
  const batch = writeBatch(db);
  // remove jogos anteriores da fase (se houver) → este re-sorteio sobrescreve
  const existing = await listMatches(modalityId, stageIndex);
  existing.forEach((m) => batch.delete(doc(db, COL, m.id)));

  // 1) Monta os payloads (com ids estáveis) antes de agendar.
  const isTeam = Boolean(scheduleOptions.teamConfrontation);
  // O jogo leva a CÓPIA do esporte da modalidade (docs/62 §5H): é por ela que
  // ranking, DUPR e estatísticas de pickleball deixam o jogo de fora sem ler a
  // modalidade. Pickleball não grava nada.
  const esporte = sportField(sportOf(scheduleOptions.schedulingConfig));
  const payloads = draw.matches.map((m, idx) => {
    const id = doc(collection(db, COL)).id;
    return {
      ...esporte,
      // Confronto de equipes: marcado desde o sorteio (aditivo — jogos comuns
      // não ganham nenhum campo novo).
      ...(isTeam
        ? {
            team_confrontation: true,
            etapas: [],
            etapa_wins_a: 0,
            etapa_wins_b: 0,
            points_a: 0,
            points_b: 0,
          }
        : {}),
      id,
      tournament_id: tournamentId,
      modality_id: modalityId,
      stage_index: stageIndex,
      stage_type: draw.stageType,
      group: m.group || null,
      bracket: m.bracket || null,
      round: m.round || 1,
      position: m.position || idx + 1,
      side_a: serializeSide(m.side_a),
      side_b: serializeSide(m.side_b),
      side_a_ids: normalizeIds(m.side_a),
      side_b_ids: normalizeIds(m.side_b),
      games: [],
      walkover: null,
      status: m.bye ? MATCH_STATUS.WALKOVER : MATCH_STATUS.SCHEDULED,
      scheduled_at: null,
      court: null,
      court_index: null,
      slot: null,
      result_recorded_at: null,
      created_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    };
  });

  // 2) Agendamento automático em quadras/horários (somente jogos disputáveis;
  // byes não ocupam quadra).
  let scheduleWarnings = [];
  if (scheduleOptions.schedulingConfig) {
    const schedulable = payloads.filter((p) => p.status !== MATCH_STATUS.WALKOVER);
    const { byMatchId, warnings } = assignSchedule(schedulable, scheduleOptions.schedulingConfig, {
      fallbackDate: scheduleOptions.fallbackDate || null,
      slotOffset: scheduleOptions.slotOffset || 0,
    });
    payloads.forEach((p) => {
      const slot = byMatchId.get(p.id);
      if (slot) {
        p.court = slot.court;
        p.court_index = slot.court_index;
        p.slot = slot.slot;
        p.scheduled_at = slot.scheduled_at;
      }
    });
    scheduleWarnings = warnings;
  }

  // 3) Grava todos os jogos.
  payloads.forEach((p) => batch.set(doc(db, COL, p.id), p));

  if (draw.groups) {
    // persiste a definição de grupos como metadados em tournament_groups
    const groupsCol = collection(db, 'tournament_groups');
    const existingGroupQ = query(
      groupsCol,
      where('modality_id', '==', modalityId),
      where('stage_index', '==', stageIndex),
    );
    const existingGroupSnap = await getDocs(existingGroupQ);
    existingGroupSnap.docs.forEach((g) => batch.delete(g.ref));
    draw.groups.forEach((g) => {
      const gid = doc(groupsCol).id;
      batch.set(doc(groupsCol, gid), {
        id: gid,
        tournament_id: tournamentId,
        modality_id: modalityId,
        stage_index: stageIndex,
        name: g.name,
        participants: g.participants,
        created_at: serverTimestamp(),
      });
    });
  }
  await batch.commit();
  await createAuditLog({
    action: 'matches_generated',
    actor,
    details: {
      tournament_id: tournamentId,
      modality_id: modalityId,
      stage_index: stageIndex,
      count: draw.matches.length,
      schedule_warnings: scheduleWarnings.length,
    },
  });
  // Mata-mata: os byes já decidem confrontos da rodada seguinte (dois cabeças
  // que passaram direto se enfrentam). Eles nascem junto com o sorteio.
  if (BRACKET_TYPES.has(draw.stageType)) {
    await autoAdvanceBracket({ tournamentId, modalityId, stageIndex, stageType: draw.stageType }, actor);
  }
  return { scheduleWarnings };
}

/**
 * Avança uma fase eliminatória/suíça: cria os jogos da próxima rodada
 * (vencedores das chaves, próxima rodada do suíço, trânsito de
 * vencedores/perdedores na dupla eliminação) e os agenda após os já existentes.
 *
 * Não remove nem altera jogos já criados — apenas acrescenta os novos.
 *
 * @param {string} tournamentId
 * @param {string} modalityId
 * @param {number} stageIndex
 * @param {object} modality
 * @param {object|null} tournament
 * @param {object} actor
 * @returns {Promise<{ created: number, complete?: boolean, championIds?: string[], scheduleWarnings: string[] }>}
 */
export async function advanceStage(tournamentId, modalityId, stageIndex, modality, tournament, actor) {
  const res = await applyStageAdvance(tournamentId, modalityId, stageIndex, modality, tournament, actor);
  if (res.pending) {
    const stageType = modality?.stages?.[stageIndex]?.type;
    throw new Error(stageType === 'americano_etapas'
      ? t('Conclua todos os jogos da etapa atual antes de gerar a próxima.')
      : (BRACKET_TYPES.has(stageType)
        ? t('A chave já está em dia: o próximo confronto nasce sozinho quando os dois jogos que o alimentam terminarem.')
        : t('Conclua todos os jogos da rodada atual antes de avançar.')));
  }
  return res;
}

/** Fases em árvore: o confronto seguinte nasce sozinho, chave a chave. */
const BRACKET_TYPES = new Set(['knockout', 'double_knockout']);

/**
 * Faz a CHAVE andar sozinha: cria (e corrige) os confrontos seguintes cujos
 * dois jogos de origem já terminaram. Chamado depois de cada resultado e de
 * cada sorteio de mata-mata — vale para todo torneio, inclusive os que já
 * estavam rolando (a conta sai dos jogos gravados, não de um campo novo).
 *
 * Nunca derruba quem chamou: o resultado já está gravado, e se algo falhar
 * aqui o botão "Avançar" da aba de sorteio continua fazendo o mesmo.
 *
 * @param {{ tournamentId: string, modalityId: string, stageIndex: number, stageType?: string }} ref
 * @param {object} actor
 * @returns {Promise<{ created: number, updated: number, complete?: boolean }>}
 */
export async function autoAdvanceBracket(ref, actor) {
  const { tournamentId, modalityId } = ref || {};
  const stageIndex = ref?.stageIndex ?? 0;
  if (!tournamentId || !modalityId) return { created: 0, updated: 0 };
  // Montada por etapas: qualquer resultado (de grupo ou de mata-mata) pode
  // mudar quem ocupa os jogos seguintes — a conta é do mata-mata montado.
  try {
    const modality = await getModality(modalityId);
    if (isStageBuilt(modality?.stages)) {
      const { syncStageBuiltGames } = await import('./stageBuiltService.js');
      return await syncStageBuiltGames({ tournamentId, modalityId }, actor);
    }
    if (ref.stageType && !BRACKET_TYPES.has(ref.stageType)) return { created: 0, updated: 0 };
    if (!BRACKET_TYPES.has(modality?.stages?.[stageIndex]?.type)) return { created: 0, updated: 0 };
    const tSnap = await getDoc(doc(db, 'tournaments', tournamentId));
    const tournament = tSnap.exists() ? tSnap.data() : null;
    let created = 0;
    let updated = 0;
    // Byes em cascata podem liberar mais de um nível de uma vez.
    for (let i = 0; i < 8; i += 1) {
      const res = await applyStageAdvance(tournamentId, modalityId, stageIndex, modality, tournament, actor);
      if (res.complete) return { created, updated, complete: true };
      if (res.pending || (!res.created && !res.updated)) break;
      created += res.created || 0;
      updated += res.updated || 0;
    }
    return { created, updated };
  } catch (err) {
    logger.warn('Avanço automático da chave falhou', err);
    return { created: 0, updated: 0, error: true };
  }
}

async function applyStageAdvance(tournamentId, modalityId, stageIndex, modality, tournament, actor) {
  const stage = modality?.stages?.[stageIndex];
  const stageType = stage?.type;
  if (!stageSupportsAdvance(stageType)) {
    throw new Error(t('Este formato gera todos os jogos no sorteio — não há rodadas a avançar.'));
  }

  const matches = await listMatches(modalityId, stageIndex);
  if (matches.length === 0) throw new Error(t('Faça o sorteio antes de avançar a fase.'));

  const ctx = {};
  // Disputa de 3º lugar (opcional) em fases de mata-mata.
  if (stageType === 'knockout' && stage?.third_place) ctx.thirdPlace = true;
  // Chave de consolação (exceção à regra, docs/61).
  if (stageType === 'knockout' && consolationOf(normalizePhase(stage || {}))) ctx.consolation = true;
  if (stageType === 'swiss' || stageType === 'mexicano') {
    // Participantes ativos = ids presentes nos jogos da fase (cobre inscrições
    // diretas e entrants formados em fases posteriores).
    const ids = new Set();
    matches.forEach((m) => {
      (m.side_a_ids || []).forEach((id) => ids.add(id));
      (m.side_b_ids || []).forEach((id) => ids.add(id));
    });
    ctx.participantIds = [...ids];
    ctx.totalRounds =
      stageType === 'mexicano'
        ? recommendedMexicanoRounds(ctx.participantIds.length)
        : recommendedSwissRounds(ctx.participantIds.length);
    ctx.seed = `${modalityId}_${stageIndex}_${stageType}`;
  } else if (stageType === 'americano_etapas') {
    // Próxima ETAPA: grupos refeitos, misturando quem ainda não se encontrou.
    // Quem saiu da modalidade (inscrição cancelada ou desistência) não entra
    // nos grupos novos — os jogos que já fez continuam valendo na tabela.
    ctx.phase = normalizePhase(stage);
    ctx.seed = `${modalityId}_${stageIndex}_etapas`;
    const regs = await listRegistrations(modalityId);
    const ativas = new Set(regs.filter(isActiveRegistration).map((r) => r.id));
    ctx.excluir = regs.filter((r) => !ativas.has(r.id)).map((r) => r.id);
  } else if (stageType === 'double_knockout') {
    // Tamanho da chave derivado dos jogos da 1ª rodada (consistente com o sorteio).
    const wbR1 = matches.filter((m) => (m.bracket || 'wb') === 'wb' && (m.round || 1) === 1);
    ctx.participantCount = wbR1.length * 2;
  }

  const result = computeStageAdvance(stageType, matches, ctx);
  if (result.error) throw new Error(result.error);
  if (result.complete) {
    return { created: 0, complete: true, championIds: result.championIds || [], scheduleWarnings: [] };
  }
  const sideUpdates = result.updates || [];
  if (result.pending || ((!result.matches || result.matches.length === 0) && sideUpdates.length === 0)) {
    return { created: 0, pending: true, scheduleWarnings: [] };
  }

  // Monta os payloads dos novos jogos. Numa modalidade de EQUIPES, as novas
  // rodadas também nascem marcadas como confronto.
  //
  // Id FIXO por vaga (fase, chave, grupo, rodada, posição): dois resultados
  // lançados ao mesmo tempo disparam dois avanços, e com id sorteado cada um
  // criava a sua rodada — a chave ficava com o mesmo jogo DUAS vezes. Com o
  // id fixo a segunda escrita cai sobre a primeira. Vaga que já tem jogo
  // gravado não é escrita de novo (nunca por cima de um placar).
  const existentes = new Set(matches.map((m) => m.id));
  const usados = new Set();
  const idDaVaga = (m, idx) => {
    const grupo = m.group ? String(m.group).replace(/[^A-Za-z0-9]+/g, '-') : '';
    const fixo = [modalityId, `f${stageIndex}`, m.bracket || 'm', grupo, `r${m.round || 1}`, `p${m.position || idx + 1}`]
      .concat(m.third_place ? ['t'] : []).join('_');
    if (usados.has(fixo)) return doc(collection(db, COL)).id;
    usados.add(fixo);
    return fixo;
  };
  const isTeam = Boolean(modality?.team_config);
  const payloads = (result.matches || []).map((m, idx) => ({
    ...sportField(sportOf(modality)),
    ...(isTeam
      ? {
          team_confrontation: true,
          etapas: [],
          etapa_wins_a: 0,
          etapa_wins_b: 0,
          points_a: 0,
          points_b: 0,
        }
      : {}),
    id: idDaVaga(m, idx),
    tournament_id: tournamentId,
    modality_id: modalityId,
    stage_index: stageIndex,
    stage_type: stageType,
    // Só o Americano em etapas traz grupo aqui ("Etapa 2 · Grupo A"); nos
    // outros formatos a rodada nova nasce sem grupo, como sempre.
    group: m.group || null,
    bracket: m.bracket || null,
    round: m.round || 1,
    position: m.position || idx + 1,
    third_place: Boolean(m.third_place),
    side_a: serializeSide(m.side_a),
    side_b: serializeSide(m.side_b),
    side_a_ids: normalizeIds(m.side_a),
    side_b_ids: normalizeIds(m.side_b),
    games: [],
    walkover: null,
    status: m.bye ? MATCH_STATUS.WALKOVER : MATCH_STATUS.SCHEDULED,
    scheduled_at: null,
    court: null,
    court_index: null,
    slot: null,
    result_recorded_at: null,
    created_at: serverTimestamp(),
    updated_at: serverTimestamp(),
  })).filter((p) => !existentes.has(p.id));

  // Agenda os novos jogos (somente disputáveis) após o último horário usado.
  const existingSlots = matches
    .map((m) => (typeof m.slot === 'number' ? m.slot : -1))
    .filter((s) => s >= 0);
  const slotOffset = existingSlots.length ? Math.max(...existingSlots) + 1 : 0;
  const schedulable = payloads.filter(
    (p) => p.status !== MATCH_STATUS.WALKOVER && p.side_a_ids.length && p.side_b_ids.length,
  );
  let scheduleWarnings = [];
  if (schedulable.length > 0) {
    const { byMatchId, warnings } = assignSchedule(schedulable, modality || {}, {
      fallbackDate: tournament?.starts_at || null,
      slotOffset,
    });
    payloads.forEach((p) => {
      const slot = byMatchId.get(p.id);
      if (slot) {
        p.court = slot.court;
        p.court_index = slot.court_index;
        p.slot = slot.slot;
        p.scheduled_at = slot.scheduled_at;
      }
    });
    scheduleWarnings = warnings;
  }

  const batch = writeBatch(db);
  payloads.forEach((p) => batch.set(doc(db, COL, p.id), p));
  // Resultado refeito: o confronto seguinte (ainda sem placar) troca de lado.
  sideUpdates.forEach((u) => batch.update(doc(db, COL, u.id), {
    side_a: serializeSide(u.side_a),
    side_b: serializeSide(u.side_b),
    side_a_ids: normalizeIds(u.side_a),
    side_b_ids: normalizeIds(u.side_b),
    updated_at: serverTimestamp(),
  }));
  await batch.commit();
  await createAuditLog({
    action: 'stage_advanced',
    actor,
    details: {
      tournament_id: tournamentId,
      modality_id: modalityId,
      stage_index: stageIndex,
      stage_type: stageType,
      created: payloads.length,
      updated: sideUpdates.length,
    },
  });
  return { created: payloads.length, updated: sideUpdates.length, scheduleWarnings };
}

function serializeSide(side) {
  // Aceita string (id de uma inscrição) ou array de 2 ids (americana).
  if (!side) return null;
  if (Array.isArray(side)) return side.join('+');
  return String(side);
}
function normalizeIds(side) {
  if (!side) return [];
  if (Array.isArray(side)) return side;
  return [String(side)];
}

/**
 * ⚠️ O SORTEIO NÃO APAGA O QUE NÃO SABE QUE EXISTE.
 *
 * Aqui só há I/O: lê os jogos da fase e entrega a decisão ao domínio
 * (`domain/drawSafety.js`), que explica o defeito e guarda a regra.
 *
 * @param {string} modalityId
 * @param {number} stageIndex
 * @param {{ acknowledged?: boolean }} [options] `acknowledged` só é verdadeiro
 *   quando a TELA sabia que havia jogos e avisou que seriam apagados.
 */
export async function assertCanDiscardStageMatches(modalityId, stageIndex, options = {}) {
  if (options.acknowledged === true) return;
  const existentes = await listMatches(modalityId, stageIndex);
  const veredito = canDiscardStageMatches(existentes, options);
  if (!veredito.allowed) throw new Error(veredito.reason);
}

export async function listMatches(modalityId, stageIndex) {
  // Apenas `round` é ordenado no servidor para não exigir um índice composto
  // adicional com `position`. A ordenação fina por `position` é feita no
  // cliente — quantidades de jogos por fase são pequenas (centenas) e isso
  // evita falhas silenciosas do botão "Sortear" quando o índice composto
  // (modality_id, stage_index, round, position) não está provisionado.
  const q = query(
    collection(db, COL),
    where('modality_id', '==', modalityId),
    where('stage_index', '==', Number(stageIndex)),
    orderBy('round', 'asc'),
  );
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => d.data())
    .sort((a, b) => (a.round - b.round) || ((a.position || 0) - (b.position || 0)));
}

export async function listMatchesByTournament(tournamentId) {
  const q = query(collection(db, COL), where('tournament_id', '==', tournamentId));
  const snap = await getDocs(q);
  return snap.docs.map((d) => d.data());
}

/**
 * Lista TODOS os jogos de uma modalidade, de todas as fases (stage_index),
 * ordenados por fase, rodada e posição. Usado pelas telas que precisam exibir o
 * torneio multi-fase inteiro (resultados, visão pública, impressão).
 */
export async function listAllMatchesForModality(modalityId) {
  const q = query(collection(db, COL), where('modality_id', '==', modalityId));
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => d.data())
    .sort(
      (a, b) =>
        (a.stage_index ?? 0) - (b.stage_index ?? 0)
        || (a.round || 0) - (b.round || 0)
        || (a.position || 0) - (b.position || 0),
    );
}

export async function getMatch(id) {
  const snap = await getDoc(doc(db, COL, id));
  return snap.exists() ? snap.data() : null;
}

/**
 * Depois de um resultado num mata-mata, a chave anda sozinha: o confronto
 * seguinte nasce (ou é corrigido) sem ninguém apertar botão.
 */
export async function advanceBracketAfterResult(matchId, actor) {
  const m = await getMatch(matchId).catch(() => null);
  if (!m) return null;
  const ref = {
    tournamentId: m.tournament_id,
    modalityId: m.modality_id,
    stageIndex: m.stage_index ?? 0,
    stageType: m.stage_type || undefined,
  };
  const res = await autoAdvanceBracket(ref, actor);
  // A próxima FASE também sai sozinha quando não pede sorteio (docs/26 §32).
  const { autoAdvancePhaseIfReady } = await import('./phaseService.js');
  const phase = await autoAdvancePhaseIfReady(ref, actor);
  return phase ? { ...res, phase } : res;
}

export async function recordMatchResult(matchId, payload, scoringConfig, actor) {
  const updates = {
    games: stampGames(payload.games || [], scoringConfig),
    walkover: payload.walkover || null,
    // Motivo do W.O. (docs/18 §12): o fato; a regra do admin decide quanto vale.
    wo_reason: payload.walkover ? normalizeWoReason(payload.wo_reason) : null,
    updated_at: serverTimestamp(),
  };
  const result = getMatchResult({ games: updates.games, walkover: updates.walkover }, scoringConfig);
  if (result.finished) {
    updates.status = updates.walkover ? MATCH_STATUS.WALKOVER : MATCH_STATUS.FINISHED;
    updates.winner_side = result.winner;
    updates.sets_a = result.sets_a;
    updates.sets_b = result.sets_b;
    updates.result_recorded_at = serverTimestamp();
  } else {
    updates.status = MATCH_STATUS.IN_PROGRESS;
    updates.winner_side = null;
  }
  await updateDoc(doc(db, COL, matchId), updates);
  await createAuditLog({
    action: 'match_result_recorded',
    actor,
    details: { match_id: matchId, status: updates.status, winner: updates.winner_side || null },
  });
  if (result.finished) await advanceBracketAfterResult(matchId, actor);
  return updates;
}

/**
 * LUCKY LOSER (exceção à regra, docs/61): o vencedor de um jogo de mata-mata
 * desistiu antes do jogo seguinte e quem perdeu segue na chave no lugar dele.
 * Grava `lucky_loser_out` (quem desistiu) no jogo; a chave anda sozinha com o
 * novo nome (`advancingIds`). Com `undo`, tira a marca e a chave volta. O
 * resultado do jogo não muda: no rating ele vale como foi jogado.
 *
 * @param {{ tournamentId: string, modalityId: string, stageIndex: number, matchId: string, undo?: boolean }} params
 * @param {object} actor
 */
export async function setLuckyLoser(params, actor) {
  const { tournamentId, modalityId, matchId, undo = false } = params || {};
  const stageIndex = Number(params?.stageIndex) || 0;
  const modality = await getModality(modalityId);
  if (!modality || modality.tournament_id !== tournamentId) throw new Error(t('Modalidade não encontrada.'));
  if (normalizePhase(modality.stages?.[stageIndex] || {}).type !== 'knockout') {
    throw new Error(t('O lucky loser vale só no mata-mata.'));
  }
  const tSnap = await getDoc(doc(db, 'tournaments', tournamentId));
  if (tSnap.exists() && tSnap.data()?.results_locked) {
    throw new Error(t('Torneio bloqueado: desbloqueie as alterações para mudar a chave.'));
  }
  const matches = await listMatches(modalityId, stageIndex);
  const plano = luckyLoserPlan(matches, matchId, { undo });
  if (plano.error) throw new Error(t(plano.error));

  const batch = writeBatch(db);
  batch.update(doc(db, COL, matchId), {
    lucky_loser_out: undo ? null : plano.out,
    updated_at: serverTimestamp(),
  });
  plano.dropIds.forEach((id) => batch.delete(doc(db, COL, id)));
  await batch.commit();
  await createAuditLog({
    action: undo ? 'lucky_loser_removed' : 'lucky_loser_set',
    actor,
    details: {
      tournament_id: tournamentId, modality_id: modalityId, stage_index: stageIndex, match_id: matchId,
      out: plano.out, in: plano.in, dropped: plano.dropIds,
    },
  });
  await autoAdvanceBracket({ tournamentId, modalityId, stageIndex, stageType: 'knockout' }, actor);
  return { ok: true };
}

/**
 * Liga ou desliga a CHAVE DE CONSOLAÇÃO de uma fase de mata-mata (exceção à
 * regra, docs/61). Ligar só enquanto a final principal não terminou; a
 * consolação nasce sozinha quando todos os primeiros jogos acabam (aqui mesmo,
 * se já acabaram). Desligar só enquanto nenhum jogo dela foi disputado — os
 * jogos ainda não disputados dela são apagados.
 *
 * @param {{ tournamentId: string, modalityId: string, stageIndex: number, on: boolean }} params
 * @param {object} actor
 */
export async function setConsolationException(params, actor) {
  const { tournamentId, modalityId, on = false } = params || {};
  const stageIndex = Number(params?.stageIndex) || 0;
  const modality = await getModality(modalityId);
  if (!modality || modality.tournament_id !== tournamentId) throw new Error(t('Modalidade não encontrada.'));
  if (normalizePhase(modality.stages?.[stageIndex] || {}).type !== 'knockout') {
    throw new Error(t('A chave de consolação vale só no mata-mata.'));
  }
  const tSnap = await getDoc(doc(db, 'tournaments', tournamentId));
  if (tSnap.exists() && tSnap.data()?.results_locked) {
    throw new Error(t('Torneio bloqueado: desbloqueie as alterações para mudar a chave.'));
  }
  const matches = await listMatches(modalityId, stageIndex);
  const cons = matches.filter(isConsolationMatch);
  const batch = writeBatch(db);
  if (on) {
    const avanco = knockoutNextRound(matches.filter((m) => !isConsolationMatch(m)));
    if (avanco.complete) throw new Error(t('A chave principal já terminou: não dá mais para criar a consolação.'));
  } else {
    const jogado = cons.some((m) => m.status === MATCH_STATUS.FINISHED || m.status === MATCH_STATUS.IN_PROGRESS);
    if (jogado) throw new Error(t('A chave de consolação já tem jogo disputado: ela segue até o fim.'));
    cons.forEach((m) => batch.delete(doc(db, COL, m.id)));
  }
  batch.update(doc(db, 'tournament_modalities', modalityId), {
    stages: normalizePhases(stagesWithConsolation(modality.stages || [], stageIndex, on)),
    updated_at: serverTimestamp(),
  });
  await batch.commit();
  await createAuditLog({
    action: 'format_exception_set',
    actor,
    details: {
      tournament_id: tournamentId, modality_id: modalityId, stage_index: stageIndex,
      kind: 'consolation', removed: !on, deleted: on ? 0 : cons.length,
    },
  });
  if (on) await autoAdvanceBracket({ tournamentId, modalityId, stageIndex, stageType: 'knockout' }, actor);
  return { ok: true };
}

export async function deleteMatch(id, actor) {
  await deleteDoc(doc(db, COL, id));
  await createAuditLog({ action: 'match_deleted', actor, details: { match_id: id } });
}

export async function scheduleMatch(id, schedule, actor) {
  await updateDoc(doc(db, COL, id), {
    scheduled_at: schedule.scheduled_at || null,
    court: schedule.court || null,
    updated_at: serverTimestamp(),
  });
  await createAuditLog({ action: 'match_scheduled', actor, details: { match_id: id } });
}

/**
 * As quadras da modalidade mudaram (docs/26 §17): os jogos já marcados e não
 * encerrados vão para as quadras novas, a k-ésima antiga para a k-ésima nova
 * (`remapMatchCourts`). Com outra CONTAGEM não há correspondência honesta:
 * nada muda e a resposta diz quantos jogos ficaram nas quadras antigas.
 *
 * @returns {Promise<{ moved: number, kept: number }>}
 */
export async function remapModalityMatchCourts(modalityId, before, after, actor) {
  const jogos = await listAllMatchesForModality(modalityId);
  const trocas = remapMatchCourts(jogos, before, after);
  const marcados = jogos.filter((m) => m.court_index != null
    && ![MATCH_STATUS.FINISHED, MATCH_STATUS.WALKOVER, MATCH_STATUS.CANCELLED].includes(m.status));
  if (trocas == null) return { moved: 0, kept: marcados.length };
  for (let i = 0; i < trocas.length; i += 400) {
    const batch = writeBatch(db);
    trocas.slice(i, i + 400).forEach((x) => batch.update(doc(db, COL, x.id), {
      court: x.court, court_index: x.court_index, updated_at: serverTimestamp(),
    }));
    await batch.commit();
  }
  if (trocas.length) {
    await createAuditLog({
      action: 'match_courts_remapped',
      actor,
      details: { modality_id: modalityId, moved: trocas.length, courts: (after?.court_numbers || null) },
    });
  }
  return { moved: trocas.length, kept: 0 };
}

export async function markMatchInProgress(matchId, actor) {
  await updateDoc(doc(db, COL, matchId), {
    status: MATCH_STATUS.IN_PROGRESS,
    updated_at: serverTimestamp(),
  });
  await createAuditLog({ action: 'match_started', actor, details: { match_id: matchId } });
}

/**
 * Desfaz o "Iniciar partida": volta um jogo EM ANDAMENTO para AGENDADO. Útil
 * quando o botão foi acionado por engano. Não mexe em jogos já com resultado
 * (encerrado/WO) — nesse caso, o admin deve editar/limpar o resultado primeiro.
 */
export async function revertMatchToScheduled(matchId, actor) {
  const match = await getMatch(matchId);
  if (!match) throw new Error(t('Jogo não encontrado.'));
  if (match.status === MATCH_STATUS.FINISHED || match.status === MATCH_STATUS.WALKOVER) {
    throw new Error(t('Este jogo já tem resultado. Edite ou limpe o resultado antes de desfazer o início.'));
  }
  if (match.status === MATCH_STATUS.SCHEDULED) return; // já agendado — nada a fazer
  await updateDoc(doc(db, COL, matchId), {
    status: MATCH_STATUS.SCHEDULED,
    updated_at: serverTimestamp(),
  });
  await createAuditLog({ action: 'match_start_reverted', actor, details: { match_id: matchId } });
}

/**
 * Reagenda (recalcula quadras e horários) os jogos de uma fase SEM alterar os
 * confrontos. Útil após substituições, troca de configuração de quadras/horário
 * ou simplesmente para reorganizar a grade. Bloqueia se algum jogo já começou
 * ou terminou, para não bagunçar o andamento.
 *
 * @param {string} modalityId
 * @param {number} stageIndex
 * @param {object} modality modalidade (com a config de agendamento)
 * @param {object|null} tournament torneio (para data base, opcional)
 * @param {object} actor
 * @returns {Promise<{ scheduleWarnings: string[], count: number }>}
 */
export async function rescheduleMatches(modalityId, stageIndex, modality, tournament, actor) {
  const all = await listMatches(modalityId, stageIndex);
  if (all.length === 0) {
    throw new Error(t('Não há jogos para reagendar. Faça o sorteio primeiro.'));
  }
  const started = all.filter(
    (m) => m.status === MATCH_STATUS.IN_PROGRESS || m.status === MATCH_STATUS.FINISHED,
  );
  if (started.length > 0) {
    throw new Error(
      t('Já existem jogos em andamento ou encerrados. Não é possível reagendar sem afetar o andamento.'),
    );
  }

  const schedulable = all.filter((m) => m.status !== MATCH_STATUS.WALKOVER);
  const { byMatchId, warnings } = assignSchedule(schedulable, modality || {}, {
    fallbackDate: tournament?.starts_at || null,
  });

  const batch = writeBatch(db);
  all.forEach((m) => {
    const slot = byMatchId.get(m.id);
    batch.update(doc(db, COL, m.id), {
      court: slot?.court ?? null,
      court_index: slot?.court_index ?? null,
      slot: slot?.slot ?? null,
      scheduled_at: slot?.scheduled_at ?? null,
      updated_at: serverTimestamp(),
    });
  });
  await batch.commit();
  await createAuditLog({
    action: 'matches_rescheduled',
    actor,
    details: {
      modality_id: modalityId,
      stage_index: stageIndex,
      count: schedulable.length,
      schedule_warnings: warnings.length,
    },
  });
  return { scheduleWarnings: warnings, count: schedulable.length };
}

export async function reShuffleRemainingMatches(modalityId, stageIndex, actor) {
  const allMatches = await listMatches(modalityId, stageIndex);
  const doneStatuses = new Set([MATCH_STATUS.FINISHED, MATCH_STATUS.WALKOVER]);
  const pending = allMatches.filter((m) => !doneStatuses.has(m.status));

  if (pending.length === 0) throw new Error(t('Nenhum jogo pendente para resortear.'));

  // 🐞 Nos formatos em que a RODADA nasce do resultado (chave, dupla
  // eliminação, suíço, Mexicano), o número da rodada é a estrutura: renumerar
  // os jogos pendentes a partir de 1 faz o avanço achar que a rodada atual já
  // acabou e gerar a seguinte por cima. Esses não se re-sorteiam.
  const tipo = allMatches[0]?.stage_type;
  const ehEtapas = tipo === 'americano_etapas';
  if (stageSupportsAdvance(tipo) && !ehEtapas) {
    throw new Error(t('Neste formato as rodadas saem dos resultados (chave, suíço ou Mexicano): a ordem dos jogos restantes não pode ser re-sorteada.'));
  }

  // Fisher-Yates inline com Math.random (reshuffle não precisa ser reproduzível)
  const shuffled = pending.slice();
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  // Reatribui rodadas garantindo que nenhum jogador jogue duas vezes na mesma rodada.
  // No Americano em etapas as rodadas da etapa seguem DEPOIS das já jogadas
  // (a numeração atravessa as etapas).
  const reassigned = [];
  const remaining = shuffled.slice();
  const jaJogadas = allMatches.filter((m) => doneStatuses.has(m.status)).map((m) => Number(m.round) || 0);
  let round = ehEtapas && jaJogadas.length > 0 ? Math.max(...jaJogadas) + 1 : 1;
  while (remaining.length > 0) {
    const busy = new Set();
    const scheduled = [];
    const leftovers = [];
    for (const m of remaining) {
      const players = [...(m.side_a_ids || []), ...(m.side_b_ids || [])];
      if (players.some((p) => busy.has(p))) {
        leftovers.push(m);
      } else {
        players.forEach((p) => busy.add(p));
        scheduled.push({ ...m, round, position: reassigned.length + scheduled.length + 1 });
      }
    }
    if (scheduled.length === 0 && leftovers.length > 0) {
      const m = leftovers.shift();
      reassigned.push({ ...m, round, position: reassigned.length + 1 });
      remaining.splice(0, remaining.length, ...leftovers);
    } else {
      reassigned.push(...scheduled);
      remaining.splice(0, remaining.length, ...leftovers);
    }
    round++;
  }

  const batch = writeBatch(db);
  reassigned.forEach((m) => {
    batch.update(doc(db, COL, m.id), {
      round: m.round,
      position: m.position,
      updated_at: serverTimestamp(),
    });
  });
  await batch.commit();
  await createAuditLog({
    action: 'matches_reshuffled',
    actor,
    details: { modality_id: modalityId, stage_index: stageIndex, count: reassigned.length },
  });
  return { count: reassigned.length };
}

export async function substitutePlayer(matchId, { oldRegistrationId, newRegistrationId }, actor) {
  const match = await getMatch(matchId);
  if (!match) throw new Error(t('Jogo não encontrado.'));

  const sideAIds = match.side_a_ids || [];
  const sideBIds = match.side_b_ids || [];

  const newSideAIds = sideAIds.map((id) => (id === oldRegistrationId ? newRegistrationId : id));
  const newSideBIds = sideBIds.map((id) => (id === oldRegistrationId ? newRegistrationId : id));

  const unchanged =
    newSideAIds.every((id, i) => id === sideAIds[i]) &&
    newSideBIds.every((id, i) => id === sideBIds[i]);
  if (unchanged) throw new Error(t('Jogador não encontrado no jogo.'));

  const serializeIds = (ids) => {
    if (!ids || ids.length === 0) return null;
    if (ids.length === 1) return ids[0];
    return ids.join('+');
  };

  await updateDoc(doc(db, COL, matchId), {
    side_a_ids: newSideAIds,
    side_b_ids: newSideBIds,
    side_a: serializeIds(newSideAIds),
    side_b: serializeIds(newSideBIds),
    updated_at: serverTimestamp(),
  });
  await createAuditLog({
    action: 'match_player_substituted',
    actor,
    details: { match_id: matchId, old_registration_id: oldRegistrationId, new_registration_id: newRegistrationId },
  });
}

/**
 * Corrige dados de sorteios antigos numa fase definida como GRUPO ÚNICO
 * (`division_mode: 'single'`):
 *  1. remove o marcador de grupo (`m.group`) dos jogos da fase; e
 *  2. apaga os documentos de grupo órfãos (`tournament_groups`) da fase — o
 *     motor de sorteio sempre nomeia ao menos um grupo ("Grupo A"), então até
 *     uma fase de grupo único grava 1 doc; a exibição já o ignora, mas o dado
 *     limpo evita metadados órfãos.
 *
 * Não altera confrontos, escalações nem resultados — só limpa o rótulo de grupo
 * e os metadados para alinhar os dados ao que a modalidade define (a exibição já
 * colapsa grupo único, mas o dado limpo evita "Editar grupos" e a coluna de
 * grupo indevidos).
 *
 * Idempotente: sem marcadores obsoletos nem docs de grupo em fase única, não
 * escreve nada. Serve tanto para modalidades de equipes quanto individuais.
 *
 * @param {string} modalityId
 * @param {object} modality documento da modalidade (usa `stages`)
 * @param {object} actor
 * @returns {Promise<{ cleared: number, groupsRemoved: number }>}
 */
export async function clearStaleSingleGroupMarkers(modalityId, modality, actor) {
  const stages = modality?.stages || [];

  const matches = await listAllMatchesForModality(modalityId);
  const matchIds = matchesWithStaleSingleGroup(matches, stages);

  const groupsSnap = await getDocs(
    query(collection(db, GROUPS_COL), where('modality_id', '==', modalityId)),
  );
  const groupDocs = groupsSnap.docs.map((d) => ({ id: d.id, stage_index: d.data()?.stage_index }));
  const groupIds = groupDocsInSingleGroupStages(groupDocs, stages);

  if (matchIds.length === 0 && groupIds.length === 0) {
    return { cleared: 0, groupsRemoved: 0 };
  }

  const batch = writeBatch(db);
  matchIds.forEach((id) => batch.update(doc(db, COL, id), { group: null, updated_at: serverTimestamp() }));
  groupIds.forEach((id) => batch.delete(doc(db, GROUPS_COL, id)));
  await batch.commit();

  if (matchIds.length > 0) {
    await createAuditLog({
      action: 'tournament_group_markers_cleared',
      actor,
      details: { modality_id: modalityId, cleared: matchIds.length },
    });
  }
  if (groupIds.length > 0) {
    await createAuditLog({
      action: 'tournament_group_metadata_cleared',
      actor,
      details: { modality_id: modalityId, groups_removed: groupIds.length },
    });
  }
  return { cleared: matchIds.length, groupsRemoved: groupIds.length };
}
