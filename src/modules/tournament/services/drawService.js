/**
 * Serviço de sorteio: orquestra a geração e persistência das chaves/grupos,
 * o equilíbrio das duplas/adversários (nível e gênero, dentro do possível) e o
 * agendamento automático dos jogos em quadras e horários.
 */

import {
  collection, doc, getDocs, query, where, writeBatch, serverTimestamp,
} from 'firebase/firestore';
import { db } from '@/core/config/firebase';
import { createAuditLog } from '@/core/services/auditService';
import { logger } from '@/core/lib/logger';
import { fetchSportLevelValues, fetchUnifiedLevelValues } from '@/modules/rating/services/unifiedLevelService';
import { isDefaultSport, sportOf } from '@/core/domain/sports';
import { generateDraw, buildGroupMatches, shuffle, seededRng } from '../domain/draw.js';
import { stageFormatCompatibility } from '../domain/formatExplain.js';
import { normalizePhase, plannedGroupCount } from '../domain/phases.js';
import { balancedParticipantOrder } from '../domain/seeding.js';
import { playerLevelRank, playerLevelValue, registrationLevelMeta } from '../domain/modalityLevel.js';
import { listRegistrations } from './registrationService.js';
import {
  persistMatches, clearStaleSingleGroupMarkers, assertCanDiscardStageMatches, listAllMatchesForModality,
} from './matchService.js';
import { planGroupSwap, rebuiltSwapMatch } from '../domain/groupSwap.js';
import { getModality } from './modalityService.js';
import { getTournament } from './tournamentService.js';
import {
  MODALITY_FORMAT,
  GENDER_CATEGORY,
  COMPETITION_GENDER,
  TOURNAMENT_STAGE_TYPE,
  PHASE_DIVISION_MODE,
} from '../domain/constants.js';
import { isActiveRegistration } from '../domain/checkin.js';
import { firstEtapaDraw } from '../domain/americanoEtapas.js';
import { americanoComplementOf } from '../domain/americanoExceptions.js';
import { t } from '@/core/i18n';

/**
 * Deriva o gênero competitivo de uma inscrição, dentro do que é conhecido:
 *  - Se a modalidade já é exclusivamente masculina/feminina, todas as duplas
 *    são desse gênero.
 *  - Caso contrário (aberta/mista), usa o gênero competitivo informado por
 *    jogador; em duplas só conclui quando ambos são do mesmo gênero conhecido.
 */
function deriveGender(reg, modality) {
  if (modality.gender_category === GENDER_CATEGORY.MALE) return COMPETITION_GENDER.MALE;
  if (modality.gender_category === GENDER_CATEGORY.FEMALE) return COMPETITION_GENDER.FEMALE;

  const a = reg.player_a_competition_gender || null;
  if (modality.format !== MODALITY_FORMAT.DOUBLES) return a;

  const b = reg.player_b_competition_gender || null;
  if (a && b && a === b) return a;
  return null; // misto ou desconhecido → preferência de gênero não se aplica
}

/**
 * Níveis dos inscritos na régua unificada, indexados por uid.
 *
 * Best-effort de propósito: qualquer falha de leitura devolve `null` e o
 * sorteio volta a usar o nível declarado — nunca impede um sorteio de
 * acontecer. Inscrições avulsas (sem conta) não têm uid e simplesmente ficam
 * sem nível na régua, caindo no caminho histórico.
 *
 * @param {Array<object>} registrations
 * @param {object} modality
 * @returns {Promise<Record<string, number>|null>}
 */
