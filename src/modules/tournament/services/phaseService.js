/**
 * Serviço de fases (multi-fase) de uma modalidade.
 *
 * Orquestra, com I/O no Firestore:
 *  - a montagem dos "entrants" da 1ª fase a partir das inscrições confirmadas
 *    (lista única — a inscrição é feita na modalidade);
 *  - a divisão em grupos equilibrados (sorteio) ou a montagem manual;
 *  - a geração e persistência dos jogos de cada fase (por grupo/chave);
 *  - a PROGRESSÃO entre fases: classifica os grupos, escolhe os classificados,
 *    forma os entrants da próxima fase (fundindo grupos, formando duplas, etc.)
 *    e gera os jogos seguintes.
 *
 * Toda a matemática vem dos módulos puros e testados (grouping, phases,
 * phaseDraw, phaseProgression). Aqui só há leitura/escrita e auditoria.
 *
 * IMPORTANTE: este serviço é usado apenas pela funcionalidade multi-fase (atrás
 * da feature flag). O fluxo de fase única existente (drawService/matchService)
 * permanece intacto e inalterado.
 */

import {
  collection,
  doc,
  getDocs,
  query,
  where,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { db } from '@/core/config/firebase';
import { createAuditLog } from '@/core/services/auditService';
import { isActiveRegistration } from '../domain/checkin.js';
import {
  MODALITY_FORMAT,
  GENDER_CATEGORY,
  COMPETITION_GENDER,
  PHASE_BRACKET_SEEDING,
  TOURNAMENT_STAGE_TYPE,
  TOURNAMENT_STAGE_TYPE_LABELS,
  MATCH_STATUS,
} from '../domain/constants.js';
import { combinedStrength } from '../domain/seeding.js';
import { registrationLevelMeta } from '../domain/modalityLevel.js';
import { normalizePhases, BRACKET_FORMATS } from '../domain/phases.js';
import { drawGroups } from '../domain/grouping.js';
import { buildPhaseDraw } from '../domain/phaseDraw.js';
import { nextPhaseNeedsDraw, rankEntrantsInGroup } from '../domain/phaseProgression.js';
import { logger } from '@/core/lib/logger';
import { effectiveTiebreakOrder } from '../domain/tournamentTiebreak.js';
import { phaseDrawIssues, previewPhaseAdvance } from '../domain/phaseAdvancePreview.js';
import { getMatchResult, resolveStageScoringConfig } from '../domain/scoring.js';
import { stageFormatCompatibility } from '../domain/formatExplain.js';
import { etapasProgress } from '../domain/americanoEtapas.js';
import {
  americanoComplementGameOf, americanoMissingPairs, COMPLEMENT_OPPONENTS, COMPLEMENT_STAGE_TYPES, EXCEPTION_KIND,
  normalizeExceptions, planComplementMatches, WITHDRAWAL_MODE, WITHDRAWAL_STAGE_TYPES, withdrawalModesFor,
} from '../domain/americanoExceptions.js';
import {
  phaseExceptionOptions, phaseSkip, planLateArrival, planSubstitutes, planWithdrawal, reserveIds,
  sidesWithSubstitutes, stagesWithLateArrival, stagesWithWithdrawal, withdrawalCandidates, withdrawalOf,
} from '../domain/phaseExceptions.js';
import { phaseStandings } from '../domain/phaseStandings.js';
import { assignSchedule } from '../domain/scheduling.js';
import { listRegistrations } from './registrationService.js';
import { getModality, updateModality } from './modalityService.js';
import { getTournament } from './tournamentService.js';
import {
  persistMatches, listMatches, listAllMatchesForModality, assertCanDiscardStageMatches,
} from './matchService.js';
import { planDirectEntries } from '../domain/directEntry.js';
import { KNOCKOUT_ROUND, isStageBuilt } from '../domain/stageBuilderConfig.js';
import { feederIndexOf, isLockedStageGame, pickedIds, validateStageLinks } from '../domain/stageBuilder.js';
import { refreshAutoRounds } from '../domain/stageBuilderEdit.js';
import { headToHeadFromMatches } from '../domain/ranking.js';
import { t } from '@/core/i18n';
import { isDefaultSport, sportField, sportOf } from '@/core/domain/sports';

const GROUPS_COL = 'tournament_groups';

/* --------------------------- entrants & metadados ------------------------ */

/** Bucket de gênero competitivo de uma inscrição: 'male' | 'female' | null. */
function genderBucketOf(reg, modality) {
  if (modality.gender_category === GENDER_CATEGORY.MALE) return 'male';
  if (modality.gender_category === GENDER_CATEGORY.FEMALE) return 'female';
  const a = reg.player_a_competition_gender || null;
  if (modality.format !== MODALITY_FORMAT.DOUBLES) {
    if (a === COMPETITION_GENDER.MALE) return 'male';
    if (a === COMPETITION_GENDER.FEMALE) return 'female';
    return null;
  }
  const b = reg.player_b_competition_gender || null;
  if (a && b && a === b) return a === COMPETITION_GENDER.MALE ? 'male' : 'female';
  return null;
}

/** Converte uma inscrição confirmada em um entrant da 1ª fase. */
function registrationToEntrant(reg, modality) {
  // Inscrição-EQUIPE: o participante é a equipe inteira. Não há nível/gênero
  // de jogador para equilibrar — o rótulo é o nome da equipe.
  if (modality?.team_config || reg.kind === 'team') {
    return {
      id: reg.id,
      members: [reg.id],
      label: reg.team_name || reg.label || reg.id,
      gender: null,
      strength: -1,
    };
  }
  // O nível é o do ESPORTE da modalidade (docs/62 §5I).
  const strength = combinedStrength(
    registrationLevelMeta(modality, reg, { doubles: modality.format === MODALITY_FORMAT.DOUBLES }),
    { useUnified: !isDefaultSport(modality) },
  );
  return {
    id: reg.id,
    members: [reg.id],
    label: reg.label || reg.player_a_name || reg.id,
    gender: genderBucketOf(reg, modality),
    strength,
  };
}

/** Metadados por id de inscrição (gênero/nível) para o equilíbrio da Americana. */
function buildPlayerMetaByMember(entrants) {
  const meta = {};
  entrants.forEach((e) => {
    (e.members || []).forEach((m) => {
      meta[m] = {
        gender: e.gender === 'male' ? 1 : e.gender === 'female' ? 0 : null,
        level: Number.isFinite(e.strength) && e.strength >= 0 ? e.strength : null,
      };
    });
  });
  return meta;
}

/* ------------------------------- grupos ---------------------------------- */

/** Lê os grupos persistidos de uma fase (com a estrutura de entrants). */
export async function listPhaseGroups(modalityId, stageIndex) {
  const q = query(
    collection(db, GROUPS_COL),
    where('modality_id', '==', modalityId),
    where('stage_index', '==', Number(stageIndex)),
  );
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => d.data())
    .sort((a, b) => (a.group_index ?? 0) - (b.group_index ?? 0));
}

