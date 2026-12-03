import { useQuery, useQueries, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import {
  createClub,
  getClub,
  listClubs,
  listMyClubs,
  listClubsByCoach,
  listClubsByArena,
  updateClub,
  deleteClub,
  regenerateInviteCode,
  getClubInviteCode,
  listClubMembers,
  getMembership,
  joinClubByCode,
  leaveClub,
  setMemberRole,
  removeMember,
  requestToJoinClub,
  getMyJoinRequest,
  listMyJoinRequests,
  listJoinRequests,
  approveJoinRequest,
  rejectJoinRequest,
  inviteMemberToClub,
  inviteMembersToClub,
  cancelClubInvite,
  listClubInvites,
  listMyClubInvites,
  getMyClubInvite,
  acceptClubInvite,
  declineClubInvite,
  listClubEvents,
  listClubGameResults,
  getClubEvent,
  createClubEvent,
  updateClubEvent,
  deleteClubEvent,
  listEventRsvps,
  setEventRsvp,
  listEventInvites,
  listMyEventInvites,
  listAvailableEvents,
  inviteToEvent,
  setMyEventResponse,
  removeEventInvite,
  listEventDates,
  addEventDate,
  updateEventDate,
  deleteEventDate,
  listEventDateRsvps,
  setEventDateRsvp,
  listEventMessages,
  sendEventMessage,
  updateEventMessage,
  deleteEventMessage,
  listEventParticipants,
  addEventParticipant,
  removeEventParticipant,
  setEventParticipantPartner,
  listEventGames,
  addEventGame,
  updateEventGame,
  deleteEventGame,
  replaceEventGames,
  appendEventGames,
  clearEventGames,
  listClubPosts,
  createClubPost,
  deleteClubPost,
} from '../services/clubService';
import {
  publishEventDateToRanking,
  unpublishEventDateFromRanking,
  getEventDateRankingMeta,
  listPublishedGamesForDate,
} from '../services/rankingPublishingService';

/* --------------------------------- Clubs -------------------------------- */

export function useClubs() {
  return useQuery({ queryKey: ['clubs'], queryFn: listClubs });
}

export function useMyClubs({ enabled = true } = {}) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['my-clubs', user?.uid],
    queryFn: () => (user?.uid ? listMyClubs(user.uid) : Promise.resolve([])),
    enabled: enabled && !!user?.uid,
  });
}

export function useClub(id) {
  return useQuery({ queryKey: ['club', id], queryFn: () => getClub(id), enabled: !!id });
}

export function useClubsByCoach(coachId) {
  return useQuery({ queryKey: ['clubs-by-coach', coachId], queryFn: () => listClubsByCoach(coachId), enabled: !!coachId });
}

export function useClubsByArena(arenaId) {
  return useQuery({ queryKey: ['clubs-by-arena', arenaId], queryFn: () => listClubsByArena(arenaId), enabled: !!arenaId });
}

/** Vincula/atualiza um clube a um professor ou arena (updateClub genérico). */
export function useLinkClub() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ clubId, patch }) => updateClub(clubId, patch, user),
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: ['clubs'] });
      qc.invalidateQueries({ queryKey: ['clubs-by-coach'] });
      qc.invalidateQueries({ queryKey: ['clubs-by-arena'] });
      qc.invalidateQueries({ queryKey: ['club', vars.clubId] });
    },
  });
}

export function useMyMembership(clubId) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['club-membership', clubId, user?.uid],
    queryFn: () => getMembership(clubId, user?.uid),
    enabled: !!clubId && !!user?.uid,
  });
}

export function useCreateClub() {
  const { user, userProfile } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => createClub(user, userProfile, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['clubs'] });
      qc.invalidateQueries({ queryKey: ['my-clubs'] });
    },
  });
}

export function useUpdateClub(id) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (updates) => updateClub(id, updates, user),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['club', id] });
      qc.invalidateQueries({ queryKey: ['clubs'] });
      qc.invalidateQueries({ queryKey: ['my-clubs'] });
    },
  });
}

export function useRegenerateInviteCode(id) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => regenerateInviteCode(id, user),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['club', id] });
      qc.invalidateQueries({ queryKey: ['club-invite-code', id] });
    },
  });
}

