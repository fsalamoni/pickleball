/**
 * Serviço de torneios — CRUD e operações de alto nível.
 *
 * Coleções Firestore:
 *  - tournaments
 *  - tournament_admins (subcoleção lógica via documentos por torneio)
 *  - tournament_modalities
 *  - tournament_registrations
 *  - tournament_matches
 *  - tournament_groups
 *  - tournament_rankings (materializado pelo client após cada resultado)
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
import { normalizeAgeRef, normalizeTournamentLists } from '../domain/tournamentLists.js';
import { normalizeQuestions } from '../domain/registrationQuestions.js';
import { db } from '@/core/config/firebase';
import { logger } from '@/core/lib/logger';
import { publicDisplayName } from '@/core/lib/displayName';
import { createAuditLog } from '@/core/services/auditService';
import { notifyUsers, NOTIFICATION_TYPE } from '@/core/services/notificationService';
import {
  TOURNAMENT_STATUS,
  TOURNAMENT_ADMIN_ROLE,
  TOURNAMENT_VISIBILITY,
  VISIBLE_TOURNAMENT_STATUSES,
  REGISTRATION_STATUS,
} from '../domain/constants.js';
import {
  instante, msToLocalDate, publishOutcome, scheduleProblems, statusPatchForManualChange,
} from '../domain/registrationWindow.js';
import { DEFAULT_SCORING_CONFIG, normalizeScoringConfig } from '../domain/scoring.js';
import { normalizeTiebreakOrder } from '../domain/tiebreak.js';
import { isTournamentComplete } from '../domain/tournamentCompletion.js';
import { summarizeMyRegistrations } from '../domain/participation.js';
import {
  validateArchiveRequest,
  validateUnarchiveRequest,
} from '../domain/archiveValidation.js';
import { t, tx } from '@/core/i18n';

const COL = {
  tournaments: 'tournaments',
  admins: 'tournament_admins',
  modalities: 'tournament_modalities',
  registrations: 'tournament_registrations',
  matches: 'tournament_matches',
  groups: 'tournament_groups',
  rankings: 'tournament_rankings',
};

function inviteCode() {
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

function adminDocId(tournamentId, userId) {
  return `${tournamentId}_${userId}`;
}

/* --------------------------------- CRUD --------------------------------- */

/** Gestores de uma arena (uids). `arena_managers` é de leitura pública. */
async function arenaManagerIds(arenaId) {
  const snap = await getDocs(query(collection(db, 'arena_managers'), where('arena_id', '==', arenaId)));
  return snap.docs.map((d) => d.data().user_id).filter(Boolean);
}