/** Reconstrói os entrants de um grupo persistido (com fallback p/ legado). */
function groupEntrants(group) {
  if (Array.isArray(group.entrants) && group.entrants.length > 0) return group.entrants;
  // Compat: grupos antigos só têm `participants` (ids individuais).
  return (group.participants || []).map((id) => ({ id, members: [id] }));
}

/**
 * Move um participante (entrant) de um grupo para outro NESTA fase, mantendo a
 * composição dos demais grupos, e regenera os jogos da fase com a nova divisão.
 * Os placares já lançados nesta fase são perdidos (os jogos são refeitos).
 *
 * @param {object} params
 * @param {string} params.tournamentId
 * @param {string} params.modalityId
 * @param {number} params.stageIndex
 * @param {string} params.entrantId   id do entrant a mover (membro individual ou dupla)
 * @param {string} params.toGroupName grupo de destino
 * @param {object} actor
 */
export async function movePhaseEntrantBetweenGroups(params, actor) {
  const { tournamentId, modalityId, stageIndex, entrantId, toGroupName } = params;
  const persisted = await listPhaseGroups(modalityId, stageIndex);
  if (persisted.length === 0) throw new Error(t('Nenhum grupo sorteado nesta fase.'));

  const rebuilt = persisted.map((g) => ({ name: g.name, entrants: [...groupEntrants(g)] }));
  const target = rebuilt.find((g) => g.name === toGroupName);
  if (!target) throw new Error(t('Grupo de destino não encontrado.'));

  const source = rebuilt.find((g) => g.entrants.some((e) => e.id === entrantId));
  if (!source) throw new Error(t('Participante não encontrado nos grupos desta fase.'));
  if (source.name === toGroupName) return { moved: false };

  const moving = source.entrants.find((e) => e.id === entrantId);
  source.entrants = source.entrants.filter((e) => e.id !== entrantId);
  target.entrants.push(moving);

  const allEntrants = rebuilt.flatMap((g) => g.entrants);

  // Regenera os jogos desta fase mantendo a nova composição (manualGroups).
  const result = await runPhaseDraw(
    {
      tournamentId,
      modalityId,
      stageIndex,
      manualGroups: rebuilt,
      entrants: allEntrants,
      // A tela confirma em diálogo próprio ("Mover participante e refazer os
      // jogos?") e o serviço acabou de LER os jogos desta fase para
      // reconstruir os grupos: o estado é conhecido.
      replacesKnownMatches: true,
    },
    actor,
  );

  await createAuditLog({
    action: 'group_participant_moved',
    actor,
    details: {
      tournament_id: tournamentId,
      modality_id: modalityId,
      stage_index: stageIndex,
      entrant_id: entrantId,
      from_group: source.name,
      to_group: toGroupName,
      multi_phase: true,
    },
  });

  return { moved: true, groups: result.groups.length, matches: result.matches };
}

/* ------------------------- entrants da 1ª fase --------------------------- */

/**
 * Entrants da 1ª fase a partir das inscrições confirmadas (lista única).
 * @param {string} modalityId
 * @param {object} modality
 * @returns {Promise<object[]>}
 */
export async function getFirstPhaseEntrants(modalityId, modality) {
  const { first } = await planPhaseEntries(modalityId, modality);
  return first;
}

/**
 * Quem entra em CADA fase, resolvendo a entrada direta.
 *
 * Quem foi marcado para entrar direto numa fase à frente **não entra na
 * primeira** — se entrasse, ele jogaria a fase que a configuração mandou
 * pular. É a única forma de "pular uma fase" existir de verdade: a exclusão
 * acontece aqui, na origem, e não como um remendo em cada tela.
 *
 * @returns {{ first: object[], byPhase: Map<number, object[]>, warnings: Array }}
 */
/** Os inscritos ativos já como entrants (nível do esporte, gênero, rótulo). */
export function entrantsOfRegistrations(registrations, modality) {
  return (registrations || []).filter(isActiveRegistration).map((r) => registrationToEntrant(r, modality));
}

export async function planPhaseEntries(modalityId, modality) {
  const regs = await listRegistrations(modalityId);
  const active = regs.filter(isActiveRegistration);
  const entrants = active.map((r) => registrationToEntrant(r, modality));
  const phases = normalizePhases(modality?.stages);
  const plano = planDirectEntries(entrants, phases);
  return {
    first: plano.byPhase.get(0) || entrants,
    byPhase: plano.byPhase,
    warnings: plano.warnings,
  };
}

/* --------------------------- persistência -------------------------------- */

