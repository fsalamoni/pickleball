/**
 * O torneio MONTADO POR ETAPAS andando (docs/26 §32, parte 3).
 *
 * O mata-mata montado não se sorteia em bloco: cada jogo de cada rodada nasce
 * quando os DOIS lados dele estão definidos — pela classificação dos grupos,
 * pelo vencedor/perdedor de um jogo, pelo cabeça ou pela escolha a dedo. A
 * conta é toda do domínio (`planStageGames`); aqui só se lê e se grava.
 *
 * Três portas:
 *  - `previewStageBuilt`: o que vai nascer (a tela mostra antes do clique).
 *  - `syncStageBuiltGames`: grava. Com `confirm` (o botão "Gerar o
 *    mata-mata") lê a classificação dos grupos fechados; sem ele (depois de
 *    cada resultado) só anda o que já existe — o mata-mata nunca nasce
 *    sozinho dos grupos, a organização vê a prévia e confirma.
 *  - `drawStageBuiltKnockout`: quando o mata-mata é a 1ª etapa, o sorteio
 *    dos cabeças (a ordem fica gravada em `stage_seeds`).
 *
 * Jogo com placar NUNCA é tocado (`isLockedStageGame`).
 */

import { collection, doc, getDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db } from '@/core/config/firebase';
import { createAuditLog } from '@/core/services/auditService';
import { t } from '@/core/i18n';
import { sportField, sportOf } from '@/core/domain/sports';
import { MATCH_STATUS } from '../domain/constants.js';
import { normalizePhases } from '../domain/phases.js';
import { assignSchedule } from '../domain/scheduling.js';
import { canDiscardStageMatches } from '../domain/drawSafety.js';
import { KNOCKOUT_ROUND, isStageBuilt } from '../domain/stageBuilderConfig.js';
import {
  feederIndexOf, isLockedStageGame, orderSeedEntrants, pickedIds, planStageGames, validateStageLinks,
} from '../domain/stageBuilder.js';
import { refreshAutoRounds } from '../domain/stageBuilderEdit.js';
import { listRegistrations } from './registrationService.js';
import { getModality, updateModality } from './modalityService.js';
import { listAllMatchesForModality } from './matchService.js';
import {
  entrantsOfRegistrations, getFirstPhaseEntrants, rankStageGroups, stageNotClosedReason,
} from './phaseService.js';

const COL = 'tournament_matches';
const isKo = (s) => s?.type === KNOCKOUT_ROUND;

async function tournamentOf(id) {
  const snap = await getDoc(doc(db, 'tournaments', id));
  return snap.exists() ? { id, ...snap.data() } : null;
}

/** Tudo o que a conta precisa, lido uma vez. */
async function contexto({ tournamentId, modalityId, force }) {
  const modality = await getModality(modalityId);
  if (!modality) throw new Error(t('Modalidade não encontrada.'));
  if (modality.tournament_id !== tournamentId) throw new Error(t('Modalidade não pertence ao torneio.'));
  if (!isStageBuilt(modality.stages)) throw new Error(t('Esta modalidade não foi montada por etapas.'));
  const stages = normalizePhases(modality.stages);
  const [tournament, regs, all] = await Promise.all([
    tournamentOf(tournamentId), listRegistrations(modalityId), listAllMatchesForModality(modalityId),
  ]);
  const matchesByStage = {};
  all.forEach((m) => { (matchesByStage[m.stage_index ?? 0] ||= []).push(m); });
  const koJaExiste = stages.some((s, i) => isKo(s) && (matchesByStage[i] || []).length > 0);

  // A classificação dos grupos só entra na conta quando o mata-mata já
  // existe (corrigir um placar de grupo anda junto) ou na confirmação.
  const standings = {};
  const notClosed = {};
  if (force || koJaExiste) {
    for (let i = 0; i < stages.length; i += 1) {
      if (isKo(stages[i])) continue;
      const jogos = matchesByStage[i] || [];
      const falta = stageNotClosedReason(stages[i], jogos);
      if (falta) { notClosed[i] = falta; continue; }
      standings[i] = await rankStageGroups({
        modality: { ...modality, id: modalityId }, tournament, stageIndex: i, phase: stages[i], matches: jogos, registrations: regs,
      });
    }
  }
  const entrants = entrantsOfRegistrations(regs, modality);
  const porId = new Map(entrants.map((e) => [e.id, e]));
  const seeds = Array.isArray(modality.stage_seeds)
    ? modality.stage_seeds.map((id) => porId.get(id) || null)
    : undefined;
  const picks = Object.fromEntries([...pickedIds(stages)].filter((id) => porId.has(id)).map((id) => [id, porId.get(id)]));
  const plan = planStageGames(stages, { standings, matchesByStage, seeds, picks });
  // Vagas "a dedo" sem nome, ou com inscrição que não está mais ativa.
  const lados = stages.flatMap((s) => (isKo(s) ? (s.slots || []).flatMap((sl) => [sl?.a, sl?.b]) : []));
  const missingPicks = lados.filter((o) => o?.kind === 'pick' && (!o.id || !porId.has(o.id))).length;
  return { modality, tournament, stages, matchesByStage, standings, notClosed, regs, entrants, plan, koJaExiste, missingPicks };
}