async function loadUnifiedLevels(registrations, modality) {
  try {
    const isDoubles = modality?.format === MODALITY_FORMAT.DOUBLES;
    const uids = [];
    registrations.forEach((r) => {
      if (r.player_a_user_id) uids.push(r.player_a_user_id);
      if (isDoubles && r.player_b_user_id) uids.push(r.player_b_user_id);
    });
    if (uids.length === 0) return null;
    // Todo sorteio de torneio forma confrontos; o rating de duplas é o que
    // descreve a força nesse contexto (simples só em modalidade individual).
    // Modalidade de OUTRO esporte: vale o nível declarado NAQUELE esporte; o
    // de pickleball (DUPR, rating, ELO) nunca entra (docs/62 §5I).
    if (!isDefaultSport(modality)) return await fetchSportLevelValues(uids, sportOf(modality));
    const side = isDoubles ? 'doubles' : 'singles';
    return await fetchUnifiedLevelValues(uids, { side });
  } catch (err) {
    logger.warn('[drawService] níveis unificados indisponíveis; usando o nível declarado', err);
    return null;
  }
}

/**
 * Monta os metadados (nível e gênero) de cada inscrição confirmada, para o
 * equilíbrio do sorteio.
 */
function buildMeta(registrations, modality, unifiedByUid = null) {
  // Nível na régua unificada. A 4ª prioridade (nível declarado) entra AQUI,
  // convertida para a MESMA régua — sem isso, um inscrito avulso (sem conta,
  // logo sem rating) perderia o nível que declarou e cairia para o fim da
  // ordenação como "desconhecido", mesmo tendo declarado ser avançado.
  const nivelDe = (uid, declarado) => {
    const v = uid && unifiedByUid ? unifiedByUid[uid] : null;
    if (Number.isFinite(v)) return v;
    return playerLevelValue(modality, declarado);
  };
  const isDoubles = modality.format === MODALITY_FORMAT.DOUBLES;
  // Em outro esporte o CÓDIGO não entra: a tabela de nivelamento é do
  // pickleball, e um id igual nas duas listas seria lido errado.
  const codigos = (reg) => registrationLevelMeta(modality, reg, { doubles: isDoubles });
  return registrations.map((reg) => ({
    id: reg.id,
    // nível declarado (caminho histórico, ainda usado quando não há conta)
    level: codigos(reg).level,
    partner_level: codigos(reg).partner_level,
    // nível na RÉGUA UNIFICADA (DUPR → plataforma → ELO → declarado)
    level_value: nivelDe(reg.player_a_user_id, reg.player_a_level),
    partner_level_value: isDoubles ? nivelDe(reg.player_b_user_id, reg.player_b_level) : null,
    gender: deriveGender(reg, modality),
  }));
}

/**
 * Metadados por jogador para o equilíbrio secundário da Americana (gênero e
 * nível). A inscrição é individual (Simples), então cada inscrição é um jogador.
 *  - gender: 1 (masculino), 0 (feminino) ou null (desconhecido/misto);
 *  - level: força numérica do nível (maior = mais forte) ou null.
 *
 * @param {Array<object>} registrations
 * @param {object} modality
 * @returns {Record<string, { gender: 0|1|null, level: number|null }>}
 */
function buildAmericanoPlayerMeta(registrations, modality, unifiedByUid = null) {
  const meta = {};
  // Se algum inscrito tem nível na régua unificada, ela vale para TODOS —
  // misturar índice 0..7 com 2.0–8.0 na mesma comparação inverteria a ordem
  // de força (qualquer 2.0 pareceria mais forte que um índice 7).
  const usaUnificada = Boolean(unifiedByUid)
    && registrations.some((r) => Number.isFinite(unifiedByUid[r.player_a_user_id]));
  registrations.forEach((reg) => {
    const g = deriveGender(reg, modality);
    let gender = null;
    if (g === COMPETITION_GENDER.MALE) gender = 1;
    else if (g === COMPETITION_GENDER.FEMALE) gender = 0;
    let level = null;
    if (usaUnificada) {
      const v = unifiedByUid[reg.player_a_user_id];
      // quem não tem rating entra pelo nível declarado, NA MESMA RÉGUA
      level = Number.isFinite(v) ? v : playerLevelValue(modality, reg.player_a_level);
    } else {
      const rank = playerLevelRank(modality, reg.player_a_level);
      level = rank >= 0 ? rank : null;
    }
    meta[reg.id] = { gender, level };
  });
  return meta;
}