async function deletePhaseGroups(batch, modalityId, stageIndex) {
  const q = query(
    collection(db, GROUPS_COL),
    where('modality_id', '==', modalityId),
    where('stage_index', '==', Number(stageIndex)),
  );
  const snap = await getDocs(q);
  snap.docs.forEach((d) => batch.delete(d.ref));
}

/** Grava os grupos (com entrants) de uma fase. */
async function writePhaseGroups(tournamentId, modalityId, stageIndex, groups) {
  const batch = writeBatch(db);
  await deletePhaseGroups(batch, modalityId, stageIndex);
  groups.forEach((g, i) => {
    const id = doc(collection(db, GROUPS_COL)).id;
    batch.set(doc(db, GROUPS_COL, id), {
      id,
      tournament_id: tournamentId,
      modality_id: modalityId,
      stage_index: Number(stageIndex),
      group_index: i,
      name: g.name,
      entrants: g.entrants.map((e) => ({
        id: e.id,
        members: e.members || [e.id],
        label: e.label || e.id,
        gender: e.gender ?? null,
        strength: Number.isFinite(e.strength) ? e.strength : -1,
      })),
      // Lista achatada de ids para leitores genéricos (compat).
      participants: g.entrants.flatMap((e) => e.members || [e.id]),
      created_at: serverTimestamp(),
    });
  });
  await batch.commit();
}

/**
 * Gera (ou regenera) os grupos e os jogos de UMA fase.
 *
 * @param {object} params
 * @param {string} params.tournamentId
 * @param {string} params.modalityId
 * @param {number} params.stageIndex
 * @param {string} [params.seed]
 * @param {Array<{ name: string, entrants: object[] }>} [params.manualGroups] grupos montados manualmente
 * @param {Array<object>} [params.entrants] entrants já conhecidos (p/ fases > 0)
 * @param {boolean} [params.ordered] chave por ordem (progressão entre fases)
 * @param {object} actor
 */
