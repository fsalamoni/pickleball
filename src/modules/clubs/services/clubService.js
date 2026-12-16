/**
 * Serviço de Clubes — CRUD, membros, eventos e mural.
 *
 * Decisões de segurança/robustez:
 *  - Criação do clube e da primeira associação (admin) são escritas
 *    sequenciais (não em batch) para que a regra de segurança possa validar
 *    `clubs.created_by` ao criar o membro admin. Em caso de falha na segunda
 *    escrita, o clube é removido (rollback best-effort).
 *  - O contador `member_count` é apenas cosmético; nunca é fonte de verdade.
 *  - Sincronização do diretório de atletas é best-effort e nunca interrompe a
 *    operação principal.
 */

import { isAllowedImageUrl } from '@/core/domain/storageUrl.js';
import { RICH_TEXT_MAX } from '@/core/domain/richText.js';
import { sportsPatch } from '@/core/domain/sports.js';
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
  serverTimestamp,
  increment,
  writeBatch,
  deleteField,
} from 'firebase/firestore';
import { db } from '@/core/config/firebase';
import { logger } from '@/core/lib/logger';
import { createAuditLog } from '@/core/services/auditService';
import { notifyUsers, NOTIFICATION_TYPE } from '@/core/services/notificationService';
import { syncAthleteProfile } from '@/modules/athletes/services/athleteService';
import {
  CLUB_COLLECTIONS,
  CLUB_ROLE,
  CLUB_EVENT_TYPE,
  GAME_DAY_LIMITS,
  EVENT_VISIBILITY,
  INVITE_STATUS,
  INVITE_SOURCE,
  JOIN_REQUEST_STATUS,
  MEMBER_INVITE_STATUS,
} from '../domain/constants.js';
import { sealParticipantUidIntoGames } from '../domain/rankingPublishing.js';
import { t, tx } from '@/core/i18n';

const COL = CLUB_COLLECTIONS;

function eventInviteId(eventId, userId) {
  return `${eventId}_${userId}`;
}

// Sem 0/O e 1/I: o código é lido em voz alta e digitado.
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function inviteCode() {
  const bytes = new Uint8Array(8);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}

function normalizeCode(code) {
  return trimmed(code).toUpperCase();
}

/**
 * Grava o código do clube em `club_invite_codes/{CÓDIGO}` (exige ser admin
 * do clube). `code` dado = migrar o código legado sem quebrar links já
 * compartilhados; sem `code`, sorteia um (com nova tentativa se colidir).
 */
async function saveInviteCode(clubId, actorUid, code) {
  const tentativas = code ? [code] : [inviteCode(), inviteCode(), inviteCode()];
  let ultimoErro;
  for (const c of tentativas) {
    try {
      await setDoc(doc(db, COL.inviteCodes, c), {
        code: c, club_id: clubId, created_by: actorUid || null, created_at: serverTimestamp(),
      });
      return c;
    } catch (err) {
      ultimoErro = err;
    }
  }
  throw ultimoErro;
}

function memberDocId(clubId, userId) {
  return `${clubId}_${userId}`;
}

function rsvpDocId(eventId, userId) {
  return `${eventId}_${userId}`;
}

function trimmed(value) {
  return String(value ?? '').trim();
}

/**
 * Executa um conjunto de operações de escrita em lotes de no máximo 450
 * (limite do Firestore é 500 por batch), de forma segura para grandes volumes.
 * @param {Array<{ type: 'set'|'delete', ref: any, data?: object }>} ops
 */
async function commitInChunks(ops) {
  const CHUNK = 450;
  for (let i = 0; i < ops.length; i += CHUNK) {
    const batch = writeBatch(db);
    ops.slice(i, i + CHUNK).forEach((op) => {
      if (op.type === 'delete') batch.delete(op.ref);
      else batch.set(op.ref, op.data);
    });
    await batch.commit();
  }
}

function memberPayload(clubId, user, profile, role) {
  return {
    club_id: clubId,
    user_id: user.uid,
    user_name: profile?.platform_name || profile?.full_name || user.displayName || user.email || 'Atleta',
    // P1-01: `club_members` é `allow read: if isAuthed()` — QUALQUER conta da
    // plataforma lê a lista de membros de QUALQUER clube. O e-mail não pode
    // morar aqui. Quem precisa contatar um membro tem o chat, e o admin da
    // plataforma tem a aba Cadastros (restrita e auditada).
    photo_url: profile?.photo_url || user.photoURL || '',
    role,
    joined_at: serverTimestamp(),
  };
}

/* --------------------------------- Clubs -------------------------------- */

export async function createClub(creator, profile, data) {
  if (!creator?.uid) throw new Error(t('Usuário não autenticado.'));
  if (!trimmed(data.name)) throw new Error(t('Informe o nome do clube.'));

  const id = doc(collection(db, COL.clubs)).id;
  const payload = {
    id,
    name: trimmed(data.name),
    description: trimmed(data.description),
    city: trimmed(data.city),
    state: trimmed(data.state),
    logo_url: trimmed(data.logo_url),
    contact_email: trimmed(data.contact_email),
    contact_phone: trimmed(data.contact_phone),
    instagram: trimmed(data.instagram),
    home_venue: trimmed(data.home_venue),
    linked_coach_id: trimmed(data.linked_coach_id) || null,
    linked_arena_id: trimmed(data.linked_arena_id) || null,
    member_count: 1,
    created_by: creator.uid,
    creator_name: profile?.platform_name || creator.displayName || creator.email || '',
    created_at: serverTimestamp(),
    updated_at: serverTimestamp(),
  };

  await setDoc(doc(db, COL.clubs, id), payload);
  try {
    await setDoc(doc(db, COL.members, memberDocId(id, creator.uid)), memberPayload(id, creator, profile, CLUB_ROLE.ADMIN));
  } catch (err) {
    // Rollback: evita clube órfão sem administrador.
    await deleteDoc(doc(db, COL.clubs, id)).catch(() => {});
    throw err;
  }
  // Sem código o clube funciona (pedido de entrada e convite); o admin gera
  // um depois na administração.
  await saveInviteCode(id, creator.uid).catch((err) => logger.warn('club_invite_code_failed', err));

  await syncAthleteProfile(creator, profile);
  await createAuditLog({ action: 'club_created', actor: creator, details: { club_id: id, name: payload.name } });
  logger.info('club_created', { id });
  return id;
}

export async function getClub(id) {
  if (!db || !id) return null;
  const snap = await getDoc(doc(db, COL.clubs, id));
  if (!snap.exists()) return null;
  return { id: snap.id, ...snap.data() };
}

export async function getClubByInviteCode(code) {
  const c = normalizeCode(code);
  if (!db || !c) return null;
  const codeSnap = await getDoc(doc(db, COL.inviteCodes, c));
  if (codeSnap.exists()) return getClub(codeSnap.data().club_id);
  // Legado: clube cujo código ainda mora no próprio documento (até um admin
  // abrir a administração, que o migra).
  const snap = await getDocs(query(collection(db, COL.clubs), where('invite_code', '==', c)));
  if (snap.empty) return null;
  const d = snap.docs[0];
  return { id: d.id, ...d.data() };
}

/**
 * O código de convite do clube, para o ADMIN mostrar. Migra o legado: o código
 * que morava no documento do clube (legível por qualquer conta) passa para
 * `club_invite_codes` — o MESMO código, para os links já enviados seguirem
 * valendo — e sai do clube.
 */
