/**
 * Serviço de reservas compartilhadas (multi-atleta) e reservas de aula.
 * Opera sobre a mesma coleção `arena_bookings`, de forma aditiva: uma reserva
 * ganha `participants`, `participant_ids`, `invited_ids`, `open_join`,
 * `max_participants`, `booking_type` e (para aulas) `coach_id`.
 *
 * Regras Firestore (arena_bookings): leem/escrevem o dono original, os
 * participantes (aceitos e convidados), o professor (coach_id), qualquer um
 * numa reserva aberta, o gestor da arena e o admin.
 */

import {
  collection, doc, getDoc, getDocs, setDoc, updateDoc,
  query, where, serverTimestamp,
} from 'firebase/firestore';
import { db } from '@/core/config/firebase';
import { createAuditLog } from '@/core/services/auditService';
import { notifyUsers, NOTIFICATION_TYPE } from '@/core/services/notificationService';
import { ARENA_COLLECTIONS, BOOKING_STATUS, BOOKING_KIND, PAYMENT_STATUS } from '../domain/constants.js';
import { isValidSlot } from '../domain/booking.js';
import { validateBookingRequest } from '../domain/booking_conflict.js';
import { pickAvailableCourt } from '../domain/court_assignment.js';
import { courtsForSport, bookingSportField } from '../domain/bookingSport.js';
import {
  BOOKING_TYPE, buildParticipants, ownerIds, invitedIds, addInvite,
  acceptInvite, declineInvite, joinOpen, removeParticipant, removeParticipantAt,
  seedParticipantsFromOwner, addManualParticipant, isOwner, isInvited, canJoin,
} from '../domain/shared_booking.js';
import { listArenaCourtSchedules, listArenaCourts } from './arenaService.js';
import { listArenaManagerIds } from './arenaService.js';
// A mesma leitura da reserva comum: quem não gere a arena recebe a ocupação
// do servidor (a consulta direta é recusada pela regra — docs/23 §16).
import { listArenaBookings } from './bookingService.js';
import { t, tx } from '@/core/i18n';

const COL = ARENA_COLLECTIONS;
const str = (v) => String(v ?? '').trim();
function num(v) {
  if (v === '' || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, n) : null;
}
function displayName(user, profile) {
  return profile?.platform_name || profile?.full_name || user?.displayName || user?.email || 'Atleta';
}

/** Deriva os arrays denormalizados a partir dos participantes. */
function denorm(participants) {
  return {
    participants,
    participant_ids: ownerIds(participants),
    invited_ids: invitedIds(participants),
  };
}

async function courtSchedulesFor(arenaId, courtId) {
  try {
    const all = await listArenaCourtSchedules(arenaId);
    return all.filter((s) => !s.court_id || s.court_id === courtId);
  } catch {
    return [];
  }
}

/* ------------------------------ Criação ------------------------------ */

/**
 * Cria uma reserva compartilhada (ou de aula). O solicitante é co-proprietário;
 * os convidados entram como convite pendente. Pode nascer aberta (open_join) com
 * ou sem limite (max_participants).
 *
 * @param {object} arena
 * @param {object} user solicitante autenticado
 * @param {object} profile perfil do solicitante
 * @param {{
 *   court_id, date, start, end, notes?,
 *   invitees?: Array<{athlete_id,name,photo?,slot?}>,
 *   open_join?: boolean, max_participants?: number|null,
 *   booking_type?: 'court'|'coach_lesson', coach_id?: string|null,
 *   as_coach?: boolean  // professor reservando (não entra como participante pagante)
 * }} input
 */