export async function runPhaseDraw(params, actor) {
  const {
    tournamentId, modalityId, stageIndex, seed: providedSeed, manualGroups,
    replacesKnownMatches,
  } = params;
  const modality = await getModality(modalityId);
  if (!modality) throw new Error(t('Modalidade não encontrada.'));
  if (modality.tournament_id !== tournamentId) throw new Error(t('Modalidade não pertence ao torneio.'));

  const lockCheck = await getTournament(tournamentId);
  if (lockCheck?.results_locked) {
    throw new Error(t('Torneio bloqueado: desbloqueie as alterações para sortear.'));
  }

  // ⚠️ Sortear APAGA os jogos da fase — ver `assertCanDiscardStageMatches`.
  // A fase seguinte, gerada por `advanceToNextPhase`, nasce vazia: ali o
  // reconhecimento vem do próprio avanço, que só roda com a fase anterior
  // inteira decidida.
  await assertCanDiscardStageMatches(modalityId, stageIndex, {
    acknowledged: replacesKnownMatches === true,
  });

  const phases = normalizePhases(modality.stages);
  const phase = phases[stageIndex];
  if (!phase) throw new Error(t('Fase não encontrada na modalidade.'));

  const isTeam = Boolean(modality.team_config);
  if (isTeam && (
    phase.type === TOURNAMENT_STAGE_TYPE.AMERICANO
    || phase.type === TOURNAMENT_STAGE_TYPE.MEXICANO
    || phase.type === TOURNAMENT_STAGE_TYPE.AMERICANO_ETAPAS
  )) {
    throw new Error(
      t('Americano e Mexicano são rotações de duplas entre atletas e não valem para modalidades de equipes. Escolha Pontos corridos, Fase de grupos, Chaves, Dupla eliminação ou Sistema suíço.'),
    );
  }
  const compat = stageFormatCompatibility(modality.format, phase.type);
  if (!compat.compatible) throw new Error(compat.reason);

  // Entrants: explícitos (fases > 0), ou das inscrições (1ª fase).
  // MONTADA POR ETAPAS (docs/26 §32): a rodada de mata-mata não se sorteia
  // aqui — cada jogo nasce quando os dois lados estão definidos.
  const montada = isStageBuilt(modality.stages);
  if (phase.type === KNOCKOUT_ROUND) {
    throw new Error(t('O mata-mata montado por etapas não se sorteia por aqui: use “Sortear a chave” na 1ª rodada; depois dos grupos ele é montado sozinho.'));
  }
  let entrants = params.entrants;
  if (!entrants) {
    if (stageIndex === 0) {
      entrants = await getFirstPhaseEntrants(modalityId, modality);
      // Quem foi escolhido a dedo para uma rodada à frente não joga a 1ª etapa.
      if (montada) {
        const dedo = pickedIds(phases);
        entrants = entrants.filter((e) => !dedo.has(e.id));
      }
    } else {
      throw new Error(t('Defina os classificados desta fase avançando a fase anterior.'));
    }
  }
  if (entrants.length < 2) throw new Error(t('São necessários ao menos 2 participantes confirmados.'));

  const seed = providedSeed || `${tournamentId}_${modalityId}_${stageIndex}_${Date.now()}`;

  // Forma os grupos: manual (validado) ou sorteio equilibrado.
  let groups;
  if (phase.type === TOURNAMENT_STAGE_TYPE.AMERICANO_ETAPAS) {
    // Americano em etapas: os grupos são do próprio formato (refeitos a cada
    // etapa). Todos entram num pote só, e o sorteio monta a 1ª etapa.
    groups = [{ name: null, entrants }];
  } else if (manualGroups && manualGroups.length > 0) {
    groups = manualGroups;
  } else {
    groups = drawGroups(entrants, {
      mode: phase.division_mode,
      groupCount: phase.group_count,
      maxPerGroup: phase.max_per_group,
      // Tamanhos escritos à mão pelo organizador (vazio ⇒ equilíbrio automático).
      customSizes: phase.custom_group_sizes,
      seed,
    });
  }

  // Confere se cada grupo comporta o formato escolhido (mensagem clara).
  const drawIssues = phaseDrawIssues(phase, groups, { isTeam });
  if (drawIssues.length > 0) {
    const label = TOURNAMENT_STAGE_TYPE_LABELS[phase.type] || phase.type;
    throw new Error(
      t('Não é possível sortear esta fase ({label}): {problema}. Ajuste o número de grupos, o número de inscritos ou o formato da fase.', { label, problema: drawIssues[0] }),
    );
  }

  // Montada por etapas e esta é a etapa que ALIMENTA o mata-mata: agora o
  // número real de grupos é conhecido. As rodadas ligadas automaticamente são
  // refeitas por ele; as ligadas à mão são conferidas e, se não couberem, o
  // sorteio para antes de gravar qualquer coisa. Jogos de mata-mata sem
  // resultado saem (a chave renasce do novo sorteio); com resultado, nada sai.
  let etapasRefeitas = null;
  const koDepois = [];
  if (montada) {
    const primeiroKo = phases.findIndex((s) => s.type === KNOCKOUT_ROUND);
    if (primeiroKo > stageIndex) {
      const outros = (await listAllMatchesForModality(modalityId))
        .filter((m) => phases[m.stage_index ?? 0]?.type === KNOCKOUT_ROUND);
      if (outros.some(isLockedStageGame)) {
        throw new Error(t('O mata-mata já tem jogo com resultado: sortear esta etapa de novo apagaria a chave. Desfaça aqueles resultados antes.'));
      }
      koDepois.push(...outros);
    }
    if (primeiroKo > stageIndex && feederIndexOf(phases, primeiroKo) === stageIndex) {
      const reais = { [stageIndex]: groups.length };
      const refeitas = refreshAutoRounds(phases, { groupCount: groups.length, expected: entrants.length });
      const { errors } = validateStageLinks(refeitas, { groupCounts: reais });
      if (errors.length) {
        throw new Error(t('As ligações do mata-mata não cabem neste sorteio ({n} grupo(s)): {problema} Ajuste o mata-mata em Modalidades.', { n: groups.length, problema: errors[0] }));
      }
      if (refeitas !== phases) etapasRefeitas = refeitas;
    }
  }

  const playerMetaByMember = buildPlayerMetaByMember(entrants);
  const draw = buildPhaseDraw(phase, groups, {
    seed,
    playerMetaByMember,
    ordered: Boolean(params.ordered),
    seedCount: params.seedCount,
  });

  const tournament = await getTournament(tournamentId);

  // Agenda esta fase APÓS as fases anteriores (não sobrepõe os horários/quadras
  // já usados pelas fases precedentes da mesma modalidade).
  let slotOffset = 0;
  if (stageIndex > 0) {
    const earlier = (await listAllMatchesForModality(modalityId)).filter(
      (m) => (m.stage_index ?? 0) < stageIndex && typeof m.slot === 'number',
    );
    if (earlier.length > 0) slotOffset = Math.max(...earlier.map((m) => m.slot)) + 1;
  }

  if (etapasRefeitas) await updateModality(modalityId, { stages: etapasRefeitas }, actor);
  if (koDepois.length) {
    const lote = writeBatch(db);
    koDepois.forEach((m) => lote.delete(doc(db, 'tournament_matches', m.id)));
    await lote.commit();
  }

  // Persiste os jogos (sem deixar persistMatches mexer nos grupos — gravamos a
  // estrutura rica de grupos nós mesmos logo abaixo).
  const { scheduleWarnings } = await persistMatches(
    tournamentId,
    modalityId,
    stageIndex,
    { ...draw, groups: undefined },
    actor,
    {
      schedulingConfig: modality,
      fallbackDate: tournament?.starts_at || null,
      slotOffset,
      teamConfrontation: isTeam,
    },
  );

  // Persiste os grupos só quando há subdivisão real (mais de 1 grupo).
  if (groups.length > 1) {
    await writePhaseGroups(tournamentId, modalityId, stageIndex, groups);
  } else {
    const batch = writeBatch(db);
    await deletePhaseGroups(batch, modalityId, stageIndex);
    await batch.commit();
  }

  await createAuditLog({
    action: 'tournament_groups_set',
    actor,
    details: {
      tournament_id: tournamentId,
      modality_id: modalityId,
      stage_index: stageIndex,
      groups: groups.length,
      manual: Boolean(manualGroups && manualGroups.length > 0),
    },
  });

  return { groups, matches: draw.matches.length, scheduleWarnings: scheduleWarnings || [] };
}

/**
 * Avança para a PRÓXIMA fase: classifica os grupos da fase atual, escolhe os
 * classificados, forma os entrants da próxima fase e gera seus jogos.
 *
 * @param {object} params
 * @param {string} params.tournamentId
 * @param {string} params.modalityId
 * @param {number} params.stageIndex fase atual (a que será classificada)
 * @param {string} [params.seed]
 * @param {object} actor
 */
export async function advanceToNextPhase(params, actor) {
  const { tournamentId, modalityId, stageIndex, seed: providedSeed } = params;
  const modality = await getModality(modalityId);
  if (!modality) throw new Error(t('Modalidade não encontrada.'));
  const tournament = await getTournament(tournamentId);

  const phases = normalizePhases(modality.stages);
  const prevPhase = phases[stageIndex];
  const nextPhase = phases[stageIndex + 1];
  if (!prevPhase) throw new Error(t('Fase atual não encontrada.'));
  if (!nextPhase) throw new Error(t('Esta já é a última fase — não há próxima fase para gerar.'));
  // Montada por etapas: o mata-mata nasce jogo a jogo, pelas ligações.
  if (nextPhase.type === KNOCKOUT_ROUND) {
    const { syncStageBuiltGames } = await import('./stageBuiltService.js');
    return syncStageBuiltGames({ tournamentId, modalityId, confirm: true }, actor);
  }

  const matches = await listMatches(modalityId, stageIndex);
  const falta = stageNotClosedReason(prevPhase, matches);
  if (falta) throw new Error(falta);
  const groupsRanked = await rankStageGroups({ modality, tournament, stageIndex, phase: prevPhase, matches });

  const seed = providedSeed || `${tournamentId}_${modalityId}_${stageIndex + 1}_${Date.now()}`;
  // Quem entra DIRETO na próxima fase (pulou as anteriores).
  const { byPhase: entradasPorFase } = await planPhaseEntries(modalityId, modality);
  const directEntrants = entradasPorFase.get(stageIndex + 1) || [];
  return finishPhaseAdvance({
    tournamentId, modalityId, stageIndex, modality, prevPhase, nextPhase, groupsRanked, seed, directEntrants,
  }, actor);
}