export async function createTournament(creator, data) {
  if (!creator?.uid) throw new Error(t('Usuário não autenticado.'));
  const prazos = {
    registration_opens_ms: instante(data.registration_opens_ms),
    registration_closes_ms: instante(data.registration_closes_ms),
    payment_deadline_ms: instante(data.payment_deadline_ms),
  };
  const problemas = scheduleProblems({ opens: prazos.registration_opens_ms, closes: prazos.registration_closes_ms, payment: prazos.payment_deadline_ms });
  if (problemas.length) throw new Error(t(problemas[0]));
  const id = doc(collection(db, COL.tournaments)).id;
  // Sede: quem gere a arena confirma na hora; os outros pedem, e a arena
  // confirma ou recusa na Central (a regra exige a sede pendente).
  const arenaId = data.arena_id || null;
  const gestores = arenaId ? await arenaManagerIds(arenaId) : [];
  const arenaConfirmada = arenaId ? gestores.includes(creator.uid) : null;
  const payload = {
    id,
    name: data.name?.trim() || 'Torneio',
    description: data.description?.trim() || '',
    city: data.city?.trim() || '',
    state: data.state?.trim() || '',
    venue: data.venue?.trim() || '',
    ruleset: data.ruleset || 'cbp',
    scoring: normalizeScoringConfig(data.scoring || DEFAULT_SCORING_CONFIG),
    // A ordem de desempate do torneio inteiro (regras gerais) — explícita
    // desde o nascimento, para valer em todas as modalidades. `null` só na
    // cópia de um torneio antigo com ordens por fase (`duplication.js`).
    ...(data.tiebreak_order === null ? {} : { tiebreak_order: normalizeTiebreakOrder(data.tiebreak_order) }),
    visibility: data.visibility || TOURNAMENT_VISIBILITY.PRIVATE,
    // Como a idade é contada nas faixas etárias (docs/26 §22); ausente = na inscrição.
    ...(data.age_ref ? { age_ref: normalizeAgeRef(data.age_ref) } : {}),
    ...(data.lists ? { lists: normalizeTournamentLists(data.lists) } : {}),
    ...(data.registration_questions?.length ? { registration_questions: normalizeQuestions(data.registration_questions) } : {}),
    invite_code: data.invite_code || inviteCode(),
    cover_image_url: data.cover_image_url || '',
    ...(data.cover_image_alt ? { cover_image_alt: String(data.cover_image_alt).slice(0, 200) } : {}),
    starts_at: data.starts_at || null,
    ends_at: data.ends_at || null,
    // O dia (AAAA-MM-DD) segue gravado para quem ainda lê só ele; o instante
    // é o que abre e encerra (`registrationWindow.js`).
    registration_deadline: msToLocalDate(prazos.registration_closes_ms) || data.registration_deadline || null,
    ...prazos,
    // Nasce RASCUNHO: só a equipe vê até "Publicar" (a regra confere).
    status: TOURNAMENT_STATUS.DRAFT,
    creator_uid: creator.uid,
    // P1-02: `tournaments` é de leitura PÚBLICA — nunca publicar o e-mail.
    creator_name: publicDisplayName({
      displayName: creator.displayName, email: creator.email, fallback: 'Organizador',
    }),
    // Sprint 4 ARE-14: arena vinculada (opcional)
    arena_id: arenaId,
    ...(arenaId ? { arena_confirmed: arenaConfirmada } : {}),
    // Torneio do clube (opcional): a regra só deixa marcar quem administra o clube ou é da diretoria esportiva.
    ...(typeof data.club_id === 'string' && data.club_id ? { club_id: data.club_id, club_name: String(data.club_name || '').slice(0, 120) } : {}),
    created_at: serverTimestamp(),
    updated_at: serverTimestamp(),
  };
  const batch = writeBatch(db);
  batch.set(doc(db, COL.tournaments, id), payload);
  batch.set(doc(db, COL.admins, adminDocId(id, creator.uid)), {
    tournament_id: id,
    user_id: creator.uid,
    // P1-01: `tournament_admins` é `allow read: if isAuthed()`. O e-mail do
    // organizador não pode morar num documento que a plataforma inteira lê.

    user_name: publicDisplayName({
      displayName: creator.displayName, email: creator.email, fallback: 'Organizador',
    }),
    role: TOURNAMENT_ADMIN_ROLE.OWNER,
    created_at: serverTimestamp(),
  });
  await batch.commit();
  await createAuditLog({
    action: 'tournament_created',
    actor: creator,
    details: { tournament_id: id, name: payload.name },
  });
  // A arena da sede é avisada na PUBLICAÇÃO: o rascunho ela não lê.
  logger.info('tournament_created', { id });
  return id;
}

/** Avisa os gestores da arena que o torneio publicado a quer como sede. */
async function avisarSedePendente(tournament, actor) {
  if (!tournament?.arena_id || tournament.arena_confirmed !== false) return;
  const gestores = await arenaManagerIds(tournament.arena_id);
  notifyUsers(gestores, {
    title: tx('"{torneio}" quer a sua arena como sede', { torneio: String(tournament.name || 'Torneio').slice(0, 60) }),
    message: tx('Confirme ou recuse em Torneios, na Central da arena. Até lá ele não aparece na página da arena.'),
    type: NOTIFICATION_TYPE.GENERIC,
    link: `/arenas/${tournament.arena_id}/gerir?aba=torneios`,
    actor,
  });
}