/** O que o próximo "Gerar o mata-mata" faria — nada é gravado. */
export async function previewStageBuilt({ tournamentId, modalityId }) {
  const c = await contexto({ tournamentId, modalityId, force: true });
  return { plan: c.plan, notClosed: c.notClosed, missingPicks: c.missingPicks, started: c.koJaExiste };
}

function payloadDe(j, ctx) {
  const { tournamentId, modalityId, modality } = ctx;
  const isTeam = Boolean(modality?.team_config);
  return {
    ...sportField(sportOf(modality)),
    ...(isTeam ? { team_confrontation: true, etapas: [], etapa_wins_a: 0, etapa_wins_b: 0, points_a: 0, points_b: 0 } : {}),
    id: doc(collection(db, COL)).id,
    tournament_id: tournamentId,
    modality_id: modalityId,
    stage_index: j.stage,
    stage_type: KNOCKOUT_ROUND,
    group: null,
    bracket: null,
    round: 1,
    position: j.game,
    third_place: Boolean(j.third_place),
    side_a: j.a.length ? j.a.join('+') : null,
    side_b: j.b.length ? j.b.join('+') : null,
    side_a_ids: j.a,
    side_b_ids: j.b,
    games: [],
    walkover: null,
    winner_side: null,
    status: j.bye ? MATCH_STATUS.WALKOVER : MATCH_STATUS.SCHEDULED,
    scheduled_at: null,
    court: null,
    court_index: null,
    slot: null,
    result_recorded_at: null,
    created_at: serverTimestamp(),
    updated_at: serverTimestamp(),
  };
}

/**
 * Grava o que o plano manda. `confirm` = o botão "Gerar/Atualizar o
 * mata-mata"; sem ele, só a chave já criada anda (chamado após resultados).
 */
export async function syncStageBuiltGames({ tournamentId, modalityId, confirm = false }, actor) {
  const c = await contexto({ tournamentId, modalityId, force: confirm });
  if (confirm) {
    if (c.tournament?.results_locked) throw new Error(t('Torneio bloqueado: desbloqueie as alterações para gerar o mata-mata.'));
    const primeiroKo = c.stages.findIndex(isKo);
    const alimenta = primeiroKo > 0 ? feederIndexOf(c.stages, primeiroKo) : -1;
    if (alimenta >= 0 && c.notClosed[alimenta]) throw new Error(c.notClosed[alimenta]);
    if (c.missingPicks > 0) {
      throw new Error(t('Escolha quem entra a dedo nas vagas do mata-mata ({n} vaga(s) sem nome ou com inscrição que não está mais ativa).', { n: c.missingPicks }));
    }
    const escolhidos = pickedIds(c.stages);
    const jogaramAntes = c.stages.some((s, i) => !isKo(s) && (c.matchesByStage[i] || [])
      .some((m) => [...(m.side_a_ids || []), ...(m.side_b_ids || [])].some((id) => escolhidos.has(id))));
    if (jogaramAntes) throw new Error(t('Quem entra a dedo no mata-mata não pode ter jogado as etapas anteriores. Troque a escolha em Modalidades.'));
  }
  const { plan } = c;
  if (!plan.create.length && !plan.update.length && !plan.remove.length) {
    return { created: 0, updated: 0, removed: 0, waiting: plan.waiting, scheduleWarnings: [] };
  }
  const ctx = { tournamentId, modalityId, modality: c.modality };
  const novos = plan.create.map((j) => payloadDe(j, ctx));
  // Agenda os jogos de verdade depois do último horário já usado.
  const usados = Object.values(c.matchesByStage).flat().map((m) => (typeof m.slot === 'number' ? m.slot : -1)).filter((s) => s >= 0);
  const agendaveis = novos.filter((p) => p.status !== MATCH_STATUS.WALKOVER);
  let scheduleWarnings = [];
  if (agendaveis.length) {
    const { byMatchId, warnings } = assignSchedule(agendaveis, c.modality || {}, {
      fallbackDate: c.tournament?.starts_at || null,
      slotOffset: usados.length ? Math.max(...usados) + 1 : 0,
    });
    novos.forEach((p) => {
      const s = byMatchId.get(p.id);
      if (s) Object.assign(p, { court: s.court, court_index: s.court_index, slot: s.slot, scheduled_at: s.scheduled_at });
    });
    scheduleWarnings = warnings;
  }
  const batch = writeBatch(db);
  novos.forEach((p) => batch.set(doc(db, COL, p.id), p));
  plan.update.forEach((j) => batch.update(doc(db, COL, j.id), {
    side_a: j.a.length ? j.a.join('+') : null,
    side_b: j.b.length ? j.b.join('+') : null,
    side_a_ids: j.a,
    side_b_ids: j.b,
    status: j.bye ? MATCH_STATUS.WALKOVER : MATCH_STATUS.SCHEDULED,
    winner_side: null,
    walkover: null,
    games: [],
    updated_at: serverTimestamp(),
  }));
  plan.remove.forEach((j) => batch.delete(doc(db, COL, j.id)));
  await batch.commit();
  await createAuditLog({
    action: 'stage_built_synced',
    actor,
    details: {
      tournament_id: tournamentId,
      modality_id: modalityId,
      confirm,
      created: novos.length,
      updated: plan.update.length,
      removed: plan.remove.length,
    },
  });
  return { created: novos.length, updated: plan.update.length, removed: plan.remove.length, waiting: plan.waiting, scheduleWarnings };
}