export async function createSharedBooking(arena, user, profile, input) {
  if (!user?.uid) throw new Error(t('Usuário não autenticado.'));
  const slot = { date: str(input.date), start: str(input.start), end: str(input.end) };
  if (!isValidSlot(slot)) throw new Error(t('Preencha a data e um horário válido (fim depois do início).'));

  const existing = await listArenaBookings(arena.id);
  // Quadra escolhida OU atribuição automática de uma quadra livre.
  const courts = await listArenaCourts(arena.id).catch(() => []);
  let courtId = str(input.court_id);
  if (!courtId) {
    const allSchedules = await listArenaCourtSchedules(arena.id).catch(() => []);
    // Com esporte escolhido, só entre as quadras que o recebem (docs/62).
    courtId = pickAvailableCourt(courtsForSport(courts, str(input.sport)), slot, existing, allSchedules);
    if (!courtId) throw new Error(t('Nenhuma quadra livre neste horário. Escolha outro horário.'));
  }
  const esporte = bookingSportField(courts.find((c) => c.id === courtId) || null, str(input.sport));
  const v = validateBookingRequest({
    date: slot.date, start_time: slot.start, end_time: slot.end,
    court_id: courtId, existingBookings: existing, court_schedules: await courtSchedulesFor(arena.id, courtId),
  });
  if (!v.ok) throw new Error(v.message);

  const bookingType = input.booking_type === BOOKING_TYPE.COACH_LESSON ? BOOKING_TYPE.COACH_LESSON : BOOKING_TYPE.COURT;
  const asCoach = input.as_coach === true;

  // O solicitante entra como participante, exceto quando é o professor
  // reservando a quadra (ele é coach_id, não participante pagante).
  const initiator = asCoach ? null : {
    athlete_id: user.uid,
    name: displayName(user, profile),
    photo: profile?.photo_url || user.photoURL || '',
    slot: input.self_slot && isValidSlot({ date: slot.date, ...input.self_slot }) ? input.self_slot : null,
  };
  const participants = buildParticipants(initiator, input.invitees || []);

  const id = doc(collection(db, COL.bookings)).id;
  const maxP = num(input.max_participants);
  const payload = {
    id,
    arena_id: arena.id,
    arena_name: str(arena.name),
    court_id: courtId,
    ...esporte,
    athlete_id: asCoach ? null : user.uid,
    athlete_name: asCoach ? (str(input.coach_name) || displayName(user, profile)) : displayName(user, profile),
    athlete_photo: profile?.photo_url || user.photoURL || '',
    kind: BOOKING_KIND.SINGLE,
    slots: [slot],
    recurrence: null,
    notes: str(input.notes).slice(0, 600),
    status: BOOKING_STATUS.REQUESTED,
    is_instant: false,
    shared: true,
    booking_type: bookingType,
    coach_id: bookingType === BOOKING_TYPE.COACH_LESSON ? (str(input.coach_id) || user.uid) : null,
    open_join: input.open_join === true,
    max_participants: maxP,
    ...denorm(participants),
    payment_method: null,
    proposed_price: num(input.proposed_price),
    agreed_price: null,
    payment_status: PAYMENT_STATUS.NONE,
    created_by: user.uid,
    created_at: serverTimestamp(),
    created_at_ms: Date.now(),
    updated_at: serverTimestamp(),
  };
  await setDoc(doc(db, COL.bookings, id), payload);

  // Notifica convidados e gestores.
  const inviteeIds = invitedIds(participants);
  if (inviteeIds.length > 0) {
    notifyUsers(inviteeIds, {
      title: tx('Convite para dividir uma quadra'),
      message: tx('{nome} convidou você para {data} {inicio}–{fim} em {arena}.', { nome: payload.athlete_name, data: slot.date, inicio: slot.start, fim: slot.end, arena: str(arena.name).slice(0, 40) }),
      type: NOTIFICATION_TYPE.GENERIC,
      link: '/minhas-reservas',
      actor: { uid: user.uid, displayName: payload.athlete_name },
    });
  }
  const managerIds = await listArenaManagerIds(arena.id).catch(() => []);
  notifyUsers(managerIds, {
    title: bookingType === BOOKING_TYPE.COACH_LESSON
      ? tx('Nova reserva de aula — "{arena}"', { arena: str(arena.name).slice(0, 40) })
      : tx('Nova reserva compartilhada — "{arena}"', { arena: str(arena.name).slice(0, 40) }),
    message: tx('{nome} solicitou {data} {inicio}. Toque para responder.', { nome: payload.athlete_name, data: slot.date, inicio: slot.start }),
    type: NOTIFICATION_TYPE.GENERIC,
    link: `/arenas/${arena.id}/gerir`,
    actor: { uid: user.uid, displayName: payload.athlete_name },
  });
  await createAuditLog({ action: 'arena_booking_shared_created', actor: user, details: { arena_id: arena.id, booking_id: id, type: bookingType } });
  return id;
}