/**
 * PUBLICA o rascunho: ele fica visível e as inscrições abrem agora (sem data
 * de abertura), na data marcada ou — com o encerramento vencido — já
 * encerradas. O aviso à comunidade sai do servidor quando as inscrições abrem.
 */
export async function publishTournament(tournament, actor) {
  if (!tournament?.id) throw new Error(t('Torneio não encontrado.'));
  if (tournament.status !== TOURNAMENT_STATUS.DRAFT) throw new Error(t('Este torneio já está publicado.'));
  const agora = Date.now();
  const { status, opensNow } = publishOutcome(tournament, agora);
  await updateDoc(doc(db, COL.tournaments, tournament.id), {
    status,
    ...(opensNow ? { registration_opens_ms: agora } : {}),
    published_at: serverTimestamp(),
    updated_at: serverTimestamp(),
  });
  await createAuditLog({ action: 'tournament_published', actor, details: { tournament_id: tournament.id, status } });
  try {
    await avisarSedePendente(tournament, actor);
  } catch (err) {
    logger.error('Falha ao avisar a arena da sede pendente:', err);
  }
  return status;
}

/**
 * Volta o torneio para RASCUNHO (some de quem é de fora). Só sem nenhuma
 * inscrição ativa — quem se inscreveu deixaria de ver o torneio em que está.
 */
export async function unpublishTournament(tournament, actor) {
  if (!tournament?.id) throw new Error(t('Torneio não encontrado.'));
  const snap = await getDocs(query(collection(db, COL.registrations), where('tournament_id', '==', tournament.id)));
  const ativas = snap.docs.filter((d) => ![REGISTRATION_STATUS.CANCELLED, REGISTRATION_STATUS.WITHDRAWN].includes(d.data().status));
  if (ativas.length) {
    throw new Error(t('Já há {n} inscrição(ões) ativa(s). Com gente inscrita, o torneio não volta para rascunho.', { n: ativas.length }));
  }
  await updateDoc(doc(db, COL.tournaments, tournament.id), { status: TOURNAMENT_STATUS.DRAFT, updated_at: serverTimestamp() });
  await createAuditLog({ action: 'tournament_unpublished', actor, details: { tournament_id: tournament.id } });
}

/** A arena decide a sede: confirma, ou recusa (o torneio deixa de ser da casa). */
export async function decideTournamentArena(tournament, confirm, actor) {
  if (!tournament?.id || !tournament.arena_id) throw new Error(t('Torneio sem sede.'));
  await updateDoc(doc(db, COL.tournaments, tournament.id), confirm
    ? { arena_confirmed: true, updated_at: serverTimestamp() }
    : { arena_id: null, arena_confirmed: false, updated_at: serverTimestamp() });
  await createAuditLog({
    action: confirm ? 'tournament_arena_confirmed' : 'tournament_arena_declined',
    actor,
    details: { tournament_id: tournament.id, arena_id: tournament.arena_id },
  });
  if (tournament.creator_uid) {
    notifyUsers([tournament.creator_uid], {
      title: confirm
        ? tx('A arena confirmou a sede de "{torneio}"', { torneio: tournament.name ? String(tournament.name).slice(0, 60) : tx('seu torneio') })
        : tx('A arena recusou a sede de "{torneio}"', { torneio: tournament.name ? String(tournament.name).slice(0, 60) : tx('seu torneio') }),
      message: confirm
        ? tx('O torneio já aparece na página da arena e soma no ranking da casa.')
        : tx('O torneio segue de pé, sem sede vinculada. Fale com a arena ou escolha outra.'),
      type: NOTIFICATION_TYPE.GENERIC,
      link: `/torneios/${tournament.id}`,
      actor,
    });
  }
}

export async function getTournament(id) {
  const snap = await getDoc(doc(db, COL.tournaments, id));
  if (!snap.exists()) return null;
  return snap.data();
}