/**
 * Depois de cada resultado: se a fase acabou e a próxima NÃO pede sorteio
 * (`nextPhaseNeedsDraw`), ela é gerada sozinha, do jeito definido em
 * Modalidades — o mesmo `advanceToNextPhase` do botão. Nunca regera uma fase
 * que já tem jogo, e falha não derruba o resultado: o botão segue na tela.
 * O mata-mata montado anda pelo `syncStageBuiltGames`, não por aqui.
 */
export async function autoAdvancePhaseIfReady({ tournamentId, modalityId, stageIndex = 0 }, actor) {
  try {
    const modality = await getModality(modalityId);
    const phases = normalizePhases(modality?.stages || []);
    const prox = phases[stageIndex + 1];
    if (!prox || prox.type === KNOCKOUT_ROUND || phases[stageIndex]?.type === KNOCKOUT_ROUND) return null;
    if (nextPhaseNeedsDraw(prox)) return { needsDraw: true };
    const [atuais, seguintes, tournament] = await Promise.all([
      listMatches(modalityId, stageIndex), listMatches(modalityId, stageIndex + 1), getTournament(tournamentId),
    ]);
    if (seguintes.length || tournament?.results_locked) return null;
    if (stageNotClosedReason(phases[stageIndex], atuais)) return null;
    // ponytail: dois resultados finais ao mesmo tempo podem gerar duas vezes;
    // o segundo regrava a mesma fase (runPhaseDraw substitui), sem duplicar.
    return await advanceToNextPhase({ tournamentId, modalityId, stageIndex }, actor);
  } catch (err) {
    logger.warn('Geração automática da próxima fase falhou', err);
    return { error: true };
  }
}

/**
 * A fase pode ser classificada? A mensagem do que falta, ou `null`.
 * A MESMA conferência do "Gerar próxima fase" e do mata-mata montado.
 */
export function stageNotClosedReason(phase, matches) {
  if (!matches?.length) return t('Sorteie e dispute a fase atual antes de avançar.');
  const undecided = matches.filter((m) => m.status !== 'finished' && m.status !== 'walkover');
  if (undecided.length > 0) {
    return t('Conclua todos os jogos da fase atual ({n} pendente(s)).', { n: undecided.length });
  }
  // Americano com a exceção do complemento: a dupla que ficou de fora ainda
  // não jogou o jogo dela. Avançar agora a deixaria com um jogo a menos.
  const complemento = americanoComplementGameOf(phase);
  const desistiram = withdrawalOf(phase)?.entrants || [];
  if (complemento && americanoMissingPairs(matches, { withdrawn: desistiram }).some((f) => !f.covered)) {
    return t('Gere e jogue o jogo de complemento (a exceção do Americano) antes de gerar a próxima fase.');
  }
  // Americano em etapas: entre uma etapa e a próxima não há jogo pendente, e
  // a fase ainda não acabou. A próxima fase só sai depois da ÚLTIMA etapa.
  if (phase?.type === TOURNAMENT_STAGE_TYPE.AMERICANO_ETAPAS) {
    const prog = etapasProgress(matches, phase);
    if (!prog.completa) {
      return t('Jogue as {total} etapas antes de gerar a próxima fase (a fase está na etapa {atual}).', { total: prog.total, atual: prog.atual });
    }
  }
  return null;
}

/**
 * A classificação de cada grupo de uma fase JÁ FECHADA, no formato de
 * `previewPhaseAdvance` e de `resolveSource` (`{ index, name, ranked, headToHead }`).
 */
export async function rankStageGroups({ modality, tournament, stageIndex, phase, matches, registrations }) {
  const modalityId = modality.id;
  const prevPhase = phase;
  const scoringConfig = resolveStageScoringConfig(modality, tournament, stageIndex);
  const opcoesExcecao = phaseExceptionOptions(prevPhase);

  // Reconstrói os grupos da fase atual (ou um grupo único, se não houver subdivisão).
  // Americano em etapas: a classificação é UMA só, somando todas as etapas —
  // os grupos de cada etapa não classificam ninguém sozinhos.
  const tabelaUnica = prevPhase.type === TOURNAMENT_STAGE_TYPE.AMERICANO_ETAPAS;
  let storedGroups = tabelaUnica ? [] : await listPhaseGroups(modalityId, stageIndex);
  if (storedGroups.length === 0) {
    // Fase de grupo único: monta um grupo a partir dos ids dos jogos, enriquecendo
    // cada entrant com gênero/nível/rótulo das inscrições (essencial para a
    // classificação "melhor de cada gênero").
    const regs = registrations || await listRegistrations(modalityId);
    const entrantByReg = new Map(
      regs.map((r) => [r.id, registrationToEntrant(r, modality)]),
    );
    const ids = new Set();
    matches.forEach((m) => {
      (m.side_a_ids || []).forEach((id) => ids.add(id));
      (m.side_b_ids || []).forEach((id) => ids.add(id));
    });
    storedGroups = [
      {
        name: 'Grupo único',
        group_index: 0,
        entrants: [...ids].map((id) => entrantByReg.get(id) || { id, members: [id] }),
      },
    ];
  }

  // Classifica cada grupo a partir dos seus jogos.
  const groupsRanked = storedGroups.map((g, i) => {
    const entrants = groupEntrants(g);
    const memberSet = new Set(entrants.flatMap((e) => e.members || [e.id]));
    const groupMatches = tabelaUnica ? matches : matches.filter((m) => {
      if (m.group) return m.group === g.name;
      // grupo único: todos os jogos pertencem a ele
      return (m.side_a_ids || []).some((id) => memberSet.has(id));
    });
    return {
      index: i,
      name: g.name,
      ranked: rankEntrantsInGroup(entrants, groupMatches, scoringConfig, {
        teamConfig: modality.team_config || null,
        // A ordem dos critérios é a do TORNEIO (regras gerais), a mesma da tabela.
        tiebreakOrder: effectiveTiebreakOrder(tournament, prevPhase),
        // Exceções da fase: complemento do Americano e desistência (docs/61).
        ...opcoesExcecao,
      }),
      // O índice de confronto direto do grupo acompanha a classificação: é o
      // que permite o método "descartar o jogo contra o último" comparar
      // grupos de tamanhos diferentes sobre o mesmo número de partidas.
      headToHead: headToHeadFromMatches(groupMatches, scoringConfig, {
        skip: phaseSkip(groupMatches, scoringConfig, opcoesExcecao),
      }),
    };
  });
  return groupsRanked;
}