/**
 * Executa o sorteio de uma determinada fase de uma modalidade.
 *
 * @param {object} params
 * @param {string} params.tournamentId
 * @param {string} params.modalityId
 * @param {number} params.stageIndex
 * @param {string} [params.seed] — semente do RNG; se ausente, gerada automaticamente
 * @param {Array<string>} [params.participantOrder] — ordem manual (sobrescreve registrations)
 * @param {object} actor
 * @returns {Promise<object>}
 */
export async function runDraw(params, actor) {
  const {
    tournamentId, modalityId, stageIndex, seed: providedSeed, participantOrder,
    replacesKnownMatches,
  } = params;
  const modality = await getModality(modalityId);
  if (!modality) throw new Error(t('Modalidade não encontrada.'));
  if (modality.tournament_id !== tournamentId) throw new Error(t('Modalidade não pertence ao torneio.'));
  const stage = modality.stages?.[stageIndex];
  if (!stage) throw new Error(t('Fase não encontrada na modalidade.'));

  const lockCheck = await getTournament(tournamentId);
  if (lockCheck?.results_locked) {
    throw new Error(t('Torneio bloqueado: desbloqueie as alterações para sortear.'));
  }

  // ⚠️ Sortear APAGA os jogos da fase. Se a tela não sabia que eles existiam
  // (a consulta falhou e a lista veio vazia), ela avisou que ia "gerar" — e
  // apagaria resultado já lançado. Ver `assertCanDiscardStageMatches`.
  await assertCanDiscardStageMatches(modalityId, stageIndex, {
    acknowledged: replacesKnownMatches === true,
  });

  // Modalidade de EQUIPES: o participante do sorteio é a EQUIPE (uma inscrição
  // com elenco). O motor de sorteio é o mesmo — só o que entra nele muda.
  const isTeam = Boolean(modality.team_config);

  // A estrutura escolhida precisa ser compatível com o formato de inscrição
  // (ex.: Americano exige inscrição Simples). Falha cedo com mensagem clara.
  if (isTeam && (
    stage.type === TOURNAMENT_STAGE_TYPE.AMERICANO
    || stage.type === TOURNAMENT_STAGE_TYPE.MEXICANO
    || stage.type === TOURNAMENT_STAGE_TYPE.AMERICANO_ETAPAS
  )) {
    throw new Error(
      t('Americano e Mexicano são rotações de duplas entre atletas e não valem para modalidades de equipes. Escolha Pontos corridos, Fase de grupos, Chaves, Dupla eliminação ou Sistema suíço.'),
    );
  }
  const compat = stageFormatCompatibility(modality.format, stage.type);
  if (!compat.compatible) throw new Error(compat.reason);

  const registrations = await listRegistrations(modalityId);
  // Check-in NÃO retira a inscrição do sorteio: um atleta com check-in continua
  // confirmado (`isActiveRegistration`, a fonte única).
  const confirmed = registrations.filter(isActiveRegistration);
  if (confirmed.length < 2) {
    throw new Error(isTeam
      ? t('São necessárias ao menos 2 equipes inscritas para sortear.')
      : t('São necessários ao menos 2 inscritos confirmados.'));
  }

  // Define a ordem dos participantes:
  //  1) ordem manual explícita, se fornecida;
  //  2) ordem por cabeças-de-chave (seed) quando o admin definiu seeds;
  //  3) equilíbrio automático por nível/gênero (dentro do possível);
  //  4) ordem de inscrição (fallback estável).
  const hasManualSeeds = confirmed.some((r) => Number.isFinite(Number(r.seed)));
  const byCreation = confirmed
    .slice()
    .sort((a, b) => (a.seed ?? Infinity) - (b.seed ?? Infinity));

  let participants;
  let balanced = false;
  // Níveis na régua unificada, lidos no máximo UMA vez por sorteio.
  let unifiedByUid = null;
  if (participantOrder && participantOrder.length > 0) {
    participants = participantOrder;
  } else if (hasManualSeeds) {
    participants = byCreation.map((r) => r.id);
  } else if (isTeam) {
    // Equipes não têm nível/gênero de jogador para equilibrar: o sorteio é
    // aleatório (com a semente), salvo cabeças-de-chave definidas pelo admin.
    participants = shuffle(byCreation.map((r) => r.id), seededRng(providedSeed || modalityId));
  } else {
    // Níveis na régua unificada (DUPR informado → rating 2.0–8.0 da plataforma
    // → ELO → nível indicado). Best-effort: se a leitura falhar, `buildMeta`
    // cai no nível declarado e o sorteio segue exatamente como antes.
    unifiedByUid = await loadUnifiedLevels(byCreation, modality);
    const meta = buildMeta(byCreation, modality, unifiedByUid);
    const ordered = balancedParticipantOrder(meta);
    if (ordered) {
      participants = ordered;
      balanced = true;
    } else {
      participants = byCreation.map((r) => r.id);
    }
  }

  const seed = providedSeed || `${tournamentId}_${modalityId}_${stageIndex}_${Date.now()}`;

  // Quando o equilíbrio por nível foi aplicado:
  //  - grupos usam distribuição "tiered" (grupos homogêneos por nível/gênero);
  //  - chaves usam o nível como cabeça-de-chave (fortes em lados opostos,
  //    encontrando-se nas fases finais).
  const groupStrategy = balanced ? 'tiered' : 'shuffle';
  let seedCount = stage.seed_count || 0;
  const bracketTypes = [
    TOURNAMENT_STAGE_TYPE.KNOCKOUT,
    TOURNAMENT_STAGE_TYPE.DOUBLE_KNOCKOUT,
  ];
  if (balanced && bracketTypes.includes(stage.type)) {
    // Em chaves, o nível vira cabeça-de-chave: os mais fortes ficam em lados
    // opostos e só se encontram nas fases finais.
    seedCount = participants.length;
  }

  // Para a Americana, o equilíbrio de adversários (regra absoluta) é resolvido
  // pelo motor de sorteio; aqui apenas fornecemos os metadados de gênero/nível
  // por jogador para a preferência secundária (mesmo gênero/nível se enfrentam).
  const isEtapas = stage.type === TOURNAMENT_STAGE_TYPE.AMERICANO_ETAPAS;
  const playerMeta =
    stage.type === TOURNAMENT_STAGE_TYPE.AMERICANO || isEtapas
      ? buildAmericanoPlayerMeta(
        byCreation, modality,
        // Reaproveita a leitura já feita acima; só busca se o caminho aleatório
        // pulou o `buildMeta` (uma leitura por sorteio, nunca duas).
        unifiedByUid ?? (unifiedByUid = await loadUnifiedLevels(byCreation, modality)),
      )
      : null;

  // Americano em etapas: o sorteio é a 1ª ETAPA (grupos do formato, um
  // Americano em cada). As próximas saem do avanço da fase.
  const draw = isEtapas ? {
    stageType: stage.type,
    matches: firstEtapaDraw(participants, normalizePhase(stage), { seed, playerMeta }).matches,
  } : generateDraw({
    format: modality.format,
    stageType: stage.type,
    participants,
    // Nº de grupos honra o MODO DE DIVISÃO da fase (grupo único, nº de grupos
    // ou máximo por grupo) — não o `group_count` cru. Assim "grupo único"
    // gera 1 grupo mesmo que um `group_count` antigo tenha ficado gravado.
    groupCount: plannedGroupCount(normalizePhase(stage), participants.length),
    seedCount,
    seed,
    groupStrategy,
    playerMeta,
    // Ida e volta dentro do grupo (campo aditivo: ausente ⇒ só ida).
    legs: normalizePhase(stage).round_robin_legs,
    // Exceção do Americano (escolha de quem organiza): o número que não fecha
    // joga todas as duplas menos uma, que depois faz o jogo de complemento.
    americanoIncomplete: Boolean(americanoComplementOf(normalizePhase(stage))),
  });

  const tournament = await getTournament(tournamentId);
  const { scheduleWarnings } = await persistMatches(
    tournamentId,
    modalityId,
    stageIndex,
    draw,
    actor,
    {
      schedulingConfig: modality,
      fallbackDate: tournament?.starts_at || null,
      teamConfrontation: isTeam,
    },
  );

  // Fase de GRUPO ÚNICO: o motor de sorteio sempre nomeia ao menos um grupo
  // ("Grupo A") para montar o todos-contra-todos, então mesmo aqui os jogos
  // nascem com o marcador `m.group` e 1 doc em `tournament_groups`. Como a
  // modalidade define grupo único, limpamos esses resíduos automaticamente logo
  // após persistir — igual ao botão "Corrigir grupos", só que silencioso — para
  // o dado nunca ficar inconsistente. Idempotente e restrito às fases single.
  if (stage.division_mode === PHASE_DIVISION_MODE.SINGLE && !isEtapas) {
    await clearStaleSingleGroupMarkers(modalityId, modality, actor);
  }

  return { ...draw, seed_used: seed, balanced, scheduleWarnings: scheduleWarnings || [] };
}