export async function getTournamentByInviteCode(code) {
  // Sem o rascunho (a regra recusaria a consulta): o código só vale publicado.
  const q = query(
    collection(db, COL.tournaments),
    where('invite_code', '==', String(code).toUpperCase()),
    where('status', 'in', VISIBLE_TOURNAMENT_STATUSES),
  );
  const snap = await getDocs(q);
  if (snap.empty) return null;
  return snap.docs[0].data();
}

export async function updateTournament(id, updates, actor) {
  await updateDoc(doc(db, COL.tournaments, id), { ...updates, updated_at: serverTimestamp() });
  await createAuditLog({
    action: 'tournament_updated',
    actor,
    details: { tournament_id: id, fields: Object.keys(updates) },
  });
}

export async function setTournamentStatus(id, status, actor) {
  let previousStatus = null;
  let tournament = null;
  try {
    const snap = await getDoc(doc(db, COL.tournaments, id));
    if (snap.exists()) {
      tournament = snap.data();
      previousStatus = tournament.status;
    }
  } catch (err) {
    logger.error('Falha ao ler torneio antes de mudar status:', err);
  }

  // Abrir/encerrar à mão acerta a data junto (`statusPatchForManualChange`).
  const patch = tournament ? statusPatchForManualChange(tournament, status, Date.now()) : { status };
  if (patch.erro) throw new Error(t(patch.erro));
  await updateTournament(id, patch, actor);
  // O aviso à comunidade quando um torneio PÚBLICO passa a aceitar inscrições
  // sai do servidor (`functions/tournamentSchedule.js`), uma vez só — à mão ou
  // pela data marcada.
  logger.info('tournament_status', { id, from: previousStatus, to: status });
}

export async function deleteTournament(id, actor) {
  await deleteDoc(doc(db, COL.tournaments, id));
  await createAuditLog({ action: 'tournament_deleted', actor, details: { tournament_id: id } });
}

/* --------------------- Arquivamento (criador + admin) ------------------- */

/**
 * Arquiva um torneio. Pré-condição: o torneio precisa estar com
 * `status: 'cancelled'` (é o caminho "limpar a casa" depois de explicar pra
 * galera por que o evento não rolou). O arquivamento esconde o torneio da
 * listagem pública (`/p/:id`, listas) e do `useMyTournaments` por padrão,
 * mas preserva todo o histórico (modalidades, jogos, ranking) para o criador
 * e o admin da plataforma, que continuam podendo consultar.
 *
 * Permissão: apenas o criador do torneio (`creator_uid`) e o admin master
 * da plataforma (`platform_admin`). A Firestore rule de `tournaments/{tid}`
 * reforça isso no servidor; este service valida a pré-condição de status
 * cliente-side (via `validateArchiveRequest`) e lança erro descritivo se
 * não for atendida.
 *
 * @param {string} tournamentId
 * @param {object} actor — precisa ter `.uid` (audit log)
 * @returns {Promise<{ tournamentId: string, archived: true, alreadyArchived?: boolean }>}
 * @throws {Error} se torneio não existir, se o status não for 'cancelled',
 *                 ou se a Firestore rule recusar.
 */
export async function archiveTournament(tournamentId, actor) {
  if (!tournamentId) throw new Error(t('ID do torneio é obrigatório.'));
  if (!actor?.uid) throw new Error(t('Usuário não autenticado.'));

  const snap = await getDoc(doc(db, COL.tournaments, tournamentId));
  if (!snap.exists()) throw new Error(t('Torneio não encontrado.'));
  const tournament = snap.data();
  if (tournament.archived) {
    // idempotente: já está arquivado, nada a fazer
    return { tournamentId, archived: true, alreadyArchived: true };
  }
  const validation = validateArchiveRequest(tournament);
  if (!validation.ok) throw new Error(validation.reason);

  await updateDoc(doc(db, COL.tournaments, tournamentId), {
    archived: true,
    archived_at: serverTimestamp(),
    archived_by: actor.uid,
    updated_at: serverTimestamp(),
  });
  await createAuditLog({
    action: 'tournament_archived',
    actor,
    tournamentId,
    userId: tournament.creator_uid,
    userName: tournament.creator_name,
    details: { tournament_id: tournamentId, previous_status: tournament.status },
  });
  logger.info('tournament_archived', { id: tournamentId, by: actor.uid });
  return { tournamentId, archived: true };
}