/** O código de convite do clube — só para quem administra (a regra só deixa o admin listar). */
export function useClubInviteCode(club, { enabled = true } = {}) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['club-invite-code', club?.id],
    queryFn: () => getClubInviteCode(club, user),
    enabled: !!club?.id && enabled,
    staleTime: 5 * 60 * 1000,
  });
}

export function useDeleteClub(id) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => deleteClub(id, user),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['clubs'] });
      qc.invalidateQueries({ queryKey: ['my-clubs'] });
    },
  });
}

/* -------------------------------- Members ------------------------------- */

export function useClubMembers(clubId) {
  return useQuery({
    queryKey: ['club-members', clubId],
    queryFn: () => listClubMembers(clubId),
    enabled: !!clubId,
  });
}

export function useJoinClub() {
  const { user, userProfile } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (code) => joinClubByCode(code, user, userProfile),
    onSuccess: (club) => {
      qc.invalidateQueries({ queryKey: ['my-clubs'] });
      qc.invalidateQueries({ queryKey: ['clubs'] });
      if (club?.id) {
        qc.invalidateQueries({ queryKey: ['club-members', club.id] });
        qc.invalidateQueries({ queryKey: ['club-membership', club.id] });
      }
    },
  });
}

export function useLeaveClub(clubId) {
  const { user, userProfile } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => leaveClub(clubId, user, userProfile),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['my-clubs'] });
      qc.invalidateQueries({ queryKey: ['club-members', clubId] });
      qc.invalidateQueries({ queryKey: ['club-membership', clubId] });
    },
  });
}

export function useSetMemberRole(clubId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ member, role }) => setMemberRole(clubId, member, role, user),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['club-members', clubId] }),
  });
}

export function useRemoveMember(clubId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (member) => removeMember(clubId, member, user),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['club-members', clubId] }),
  });
}

/* ------------------ Join requests & membership invites ------------------ */

export function useMyJoinRequest(clubId) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['club-join-request', clubId, user?.uid],
    queryFn: () => getMyJoinRequest(clubId, user?.uid),
    enabled: !!clubId && !!user?.uid,
  });
}

export function useMyJoinRequests() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['my-club-join-requests', user?.uid],
    queryFn: () => (user?.uid ? listMyJoinRequests(user.uid) : Promise.resolve([])),
    enabled: !!user?.uid,
  });
}

export function useRequestToJoinClub() {
  const { user, userProfile } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (club) => requestToJoinClub(club, user, userProfile),
    onSuccess: (_res, club) => {
      qc.invalidateQueries({ queryKey: ['club-join-request', club?.id] });
      qc.invalidateQueries({ queryKey: ['my-club-join-requests'] });
      if (club?.id) qc.invalidateQueries({ queryKey: ['club-membership', club.id] });
      qc.invalidateQueries({ queryKey: ['my-clubs'] });
    },
  });
}

export function useJoinRequests(clubId) {
  return useQuery({
    queryKey: ['club-join-requests', clubId],
    queryFn: () => listJoinRequests(clubId),
    enabled: !!clubId,
  });
}

export function useApproveJoinRequest(clubId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (request) => approveJoinRequest(request, user),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['club-join-requests', clubId] });
      qc.invalidateQueries({ queryKey: ['club-members', clubId] });
      qc.invalidateQueries({ queryKey: ['club', clubId] });
    },
  });
}

export function useRejectJoinRequest(clubId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (request) => rejectJoinRequest(request, user),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['club-join-requests', clubId] }),
  });
}

export function useInviteMemberToClub(club) {
  const { user, userProfile } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (target) => inviteMemberToClub(club, target, user, userProfile),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['club-invites', club?.id] }),
  });
}

/** Convite em lote (vários atletas selecionados de uma vez). */
export function useInviteMembersToClub(club) {
  const { user, userProfile } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (targets) => inviteMembersToClub(club, targets, user, userProfile),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['club-invites', club?.id] }),
  });
}

export function useCancelClubInvite(clubId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (invite) => cancelClubInvite(invite, user),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['club-invites', clubId] }),
  });
}