async function finishPhaseAdvance(input, actor) {
  const {
    tournamentId, modalityId, stageIndex, modality, prevPhase, nextPhase, groupsRanked, seed, directEntrants,
  } = input;

  // A PRÉVIA que a tela mostra e o AVANÇO que grava saem DAQUI, da mesma
  // chamada: o que foi anunciado é o que será gravado. Ver
  // `domain/phaseAdvancePreview.js` e o guarda em `core/guards/torneioRegras`.
  const preview = previewPhaseAdvance({
    rankedGroups: groupsRanked,
    prevPhase,
    nextPhase,
    seed,
    directEntrants,
    isTeam: Boolean(modality.team_config),
  });
  if (preview.blocked) throw new Error(preview.blocked.message);
  const { groups: nextGroups, entrants: nextEntrants, bracketSeeding } = preview;

  // Em chaves: "cruzado" (adjacente, A×B/C×D) ou "clássico" (cabeças-de-chave
  // espalhadas, com a ordem já preparada por colocação em buildNextPhaseEntrants).
  const nextIsBracket = BRACKET_FORMATS.has(nextPhase.type);
  const adjacent = nextIsBracket && bracketSeeding === PHASE_BRACKET_SEEDING.ADJACENT;
  const standardSeedCount = nextIsBracket && !adjacent ? nextEntrants.length : undefined;

  const result = await runPhaseDraw(
    {
      tournamentId,
      modalityId,
      stageIndex: stageIndex + 1,
      seed,
      entrants: nextEntrants,
      manualGroups: nextGroups,
      ordered: adjacent,
      seedCount: standardSeedCount,
      // Comportamento preservado: o avanço de fase já se comportava assim
      // antes desta trava, e mudá-lo aqui seria uma decisão à parte (ver
      // docs/27 — avançar duas vezes regrava a fase seguinte).
      replacesKnownMatches: true,
    },
    actor,
  );

  await createAuditLog({
    action: 'tournament_phase_advanced',
    actor,
    details: {
      tournament_id: tournamentId,
      modality_id: modalityId,
      from_stage: stageIndex,
      to_stage: stageIndex + 1,
      qualifiers: nextEntrants.length,
    },
  });

  return { nextStageIndex: stageIndex + 1, ...result };
}

/**
 * EXCEÇÃO DO AMERICANO — grava o jogo de complemento da dupla que a escala
 * deixou de fora (N ≡ 2 ou 3 mod 4). Quem entra e como conta vem da fase
 * (`stages[i].exceptions`); a classificação usada para "os dois últimos" é a
 * MESMA da tabela (`phaseStandings`), com todos os critérios de desempate.
 *
 * @param {{ tournamentId: string, modalityId: string, stageIndex: number, manualIds?: string[] }} params
 * @param {object} actor
 * @returns {Promise<{ created: number, scheduleWarnings: string[] }>}
 */