/**
 * Desarquiva um torneio. Volta a aparecer nas listagens (respeitando a
 * visibilidade) e na `Dashboard` do criador. Não exige pré-condição de
 * status (o criador pode desarquivar pra reabrir, ou pra mudar o status
 * depois). Idempotente: se já não está arquivado, não faz nada.
 *
 * @param {string} tournamentId
 * @param {object} actor — precisa ter `.uid` (audit log)
 * @returns {Promise<{ tournamentId: string, archived: false, alreadyUnarchived?: boolean }>}
 * @throws {Error} se torneio não existir, ou se a Firestore rule recusar.
 */
export async function unarchiveTournament(tournamentId, actor) {
  if (!tournamentId) throw new Error(t('ID do torneio é obrigatório.'));
  if (!actor?.uid) throw new Error(t('Usuário não autenticado.'));

  const snap = await getDoc(doc(db, COL.tournaments, tournamentId));
  if (!snap.exists()) throw new Error(t('Torneio não encontrado.'));
  const tournament = snap.data();
  if (!tournament.archived) {
    return { tournamentId, archived: false, alreadyUnarchived: true };
  }
  const validation = validateUnarchiveRequest(tournament);
  if (!validation.ok) throw new Error(validation.reason);

  await updateDoc(doc(db, COL.tournaments, tournamentId), {
    archived: false,
    archived_at: null,
    archived_by: null,
    updated_at: serverTimestamp(),
  });
  await createAuditLog({
    action: 'tournament_unarchived',
    actor,
    tournamentId,
    userId: tournament.creator_uid,
    userName: tournament.creator_name,
    details: { tournament_id: tournamentId },
  });
  logger.info('tournament_unarchived', { id: tournamentId, by: actor.uid });
  return { tournamentId, archived: false };
}

/* --------------------- Ciclo de vida (encerramento) --------------------- */

/**
 * Encerra o torneio automaticamente quando ele está concluído (todos os jogos
 * de todas as modalidades/fases decididos). Não faz nada se já encerrado, se as
 * alterações estiverem bloqueadas, ou se ainda houver jogos pendentes. Idempotente
 * e seguro para chamar após cada resultado.
 *
 * @param {string} tournamentId
 * @param {object} actor
 * @returns {Promise<{ closed: boolean, alreadyFinished?: boolean }>}
 */
export async function maybeAutoCloseTournament(tournamentId, actor) {
  if (!db || !tournamentId) return { closed: false };
  const tournament = await getTournament(tournamentId);
  if (!tournament) return { closed: false };
  if (tournament.status === TOURNAMENT_STATUS.FINISHED) return { closed: false, alreadyFinished: true };
  if (tournament.results_locked) return { closed: false };

  const [modsSnap, matchesSnap] = await Promise.all([
    getDocs(query(collection(db, COL.modalities), where('tournament_id', '==', tournamentId))),
    getDocs(query(collection(db, COL.matches), where('tournament_id', '==', tournamentId))),
  ]);
  const modalities = modsSnap.docs.map((d) => d.data());
  const matches = matchesSnap.docs.map((d) => d.data());
  if (!isTournamentComplete(modalities, matches)) return { closed: false };

  await updateTournament(tournamentId, {
    status: TOURNAMENT_STATUS.FINISHED,
    auto_closed_at: serverTimestamp(),
  }, actor);
  await createAuditLog({
    action: 'tournament_auto_closed',
    actor,
    details: { tournament_id: tournamentId },
  });
  return { closed: true };
}