export function useClubInvites(clubId) {
  return useQuery({
    queryKey: ['club-invites', clubId],
    queryFn: () => listClubInvites(clubId),
    enabled: !!clubId,
  });
}

export function useMyClubInvites() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['my-club-invites', user?.uid],
    queryFn: () => (user?.uid ? listMyClubInvites(user.uid) : Promise.resolve([])),
    enabled: !!user?.uid,
  });
}

export function useMyClubInvite(clubId) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['club-invite', clubId, user?.uid],
    queryFn: () => getMyClubInvite(clubId, user?.uid),
    enabled: !!clubId && !!user?.uid,
  });
}

export function useAcceptClubInvite(clubId) {
  const { user, userProfile } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (invite) => acceptClubInvite(invite, user, userProfile),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['club-invite', clubId] });
      qc.invalidateQueries({ queryKey: ['my-club-invites'] });
      qc.invalidateQueries({ queryKey: ['club-membership', clubId] });
      qc.invalidateQueries({ queryKey: ['my-clubs'] });
      qc.invalidateQueries({ queryKey: ['club-members', clubId] });
    },
  });
}

export function useDeclineClubInvite(clubId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (invite) => declineClubInvite(invite, user),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['club-invite', clubId] });
      qc.invalidateQueries({ queryKey: ['my-club-invites'] });
    },
  });
}

/* -------------------------------- Events -------------------------------- */

export function useClubEvents(clubId) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['club-events', clubId, user?.uid],
    queryFn: () => listClubEvents(clubId, user?.uid),
    enabled: !!clubId,
  });
}

/** Todos os jogos dos dias de jogo do clube (para o ranking interno). */
export function useClubGameResults(clubId, enabled = true) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['club-game-results', clubId, user?.uid],
    queryFn: () => listClubGameResults(clubId, user?.uid),
    enabled: !!clubId && enabled,
    staleTime: 60_000,
  });
}

/* -------------------- Event invites / participants ---------------------- */

export function useEventInvites(eventId) {
  return useQuery({
    queryKey: ['event-invites', eventId],
    queryFn: () => listEventInvites(eventId),
    enabled: !!eventId,
  });
}

export function useMyEventInvites() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['my-event-invites', user?.uid],
    queryFn: () => (user?.uid ? listMyEventInvites(user.uid) : Promise.resolve([])),
    enabled: !!user?.uid,
  });
}

/** Eventos disponíveis para o início (públicos dos meus clubes + convites). */
export function useAvailableEvents({ enabled = true } = {}) {
  const { user } = useAuth();
  const { data: myClubs = [] } = useMyClubs({ enabled });
  const clubIds = myClubs.map((c) => c.id).filter(Boolean);
  return useQuery({
    queryKey: ['available-events', user?.uid, clubIds.slice().sort().join(',')],
    queryFn: () => listAvailableEvents(user?.uid, clubIds),
    enabled: enabled && !!user?.uid,
  });
}

export function useInviteToEvent(event) {
  const { user, userProfile } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (target) => inviteToEvent(event, target, user, userProfile),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['event-invites', event.id] }),
  });
}

export function useSetEventResponse(event) {
  const { user, userProfile } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (status) => setMyEventResponse(event, status, user, userProfile),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['event-invites', event.id] });
      qc.invalidateQueries({ queryKey: ['my-event-invites'] });
      // O início lista os eventos ainda sem resposta: respondido, ele sai de
      // lá e entra na agenda.
      qc.invalidateQueries({ queryKey: ['available-events'] });
    },
  });
}

export function useRemoveEventInvite(eventId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userId) => removeEventInvite(eventId, userId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['event-invites', eventId] }),
  });
}

export function useCreateClubEvent(clubId) {
  const { user, userProfile } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => createClubEvent(clubId, { ...data, created_by_name: userProfile?.platform_name }, user),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['club-events', clubId] }),
  });
}

export function useUpdateClubEvent(clubId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ eventId, updates }) => updateClubEvent(eventId, updates, user),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['club-events', clubId] }),
  });
}