/**
 * Lê os grupos já sorteados de uma fase (composição preservada).
 * @returns {Array<{ name: string, participants: string[] }>}
 */
export async function getStageGroups(modalityId, stageIndex = 0) {
  const snap = await getDocs(
    query(
      collection(db, 'tournament_groups'),
      where('modality_id', '==', modalityId),
      where('stage_index', '==', Number(stageIndex)),
    ),
  );
  return snap.docs
    .map((d) => d.data())
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR'))
    .map((g) => ({
      name: g.name,
      participants: Array.isArray(g.participants) && g.participants.length
        ? g.participants
        : (g.entrants || []).flatMap((e) => e.members || [e.id]),
    }))
    .filter((g) => g.participants.length > 0);
}

/**
 * Re-sorteia os JOGOS de uma fase de grupos MANTENDO os grupos (composição
 * inalterada). Regenera o round-robin completo de cada grupo já existente — útil
 * quando faltam jogos ou para reorganizar a ordem das rodadas — sem redistribuir
 * os jogadores. Substitui os jogos atuais da fase (placares são perdidos).
 *
 * @param {{ tournamentId: string, modalityId: string, stageIndex?: number }} params
 * @param {object} actor
 * @returns {Promise<{ matches: number, groups: number, scheduleWarnings: string[] }>}
 */