/**
 * Bloqueia (ou desbloqueia) alterações no torneio encerrado. Enquanto bloqueado,
 * o admin não pode sortear/re-sortear; o objetivo é congelar o resultado oficial.
 *
 * @param {string} id
 * @param {boolean} locked
 * @param {object} actor
 */
export async function setResultsLocked(id, locked, actor) {
  await updateDoc(doc(db, COL.tournaments, id), {
    results_locked: Boolean(locked),
    results_locked_at: locked ? serverTimestamp() : null,
    updated_at: serverTimestamp(),
  });
  await createAuditLog({
    action: locked ? 'tournament_results_locked' : 'tournament_results_unlocked',
    actor,
    details: { tournament_id: id },
  });
}

/* --------------------------- Admin (compartilhado) ---------------------- */

export async function addTournamentAdmin(tournamentId, targetUser, actor) {
  if (!targetUser?.uid) throw new Error(t('Usuário alvo inválido.'));
  await setDoc(doc(db, COL.admins, adminDocId(tournamentId, targetUser.uid)), {
    tournament_id: tournamentId,
    user_id: targetUser.uid,
    // P1-01: idem — sem e-mail no documento de leitura ampla.

    user_name: publicDisplayName({
      displayName: targetUser.displayName, email: targetUser.email, fallback: 'Organizador',
    }),
    role: TOURNAMENT_ADMIN_ROLE.ADMIN,
    created_at: serverTimestamp(),
  });
  await createAuditLog({
    action: 'tournament_admin_added',
    actor,
    details: { tournament_id: tournamentId, user_id: targetUser.uid },
  });
}

export async function removeTournamentAdmin(tournamentId, userId, actor) {
  await deleteDoc(doc(db, COL.admins, adminDocId(tournamentId, userId)));
  await createAuditLog({
    action: 'tournament_admin_removed',
    actor,
    details: { tournament_id: tournamentId, user_id: userId },
  });
}

export async function listTournamentAdmins(tournamentId) {
  const q = query(collection(db, COL.admins), where('tournament_id', '==', tournamentId));
  const snap = await getDocs(q);
  return snap.docs.map((d) => d.data());
}

export async function isTournamentAdmin(tournamentId, userId) {
  if (!userId) return false;
  const snap = await getDoc(doc(db, COL.admins, adminDocId(tournamentId, userId)));
  return snap.exists();
}

/* --------------------------- Listagens ---------------------------------- */

export async function listMyTournaments(userId, { includeArchived = false } = {}) {
  // torneios onde sou admin
  const q = query(collection(db, COL.admins), where('user_id', '==', userId));
  const adminSnap = await getDocs(q);
  const tournamentIds = adminSnap.docs.map((d) => d.data().tournament_id);
  // torneios onde sou inscrito
  const registrationQueries = [
    query(collection(db, COL.registrations), where('user_id', '==', userId)),
    query(collection(db, COL.registrations), where('player_a_user_id', '==', userId)),
    query(collection(db, COL.registrations), where('player_b_user_id', '==', userId)),
  ];
  const registrationSnaps = await Promise.all(registrationQueries.map((regQ) => getDocs(regQ)));
  // As MINHAS inscrições por torneio (sem repetir: a mesma inscrição volta nas
  // três consultas). É o que diz se, além de organizar, eu também jogo.
  const minhasPorTorneio = new Map();
  registrationSnaps.forEach((regSnap) => {
    regSnap.docs.forEach((d) => {
      const reg = d.data();
      tournamentIds.push(reg.tournament_id);
      if (!minhasPorTorneio.has(reg.tournament_id)) minhasPorTorneio.set(reg.tournament_id, new Map());
      minhasPorTorneio.get(reg.tournament_id).set(d.id, reg);
    });
  });

  const unique = Array.from(new Set(tournamentIds));
  // Em paralelo (antes era um torneio de cada vez, em fila — a tela inicial
  // esperava a soma de todas as leituras). Mesma ordem e mesmo resultado.
  // Inscrito pela organização num RASCUNHO: a regra não deixa ler até ele ser
  // publicado — esse torneio fica de fora, sem derrubar a lista inteira.
  const docs = await Promise.all(unique.map((id) => getTournament(id).catch((err) => {
    if (err?.code === 'permission-denied') return null;
    throw err;
  })));
  const results = [];
  unique.forEach((id, i) => {
    const tt = docs[i];
    if (!tt) return;
    // Filtra arquivados por padrão (a Dashboard do atleta mostra só ativos).
    if (!includeArchived && tt.archived) return;
    const adminDoc = adminSnap.docs.find((d) => d.data().tournament_id === id);
    // `my_role` segue como sempre (o PAPEL: owner/admin vence player). Ao lado,
    // calculado — nada gravado —, se eu também JOGO: quem organiza e se
    // inscreveu no próprio torneio é as duas coisas, e a tela inicial o
    // tratava só como organizador (sumia de "Você está inscrito").
    const minhas = summarizeMyRegistrations([...(minhasPorTorneio.get(id)?.values() || [])]);
    results.push({
      ...tt,
      my_role: adminDoc ? adminDoc.data().role : 'player',
      is_player: minhas.isPlayer,
      my_registration_status: minhas.status,
    });
  });
  return results;
}