export function useDeleteClubEvent(clubId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (eventId) => deleteClubEvent(eventId, user),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['club-events', clubId] }),
  });
}

export function useEventRsvps(eventId) {
  return useQuery({
    queryKey: ['club-event-rsvps', eventId],
    queryFn: () => listEventRsvps(eventId),
    enabled: !!eventId,
  });
}

export function useSetEventRsvp(eventId) {
  const { user, userProfile } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ event, status }) => setEventRsvp(event, status, user, userProfile),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['club-event-rsvps', eventId] }),
  });
}

export function useClubEvent(eventId) {
  return useQuery({
    queryKey: ['club-event', eventId],
    queryFn: () => getClubEvent(eventId),
    enabled: !!eventId,
  });
}

export function useUpdateEvent(eventId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (updates) => updateClubEvent(eventId, updates, user),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['club-event', eventId] });
      qc.invalidateQueries({ queryKey: ['club-events'] });
    },
  });
}

/* ----------------------------- Event dates ------------------------------ */

export function useEventDates(eventId) {
  return useQuery({
    queryKey: ['event-dates', eventId],
    queryFn: () => listEventDates(eventId),
    enabled: !!eventId,
  });
}

/**
 * As datas de VÁRIOS eventos (a aba Eventos do clube, para separar os em
 * aberto dos encerrados). Mesma chave de `useEventDates`: abrir o evento
 * depois não lê de novo. Devolve `datesOf(id)` — `undefined` enquanto carrega
 * ou quando a leitura falhou (não se sabe, docs/27) — e `isLoading`.
 */
export function useEventDatesMany(eventIds) {
  const ids = eventIds || [];
  const results = useQueries({
    queries: ids.map((id) => ({
      queryKey: ['event-dates', id],
      queryFn: () => listEventDates(id),
      enabled: !!id,
      // Uma tentativa a mais só: a lista espera estas leituras para separar
      // as seções, e a falha já tem destino (fica entre os em aberto).
      retry: 1,
    })),
  });
  const byId = new Map(ids.map((id, i) => [id, results[i]]));
  return {
    datesOf: (id) => (byId.get(id)?.isSuccess ? byId.get(id).data : undefined),
    isLoading: results.some((r) => r.isLoading),
  };
}

export function useAddEventDate(eventId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => addEventDate(eventId, data, user),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['event-dates', eventId] }),
  });
}

export function useUpdateEventDate(eventId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ dateId, updates }) => updateEventDate(eventId, dateId, updates),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['event-dates', eventId] }),
  });
}

export function useDeleteEventDate(eventId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dateId) => deleteEventDate(eventId, dateId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['event-dates', eventId] });
      qc.invalidateQueries({ queryKey: ['event-date-rsvps', eventId] });
    },
  });
}

export function useEventDateRsvps(eventId) {
  return useQuery({
    queryKey: ['event-date-rsvps', eventId],
    queryFn: () => listEventDateRsvps(eventId),
    enabled: !!eventId,
  });
}

export function useSetEventDateRsvp(eventId) {
  const { user, userProfile } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ dateId, status }) => setEventDateRsvp(eventId, dateId, status, user, userProfile),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['event-date-rsvps', eventId] }),
  });
}

/* ------------------------------ Event chat ------------------------------ */

export function useEventMessages(eventId) {
  return useQuery({
    queryKey: ['event-messages', eventId],
    queryFn: () => listEventMessages(eventId),
    enabled: !!eventId,
    refetchInterval: 15000,
  });
}

export function useSendEventMessage(eventId) {
  const { user, userProfile } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (text) => sendEventMessage(eventId, text, user, userProfile),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['event-messages', eventId] }),
  });
}

export function useUpdateEventMessage(eventId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ messageId, text }) => updateEventMessage(eventId, messageId, text),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['event-messages', eventId] }),
  });
}

export function useDeleteEventMessage(eventId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (messageId) => deleteEventMessage(eventId, messageId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['event-messages', eventId] }),
  });
}

/* -------------------------- Game day participants ----------------------- */

export function useEventParticipants(eventId) {
  return useQuery({
    queryKey: ['event-participants', eventId],
    queryFn: () => listEventParticipants(eventId),
    enabled: !!eventId,
  });
}