export async function getClubInviteCode(club, actor) {
  if (!db || !club?.id) return null;
  const snap = await getDocs(query(collection(db, COL.inviteCodes), where('club_id', '==', club.id)));
  if (!snap.empty) {
    if (club.invite_code) {
      await updateDoc(doc(db, COL.clubs, club.id), { invite_code: deleteField() }).catch(() => {});
    }
    const docs = snap.docs.map((d) => d.data()).sort((a, b) => (b.created_at?.toMillis?.() || 0) - (a.created_at?.toMillis?.() || 0));
    return docs[0].code;
  }
  const legado = normalizeCode(club.invite_code);
  const code = await saveInviteCode(club.id, actor?.uid, legado || undefined)
    .catch(() => saveInviteCode(club.id, actor?.uid)); // legado colidiu: código novo
  if (legado) await updateDoc(doc(db, COL.clubs, club.id), { invite_code: deleteField() }).catch(() => {});
  return code;
}

export async function listClubs() {
  if (!db) return [];
  const snap = await getDocs(collection(db, COL.clubs));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/** Clubes vinculados a um professor. */
export async function listClubsByCoach(coachId) {
  if (!db || !coachId) return [];
  const snap = await getDocs(query(collection(db, COL.clubs), where('linked_coach_id', '==', coachId)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/** Clubes vinculados a uma arena. */
export async function listClubsByArena(arenaId) {
  if (!db || !arenaId) return [];
  const snap = await getDocs(query(collection(db, COL.clubs), where('linked_arena_id', '==', arenaId)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function listMyClubs(userId) {
  if (!db || !userId) return [];
  const memberSnap = await getDocs(query(collection(db, COL.members), where('user_id', '==', userId)));
  const memberships = memberSnap.docs.map((d) => d.data());
  // Em paralelo (antes era um clube de cada vez, em fila). Mesma ordem e mesmo
  // resultado: `Promise.all` preserva a posição de cada membership.
  const clubs = await Promise.all(memberships.map((m) => getClub(m.club_id)));
  return memberships
    .map((membership, i) => (clubs[i] ? { ...clubs[i], my_role: membership.role } : null))
    .filter(Boolean);
}

export async function updateClub(id, updates, actor) {
  const allowed = ['name', 'description', 'city', 'state', 'logo_url', 'contact_email', 'contact_phone', 'instagram', 'home_venue', 'linked_coach_id', 'linked_arena_id'];
  const sanitized = {};
  allowed.forEach((key) => {
    if (updates[key] !== undefined) sanitized[key] = trimmed(updates[key]);
  });
  // is_public é booleano (não passa por trimmed).
  if (updates.is_public !== undefined) sanitized.is_public = updates.is_public === true;
  // Os esportes do clube (docs/62 §5N): só pickleball = o campo some.
  const esportes = sportsPatch(updates.sports);
  if ('sports' in esportes) sanitized.sports = esportes.sports === null ? deleteField() : esportes.sports;
  await updateDoc(doc(db, COL.clubs, id), { ...sanitized, updated_at: serverTimestamp() });
  await createAuditLog({ action: 'club_updated', actor, details: { club_id: id, fields: Object.keys(sanitized) } });
}

export async function regenerateInviteCode(id, actor) {
  const antigos = await getDocs(query(collection(db, COL.inviteCodes), where('club_id', '==', id)));
  const code = await saveInviteCode(id, actor?.uid);
  // O código antigo deixa de valer: é para isso que se gera um novo.
  await Promise.all(antigos.docs.map((d) => deleteDoc(d.ref)));
  await updateDoc(doc(db, COL.clubs, id), { invite_code: deleteField(), updated_at: serverTimestamp() });
  await createAuditLog({ action: 'club_invite_regenerated', actor, details: { club_id: id } });
  return code;
}

export async function deleteClub(id, actor) {
  // Remove eventos e posts ANTES dos membros: a regra de segurança para
  // excluí-los exige que o ator ainda seja admin (sua associação precisa
  // existir). Membros são removidos por último, depois o clube.
  const subcollections = [
    { col: COL.events, field: 'club_id' },
    { col: COL.rsvps, field: 'club_id' },
    { col: COL.posts, field: 'club_id' },
    { col: COL.inviteCodes, field: 'club_id' },
    { col: COL.members, field: 'club_id' },
  ];
  for (const { col, field } of subcollections) {
    try {
      const snap = await getDocs(query(collection(db, col), where(field, '==', id)));
      const batch = writeBatch(db);
      snap.docs.forEach((d) => batch.delete(d.ref));
      if (!snap.empty) await batch.commit();
    } catch (err) {
      logger.error(`Falha ao limpar ${col} do clube ${id}:`, err);
    }
  }
  await deleteDoc(doc(db, COL.clubs, id));
  await createAuditLog({ action: 'club_deleted', actor, details: { club_id: id } });
}

/* -------------------------------- Members ------------------------------- */

export async function listClubMembers(clubId) {
  if (!db || !clubId) return [];
  const snap = await getDocs(query(collection(db, COL.members), where('club_id', '==', clubId)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function getMembership(clubId, userId) {
  if (!db || !clubId || !userId) return null;
  const snap = await getDoc(doc(db, COL.members, memberDocId(clubId, userId)));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

export async function joinClubByCode(code, user, profile) {
  if (!user?.uid) throw new Error(t('Usuário não autenticado.'));
  const club = await getClubByInviteCode(code);
  if (!club) throw new Error(t('Código de convite inválido.'));

  const existing = await getMembership(club.id, user.uid);
  if (existing) return club;

  // A prova (o código) e a associação no MESMO lote: a regra de club_members
  // lê a prova por `getAfter`. O código não vai no documento de membro, que
  // qualquer conta logada lê.
  const id = memberDocId(club.id, user.uid);
  const batch = writeBatch(db);
  batch.set(doc(db, COL.codeJoins, id), {
    club_id: club.id, user_id: user.uid, code: normalizeCode(code), created_at: serverTimestamp(),
  });
  batch.set(doc(db, COL.members, id), memberPayload(club.id, user, profile, CLUB_ROLE.MEMBER));
  await batch.commit();
  // Atualização cosmética do contador (best-effort).
  await updateDoc(doc(db, COL.clubs, club.id), { member_count: increment(1), updated_at: serverTimestamp() }).catch(() => {});
  await syncAthleteProfile(user, profile);
  await createAuditLog({ action: 'club_member_joined', actor: user, details: { club_id: club.id } });
  return club;
}

export async function leaveClub(clubId, user, profile) {
  if (!user?.uid) throw new Error(t('Usuário não autenticado.'));
  const members = await listClubMembers(clubId);
  const me = members.find((m) => m.user_id === user.uid);
  if (!me) return;
  const admins = members.filter((m) => m.role === CLUB_ROLE.ADMIN);
  if (me.role === CLUB_ROLE.ADMIN && admins.length === 1 && members.length > 1) {
    throw new Error(t('Você é o único administrador. Promova outro membro a administrador antes de sair.'));
  }

  await deleteDoc(doc(db, COL.members, memberDocId(clubId, user.uid)));
  await updateDoc(doc(db, COL.clubs, clubId), { member_count: increment(-1), updated_at: serverTimestamp() }).catch(() => {});
  await syncAthleteProfile(user, profile);
  await createAuditLog({ action: 'club_member_left', actor: user, details: { club_id: clubId } });
}

export async function setMemberRole(clubId, member, role, actor) {
  if (!member?.user_id) throw new Error(t('Membro inválido.'));
  if (role !== CLUB_ROLE.ADMIN && member.role === CLUB_ROLE.ADMIN) {
    // Impede remover o último administrador.
    const members = await listClubMembers(clubId);
    const admins = members.filter((m) => m.role === CLUB_ROLE.ADMIN);
    if (admins.length <= 1) throw new Error(t('O clube precisa ter pelo menos um administrador.'));
  }
  await updateDoc(doc(db, COL.members, memberDocId(clubId, member.user_id)), { role, updated_at: serverTimestamp() });
  await createAuditLog({
    action: role === CLUB_ROLE.ADMIN ? 'club_admin_added' : 'club_admin_removed',
    actor,
    details: { club_id: clubId, user_id: member.user_id },
  });
}

export async function removeMember(clubId, member, actor) {
  if (!member?.user_id) throw new Error(t('Membro inválido.'));
  if (member.role === CLUB_ROLE.ADMIN) {
    const members = await listClubMembers(clubId);
    const admins = members.filter((m) => m.role === CLUB_ROLE.ADMIN);
    if (admins.length <= 1) throw new Error(t('Não é possível remover o último administrador.'));
  }
  await deleteDoc(doc(db, COL.members, memberDocId(clubId, member.user_id)));
  // Um convite que ficou pendente seria a porta de volta de quem foi removido.
  await deleteDoc(doc(db, COL.memberInvites, memberDocId(clubId, member.user_id))).catch(() => {});
  await updateDoc(doc(db, COL.clubs, clubId), { member_count: increment(-1), updated_at: serverTimestamp() }).catch(() => {});
  await createAuditLog({ action: 'club_member_removed', actor, details: { club_id: clubId, user_id: member.user_id } });
}

/* ------------------ Join requests & membership invites ------------------ */

/** Uids dos administradores de um clube (para notificações). */
async function listClubAdminIds(clubId) {
  const members = await listClubMembers(clubId).catch(() => []);
  return members.filter((m) => m.role === CLUB_ROLE.ADMIN).map((m) => m.user_id).filter(Boolean);
}

/**
 * Não-membro pede para ingressar no clube. Cria (ou reaproveita) o pedido
 * pendente e notifica os administradores. Id determinístico evita duplicidade.
 */
export async function requestToJoinClub(club, user, profile) {
  if (!user?.uid) throw new Error(t('Usuário não autenticado.'));
  if (!club?.id) throw new Error(t('Clube inválido.'));
  const existingMember = await getMembership(club.id, user.uid).catch(() => null);
  if (existingMember) return { alreadyMember: true };

  const id = memberDocId(club.id, user.uid);
  const requesterName = profile?.platform_name || profile?.full_name || user.displayName || user.email || 'Atleta';
  await setDoc(doc(db, COL.joinRequests, id), {
    id,
    club_id: club.id,
    club_name: trimmed(club.name),
    user_id: user.uid,
    user_name: requesterName,
    user_email: user.email || '',
    photo_url: profile?.photo_url || user.photoURL || '',
    status: JOIN_REQUEST_STATUS.PENDING,
    created_at: serverTimestamp(),
    created_at_ms: Date.now(),
    updated_at: serverTimestamp(),
  });

  const adminIds = await listClubAdminIds(club.id);
  notifyUsers(adminIds, {
    title: tx('{nome} pediu para entrar em "{clube}"', { nome: requesterName, clube: trimmed(club.name).slice(0, 50) }),
    message: tx('Toque para aprovar ou recusar o pedido na administração do clube.'),
    type: NOTIFICATION_TYPE.CLUB_JOIN_REQUEST,
    link: `/clubes/${club.id}/gerir?aba=ingresso`,
    actor: { uid: user.uid, displayName: requesterName },
  });
  await createAuditLog({ action: 'club_join_requested', actor: user, details: { club_id: club.id } });
  return { ok: true };
}

export async function getMyJoinRequest(clubId, userId) {
  if (!db || !clubId || !userId) return null;
  const snap = await getDoc(doc(db, COL.joinRequests, memberDocId(clubId, userId)));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

export async function listMyJoinRequests(userId) {
  if (!db || !userId) return [];
  const snap = await getDocs(query(collection(db, COL.joinRequests), where('user_id', '==', userId)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function listJoinRequests(clubId) {
  if (!db || !clubId) return [];
  const snap = await getDocs(
    query(collection(db, COL.joinRequests), where('club_id', '==', clubId), where('status', '==', JOIN_REQUEST_STATUS.PENDING)),
  );
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (a.created_at_ms || 0) - (b.created_at_ms || 0));
}

export async function approveJoinRequest(request, actor) {
  if (!request?.club_id || !request?.user_id) throw new Error(t('Pedido inválido.'));
  // Admin cria a associação do solicitante (regra permite admin criar membro).
  await setDoc(doc(db, COL.members, memberDocId(request.club_id, request.user_id)), {
    club_id: request.club_id,
    user_id: request.user_id,
    user_name: request.user_name || 'Atleta',
    // P1-01: o pedido de entrada tem leitura restrita e pode guardar o e-mail;
    // o documento de MEMBRO não pode. Não copiar daqui para lá.
    photo_url: request.photo_url || '',
    role: CLUB_ROLE.MEMBER,
    joined_at: serverTimestamp(),
  });
  await updateDoc(doc(db, COL.joinRequests, memberDocId(request.club_id, request.user_id)), {
    status: JOIN_REQUEST_STATUS.APPROVED,
    responded_by: actor?.uid || null,
    updated_at: serverTimestamp(),
  }).catch(() => {});
  await updateDoc(doc(db, COL.clubs, request.club_id), { member_count: increment(1), updated_at: serverTimestamp() }).catch(() => {});
  notifyUsers([request.user_id], {
    title: tx('Pedido aprovado: você agora é membro de "{clube}"', { clube: trimmed(request.club_name).slice(0, 50) }),
    message: tx('Toque para abrir o clube e ver eventos, mural e fórum.'),
    type: NOTIFICATION_TYPE.CLUB_JOIN_APPROVED,
    link: `/clubes/${request.club_id}`,
    actor,
  });
  await createAuditLog({ action: 'club_join_approved', actor, details: { club_id: request.club_id, user_id: request.user_id } });
}

export async function rejectJoinRequest(request, actor) {
  if (!request?.club_id || !request?.user_id) throw new Error(t('Pedido inválido.'));
  await updateDoc(doc(db, COL.joinRequests, memberDocId(request.club_id, request.user_id)), {
    status: JOIN_REQUEST_STATUS.REJECTED,
    responded_by: actor?.uid || null,
    updated_at: serverTimestamp(),
  });
  notifyUsers([request.user_id], {
    title: tx('Seu pedido para "{clube}" não foi aprovado', { clube: trimmed(request.club_name).slice(0, 50) }),
    message: tx('Você pode falar com um administrador do clube para mais informações.'),
    type: NOTIFICATION_TYPE.CLUB_JOIN_REJECTED,
    link: `/clubes/${request.club_id}`,
    actor,
  });
  await createAuditLog({ action: 'club_join_rejected', actor, details: { club_id: request.club_id, user_id: request.user_id } });
}

/**
 * Admin convida um atleta para o clube. `target` = { user_id, user_name,
 * user_email, photo_url }. O convidado recebe notificação e decide aceitar.
 */
export async function inviteMemberToClub(club, target, inviter, profile) {
  if (!inviter?.uid) throw new Error(t('Usuário não autenticado.'));
  if (!target?.user_id) throw new Error(t('Selecione um atleta para convidar.'));
  const existingMember = await getMembership(club.id, target.user_id).catch(() => null);
  if (existingMember) throw new Error(t('Este atleta já é membro do clube.'));

  const id = memberDocId(club.id, target.user_id);
  const inviterName = profile?.platform_name || inviter.displayName || inviter.email || 'Um administrador';
  await setDoc(doc(db, COL.memberInvites, id), {
    id,
    club_id: club.id,
    club_name: trimmed(club.name),
    user_id: target.user_id,
    user_name: target.user_name || 'Atleta',
    user_email: target.user_email || '',
    photo_url: target.photo_url || '',
    status: MEMBER_INVITE_STATUS.PENDING,
    invited_by: inviter.uid,
    inviter_name: inviterName,
    created_at: serverTimestamp(),
    created_at_ms: Date.now(),
    updated_at: serverTimestamp(),
  });
  notifyUsers([target.user_id], {
    title: tx('{nome} convidou você para o clube "{clube}"', { nome: inviterName, clube: trimmed(club.name).slice(0, 50) }),
    message: tx('Toque para aceitar ou recusar o convite.'),
    type: NOTIFICATION_TYPE.CLUB_INVITE,
    link: `/clubes/${club.id}`,
    actor: { uid: inviter.uid, displayName: inviterName },
  });
  await createAuditLog({ action: 'club_member_invited', actor: inviter, details: { club_id: club.id, user_id: target.user_id } });
}

export async function listClubInvites(clubId) {
  if (!db || !clubId) return [];
  const snap = await getDocs(
    query(collection(db, COL.memberInvites), where('club_id', '==', clubId), where('status', '==', MEMBER_INVITE_STATUS.PENDING)),
  );
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (a.created_at_ms || 0) - (b.created_at_ms || 0));
}

export async function listMyClubInvites(userId) {
  if (!db || !userId) return [];
  const snap = await getDocs(
    query(collection(db, COL.memberInvites), where('user_id', '==', userId), where('status', '==', MEMBER_INVITE_STATUS.PENDING)),
  );
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function getMyClubInvite(clubId, userId) {
  if (!db || !clubId || !userId) return null;
  const snap = await getDoc(doc(db, COL.memberInvites, memberDocId(clubId, userId)));
  if (!snap.exists()) return null;
  const data = snap.data();
  return data.status === MEMBER_INVITE_STATUS.PENDING ? { id: snap.id, ...data } : null;
}

export async function acceptClubInvite(invite, user, profile) {
  if (!user?.uid) throw new Error(t('Usuário não autenticado.'));
  if (!invite?.club_id) throw new Error(t('Convite inválido.'));
  // O próprio convidado cria sua associação (regra permite user_id==uid && member).
  await setDoc(doc(db, COL.members, memberDocId(invite.club_id, user.uid)), memberPayload(invite.club_id, user, profile, CLUB_ROLE.MEMBER));
  await updateDoc(doc(db, COL.memberInvites, memberDocId(invite.club_id, user.uid)), {
    status: MEMBER_INVITE_STATUS.ACCEPTED,
    updated_at: serverTimestamp(),
  }).catch(() => {});
  await updateDoc(doc(db, COL.clubs, invite.club_id), { member_count: increment(1), updated_at: serverTimestamp() }).catch(() => {});
  await syncAthleteProfile(user, profile);
  const me = profile?.platform_name || user.displayName || user.email || 'Um atleta';
  if (invite.invited_by) {
    notifyUsers([invite.invited_by], {
      title: tx('{nome} aceitou o convite e entrou em "{clube}"', { nome: me, clube: trimmed(invite.club_name).slice(0, 50) }),
      message: tx('O atleta agora faz parte do clube.'),
      type: NOTIFICATION_TYPE.CLUB_INVITE_ACCEPTED,
      link: `/clubes/${invite.club_id}?tab=members`,
      actor: { uid: user.uid, displayName: me },
    });
  }
  await createAuditLog({ action: 'club_invite_accepted', actor: user, details: { club_id: invite.club_id } });
}

export async function declineClubInvite(invite, user) {
  if (!user?.uid) throw new Error(t('Usuário não autenticado.'));
  await updateDoc(doc(db, COL.memberInvites, memberDocId(invite.club_id, user.uid)), {
    status: MEMBER_INVITE_STATUS.DECLINED,
    updated_at: serverTimestamp(),
  });
  await createAuditLog({ action: 'club_invite_declined', actor: user, details: { club_id: invite.club_id } });
}

/**
 * Convida vários atletas de uma vez. Cada convite é independente: falhas
 * individuais (ex.: já é membro) não abortam os demais. Retorna um resumo.
 */
export async function inviteMembersToClub(club, targets, inviter, profile) {
  const list = (Array.isArray(targets) ? targets : [targets]).filter((t) => t?.user_id);
  if (list.length === 0) throw new Error(t('Selecione ao menos um atleta.'));
  const results = await Promise.allSettled(
    list.map((t) => inviteMemberToClub(club, t, inviter, profile)),
  );
  const invited = results.filter((r) => r.status === 'fulfilled').length;
  return { invited, failed: results.length - invited };
}

/** Admin cancela um convite pendente. */
export async function cancelClubInvite(invite, actor) {
  if (!invite?.club_id || !invite?.user_id) throw new Error(t('Convite inválido.'));
  await deleteDoc(doc(db, COL.memberInvites, memberDocId(invite.club_id, invite.user_id)));
  await createAuditLog({ action: 'club_invite_cancelled', actor, details: { club_id: invite.club_id, user_id: invite.user_id } });
}

/* -------------------------------- Events -------------------------------- */

/* -------------------------------- Events (e novos avisos) ---------------- */

function sortEvents(list) {
  return list.sort((a, b) => String(a.starts_at || '').localeCompare(String(b.starts_at || '')));
}

/**
 * Lista os eventos visíveis para o usuário em um clube:
 *  - tenta a consulta ampla (funciona para admins/criadores ou quando não há
 *    evento privado bloqueando a leitura);
 *  - se as regras bloquearem (há eventos privados que o usuário não pode ler),
 *    cai para: eventos públicos + eventos privados em que o usuário foi
 *    convidado (via event_invites).
 */
export async function listClubEvents(clubId, userId) {
  if (!db || !clubId) return [];
  try {
    const snap = await getDocs(query(collection(db, COL.events), where('club_id', '==', clubId)));
    return sortEvents(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  } catch (err) {
    logger.info('listClubEvents: fallback para eventos públicos + convites', { clubId, err: err?.code });
    const byId = new Map();
    try {
      const pub = await getDocs(
        query(collection(db, COL.events), where('club_id', '==', clubId), where('visibility', '==', EVENT_VISIBILITY.PUBLIC)),
      );
      pub.docs.forEach((d) => byId.set(d.id, { id: d.id, ...d.data() }));
    } catch (e) {
      logger.error('Falha ao listar eventos públicos do clube:', e);
    }
    if (userId) {
      const invites = await listMyEventInvites(userId).catch(() => []);
      for (const inv of invites.filter((i) => i.club_id === clubId)) {
        if (byId.has(inv.event_id)) continue;
        const ev = await getClubEvent(inv.event_id).catch(() => null);
        if (ev) byId.set(ev.id, ev);
      }
    }
    return sortEvents(Array.from(byId.values()));
  }
}

export async function getClubEvent(eventId) {
  if (!db || !eventId) return null;
  const snap = await getDoc(doc(db, COL.events, eventId));
  if (!snap.exists()) return null;
  return { id: snap.id, ...snap.data() };
}

export async function createClubEvent(clubId, data, user) {
  if (!user?.uid) throw new Error(t('Usuário não autenticado.'));
  if (!trimmed(data.title)) throw new Error(t('Informe o título do evento.'));
  const id = doc(collection(db, COL.events)).id;
  const visibility = data.visibility === EVENT_VISIBILITY.PRIVATE ? EVENT_VISIBILITY.PRIVATE : EVENT_VISIBILITY.PUBLIC;
  await setDoc(doc(db, COL.events, id), {
    id,
    club_id: clubId,
    title: trimmed(data.title),
    description: trimmed(data.description).slice(0, RICH_TEXT_MAX),
    type: data.type || CLUB_EVENT_TYPE.SOCIAL,
    location: trimmed(data.location),
    starts_at: data.starts_at || null,
    recurring: !!data.recurring,
    visibility,
    created_by: user.uid,
    created_by_name: data.created_by_name || user.displayName || user.email || '',
    created_at: serverTimestamp(),
    updated_at: serverTimestamp(),
  });
  // O criador já entra como participante confirmado do evento.
  try {
    await setDoc(doc(db, COL.eventInvites, eventInviteId(id, user.uid)), {
      id: eventInviteId(id, user.uid),
      event_id: id,
      club_id: clubId,
      user_id: user.uid,
      user_name: data.created_by_name || user.displayName || user.email || 'Atleta',
      user_photo: data.created_by_photo || user.photoURL || '',
      status: INVITE_STATUS.GOING,
      source: INVITE_SOURCE.CLUB,
      invited_by: user.uid,
      created_at: serverTimestamp(),
      created_at_ms: Date.now(),
      updated_at: serverTimestamp(),
    });
  } catch (err) {
    logger.error('Falha ao registrar o criador como participante do evento:', err);
  }
  // Semeia a primeira data do evento (quando informada) para que a página do
  // evento já mostre a data com local/horário e permita respostas por data.
  if (data.starts_at) {
    try {
      await addEventDate(id, { club_id: clubId, date_time: data.starts_at, location: trimmed(data.location) }, user);
    } catch (err) {
      logger.error('Falha ao criar a data inicial do evento:', err);
    }
  }
  // Avisa os membros do clube quando um evento PÚBLICO é criado.
  if (visibility === EVENT_VISIBILITY.PUBLIC) {
    try {
      const memberIds = (await listClubMembers(clubId)).map((m) => m.user_id).filter(Boolean);
      const creatorName = data.created_by_name || user.displayName || user.email || 'Um membro';
      notifyUsers(memberIds, {
        title: tx('Novo evento no clube: "{evento}"', { evento: trimmed(data.title).slice(0, 60) }),
        message: tx('{nome} criou um evento. Toque para ver e responder.', { nome: creatorName }),
        type: NOTIFICATION_TYPE.CLUB_EVENT_PUBLISHED,
        link: `/clubes/${clubId}/eventos/${id}`,
        actor: { uid: user.uid, displayName: creatorName },
      });
    } catch (err) {
      logger.error('Falha ao notificar membros sobre novo evento:', err);
    }
  }
  await createAuditLog({ action: 'club_event_created', actor: user, details: { club_id: clubId, event_id: id } });
  return id;
}

export async function updateClubEvent(eventId, updates, actor) {
  const allowed = ['title', 'description', 'type', 'location', 'starts_at', 'recurring', 'visibility'];
  const sanitized = {};
  allowed.forEach((key) => {
    if (updates[key] === undefined) return;
    if (key === 'starts_at') sanitized[key] = updates[key] || null;
    else if (key === 'type') sanitized[key] = updates[key];
    else if (key === 'recurring') sanitized[key] = !!updates[key];
    else if (key === 'visibility') sanitized[key] = updates[key] === EVENT_VISIBILITY.PRIVATE ? EVENT_VISIBILITY.PRIVATE : EVENT_VISIBILITY.PUBLIC;
    else if (key === 'description') sanitized[key] = trimmed(updates[key]).slice(0, RICH_TEXT_MAX);
    else sanitized[key] = trimmed(updates[key]);
  });
  await updateDoc(doc(db, COL.events, eventId), { ...sanitized, updated_at: serverTimestamp() });
  await createAuditLog({ action: 'club_event_updated', actor, details: { event_id: eventId } });
}

/* ----------------------- Event invites / participants ------------------- */

export async function listEventInvites(eventId) {
  if (!db || !eventId) return [];
  const snap = await getDocs(query(collection(db, COL.eventInvites), where('event_id', '==', eventId)));
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (a.created_at_ms || 0) - (b.created_at_ms || 0));
}

export async function listMyEventInvites(userId) {
  if (!db || !userId) return [];
  const snap = await getDocs(query(collection(db, COL.eventInvites), where('user_id', '==', userId)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/**
 * Eventos disponíveis para o usuário na página inicial:
 *  - eventos públicos dos clubes em que o usuário é membro;
 *  - eventos (públicos ou privados) para os quais o usuário foi convidado, de
 *    qualquer clube.
 */
export async function listAvailableEvents(userId, clubIds = []) {
  if (!db || !userId) return [];
  const byId = new Map();
  for (const cid of clubIds) {
    try {
      const snap = await getDocs(
        query(collection(db, COL.events), where('club_id', '==', cid), where('visibility', '==', EVENT_VISIBILITY.PUBLIC)),
      );
      snap.docs.forEach((d) => byId.set(d.id, { id: d.id, ...d.data(), my_invite_status: null }));
    } catch (err) {
      logger.error('Falha ao listar eventos públicos para o início:', err);
    }
  }
  const invites = await listMyEventInvites(userId).catch(() => []);
  const statusByEvent = new Map(invites.map((i) => [i.event_id, i.status]));
  for (const inv of invites) {
    if (!byId.has(inv.event_id)) {
      const ev = await getClubEvent(inv.event_id).catch(() => null);
      if (ev) byId.set(ev.id, { ...ev, my_invite_status: inv.status });
    }
  }
  // Anota a resposta do usuário (quando houver) também nos públicos.
  const result = Array.from(byId.values()).map((ev) => ({
    ...ev,
    my_invite_status: ev.my_invite_status ?? statusByEvent.get(ev.id) ?? null,
  }));
  return result.sort((a, b) => String(a.starts_at || '').localeCompare(String(b.starts_at || '')));
}

export async function getMyEventInvite(eventId, userId) {
  if (!db || !eventId || !userId) return null;
  const snap = await getDoc(doc(db, COL.eventInvites, eventInviteId(eventId, userId)));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

/**
 * Convida um atleta (do clube ou da plataforma) para o evento e notifica-o.
 * `target` = { user_id, user_name, user_photo, source }.
 */
export async function inviteToEvent(event, target, inviter, profile) {
  if (!inviter?.uid) throw new Error(t('Usuário não autenticado.'));
  if (!target?.user_id) throw new Error(t('Selecione um atleta para convidar.'));
  const id = eventInviteId(event.id, target.user_id);
  // Verificação best-effort: se já existe, não sobrescreve a resposta atual.
  try {
    const existing = await getDoc(doc(db, COL.eventInvites, id));
    if (existing.exists()) return existing.data();
  } catch (err) {
    logger.info('inviteToEvent: verificação de convite existente ignorada', { err: err?.code });
  }

  const payload = {
    id,
    event_id: event.id,
    club_id: event.club_id,
    user_id: target.user_id,
    user_name: target.user_name || 'Atleta',
    user_photo: target.user_photo || '',
    status: INVITE_STATUS.INVITED,
    source: target.source === INVITE_SOURCE.PLATFORM ? INVITE_SOURCE.PLATFORM : INVITE_SOURCE.CLUB,
    invited_by: inviter.uid,
    created_at: serverTimestamp(),
    created_at_ms: Date.now(),
    updated_at: serverTimestamp(),
  };
  await setDoc(doc(db, COL.eventInvites, id), payload);

  const inviterName = profile?.platform_name || inviter.displayName || inviter.email || 'Um atleta';
  notifyUsers([target.user_id], {
    title: tx('{nome} convidou você para "{evento}"', { nome: inviterName, evento: trimmed(event.title).slice(0, 60) }),
    message: tx('Toque para ver o evento e responder: Vou, Talvez ou Não vou.'),
    type: NOTIFICATION_TYPE.EVENT_INVITE,
    link: `/clubes/${event.club_id}/eventos/${event.id}`,
    actor: { uid: inviter.uid, displayName: inviterName },
  });
  return payload;
}

/** Resposta do próprio usuário (Vou/Talvez/Não vou) — cria ou atualiza o convite. */
export async function setMyEventResponse(event, status, user, profile) {
  if (!user?.uid) throw new Error(t('Usuário não autenticado.'));
  const id = eventInviteId(event.id, user.uid);
  await setDoc(
    doc(db, COL.eventInvites, id),
    {
      id,
      event_id: event.id,
      club_id: event.club_id,
      user_id: user.uid,
      user_name: profile?.platform_name || user.displayName || user.email || 'Atleta',
      user_photo: profile?.photo_url || user.photoURL || '',
      status,
      source: INVITE_SOURCE.CLUB,
      updated_at: serverTimestamp(),
      created_at_ms: Date.now(),
    },
    { merge: true },
  );
}

export async function removeEventInvite(eventId, userId) {
  await deleteDoc(doc(db, COL.eventInvites, eventInviteId(eventId, userId)));
}

async function deleteSubcollection(eventId, sub) {
  try {
    const snap = await getDocs(collection(db, COL.events, eventId, sub));
    if (snap.empty) return;
    await commitInChunks(snap.docs.map((d) => ({ type: 'delete', ref: d.ref })));
  } catch (err) {
    logger.error(`Falha ao limpar subcoleção ${sub} do evento ${eventId}:`, err);
  }
}

export async function deleteClubEvent(eventId, actor) {
  // RSVPs legados e convites/participações (coleções de nível superior).
  for (const colName of [COL.rsvps, COL.eventInvites]) {
    try {
      const snap = await getDocs(query(collection(db, colName), where('event_id', '==', eventId)));
      if (!snap.empty) await commitInChunks(snap.docs.map((d) => ({ type: 'delete', ref: d.ref })));
    } catch (err) {
      logger.error(`Falha ao limpar ${colName} do evento:`, err);
    }
  }
  // Limpa as subcoleções do evento (best-effort) antes de remover o documento.
  for (const sub of [COL.eventDates, COL.eventDateRsvps, COL.eventMessages, COL.eventParticipants, COL.eventGames]) {
    await deleteSubcollection(eventId, sub);
  }
  await deleteDoc(doc(db, COL.events, eventId));
  await createAuditLog({ action: 'club_event_deleted', actor, details: { event_id: eventId } });
}

/* --------------------------- Event dates -------------------------------- */

export async function listEventDates(eventId) {
  if (!db || !eventId) return [];
  const snap = await getDocs(collection(db, COL.events, eventId, COL.eventDates));
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => String(a.date_time || '').localeCompare(String(b.date_time || '')));
}

export async function addEventDate(eventId, data, user) {
  if (!user?.uid) throw new Error(t('Usuário não autenticado.'));
  const ref = doc(collection(db, COL.events, eventId, COL.eventDates));
  await setDoc(ref, {
    id: ref.id,
    event_id: eventId,
    club_id: data.club_id || '',
    date_time: data.date_time || null,
    location: trimmed(data.location),
    note: trimmed(data.note),
    // ADITIVO (Onda AS): quando preenchido, esta data é servida pelo MÓDULO
    // único de dia de jogo (`game_days/{game_day_id}`) e não por estas
    // subcoleções. Ausente ou null — o caso de tudo o que já está publicado —
    // nada muda: o organizador legado segue lendo e escrevendo aqui.
    game_day_id: trimmed(data.game_day_id) || null,
    created_by: user.uid,
    created_at_ms: Date.now(),
    created_at: serverTimestamp(),
  });
  return ref.id;
}

/**
 * Amarra uma data JÁ EXISTENTE ao módulo de dia de jogo.
 *
 * ⚠️ Existe separado de `updateEventDate` de propósito: aquela função tem uma
 * lista fechada de campos (`date_time`, `location`, `note`), e essa lista é uma
 * proteção — é ela que garante que a edição corriqueira de uma data nunca
 * mexa, de tabela, no campo que decide QUAL CASA serve aquele dia de jogo.
 * Trocar a casa é um ato deliberado, e por isso tem porta própria.
 *
 * Quem chama confere antes que a data está VAZIA (`canUpgradeLegacyDate`):
 * as duas casas guardam em lugares diferentes, então converter uma data com
 * gente ou jogo esconderia esses documentos da tela.
 */
export async function setEventDateGameDay(eventId, dateId, gameDayId) {
  if (!eventId || !dateId || !gameDayId) throw new Error(t('Dados insuficientes.'));
  await updateDoc(doc(db, COL.events, eventId, COL.eventDates, dateId), {
    game_day_id: gameDayId,
    updated_at: serverTimestamp(),
  });
}

export async function updateEventDate(eventId, dateId, updates) {
  const allowed = ['date_time', 'location', 'note'];
  const sanitized = {};
  allowed.forEach((key) => {
    if (updates[key] === undefined) return;
    sanitized[key] = key === 'date_time' ? (updates[key] || null) : trimmed(updates[key]);
  });
  await updateDoc(doc(db, COL.events, eventId, COL.eventDates, dateId), { ...sanitized, updated_at: serverTimestamp() });
}

export async function deleteEventDate(eventId, dateId) {
  await clearGameDayData(eventId, dateId);
  await deleteDoc(doc(db, COL.events, eventId, COL.eventDates, dateId));
}

/* ------------------------- Per-date RSVP -------------------------------- */

export async function listEventDateRsvps(eventId) {
  if (!db || !eventId) return [];
  const snap = await getDocs(collection(db, COL.events, eventId, COL.eventDateRsvps));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function setEventDateRsvp(eventId, dateId, status, user, profile) {
  if (!user?.uid) throw new Error(t('Usuário não autenticado.'));
  await setDoc(doc(db, COL.events, eventId, COL.eventDateRsvps, `${dateId}_${user.uid}`), {
    event_id: eventId,
    date_id: dateId,
    user_id: user.uid,
    user_name: profile?.platform_name || user.displayName || user.email || 'Atleta',
    user_photo: profile?.photo_url || user.photoURL || '',
    status,
    updated_at: serverTimestamp(),
  });
}

/* --------------------------- Event chat --------------------------------- */

export async function listEventMessages(eventId) {
  if (!db || !eventId) return [];
  const snap = await getDocs(collection(db, COL.events, eventId, COL.eventMessages));
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (a.created_at_ms || 0) - (b.created_at_ms || 0));
}

export async function sendEventMessage(eventId, text, user, profile) {
  if (!user?.uid) throw new Error(t('Usuário não autenticado.'));
  const body = trimmed(text, GAME_DAY_LIMITS.MESSAGE_MAX);
  if (!body) throw new Error(t('Escreva uma mensagem.'));
  const ref = doc(collection(db, COL.events, eventId, COL.eventMessages));
  await setDoc(ref, {
    id: ref.id,
    event_id: eventId,
    text: body,
    sender_id: user.uid,
    sender_name: profile?.platform_name || user.displayName || user.email || 'Atleta',
    sender_photo: profile?.photo_url || user.photoURL || '',
    edited: false,
    created_at_ms: Date.now(),
    created_at: serverTimestamp(),
  });
  return ref.id;
}

export async function updateEventMessage(eventId, messageId, text) {
  await updateDoc(doc(db, COL.events, eventId, COL.eventMessages, messageId), {
    text: trimmed(text, GAME_DAY_LIMITS.MESSAGE_MAX),
    edited: true,
    edited_at: serverTimestamp(),
  });
}

export async function deleteEventMessage(eventId, messageId) {
  await deleteDoc(doc(db, COL.events, eventId, COL.eventMessages, messageId));
}

/* ----------------------- Game day participants -------------------------- */

export async function listEventParticipants(eventId) {
  if (!db || !eventId) return [];
  const snap = await getDocs(collection(db, COL.events, eventId, COL.eventParticipants));
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (a.created_at_ms || 0) - (b.created_at_ms || 0));
}

export async function addEventParticipant(eventId, data, user) {
  if (!user?.uid) throw new Error(t('Usuário não autenticado.'));
  const name = trimmed(data.name);
  if (!name) throw new Error(t('Informe o nome do participante.'));
  const ref = doc(collection(db, COL.events, eventId, COL.eventParticipants));
  await setDoc(ref, {
    id: ref.id,
    event_id: eventId,
    date_id: data.date_id || null,
    name,
    user_id: data.user_id || null,
    photo_url: trimmed(data.photo_url),
    source: data.source || 'guest',
    added_by: user.uid,
    created_at_ms: Date.now(),
    created_at: serverTimestamp(),
  });
  return ref.id;
}

/**
 * Define/limpa a DUPLA VINCULADA (mútua) de um participante do dia de jogo do
 * clube. É a mesma ferramenta do dia de jogo do atleta, sobre o armazenamento
 * do clube: o vínculo é gravado nos DOIS documentos, porque um `partner_id`
 * de um lado só não é dupla — é dado pela metade, e prenderia alguém a quem
 * não o escolheu.
 *
 * `partner_id` é campo OPCIONAL: participante que nunca vinculou dupla não tem
 * o campo, e continua se comportando exatamente como antes.
 *
 * @param {string} eventId
 * @param {string} participantId
 * @param {string|null} partnerId  null desfaz o vínculo
 */
export async function setEventParticipantPartner(eventId, participantId, partnerId) {
  if (!eventId || !participantId) throw new Error(t('Participante inválido.'));
  if (partnerId && partnerId === participantId) throw new Error(t('Escolha outro participante.'));
  const todos = await listEventParticipants(eventId);
  const porId = new Map(todos.map((p) => [p.id, p]));
  const eu = porId.get(participantId);
  if (!eu) throw new Error(t('Participante não encontrado.'));

  const ref = (pid) => doc(db, COL.events, eventId, COL.eventParticipants, pid);
  const batch = writeBatch(db);
  // Solta quem estava vinculado aos dois lados antes de amarrar o novo par —
  // senão sobra um `partner_id` apontando para alguém que já tem outra dupla.
  const soltar = (p) => {
    if (p?.partner_id && p.partner_id !== participantId && p.partner_id !== partnerId && porId.has(p.partner_id)) {
      batch.update(ref(p.partner_id), { partner_id: null });
    }
  };

  if (!partnerId) {
    if (eu.partner_id && porId.has(eu.partner_id)) batch.update(ref(eu.partner_id), { partner_id: null });
    batch.update(ref(participantId), { partner_id: null });
  } else {
    const parceiro = porId.get(partnerId);
    if (!parceiro) throw new Error(t('Parceiro não encontrado.'));
    soltar(eu);
    soltar(parceiro);
    batch.update(ref(participantId), { partner_id: partnerId });
    batch.update(ref(partnerId), { partner_id: participantId });
  }
  await batch.commit();
}

export async function removeEventParticipant(eventId, participantId) {
  if (!eventId || !participantId) return;
  // Sela o `user_id` do participante (se for atleta da plataforma) nas partidas
  // DELE do mesmo dia (date_id) ANTES de apagá-lo, para que suas partidas
  // decididas sigam contando mesmo depois de ele sair do dia de jogo. O jogo
  // passa a se basear na uid, não na relação atual de participantes.
  try {
    const pSnap = await getDoc(doc(db, COL.events, eventId, COL.eventParticipants, participantId));
    const participant = pSnap.exists() ? { id: pSnap.id, ...pSnap.data() } : null;
    if (participant?.user_id) {
      const dateId = participant.date_id || null;
      const games = (await listEventGames(eventId))
        .filter((g) => (g.date_id || null) === dateId);
      const patches = sealParticipantUidIntoGames(games, participant);
      if (patches.length) {
        const batch = writeBatch(db);
        patches.forEach((p) => batch.update(doc(db, COL.events, eventId, COL.eventGames, p.id), {
          side_a: p.side_a,
          side_b: p.side_b,
          updated_at: serverTimestamp(),
        }));
        await batch.commit();
      }
    }
  } catch (err) {
    logger.error('removeEventParticipant: selagem de uid nas partidas falhou:', err);
  }
  await deleteDoc(doc(db, COL.events, eventId, COL.eventParticipants, participantId));
}

/* -------------------------- Game day games ------------------------------ */

export async function listEventGames(eventId) {
  if (!db || !eventId) return [];
  const snap = await getDocs(collection(db, COL.events, eventId, COL.eventGames));
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || (a.created_at_ms || 0) - (b.created_at_ms || 0));
}

/**
 * Reúne todos os jogos dos dias de jogo de um clube (para o ranking interno).
 * Lê os eventos do clube e concatena os jogos de cada um. Read-only.
 */
export async function listClubGameResults(clubId, userId) {
  if (!db || !clubId) return [];
  const events = await listClubEvents(clubId, userId);
  const all = [];
  for (const ev of (events || [])) {
    // eslint-disable-next-line no-await-in-loop
    const games = await listEventGames(ev.id);
    all.push(...games);
  }
  return all;
}

function sanitizeGameSide(side) {
  return (Array.isArray(side) ? side : [])
    .filter((p) => p && (p.name || p.id))
    .slice(0, 2)
    .map((p) => ({
      id: p.id || null,
      // Wave C.6: preserva o user_id real (se for um atleta da plataforma)
      // para que o Cloud Function de ranking possa agregar por uid.
      // Convidados (sem user_id) ficam com `user_id: null`.
      user_id: p.user_id || null,
      name: trimmed(p.name) || 'Jogador',
    }));
}

/**
 * Dispara (best-effort, SEM bloquear a mutação) a sincronização do espelho de
 * ranking de um dia de jogo (date_id) após alteração de jogos, caso o dia já
 * esteja publicado. Assim, partidas AVULSAS lançadas depois da publicação
 * inicial entram no ranking/rating/DUPR sem exigir republicação manual.
 *
 * Importa o serviço de publicação sob demanda para evitar ciclo de import.
 * As partidas de origem (que o organizador vê) já foram gravadas de forma
 * síncrona; o espelho é atualizado em segundo plano. Erros só são logados.
 */
function autoSyncEventDateRanking(eventId, dateId, user) {
  if (!eventId || !dateId) return;
  import('./rankingPublishingService.js')
    .then(({ syncEventDateRankingIfPublished }) => syncEventDateRankingIfPublished(eventId, dateId, user))
    .catch((err) => logger.error('Auto-sincronização do ranking do dia de jogo (clube) falhou:', err));
}

export async function addEventGame(eventId, data, user) {
  if (!user?.uid) throw new Error(t('Usuário não autenticado.'));
  const ref = doc(collection(db, COL.events, eventId, COL.eventGames));
  await setDoc(ref, buildGamePayload(ref.id, eventId, data, user));
  autoSyncEventDateRanking(eventId, data.date_id || null, user);
  return ref.id;
}

function buildGamePayload(id, eventId, data, user) {
  const side_a = sanitizeGameSide(data.side_a);
  const side_b = sanitizeGameSide(data.side_b);
  return {
    id,
    event_id: eventId,
    date_id: data.date_id || null,
    round: data.round ?? null,
    court: data.court ?? null,
    kind: data.kind === 'singles' ? 'singles' : 'doubles',
    side_a,
    side_b,
    score_a: Number.isFinite(data.score_a) ? data.score_a : null,
    score_b: Number.isFinite(data.score_b) ? data.score_b : null,
    order: Number.isFinite(data.order) ? data.order : Date.now(),
    created_by: user.uid,
    created_at_ms: Date.now(),
    created_at: serverTimestamp(),
  };
}

export async function updateEventGame(eventId, gameId, updates, user) {
  const sanitized = {};
  if (updates.side_a !== undefined) sanitized.side_a = sanitizeGameSide(updates.side_a);
  if (updates.side_b !== undefined) sanitized.side_b = sanitizeGameSide(updates.side_b);
  if (updates.round !== undefined) sanitized.round = updates.round;
  if (updates.kind !== undefined) sanitized.kind = updates.kind === 'singles' ? 'singles' : 'doubles';
  if (updates.score_a !== undefined) sanitized.score_a = Number.isFinite(updates.score_a) ? updates.score_a : null;
  if (updates.score_b !== undefined) sanitized.score_b = Number.isFinite(updates.score_b) ? updates.score_b : null;
  // Placar por sets (opcional): a lista dos sets e o total de pontos. Nulos
  // quando o jogo volta a um set só.
  if (updates.sets !== undefined) {
    sanitized.sets = Array.isArray(updates.sets) && updates.sets.length > 1
      ? updates.sets.map((x) => ({ a: Number(x?.a) || 0, b: Number(x?.b) || 0 }))
      : null;
  }
  if (updates.points_a !== undefined) sanitized.points_a = Number.isFinite(updates.points_a) ? updates.points_a : null;
  if (updates.points_b !== undefined) sanitized.points_b = Number.isFinite(updates.points_b) ? updates.points_b : null;
  if (updates.order !== undefined) sanitized.order = updates.order;
  await updateDoc(doc(db, COL.events, eventId, COL.eventGames, gameId), { ...sanitized, updated_at: serverTimestamp() });
  // Resolve o date_id para sincronizar o dia correto (best-effort). Prefere o
  // date_id informado pelo chamador (a UI já o tem em mãos) e só relê o doc
  // como fallback. `date_id` não é persistido aqui — serve só para o sync.
  try {
    let dateId = updates.date_id || null;
    if (!dateId) {
      const snap = await getDoc(doc(db, COL.events, eventId, COL.eventGames, gameId));
      dateId = snap.exists() ? (snap.data().date_id || null) : null;
    }
    autoSyncEventDateRanking(eventId, dateId, user);
  } catch (err) {
    logger.error('updateEventGame: leitura do date_id para sincronização falhou:', err);
  }
}

export async function deleteEventGame(eventId, gameId, user) {
  // Lê o date_id ANTES de apagar, para sincronizar o dia correto (best-effort).
  let dateId = null;
  try {
    const snap = await getDoc(doc(db, COL.events, eventId, COL.eventGames, gameId));
    if (snap.exists()) dateId = snap.data().date_id || null;
  } catch (err) {
    logger.error('deleteEventGame: leitura do date_id para sincronização falhou:', err);
  }
  await deleteDoc(doc(db, COL.events, eventId, COL.eventGames, gameId));
  autoSyncEventDateRanking(eventId, dateId, user);
}

/**
 * Substitui os jogos de um dia de jogo (date_id) por uma nova lista (sorteio).
 * Apaga apenas os jogos daquele dia e grava os novos em lote.
 */
export async function replaceEventGames(eventId, games, user, dateId = null) {
  if (!user?.uid) throw new Error(t('Usuário não autenticado.'));
  const existing = await getDocs(collection(db, COL.events, eventId, COL.eventGames));
  const ops = existing.docs
    .filter((d) => (d.data().date_id || null) === (dateId || null))
    .map((d) => ({ type: 'delete', ref: d.ref }));
  games.forEach((g, i) => {
    const ref = doc(collection(db, COL.events, eventId, COL.eventGames));
    ops.push({ type: 'set', ref, data: buildGamePayload(ref.id, eventId, { ...g, date_id: dateId, order: i }, user) });
  });
  await commitInChunks(ops);
  autoSyncEventDateRanking(eventId, dateId, user);
}

/**
 * Sorteio ADITIVO de um dia de jogo (date_id): adiciona novos jogos SEM apagar
 * os já lançados. Remove apenas os jogos indicados em `removeIds` (jogos sem
 * resultado que o usuário optou por substituir). Jogos com resultado nunca são
 * tocados aqui.
 *
 * @param {string} eventId
 * @param {{ removeIds?: string[], games?: Array, orderBase?: number }} plan
 * @param {object} user
 * @param {string|null} dateId
 */
export async function appendEventGames(eventId, { removeIds = [], games = [], orderBase = 0 } = {}, user, dateId = null) {
  if (!user?.uid) throw new Error(t('Usuário não autenticado.'));
  const base = Number.isFinite(orderBase) ? orderBase : 0;
  const ops = [];
  removeIds.forEach((id) => {
    if (id) ops.push({ type: 'delete', ref: doc(db, COL.events, eventId, COL.eventGames, id) });
  });
  games.forEach((g, i) => {
    const ref = doc(collection(db, COL.events, eventId, COL.eventGames));
    ops.push({ type: 'set', ref, data: buildGamePayload(ref.id, eventId, { ...g, date_id: dateId, order: g.order ?? base + i }, user) });
  });
  if (ops.length > 0) await commitInChunks(ops);
  autoSyncEventDateRanking(eventId, dateId, user);
}

export async function clearEventGames(eventId, dateId = null, user) {
  const snap = await getDocs(collection(db, COL.events, eventId, COL.eventGames));
  const ops = snap.docs
    .filter((d) => (d.data().date_id || null) === (dateId || null))
    .map((d) => ({ type: 'delete', ref: d.ref }));
  if (ops.length > 0) await commitInChunks(ops);
  autoSyncEventDateRanking(eventId, dateId, user);
}

/**
 * Remove participantes e jogos associados a um dia de jogo (ao excluí-lo).
 */
export async function clearGameDayData(eventId, dateId) {
  if (!dateId) return;
  try {
    const [parts, games] = await Promise.all([
      getDocs(collection(db, COL.events, eventId, COL.eventParticipants)),
      getDocs(collection(db, COL.events, eventId, COL.eventGames)),
    ]);
    // Wave C: também limpa o espelhamento no ranking nacional.
    try {
      const { clearPublishedGamesForDate } = await import('./rankingPublishingService.js');
      await clearPublishedGamesForDate(eventId, dateId);
    } catch (err) {
      logger.error('Falha ao limpar o espelhamento do ranking (Wave C):', err);
    }
    const ops = [
      ...parts.docs.filter((d) => d.data().date_id === dateId),
      ...games.docs.filter((d) => d.data().date_id === dateId),
    ].map((d) => ({ type: 'delete', ref: d.ref }));
    if (ops.length > 0) await commitInChunks(ops);
  } catch (err) {
    logger.error('Falha ao limpar dados do dia de jogo:', err);
  }
}

export async function listEventRsvps(eventId) {
  if (!db || !eventId) return [];
  const snap = await getDocs(query(collection(db, COL.rsvps), where('event_id', '==', eventId)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function setEventRsvp(event, status, user, profile) {
  if (!user?.uid) throw new Error(t('Usuário não autenticado.'));
  await setDoc(doc(db, COL.rsvps, rsvpDocId(event.id, user.uid)), {
    event_id: event.id,
    club_id: event.club_id,
    user_id: user.uid,
    user_name: profile?.platform_name || user.displayName || user.email || 'Atleta',
    status,
    updated_at: serverTimestamp(),
  });
}

/* --------------------------------- Posts -------------------------------- */

export async function listClubPosts(clubId) {
  if (!db || !clubId) return [];
  const snap = await getDocs(query(collection(db, COL.posts), where('club_id', '==', clubId)));
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.created_at_ms || 0) - (a.created_at_ms || 0));
}

export async function createClubPost(clubId, input, user, profile) {
  if (!user?.uid) throw new Error(t('Usuário não autenticado.'));
  // Aceita string (mensagem) ou objeto { content, images }.
  const payload = typeof input === 'string' ? { content: input } : (input || {});
  const text = trimmed(payload.content);
  const images = Array.isArray(payload.images)
    ? payload.images
        .filter((img) => img && isAllowedImageUrl(img.url))
        .slice(0, 10)
        .map((img) => ({
          url: img.url,
          path: img.path || '',
          name: img.name || 'imagem',
          content_type: img.contentType || img.content_type || '',
          size: img.size || 0,
        }))
    : [];

  if (!text && images.length === 0) throw new Error(t('Escreva uma mensagem ou anexe uma imagem.'));

  const id = doc(collection(db, COL.posts)).id;
  await setDoc(doc(db, COL.posts, id), {
    id,
    club_id: clubId,
    author_id: user.uid,
    author_name: profile?.platform_name || user.displayName || user.email || 'Atleta',
    author_photo: profile?.photo_url || user.photoURL || '',
    content: text.slice(0, 2000),
    images,
    created_at_ms: Date.now(),
    created_at: serverTimestamp(),
  });
  return id;
}

export async function deleteClubPost(postId, actor) {
  await deleteDoc(doc(db, COL.posts, postId));
  await createAuditLog({ action: 'club_post_deleted', actor, details: { post_id: postId } });
}