export async function redrawGroupMatchesKeepingGroups(params, actor) {
  const { tournamentId, modalityId, stageIndex = 0 } = params;
  const modality = await getModality(modalityId);
  if (!modality) throw new Error(t('Modalidade não encontrada.'));
  if (modality.tournament_id !== tournamentId) throw new Error(t('Modalidade não pertence ao torneio.'));
  const stage = modality.stages?.[stageIndex];
  if (!stage) throw new Error(t('Fase não encontrada na modalidade.'));
  if (stage.type !== TOURNAMENT_STAGE_TYPE.GROUPS) {
    throw new Error(t('Esta opção é apenas para fases de grupos. Para os demais formatos, use "Sortear".'));
  }

  const groups = await getStageGroups(modalityId, stageIndex);
  if (groups.length === 0) {
    throw new Error(t('Nenhum grupo sorteado encontrado nesta fase. Use "Sortear" para criar os grupos primeiro.'));
  }

  // Reembaralha a ordem interna de cada grupo (varia a arrumação das rodadas),
  // preservando a composição. O conjunto de confrontos round-robin é o mesmo.
  const seed = `${tournamentId}_${modalityId}_${stageIndex}_regroupgames_${Date.now()}`;
  const rng = seededRng(seed);
  const reshuffled = groups.map((g) => ({ name: g.name, participants: shuffle(g.participants, rng) }));

  // draw SEM `groups` → persistMatches não recria/altera tournament_groups,
  // apenas substitui os jogos da fase pelos novos.
  const draw = { stageType: stage.type, matches: buildGroupMatches(reshuffled) };

  const tournament = await getTournament(tournamentId);
  // Torneio com alterações bloqueadas: refazer jogos apagaria os placares da
  // fase — o mesmo bloqueio do "Sortear".
  if (tournament?.results_locked) {
    throw new Error(t('Torneio bloqueado: desbloqueie as alterações para refazer os jogos.'));
  }
  const { scheduleWarnings } = await persistMatches(tournamentId, modalityId, stageIndex, draw, actor, {
    schedulingConfig: modality,
    fallbackDate: tournament?.starts_at || null,
    teamConfrontation: Boolean(modality.team_config),
  });

  return { matches: draw.matches.length, groups: groups.length, scheduleWarnings: scheduleWarnings || [] };
}