/* --------------------------- Participação --------------------------- */

async function reload(bookingId) {
  const snap = await getDoc(doc(db, COL.bookings, bookingId));
  if (!snap.exists()) throw new Error(t('Reserva não encontrada.'));
  return { id: snap.id, ...snap.data() };
}

/** Aceita um convite (opcionalmente com sub-horário próprio). */
export async function acceptBookingInvite(booking, user, profile, { slot = null } = {}) {
  if (!user?.uid) throw new Error(t('Usuário não autenticado.'));
  if (!isInvited(booking, user.uid)) throw new Error(t('Você não tem convite para esta reserva.'));
  // Garante que o participante tem nome/foto atualizados.
  let participants = booking.participants.map((p) => (
    p.athlete_id === user.uid
      ? { ...p, name: p.name || displayName(user, profile), photo: p.photo || profile?.photo_url || '' }
      : p
  ));
  participants = acceptInvite(participants, user.uid, slot);
  await updateDoc(doc(db, COL.bookings, booking.id), { ...denorm(participants), updated_at: serverTimestamp() });
  notifyUsers([booking.athlete_id, booking.coach_id].filter(Boolean), {
    title: tx('Convite de reserva aceito'),
    message: tx('{nome} entrou na reserva de {arena}.', { nome: displayName(user, profile), arena: booking.arena_name }),
    type: NOTIFICATION_TYPE.GENERIC,
    link: '/minhas-reservas',
    actor: { uid: user.uid },
  });
  await createAuditLog({ action: 'arena_booking_invite_accepted', actor: user, details: { booking_id: booking.id } });
}

/** Recusa um convite. */
export async function declineBookingInvite(booking, user) {
  if (!user?.uid) throw new Error(t('Usuário não autenticado.'));
  if (!isInvited(booking, user.uid)) throw new Error(t('Você não tem convite para esta reserva.'));
  const participants = declineInvite(booking.participants, user.uid);
  await updateDoc(doc(db, COL.bookings, booking.id), { ...denorm(participants), updated_at: serverTimestamp() });
  await createAuditLog({ action: 'arena_booking_invite_declined', actor: user, details: { booking_id: booking.id } });
}

/** Ingressa numa reserva aberta como co-proprietário. */
export async function joinOpenBooking(booking, user, profile, { slot = null } = {}) {
  if (!user?.uid) throw new Error(t('Usuário não autenticado.'));
  if (!canJoin(booking, user.uid)) throw new Error(t('Não é possível entrar nesta reserva.'));
  const participants = joinOpen(booking.participants, {
    athlete_id: user.uid, name: displayName(user, profile), photo: profile?.photo_url || user.photoURL || '',
  }, slot);
  await updateDoc(doc(db, COL.bookings, booking.id), { ...denorm(participants), updated_at: serverTimestamp() });
  notifyUsers([booking.athlete_id, booking.coach_id].filter(Boolean), {
    title: tx('Alguém entrou na sua reserva aberta'),
    message: tx('{nome} entrou na reserva de {arena}.', { nome: displayName(user, profile), arena: booking.arena_name }),
    type: NOTIFICATION_TYPE.GENERIC,
    link: '/minhas-reservas',
    actor: { uid: user.uid },
  });
  await createAuditLog({ action: 'arena_booking_joined', actor: user, details: { booking_id: booking.id } });
}

/** Sai da reserva (remove-se dos participantes). Qualquer participante pode. */
export async function leaveBooking(booking, user) {
  if (!user?.uid) throw new Error(t('Usuário não autenticado.'));
  const participants = removeParticipant(booking.participants || [], user.uid);
  const patch = { ...denorm(participants), updated_at: serverTimestamp() };
  // Se era o dono original, transfere a titularidade nominal para outro dono.
  if (booking.athlete_id === user.uid) {
    patch.athlete_id = ownerIds(participants)[0] || null;
  }
  await updateDoc(doc(db, COL.bookings, booking.id), patch);
  await createAuditLog({ action: 'arena_booking_left', actor: user, details: { booking_id: booking.id } });
}