export async function createAmericanoComplement(params, actor) {
  const { tournamentId, modalityId, manualIds = [] } = params || {};
  const stageIndex = Number(params?.stageIndex) || 0;
  const modality = await getModality(modalityId);
  if (!modality) throw new Error(t('Modalidade não encontrada.'));
  if (modality.tournament_id !== tournamentId) throw new Error(t('Modalidade não pertence ao torneio.'));
  const tournament = await getTournament(tournamentId);
  if (tournament?.results_locked) {
    throw new Error(t('Torneio bloqueado: desbloqueie as alterações para gerar o jogo de complemento.'));
  }
  const phase = normalizePhases(modality.stages)[stageIndex];
  const excecao = americanoComplementGameOf(phase);
  if (!excecao) throw new Error(t('Esta fase não usa o jogo de complemento.'));

  const matches = await listMatches(modalityId, stageIndex);
  if (matches.length === 0) throw new Error(t('Faça o sorteio antes de gerar o jogo de complemento.'));
  const storedGroups = await listPhaseGroups(modalityId, stageIndex);
  const { groups } = phaseStandings({ modality, tournament, stageIndex, matches, storedGroups });
  // "Nível mais próximo": o mesmo `strength` que ordena os cabeças do sorteio.
  const levels = excecao.opponents === COMPLEMENT_OPPONENTS.LEVEL
    ? Object.fromEntries((await listRegistrations(modalityId)).map((r) => [String(r.id), registrationToEntrant(r, modality).strength]))
    : {};
  const plano = planComplementMatches({
    levels,
    matches,
    standings: groups.map((g) => g.ranked.map((e) => String(e.id))),
    rule: excecao.opponents,
    manual: manualIds,
    seed: `${modalityId}_${stageIndex}_complemento`,
    withdrawn: withdrawalOf(phase)?.entrants || [],
  });
  if (plano.error) throw new Error(t(plano.error));

  const payloads = plano.matches.map((m) => ({
    ...sportField(sportOf(modality)),
    id: doc(collection(db, 'tournament_matches')).id,
    tournament_id: tournamentId,
    modality_id: modalityId,
    stage_index: stageIndex,
    stage_type: phase.type,
    group: m.group || null,
    bracket: null,
    round: m.round,
    position: m.position,
    third_place: false,
    side_a: m.side_a.join('+'),
    side_b: m.side_b.join('+'),
    side_a_ids: m.side_a,
    side_b_ids: m.side_b,
    exception: { ...m.exception, count: excecao.count },
    games: [],
    walkover: null,
    status: MATCH_STATUS.SCHEDULED,
    scheduled_at: null,
    court: null,
    court_index: null,
    slot: null,
    result_recorded_at: null,
    created_at: serverTimestamp(),
    updated_at: serverTimestamp(),
  }));

  // Agenda depois do último horário usado, como o avanço de rodada.
  const slots = matches.map((m) => (typeof m.slot === 'number' ? m.slot : -1)).filter((s) => s >= 0);
  const { byMatchId, warnings } = assignSchedule(payloads, modality, {
    fallbackDate: tournament?.starts_at || null,
    slotOffset: slots.length ? Math.max(...slots) + 1 : 0,
  });
  payloads.forEach((p) => {
    const slot = byMatchId.get(p.id);
    if (slot) {
      Object.assign(p, {
        court: slot.court, court_index: slot.court_index, slot: slot.slot, scheduled_at: slot.scheduled_at,
      });
    }
  });

  const batch = writeBatch(db);
  payloads.forEach((p) => batch.set(doc(db, 'tournament_matches', p.id), p));
  await batch.commit();
  await createAuditLog({
    action: 'americano_complement_created',
    actor,
    details: {
      tournament_id: tournamentId,
      modality_id: modalityId,
      stage_index: stageIndex,
      created: payloads.length,
      opponents: excecao.opponents,
      count: excecao.count,
    },
  });
  return { created: payloads.length, scheduleWarnings: warnings || [] };
}

/**
 * EXCEÇÃO DE DESISTÊNCIA (docs/61) — quem desistiu no meio de pontos corridos
 * ou de grupos. Grava a exceção na fase e resolve os jogos que faltavam:
 * W.O. para quem ficou; o jogo entre dois que desistiram é apagado (nunca
 * aconteceu e ninguém vai jogá-lo). Só entra quem está nos jogos da fase com
 * a inscrição cancelada ou em desistência — o serviço confere de novo.
 *
 * `mode: null` tira a exceção (os W.O. já gravados ficam: são resultados).
 *
 * @param {{ tournamentId: string, modalityId: string, stageIndex: number, entrantIds?: string[], mode?: string|null }} params
 * @param {object} actor
 * @returns {Promise<{ walkovers: number, dropped: number }>}
 */
export async function setWithdrawalException(params, actor) {
  const { tournamentId, modalityId, entrantIds = [], mode = null, substitutes = {} } = params || {};
  const stageIndex = Number(params?.stageIndex) || 0;
  const modality = await getModality(modalityId);
  if (!modality) throw new Error(t('Modalidade não encontrada.'));
  if (modality.tournament_id !== tournamentId) throw new Error(t('Modalidade não pertence ao torneio.'));
  const tournament = await getTournament(tournamentId);
  if (tournament?.results_locked) {
    throw new Error(t('Torneio bloqueado: desbloqueie as alterações para registrar a desistência.'));
  }
  const phase = normalizePhases(modality.stages)[stageIndex];
  if (!phase || !WITHDRAWAL_STAGE_TYPES.includes(phase.type)) {
    throw new Error(t('A exceção de desistência vale só em pontos corridos, fase de grupos e Americano.'));
  }
  if (mode && !withdrawalModesFor(phase.type).includes(mode)) {
    throw new Error(t('Este jeito de tratar a desistência não vale neste formato.'));
  }
  const auditar = (details) => createAuditLog({
    action: 'format_exception_set',
    actor,
    details: { tournament_id: tournamentId, modality_id: modalityId, stage_index: stageIndex, kind: 'withdrawal', ...details },
  });

  if (!mode) {
    await updateModality(modalityId, { stages: stagesWithWithdrawal(modality.stages || [], stageIndex, null) }, actor);
    await auditar({ removed: true });
    return { walkovers: 0, dropped: 0 };
  }

  const matches = await listMatches(modalityId, stageIndex);
  const regs = await listRegistrations(modalityId);
  const candidatos = new Set(withdrawalCandidates(matches, regs).map((c) => c.id));
  const ids = [...new Set(entrantIds.map(String))];
  if (ids.length === 0) throw new Error(t('Escolha quem desistiu.'));
  if (ids.some((id) => !candidatos.has(id))) {
    throw new Error(t('Só entra na exceção quem está nos jogos desta fase com a inscrição cancelada ou em desistência.'));
  }

  if (mode === WITHDRAWAL_MODE.SUBSTITUTE) {
    // Americano: substituto (outro atleta do grupo, que não pontua) no lugar
    // de quem saiu, jogo a jogo. A escolha da tela é conferida de novo aqui.
    const trocas = planSubstitutes(matches, ids, substitutes, { reserves: reserveIds(matches, regs) });
    if (trocas.some((s) => !s.in)) {
      throw new Error(t('Não há atleta livre para substituir em todos os jogos que faltam.'));
    }
    const porJogo = new Map();
    trocas.forEach((s) => porJogo.set(s.matchId, [...(porJogo.get(s.matchId) || []), s]));
    const lote = writeBatch(db);
    porJogo.forEach((subs, matchId) => {
      const m = matches.find((x) => x.id === matchId);
      const lados = sidesWithSubstitutes(m, subs);
      lote.update(doc(db, 'tournament_matches', matchId), {
        ...lados,
        side_a: lados.side_a_ids.join('+'),
        side_b: lados.side_b_ids.join('+'),
        updated_at: serverTimestamp(),
      });
    });
    if (porJogo.size > 0) await lote.commit();
    await updateModality(modalityId, {
      stages: stagesWithWithdrawal(modality.stages || [], stageIndex, { mode, entrants: ids }),
    }, actor);
    await auditar({ mode, entrants: ids, substitutes: trocas.map((s) => ({ match: s.matchId, out: s.out, in: s.in })) });
    return { walkovers: 0, dropped: 0, substituted: trocas.length };
  }

  const plano = planWithdrawal(matches, ids);
  const scoringConfig = resolveStageScoringConfig(modality, tournament, stageIndex);
  const batch = writeBatch(db);
  plano.walkovers.forEach(({ id, side }) => {
    const r = getMatchResult({ games: [], walkover: side }, scoringConfig);
    batch.update(doc(db, 'tournament_matches', id), {
      games: [],
      walkover: side,
      wo_reason: 'withdrawal',
      status: MATCH_STATUS.WALKOVER,
      winner_side: side,
      sets_a: r.sets_a,
      sets_b: r.sets_b,
      result_recorded_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    });
  });
  plano.drop.forEach((id) => batch.delete(doc(db, 'tournament_matches', id)));
  if (plano.walkovers.length + plano.drop.length > 0) await batch.commit();

  await updateModality(modalityId, {
    stages: stagesWithWithdrawal(modality.stages || [], stageIndex, { mode, entrants: ids }),
  }, actor);
  await auditar({ mode, entrants: ids, walkovers: plano.walkovers.length, dropped: plano.drop });
  return { walkovers: plano.walkovers.length, dropped: plano.drop.length };
}