/**
 * Move um participante (inscrição) de um grupo para outro em uma fase de grupos,
 * mantendo os demais grupos, e regenera os jogos da fase com a nova composição.
 * Substitui os jogos da fase (placares da fase são perdidos).
 *
 * @param {{ tournamentId, modalityId, stageIndex?, registrationId, toGroupName }} params
 * @param {object} actor
 * @returns {Promise<{ matches: number, scheduleWarnings: string[] }>}
 */
export async function moveParticipantBetweenGroups(params, actor) {
  const { tournamentId, modalityId, stageIndex = 0, registrationId, toGroupName } = params;
  const modality = await getModality(modalityId);
  if (!modality) throw new Error(t('Modalidade não encontrada.'));
  if (modality.tournament_id !== tournamentId) throw new Error(t('Modalidade não pertence ao torneio.'));
  const stage = modality.stages?.[stageIndex];
  if (!stage || stage.type !== TOURNAMENT_STAGE_TYPE.GROUPS) {
    throw new Error(t('Mover entre grupos só se aplica a fases de grupos.'));
  }

  const groups = await getStageGroups(modalityId, stageIndex);
  const target = groups.find((g) => g.name === toGroupName);
  if (!target) throw new Error(t('Grupo de destino não encontrado.'));
  const source = groups.find((g) => g.participants.includes(registrationId));
  if (!source) throw new Error(t('Participante não encontrado em nenhum grupo.'));
  if (source.name === target.name) return { matches: 0, scheduleWarnings: [] };

  // Aplica o movimento (composição nova).
  const newGroups = groups.map((g) => {
    if (g.name === source.name) {
      return { name: g.name, participants: g.participants.filter((id) => id !== registrationId) };
    }
    if (g.name === target.name) {
      return { name: g.name, participants: [...g.participants, registrationId] };
    }
    return { name: g.name, participants: g.participants };
  });

  // draw COM groups → persistMatches reescreve os grupos (nova composição) e
  // regenera os jogos da fase, em lote.
  const draw = { stageType: stage.type, groups: newGroups, matches: buildGroupMatches(newGroups) };
  const tournament = await getTournament(tournamentId);
  // Torneio com alterações bloqueadas: refazer jogos apagaria os placares da
  // fase — o mesmo bloqueio do "Sortear".
  if (tournament?.results_locked) {
    throw new Error(t('Torneio bloqueado: desbloqueie as alterações para refazer os jogos.'));
  }
  const { scheduleWarnings } = await persistMatches(tournamentId, modalityId, stageIndex, draw, actor, {
    schedulingConfig: modality,
    fallbackDate: tournament?.starts_at || null,
    teamConfrontation: Boolean(modality.team_config),
  });

  await createAuditLog({
    action: 'group_participant_moved',
    actor,
    details: { modality_id: modalityId, registration_id: registrationId, from: source.name, to: target.name },
  });

  return { matches: draw.matches.length, scheduleWarnings: scheduleWarnings || [] };
}