/**
 * Torneios que EU gerencio — apenas aqueles em que sou owner/admin (constante em
 * `tournament_admins`). Diferente de `listMyTournaments`, NÃO inclui torneios em
 * que apenas participo como atleta inscrito. Usado no console/atalho de gestão.
 */
export async function listMyManagedTournaments(userId, { includeArchived = false } = {}) {
  if (!userId) return [];
  const adminSnap = await getDocs(query(collection(db, COL.admins), where('user_id', '==', userId)));
  const results = [];
  for (const adminDoc of adminSnap.docs) {
    const { tournament_id: tid, role } = adminDoc.data();
    const tt = await getTournament(tid);
    if (!tt) continue;
    if (!includeArchived && tt.archived) continue;
    results.push({ ...tt, my_role: role || TOURNAMENT_ADMIN_ROLE.ADMIN });
  }
  return results;
}

export async function listAllTournaments({ includeArchived = false } = {}) {
  const snap = await getDocs(query(collection(db, COL.tournaments), orderBy('created_at', 'desc')));
  const docs = snap.docs.map((d) => d.data());
  if (includeArchived) return docs;
  // Filtro client-side: o Firestore já recusa leitura de arquivados para
  // não-criador/não-admin, mas se o caller for admin e passar
  // includeArchived=false, queremos garantir o contrato.
  return docs.filter((tt) => !tt.archived);
}

export async function listPublicTournaments() {
  if (!db) return [];
  const q = query(
    collection(db, COL.tournaments),
    where('visibility', '==', TOURNAMENT_VISIBILITY.PUBLIC),
    where('status', 'in', VISIBLE_TOURNAMENT_STATUSES),
  );
  const snap = await getDocs(q);
  // O torneio de um EVENTO de clube (docs/59 §12) é achado pelo evento: as
  // inscrições são dos participantes do evento, pela organização.
  return snap.docs.map((d) => d.data()).filter((tt) => tt.origin !== 'club_event');
}

/**
 * Os torneios vinculados a uma arena (Sprint 4 ARE-14).
 *
 * 🐞 Sem `orderBy` no servidor: `arena_id ==` + `orderBy('starts_at')` exige
 * índice composto, e o único índice de `tournaments` é
 * [creator_uid, created_at]. A consulta falhava SEMPRE — a seção "Torneios"
 * da página da arena vinha vazia em toda arena, desde que foi escrita, sem
 * erro nenhum na tela. Ordenação em memória.
 */
export async function listArenaTournaments(arenaId) {
  if (!arenaId || !db) return [];
  const q = query(
    collection(db, COL.tournaments),
    where('arena_id', '==', arenaId),
    where('status', 'in', VISIBLE_TOURNAMENT_STATUSES),
  );
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => String(b.starts_at || '').localeCompare(String(a.starts_at || '')));
}