export function useAddEventParticipant(eventId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => addEventParticipant(eventId, data, user),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['event-participants', eventId] }),
  });
}

export function useRemoveEventParticipant(eventId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (participantId) => removeEventParticipant(eventId, participantId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['event-participants', eventId] }),
  });
}

/** Vincula/desfaz a DUPLA FIXA de um participante do dia de jogo do clube. */
export function useSetEventParticipantPartner(eventId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ pid, partnerId }) => setEventParticipantPartner(eventId, pid, partnerId || null),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['event-participants', eventId] }),
  });
}

/* ----------------------------- Game day games --------------------------- */

export function useEventGames(eventId) {
  return useQuery({
    queryKey: ['event-games', eventId],
    queryFn: () => listEventGames(eventId),
    enabled: !!eventId,
  });
}

export function useAddEventGame(eventId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => addEventGame(eventId, data, user),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['event-games', eventId] }),
  });
}

export function useUpdateEventGame(eventId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ gameId, updates }) => updateEventGame(eventId, gameId, updates, user),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['event-games', eventId] }),
  });
}

export function useDeleteEventGame(eventId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (gameId) => deleteEventGame(eventId, gameId, user),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['event-games', eventId] }),
  });
}

export function useReplaceEventGames(eventId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ games, dateId = null }) => replaceEventGames(eventId, games, user, dateId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['event-games', eventId] }),
  });
}

export function useAppendEventGames(eventId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ plan, dateId = null }) => appendEventGames(eventId, plan, user, dateId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['event-games', eventId] }),
  });
}

export function useClearEventGames(eventId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dateId = null) => clearEventGames(eventId, dateId, user),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['event-games', eventId] }),
  });
}

/* --------------------------------- Posts -------------------------------- */

export function useClubPosts(clubId) {
  return useQuery({
    queryKey: ['club-posts', clubId],
    queryFn: () => listClubPosts(clubId),
    enabled: !!clubId,
  });
}

export function useCreateClubPost(clubId) {
  const { user, userProfile } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input) => createClubPost(clubId, input, user, userProfile),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['club-posts', clubId] }),
  });
}

export function useDeleteClubPost(clubId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (postId) => deleteClubPost(postId, user),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['club-posts', clubId] }),
  });
}

/* -------------------- Ranking publishing (Wave C) ----------------------- */

export function useEventDateRankingMeta(eventId, dateId) {
  return useQuery({
    queryKey: ['event-date-ranking-meta', eventId, dateId],
    queryFn: () => getEventDateRankingMeta(eventId, dateId),
    enabled: !!eventId && !!dateId,
    staleTime: 30_000,
  });
}

export function usePublishedGamesForDate(eventId, dateId) {
  return useQuery({
    queryKey: ['published-games-for-date', eventId, dateId],
    queryFn: () => listPublishedGamesForDate(eventId, dateId),
    enabled: !!eventId && !!dateId,
  });
}

export function usePublishEventDateToRanking(event, clubId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ dateId }) => publishEventDateToRanking(event, dateId, clubId, user),
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: ['event-date-ranking-meta', event.id, vars.dateId] });
      qc.invalidateQueries({ queryKey: ['published-games-for-date', event.id, vars.dateId] });
      qc.invalidateQueries({ queryKey: ['event-dates', event.id] });
      qc.invalidateQueries({ queryKey: ['club-game-results', clubId] });
      qc.invalidateQueries({ queryKey: ['national-ranking'] });
    },
  });
}

export function useUnpublishEventDateFromRanking(event, clubId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ dateId }) => unpublishEventDateFromRanking(event, dateId, user),
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: ['event-date-ranking-meta', event.id, vars.dateId] });
      qc.invalidateQueries({ queryKey: ['published-games-for-date', event.id, vars.dateId] });
      qc.invalidateQueries({ queryKey: ['event-dates', event.id] });
      qc.invalidateQueries({ queryKey: ['club-game-results', clubId] });
      qc.invalidateQueries({ queryKey: ['national-ranking'] });
    },
  });
}