/**
 * TROCA duas pessoas de grupo numa fase já sorteada (docs/26 §18): A vai para
 * o grupo de B e B para o de A, cada um no lugar do outro. Refaz SÓ os jogos
 * de A e de B nos dois grupos — mesmos horários e quadras, sem placar —; os
 * demais jogos (e placares) dos dois grupos e os outros grupos ficam como
 * estão. Vale para a fase única e para as fases da modalidade em várias fases
 * (os dois formatos de grupo gravado são lidos por `planGroupSwap`). Grava
 * tudo num lote só.
 *
 * Recusa com o torneio bloqueado e quando a fase seguinte já foi gerada (a
 * classificação desta fase já foi usada para formá-la).
 *
 * @param {{ tournamentId: string, modalityId: string, stageIndex?: number, aId: string, bId: string }} params
 * @param {object} actor
 * @returns {Promise<{ from: string, to: string, rebuilt: number, reset: number, kept: number }>}
 */
export async function swapGroupEntrants(params, actor) {
  const { tournamentId, modalityId, stageIndex = 0, aId, bId } = params;
  const etapa = Number(stageIndex);
  const modality = await getModality(modalityId);
  if (!modality) throw new Error(t('Modalidade não encontrada.'));
  if (modality.tournament_id !== tournamentId) throw new Error(t('Modalidade não pertence ao torneio.'));
  const tournament = await getTournament(tournamentId);
  if (tournament?.results_locked) {
    throw new Error(t('Torneio bloqueado: desbloqueie as alterações para refazer os jogos.'));
  }

  const snap = await getDocs(query(
    collection(db, 'tournament_groups'),
    where('modality_id', '==', modalityId),
    where('stage_index', '==', etapa),
  ));
  const docsGrupo = snap.docs.map((d) => ({ ref: d.ref, data: d.data() }));

  const todos = await listAllMatchesForModality(modalityId);
  if (todos.some((m) => Number(m.stage_index ?? 0) > etapa)) {
    throw new Error(t('A fase seguinte já foi gerada com a classificação desta. Para trocar alguém de grupo, desfaça a fase seguinte antes.'));
  }
  const jogos = todos.filter((m) => Number(m.stage_index ?? 0) === etapa);

  const plano = planGroupSwap(docsGrupo.map((d) => d.data), jogos, aId, bId);
  if (!plano.ok) throw new Error(plano.error);

  const batch = writeBatch(db);
  plano.groups.forEach((g) => {
    const alvo = docsGrupo.find((d) => d.data.name === g.name);
    const campos = { participants: g.participants };
    if (Array.isArray(alvo.data.entrants) && alvo.data.entrants.length > 0) campos.entrants = g.entrants;
    batch.update(alvo.ref, campos);
  });
  plano.matches.forEach((r) => {
    batch.set(doc(db, 'tournament_matches', r.old.id), {
      ...rebuiltSwapMatch(r.old, r.side_a_ids, r.side_b_ids),
      created_at: r.old.created_at || serverTimestamp(),
      updated_at: serverTimestamp(),
    });
  });
  await batch.commit();

  await createAuditLog({
    action: 'group_entrants_swapped',
    actor,
    details: {
      tournament_id: tournamentId,
      modality_id: modalityId,
      stage_index: etapa,
      a: aId,
      b: bId,
      from: plano.from,
      to: plano.to,
      rebuilt: plano.matches.length,
      reset: plano.reset,
    },
  });

  return { from: plano.from, to: plano.to, rebuilt: plano.matches.length, reset: plano.reset, kept: plano.kept };
}