/**
 * Mata-mata como 1ª etapa: sorteia os cabeças (nível primeiro, sorteio entre
 * quem empata), refaz as rodadas automáticas para o número real de inscritos
 * e cria os jogos da 1ª rodada (byes já andam).
 */
export async function drawStageBuiltKnockout({ tournamentId, modalityId, seed, replacesKnownMatches = false }, actor) {
  const modality = await getModality(modalityId);
  if (!modality) throw new Error(t('Modalidade não encontrada.'));
  if (modality.tournament_id !== tournamentId) throw new Error(t('Modalidade não pertence ao torneio.'));
  const stages = normalizePhases(modality.stages);
  if (!isStageBuilt(stages) || !isKo(stages[0])) throw new Error(t('Esta modalidade não começa pelo mata-mata montado.'));
  const tournament = await tournamentOf(tournamentId);
  if (tournament?.results_locked) throw new Error(t('Torneio bloqueado: desbloqueie as alterações para sortear.'));

  const todos = await listAllMatchesForModality(modalityId);
  const veredito = canDiscardStageMatches(todos, { acknowledged: replacesKnownMatches === true });
  if (!veredito.allowed) throw new Error(veredito.reason);
  if (todos.some(isLockedStageGame) && replacesKnownMatches !== true) {
    throw new Error(t('O mata-mata já tem jogo em andamento. Recarregue a página antes de sortear de novo.'));
  }

  const escolhidos = pickedIds(stages);
  const entrants = (await getFirstPhaseEntrants(modalityId, modality)).filter((e) => !escolhidos.has(e.id));
  if (entrants.length < 2) throw new Error(t('São precisos ao menos 2 inscritos para sortear a chave.'));
  const ordem = orderSeedEntrants(entrants, seed || `${tournamentId}_${modalityId}_${Date.now()}`);

  const refeitas = refreshAutoRounds(stages, { expected: ordem.length, koFirst: true });
  const { errors } = validateStageLinks(refeitas, {});
  if (errors?.length) {
    throw new Error(t('As ligações do mata-mata não cabem em {n} inscritos: {problema} Ajuste o mata-mata em Modalidades.', { n: ordem.length, problema: errors[0] }));
  }
  await updateModality(modalityId, { stages: refeitas, stage_seeds: ordem.map((e) => e.id) }, actor);

  if (todos.length) {
    const batch = writeBatch(db);
    todos.forEach((m) => batch.delete(doc(db, COL, m.id)));
    await batch.commit();
  }
  const res = await syncStageBuiltGames({ tournamentId, modalityId }, actor);
  return { ...res, seeded: ordem.length };
}