/**
 * EXCEÇÃO DE CHEGADA ATRASADA no Americano (docs/61 §7.2): quem chega na
 * rodada X tem substituto (que não pontua) nos jogos por jogar antes dela, e
 * a fase passa a classificar por média por jogo. Refaz do zero a cada
 * chamada (`planLateArrival`); `entrants` vazio tira a exceção e devolve ao
 * dono os jogos ainda não jogados.
 *
 * @param {{ tournamentId: string, modalityId: string, stageIndex: number, entrants?: Array<{ id: string, from_round: number }>, substitutes?: Record<string, string> }} params
 * @param {object} actor
 * @returns {Promise<{ substituted: number, restored: number }>}
 */
export async function setLateArrivalException(params, actor) {
  const { tournamentId, modalityId, substitutes = {} } = params || {};
  const stageIndex = Number(params?.stageIndex) || 0;
  const modality = await getModality(modalityId);
  if (!modality) throw new Error(t('Modalidade não encontrada.'));
  if (modality.tournament_id !== tournamentId) throw new Error(t('Modalidade não pertence ao torneio.'));
  const tournament = await getTournament(tournamentId);
  if (tournament?.results_locked) {
    throw new Error(t('Torneio bloqueado: desbloqueie as alterações para registrar a chegada atrasada.'));
  }
  const phase = normalizePhases(modality.stages)[stageIndex];
  if (!phase || !COMPLEMENT_STAGE_TYPES.includes(phase.type)) {
    throw new Error(t('A chegada atrasada vale só no Americano.'));
  }
  const matches = await listMatches(modalityId, stageIndex);
  if (matches.length === 0) throw new Error(t('Faça o sorteio antes de registrar a chegada atrasada.'));
  const regs = await listRegistrations(modalityId);
  const ativas = new Set(regs.filter(isActiveRegistration).map((r) => String(r.id)));
  const ultimaRodada = Math.max(0, ...matches.map((m) => Number(m.round) || 0));
  const entrants = normalizeExceptions([{ kind: EXCEPTION_KIND.LATE_ARRIVAL, entrants: params?.entrants || [] }])[0]?.entrants || [];
  if (entrants.some((e) => !ativas.has(e.id) || e.from_round > ultimaRodada)) {
    throw new Error(t('Escolha atletas inscritos nesta fase e uma rodada entre 2 e {n}.', { n: ultimaRodada }));
  }

  const { trocas, updates } = planLateArrival(matches, entrants, substitutes, reserveIds(matches, regs));
  if (trocas.some((s) => !s.in)) {
    throw new Error(t('Não há atleta livre para substituir em todos os jogos antes da chegada.'));
  }
  const lote = writeBatch(db);
  updates.forEach((u) => lote.update(doc(db, 'tournament_matches', u.matchId), {
    side_a_ids: u.side_a_ids,
    side_b_ids: u.side_b_ids,
    side_a: u.side_a_ids.join('+'),
    side_b: u.side_b_ids.join('+'),
    substitutes: u.substitutes,
    updated_at: serverTimestamp(),
  }));
  if (updates.length > 0) await lote.commit();
  await updateModality(modalityId, {
    stages: stagesWithLateArrival(modality.stages || [], stageIndex, entrants.length ? { entrants } : null),
  }, actor);
  await createAuditLog({
    action: 'format_exception_set',
    actor,
    details: {
      tournament_id: tournamentId,
      modality_id: modalityId,
      stage_index: stageIndex,
      kind: 'late_arrival',
      entrants,
      substitutes: trocas.map((s) => ({ match: s.matchId, out: s.out, in: s.in })),
    },
  });
  return { substituted: trocas.length, restored: Math.max(0, updates.length - new Set(trocas.map((s) => s.matchId)).size) };
}