/** Convida mais atletas (qualquer co-proprietário ou o professor). */
export async function inviteToBooking(booking, user, invitees = []) {
  if (!user?.uid) throw new Error(t('Usuário não autenticado.'));
  if (!isOwner(booking, user.uid) && booking.coach_id !== user.uid) throw new Error(t('Sem permissão para convidar.'));
  let participants = booking.participants || [];
  invitees.forEach((inv) => { participants = addInvite(participants, inv, user.uid); });
  await updateDoc(doc(db, COL.bookings, booking.id), { ...denorm(participants), updated_at: serverTimestamp() });
  const newIds = invitees.map((i) => i.athlete_id).filter(Boolean);
  if (newIds.length > 0) {
    notifyUsers(newIds, {
      title: tx('Convite para dividir uma quadra'),
      message: tx('Você foi convidado para uma reserva em {arena}.', { arena: str(booking.arena_name).slice(0, 40) }),
      type: NOTIFICATION_TYPE.GENERIC,
      link: '/minhas-reservas',
      actor: { uid: user.uid },
    });
  }
  await createAuditLog({ action: 'arena_booking_invited', actor: user, details: { booking_id: booking.id, count: newIds.length } });
}

/**
 * Adiciona múltiplos responsáveis a QUALQUER reserva (inclusive as de dono único).
 * Atletas da plataforma entram como convite (aceitam a vinculação); avulsos por
 * nome entram já como co-responsáveis aceitos. Se a reserva ainda não era
 * compartilhada, o dono original vira o primeiro co-proprietário aceito.
 *
 * Autorizado ao gestor da arena/admin (byManager, via regras Firestore) ou a um
 * co-proprietário/professor da reserva.
 *
 * @param {object} booking
 * @param {object} actor
 * @param {{ invites?: Array<{athlete_id,name,photo?}>, names?: string[] }} additions
 * @param {{ byManager?: boolean }} opts
 */
export async function addBookingResponsibles(booking, actor, { invites = [], names = [] } = {}, { byManager = false } = {}) {
  if (!actor?.uid) throw new Error(t('Usuário não autenticado.'));
  if (!byManager && !isOwner(booking, actor.uid) && booking.coach_id !== actor.uid) {
    throw new Error(t('Sem permissão para adicionar responsáveis.'));
  }
  const cleanInvites = (invites || []).filter((i) => i && i.athlete_id);
  const cleanNames = (names || []).map(str).filter(Boolean);
  if (cleanInvites.length === 0 && cleanNames.length === 0) {
    throw new Error(t('Escolha ao menos um atleta ou informe um nome.'));
  }
  let participants = seedParticipantsFromOwner(booking);
  cleanInvites.forEach((inv) => { participants = addInvite(participants, inv, actor.uid); });
  cleanNames.forEach((nm) => { participants = addManualParticipant(participants, nm, actor.uid); });

  await updateDoc(doc(db, COL.bookings, booking.id), {
    shared: true,
    ...denorm(participants),
    updated_at: serverTimestamp(),
  });

  const inviteeIds = cleanInvites.map((i) => i.athlete_id).filter(Boolean);
  if (inviteeIds.length > 0) {
    notifyUsers(inviteeIds, {
      title: tx('Você foi incluído como responsável por uma reserva'),
      message: tx('Confirme sua participação na reserva de {arena}.', { arena: str(booking.arena_name).slice(0, 40) }),
      type: NOTIFICATION_TYPE.GENERIC,
      link: '/minhas-reservas',
      actor: { uid: actor.uid },
    });
  }
  await createAuditLog({
    action: 'arena_booking_responsibles_added',
    actor,
    details: { booking_id: booking.id, invited: inviteeIds.length, manual: cleanNames.length },
  });
}

/**
 * Remove um responsável da reserva. Atleta da plataforma por athlete_id; avulso
 * por índice na lista de participantes. Gestor/admin (byManager) ou co-proprietário.
 */
export async function removeBookingResponsible(booking, actor, { athlete_id = null, index = null } = {}, { byManager = false } = {}) {
  if (!actor?.uid) throw new Error(t('Usuário não autenticado.'));
  if (!byManager && !isOwner(booking, actor.uid) && booking.coach_id !== actor.uid) {
    throw new Error(t('Sem permissão para remover responsáveis.'));
  }
  let participants = seedParticipantsFromOwner(booking);
  if (athlete_id) participants = removeParticipant(participants, athlete_id);
  else if (index != null) participants = removeParticipantAt(participants, index);
  else throw new Error(t('Informe o responsável a remover.'));

  const patch = { ...denorm(participants), updated_at: serverTimestamp() };
  // Se removeu o dono nominal, promove outro co-proprietário a titular.
  if (athlete_id && booking.athlete_id === athlete_id) {
    const nextOwner = participants.find((p) => p.athlete_id && p.status === 'accepted')
      || participants.find((p) => p.status === 'accepted');
    patch.athlete_id = nextOwner?.athlete_id || null;
    patch.athlete_name = nextOwner?.name || '';
    patch.athlete_photo = nextOwner?.photo || '';
  }
  await updateDoc(doc(db, COL.bookings, booking.id), patch);
  await createAuditLog({ action: 'arena_booking_responsible_removed', actor, details: { booking_id: booking.id } });
}

/** Edita configurações da reserva (aberta/limite/notas). Qualquer co-proprietário. */
export async function updateSharedBookingSettings(booking, user, patch = {}) {
  if (!user?.uid) throw new Error(t('Usuário não autenticado.'));
  if (!isOwner(booking, user.uid) && booking.coach_id !== user.uid) throw new Error(t('Sem permissão para editar.'));
  const update = { updated_at: serverTimestamp() };
  if (patch.open_join !== undefined) update.open_join = patch.open_join === true;
  if (patch.max_participants !== undefined) update.max_participants = num(patch.max_participants);
  if (patch.notes !== undefined) update.notes = str(patch.notes).slice(0, 600);
  await updateDoc(doc(db, COL.bookings, booking.id), update);
  await createAuditLog({ action: 'arena_booking_settings', actor: user, details: { booking_id: booking.id } });
}

/** Define/atualiza o sub-horário de um participante (self ou, se dono, de outro). */
export async function setParticipantSlot(booking, user, athleteId, slot) {
  if (!user?.uid) throw new Error(t('Usuário não autenticado.'));
  const target = athleteId || user.uid;
  if (target !== user.uid && !isOwner(booking, user.uid) && booking.coach_id !== user.uid) {
    throw new Error(t('Sem permissão.'));
  }
  const participants = (booking.participants || []).map((p) => (
    p.athlete_id === target ? { ...p, slot: slot && slot.start && slot.end ? { start: str(slot.start), end: str(slot.end) } : null } : p
  ));
  await updateDoc(doc(db, COL.bookings, booking.id), { ...denorm(participants), updated_at: serverTimestamp() });
  await createAuditLog({ action: 'arena_booking_participant_slot', actor: user, details: { booking_id: booking.id, athlete_id: target } });
}

/* ------------------------------ Consultas ------------------------------ */

/** Reservas em que o usuário é convidado pendente. */
export async function listMyInvites(userId) {
  if (!db || !userId) return [];
  const snap = await getDocs(query(collection(db, COL.bookings), where('invited_ids', 'array-contains', userId)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/** Reservas em que o usuário é co-proprietário (participante aceito). */
export async function listMyParticipations(userId) {
  if (!db || !userId) return [];
  const snap = await getDocs(query(collection(db, COL.bookings), where('participant_ids', 'array-contains', userId)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/** Reservas de aula de um professor (coach_id). */
export async function listCoachBookings(coachId) {
  if (!db || !coachId) return [];
  const snap = await getDocs(query(collection(db, COL.bookings), where('coach_id', '==', coachId)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export { reload as reloadBooking };
