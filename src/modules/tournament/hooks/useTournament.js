import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getTournament,
  listMyTournaments,
  listMyManagedTournaments,
  listAllTournaments,
  listPublicTournaments,
  listArenaTournaments,
  decideTournamentArena,
  listTournamentAdmins,
  isTournamentAdmin,
  createTournament,
  updateTournament,
  addTournamentAdmin,
  removeTournamentAdmin,
  setTournamentStatus,
  publishTournament,
  unpublishTournament,
  getTournamentByInviteCode,
  maybeAutoCloseTournament,
  setResultsLocked,
  archiveTournament,
  unarchiveTournament,
} from '../services/tournamentService';
import {
  listModalities,
  createModality,
  updateModality,
  deleteModality,
} from '../services/modalityService';
import { duplicateTournament } from '../services/tournamentDuplicationService';
import {
  listTournamentAnnouncements,
  sendTournamentAnnouncement,
} from '../services/announcementService';
import {
  listRegistrations,
  listRegistrationsByTournament,
  listMyRegistrations,
  createRegistration,
  updateRegistrationDetails,
  linkRegistrationPlayerToAccount,
  confirmRegistrationPayment,
  promoteFromWaitlist,
  cancelRegistration,
  transferRegistration,
  declareRegistrationPayment,
  respondPartnerInvite,
  checkInRegistration,
  undoRegistrationCheckIn,
  selfCheckInRegistration,
  deleteRegistration,
  ensurePlaceholderRegistrations,
  clearPlaceholderRegistrations,
} from '../services/registrationService';
import { fetchRegistrationContacts } from '../services/registrationContactService.js';
import { fetchRegistrationAnswers } from '../services/registrationAnswersService.js';
import {
  listMatches,
  listMatchesByTournament,
  listAllMatchesForModality,
  recordMatchResult,
  scheduleMatch,
  substitutePlayer,
  markMatchInProgress,
  revertMatchToScheduled,
  reShuffleRemainingMatches,
  rescheduleMatches,
  advanceStage,
  clearStaleSingleGroupMarkers,
  setLuckyLoser,
  setConsolationException,
  remapModalityMatchCourts,
} from '../services/matchService';
import {
  runDraw,
  redrawGroupMatchesKeepingGroups,
  getStageGroups,
  moveParticipantBetweenGroups,
  swapGroupEntrants,
} from '../services/drawService';
import {
  runPhaseDraw,
  advanceToNextPhase,
  listPhaseGroups,
  movePhaseEntrantBetweenGroups,
  createAmericanoComplement,
  setWithdrawalException,
  setLateArrivalException,
} from '../services/phaseService';
import { computeModalityRankingStructured } from '../services/rankingService';
import { getMyTournamentHistory } from '../services/participationService';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { useFunnel } from '@/modules/analytics/hooks/useFunnel';
import { FUNNEL_EVENT } from '@/modules/analytics/domain/funnelEvents';
import { isHostConfirmed } from '@/modules/arenas/domain/houseTournaments';

/* ------------------------------ Tournaments ----------------------------- */

export function useMyTournaments({ includeArchived = false, enabled = true } = {}) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['my-tournaments', user?.uid, { includeArchived }],
    queryFn: () => (user?.uid ? listMyTournaments(user.uid, { includeArchived }) : Promise.resolve([])),
    enabled: !!user?.uid && enabled,
  });
}

/**
 * Torneios que EU gerencio (owner/admin) — para o atalho de gestão em Perfil.
 * Não inclui torneios em que apenas participo como atleta.
 */
export function useMyManagedTournaments({ includeArchived = false } = {}) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['my-managed-tournaments', user?.uid, { includeArchived }],
    queryFn: () => (user?.uid ? listMyManagedTournaments(user.uid, { includeArchived }) : Promise.resolve([])),
    enabled: !!user?.uid,
  });
}

export function useTournament(id) {
  return useQuery({
    queryKey: ['tournament', id],
    queryFn: () => getTournament(id),
    enabled: !!id,
    // Rascunho de outra pessoa: a regra recusa, e insistir não muda a resposta.
    retry: (n, err) => err?.code !== 'permission-denied' && n < 3,
  });
}

export function useTournamentByInvite(code) {
  return useQuery({
    queryKey: ['tournament-by-invite', code],
    queryFn: () => getTournamentByInviteCode(code),
    enabled: !!code,
  });
}

export function useAllTournaments({ includeArchived = false } = {}) {
  return useQuery({
    queryKey: ['tournaments-all', { includeArchived }],
    queryFn: () => listAllTournaments({ includeArchived }),
  });
}

export function usePublicTournaments({ enabled = true } = {}) {
  return useQuery({ queryKey: ['tournaments-public'], queryFn: listPublicTournaments, enabled });
}

// Sprint 4 ARE-14: tournaments de uma arena. Sem `includePending`, só os de
// sede confirmada — o pendente é assunto da arena, não do público.
export function useArenaTournaments(arenaId, { includePending = false } = {}) {
  return useQuery({
    queryKey: ['arena-tournaments', arenaId],
    queryFn: () => listArenaTournaments(arenaId),
    enabled: !!arenaId,
    select: includePending ? undefined : selectHostConfirmed,
  });
}

function selectHostConfirmed(list) {
  return (list || []).filter(isHostConfirmed);
}

export function useDecideTournamentArena(arenaId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ tournament, confirm }) => decideTournamentArena(tournament, confirm, user),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['arena-tournaments', arenaId] }),
  });
}

export function useCreateTournament() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const { track } = useFunnel();
  return useMutation({
    mutationFn: (data) => createTournament(user, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['my-tournaments'] });
      qc.invalidateQueries({ queryKey: ['tournaments-public'] });
      track(FUNNEL_EVENT.TOURNAMENT_CREATED);
    },
  });
}

export function useDuplicateTournament() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (params) => duplicateTournament(user, params),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['my-tournaments'] });
      qc.invalidateQueries({ queryKey: ['tournaments-public'] });
      qc.invalidateQueries({ queryKey: ['tournaments-all'] });
    },
  });
}

export function useUpdateTournament(id) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (updates) => updateTournament(id, updates, user),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tournament', id] });
      qc.invalidateQueries({ queryKey: ['my-tournaments'] });
      qc.invalidateQueries({ queryKey: ['tournaments-public'] });
      qc.invalidateQueries({ queryKey: ['tournaments-all'] });
    },
  });
}

/** Publicar o rascunho e voltar para rascunho (`publishTournament`/`unpublishTournament`). */
export function usePublishTournament(id) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ tournament, publish }) => (publish ? publishTournament(tournament, user) : unpublishTournament(tournament, user)),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tournament', id] });
      qc.invalidateQueries({ queryKey: ['my-tournaments'] });
      qc.invalidateQueries({ queryKey: ['tournaments-public'] });
    },
  });
}

export function useSetTournamentStatus(id) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (status) => setTournamentStatus(id, status, user),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tournament', id] });
      qc.invalidateQueries({ queryKey: ['my-tournaments'] });
      qc.invalidateQueries({ queryKey: ['tournaments-public'] });
      qc.invalidateQueries({ queryKey: ['tournaments-all'] });
    },
  });
}

/** Encerra o torneio automaticamente se estiver concluído (idempotente). */
export function useMaybeAutoCloseTournament() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (tournamentId) => maybeAutoCloseTournament(tournamentId, user),
    onSuccess: (result, tournamentId) => {
      if (result?.closed) {
        qc.invalidateQueries({ queryKey: ['tournament', tournamentId] });
        qc.invalidateQueries({ queryKey: ['my-tournaments'] });
        qc.invalidateQueries({ queryKey: ['tournaments-public'] });
        qc.invalidateQueries({ queryKey: ['tournaments-all'] });
      }
    },
  });
}

/** Bloqueia/desbloqueia alterações no torneio encerrado. */
export function useSetResultsLocked(id) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (locked) => setResultsLocked(id, locked, user),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tournament', id] });
    },
  });
}

/* --------------------- Arquivamento (criador + admin) ------------------- */

/** Arquiva o torneio. Pré-condição cliente-side: status === 'cancelled'. */
export function useArchiveTournament(id) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => archiveTournament(id, user),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tournament', id] });
      qc.invalidateQueries({ queryKey: ['my-tournaments'] });
      qc.invalidateQueries({ queryKey: ['tournaments-public'] });
      qc.invalidateQueries({ queryKey: ['tournaments-all'] });
    },
  });
}

/** Desarquiva o torneio. Não exige pré-condição de status. */
export function useUnarchiveTournament(id) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => unarchiveTournament(id, user),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tournament', id] });
      qc.invalidateQueries({ queryKey: ['my-tournaments'] });
      qc.invalidateQueries({ queryKey: ['tournaments-public'] });
      qc.invalidateQueries({ queryKey: ['tournaments-all'] });
    },
  });
}

/* ------------------------------ Admins ---------------------------------- */

export function useTournamentAdmins(tournamentId) {
  return useQuery({
    queryKey: ['tournament-admins', tournamentId],
    queryFn: () => listTournamentAdmins(tournamentId),
    enabled: !!tournamentId,
  });
}

export function useIsTournamentAdmin(tournamentId) {
  const { user, isPlatformAdmin } = useAuth();
  // O admin da plataforma organiza qualquer torneio (a regra já dá `adm()` em
  // tudo do torneio e o servidor o trata como dono, `alvoTorneio`): sem isto
  // ele não abria a gestão de um torneio de outra pessoa (docs/26 §23).
  // "Ver como usuário" desliga `isPlatformAdmin`, e com ele este atalho.
  return useQuery({
    queryKey: ['is-tournament-admin', tournamentId, user?.uid, Boolean(isPlatformAdmin)],
    queryFn: () => (isPlatformAdmin ? true : isTournamentAdmin(tournamentId, user?.uid)),
    enabled: !!tournamentId && !!user?.uid,
  });
}

export function useAddTournamentAdmin(tournamentId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (target) => addTournamentAdmin(tournamentId, target, user),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tournament-admins', tournamentId] }),
  });
}

export function useRemoveTournamentAdmin(tournamentId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userId) => removeTournamentAdmin(tournamentId, userId, user),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tournament-admins', tournamentId] }),
  });
}

/* ------------------------------ Modalities ------------------------------ */

export function useModalities(tournamentId) {
  return useQuery({
    queryKey: ['modalities', tournamentId],
    queryFn: () => listModalities(tournamentId),
    enabled: !!tournamentId,
  });
}

export function useCreateModality(tournamentId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => createModality(tournamentId, data, user),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['modalities', tournamentId] }),
  });
}

export function useUpdateModality(tournamentId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, updates }) => updateModality(id, updates, user),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['modalities', tournamentId] }),
  });
}

/** Os jogos já marcados vão para as quadras novas da modalidade (docs/26 §17). */
export function useRemapModalityCourts(tournamentId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ modalityId, before, after }) => remapModalityMatchCourts(modalityId, before, after, user),
    onSuccess: (_r, { modalityId }) => {
      qc.invalidateQueries({ queryKey: ['matches', modalityId] });
      qc.invalidateQueries({ queryKey: ['all-matches', modalityId] });
      qc.invalidateQueries({ queryKey: ['telao', tournamentId] });
    },
  });
}

export function useDeleteModality(tournamentId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => deleteModality(id, user),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['modalities', tournamentId] }),
  });
}

/* ------------------------------ Registrations -------------------------- */

export function useRegistrations(modalityId) {
  return useQuery({
    queryKey: ['registrations', modalityId],
    queryFn: () => listRegistrations(modalityId),
    enabled: !!modalityId,
  });
}

/**
 * P0-02 — contato (e-mail) das inscrições, buscado da subcoleção privada.
 *
 * NÃO usar em tela pública: o quadro do torneio não mostra e-mail, e cada
 * inscrição custa uma leitura. É para a aba do organizador e a exportação.
 * Devolve um Map id → contato; inscrição legada cai no campo público sozinha.
 *
 * @param {Array} registrations
 * @param {boolean} enabled  só busca quem tem direito de ver (organizador)
 */
export function useRegistrationContacts(registrations, enabled = true) {
  const ids = (registrations || []).map((r) => r?.id).filter(Boolean);
  return useQuery({
    queryKey: ['registration-contacts', ids.join(',')],
    queryFn: () => fetchRegistrationContacts(registrations),
    enabled: Boolean(enabled) && ids.length > 0,
    staleTime: 60_000,
  });
}

/** Respostas às perguntas da inscrição (docs/26 §22.5): `{ answers, failed }`. */
export function useRegistrationAnswers(registrations, enabled = true) {
  const ids = (registrations || []).map((r) => r?.id).filter(Boolean);
  return useQuery({
    queryKey: ['registration-answers', ids.join(',')],
    queryFn: () => fetchRegistrationAnswers(registrations),
    enabled: Boolean(enabled) && ids.length > 0,
    staleTime: 60_000,
  });
}

export function useRegistrationsByTournament(tournamentId) {
  return useQuery({
    queryKey: ['registrations-tournament', tournamentId],
    queryFn: () => listRegistrationsByTournament(tournamentId),
    enabled: !!tournamentId,
  });
}

export function useMyRegistrations() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['my-registrations', user?.uid],
    queryFn: () => (user?.uid ? listMyRegistrations(user.uid) : Promise.resolve([])),
    enabled: !!user?.uid,
  });
}

export function useMyTournamentHistory() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['my-tournament-history', user?.uid],
    queryFn: () => (user?.uid ? getMyTournamentHistory(user.uid) : Promise.resolve([])),
    enabled: !!user?.uid,
  });
}

export function useCreateRegistration() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const { track } = useFunnel();
  return useMutation({
    mutationFn: (input) => createRegistration(input, user),
    onSuccess: (_id, input) => {
      qc.invalidateQueries({ queryKey: ['registrations', input.modality_id] });
      qc.invalidateQueries({ queryKey: ['registrations-tournament', input.tournament_id] });
      qc.invalidateQueries({ queryKey: ['my-registrations'] });
      track(FUNNEL_EVENT.REGISTRATION_CREATED);
    },
  });
}

export function useConfirmRegistrationPayment(modalityId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => confirmRegistrationPayment(id, user),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['registrations', modalityId] });
      qc.invalidateQueries({ queryKey: ['registrations-tournament'] });
    },
  });
}

/** Vincula um jogador sem conta da inscrição à conta do atleta (ver o serviço). */
export function useLinkRegistrationPlayer(modalityId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, slot, athlete }) => linkRegistrationPlayerToAccount(id, slot, athlete, user),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['registrations', modalityId] });
      qc.invalidateQueries({ queryKey: ['registrations-tournament'] });
      qc.invalidateQueries({ queryKey: ['athlete-profile'] });
      qc.invalidateQueries({ queryKey: ['head-to-head'] });
      // O nome e o e-mail mudam para os oficiais: rótulos dos jogos, ranking
      // da modalidade e o contato mostrado na lista.
      qc.invalidateQueries({ queryKey: ['registration-contacts'] });
      qc.invalidateQueries({ queryKey: ['all-matches', modalityId] });
      qc.invalidateQueries({ queryKey: ['matches', modalityId] });
      qc.invalidateQueries({ queryKey: ['ranking', modalityId] });
      qc.invalidateQueries({ queryKey: ['ranking-structured', modalityId] });
    },
  });
}

export function useEditRegistration(modalityId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }) => updateRegistrationDetails(id, input, user),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['registrations', modalityId] });
      qc.invalidateQueries({ queryKey: ['registrations-tournament'] });
      qc.invalidateQueries({ queryKey: ['all-matches', modalityId] });
      qc.invalidateQueries({ queryKey: ['matches', modalityId] });
      qc.invalidateQueries({ queryKey: ['ranking', modalityId] });
      qc.invalidateQueries({ queryKey: ['ranking-structured', modalityId] });
      qc.invalidateQueries({ queryKey: ['registration-contacts'] });
    },
  });
}

export function usePromoteFromWaitlist(modalityId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => promoteFromWaitlist(id, user),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['registrations', modalityId] });
      qc.invalidateQueries({ queryKey: ['registrations-tournament'] });
    },
  });
}

export function useCancelRegistration(modalityId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => cancelRegistration(id, user),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['registrations', modalityId] });
      qc.invalidateQueries({ queryKey: ['registrations-tournament'] });
    },
  });
}

/**
 * A organização transfere a inscrição para outra modalidade (docs/26 §23).
 * `mutate({ id, toModalityId, bagOn })`; as duas listas e as do torneio recarregam.
 */
export function useTransferRegistration() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, toModalityId, bagOn }) => transferRegistration(id, toModalityId, { bagOn }, user),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['registrations'] });
      qc.invalidateQueries({ queryKey: ['registrations-tournament'] });
    },
  });
}

/**
 * O inscrito declara o pagamento da própria inscrição (flag
 * payment_instructions): grava o carimbo e notifica os admins do torneio.
 */
export function useDeclareRegistrationPayment(modalityId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => declareRegistrationPayment(id, user),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['registrations', modalityId] });
      qc.invalidateQueries({ queryKey: ['registrations-tournament'] });
    },
  });
}

/** Histórico de avisos do torneio (flag tournament_announcements). */
export function useTournamentAnnouncements(tournamentId, { enabled = true } = {}) {
  return useQuery({
    queryKey: ['tournament-announcements', tournamentId],
    queryFn: () => listTournamentAnnouncements(tournamentId),
    enabled: Boolean(tournamentId) && enabled,
  });
}

/** Envia um aviso aos inscritos (flag tournament_announcements). */
export function useSendTournamentAnnouncement(tournamentId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input) => sendTournamentAnnouncement(input, user),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tournament-announcements', tournamentId] });
    },
  });
}

/**
 * O parceiro convidado aceita/recusa o convite de dupla (flag partner_invites).
 */
export function useRespondPartnerInvite() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, accept }) => respondPartnerInvite(id, accept, user),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['registrations'] });
      qc.invalidateQueries({ queryKey: ['registrations-tournament'] });
      qc.invalidateQueries({ queryKey: ['my-registrations'] });
    },
  });
}

/**
 * Marca ou desfaz o check-in de uma inscrição (flag tournament_checkin).
 * `checkedIn: true` → status "Check-in feito"; `false` → volta a confirmada.
 */
export function useSetRegistrationCheckIn(modalityId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, checkedIn }) => (
      checkedIn ? checkInRegistration(id, user) : undoRegistrationCheckIn(id, user)
    ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['registrations', modalityId] });
      qc.invalidateQueries({ queryKey: ['registrations-tournament'] });
    },
  });
}

/** Check-in feito pelo próprio atleta (flag athlete_self_checkin). */
export function useSelfCheckIn() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => selfCheckInRegistration(id, user),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['registrations'] });
      qc.invalidateQueries({ queryKey: ['registrations-tournament'] });
    },
  });
}

export function useDeleteRegistration(modalityId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => deleteRegistration(id, user),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['registrations', modalityId] });
      qc.invalidateQueries({ queryKey: ['registrations-tournament'] });
    },
  });
}

/* ------------------------------ Matches & Draw ------------------------- */

export function useMatches(modalityId, stageIndex = 0) {
  return useQuery({
    queryKey: ['matches', modalityId, stageIndex],
    queryFn: () => listMatches(modalityId, stageIndex),
    enabled: !!modalityId,
    // Atualização automática: jogadores/admins veem novos resultados sem refresh.
    refetchInterval: 20000,
    refetchOnWindowFocus: true,
  });
}

/** Todos os jogos de uma modalidade, de TODAS as fases (multi-fase). */
export function useAllModalityMatches(modalityId) {
  return useQuery({
    queryKey: ['all-matches', modalityId],
    queryFn: () => listAllMatchesForModality(modalityId),
    enabled: !!modalityId,
    refetchInterval: 20000,
    refetchOnWindowFocus: true,
  });
}

export function useMatchesByTournament(tournamentId) {
  return useQuery({
    queryKey: ['matches-tournament', tournamentId],
    queryFn: () => listMatchesByTournament(tournamentId),
    enabled: !!tournamentId,
    refetchInterval: 20000,
    refetchOnWindowFocus: true,
  });
}

/** Preenche as vagas faltantes de uma modalidade com atletas fictícios. */
export function useEnsurePlaceholders(modalityId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (modality) => ensurePlaceholderRegistrations(modality, user),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['registrations', modalityId] });
      qc.invalidateQueries({ queryKey: ['registrations-tournament'] });
    },
  });
}

/** Remove os atletas fictícios de uma modalidade. */
export function useClearPlaceholders(modalityId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => clearPlaceholderRegistrations(modalityId, user),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['registrations', modalityId] });
      qc.invalidateQueries({ queryKey: ['registrations-tournament'] });
    },
  });
}

export function useRunDraw() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (params) => runDraw(params, user),
    onSuccess: (_data, params) => {
      qc.invalidateQueries({ queryKey: ['matches', params.modalityId] });
      qc.invalidateQueries({ queryKey: ['all-matches', params.modalityId] });
      qc.invalidateQueries({ queryKey: ['matches-tournament', params.tournamentId] });
      qc.invalidateQueries({ queryKey: ['stage-groups', params.modalityId] });
      qc.invalidateQueries({ queryKey: ['phase-groups', params.modalityId] });
      qc.invalidateQueries({ queryKey: ['ranking', params.modalityId] });
      qc.invalidateQueries({ queryKey: ['ranking-structured', params.modalityId] });
    },
  });
}

export function useStageGroups(modalityId, stageIndex = 0) {
  return useQuery({
    queryKey: ['stage-groups', modalityId, stageIndex],
    queryFn: () => getStageGroups(modalityId, stageIndex),
    enabled: !!modalityId,
  });
}

export function useMoveParticipantBetweenGroups() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (params) => moveParticipantBetweenGroups(params, user),
    onSuccess: (_data, params) => {
      qc.invalidateQueries({ queryKey: ['stage-groups', params.modalityId] });
      qc.invalidateQueries({ queryKey: ['matches', params.modalityId] });
      qc.invalidateQueries({ queryKey: ['all-matches', params.modalityId] });
      qc.invalidateQueries({ queryKey: ['matches-tournament', params.tournamentId] });
      qc.invalidateQueries({ queryKey: ['ranking', params.modalityId] });
      qc.invalidateQueries({ queryKey: ['ranking-structured', params.modalityId] });
    },
  });
}

/** Troca duas pessoas de grupo (fase única ou em várias fases) — docs/26 §18. */
export function useSwapGroupEntrants() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (params) => swapGroupEntrants(params, user),
    onSuccess: (_data, params) => {
      qc.invalidateQueries({ queryKey: ['stage-groups', params.modalityId] });
      qc.invalidateQueries({ queryKey: ['phase-groups', params.modalityId] });
      qc.invalidateQueries({ queryKey: ['matches', params.modalityId] });
      qc.invalidateQueries({ queryKey: ['all-matches', params.modalityId] });
      qc.invalidateQueries({ queryKey: ['matches-tournament', params.tournamentId] });
      qc.invalidateQueries({ queryKey: ['ranking', params.modalityId] });
      qc.invalidateQueries({ queryKey: ['ranking-structured', params.modalityId] });
    },
  });
}

export function useRedrawGroupMatchesKeepingGroups() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (params) => redrawGroupMatchesKeepingGroups(params, user),
    onSuccess: (_data, params) => {
      qc.invalidateQueries({ queryKey: ['matches', params.modalityId] });
      qc.invalidateQueries({ queryKey: ['all-matches', params.modalityId] });
      qc.invalidateQueries({ queryKey: ['matches-tournament', params.tournamentId] });
      qc.invalidateQueries({ queryKey: ['ranking', params.modalityId] });
      qc.invalidateQueries({ queryKey: ['ranking-structured', params.modalityId] });
    },
  });
}

/* ----------------------- Multi-fase (feature flag) ---------------------- */

export function usePhaseGroups(modalityId, stageIndex) {
  return useQuery({
    queryKey: ['phase-groups', modalityId, stageIndex],
    queryFn: () => listPhaseGroups(modalityId, stageIndex),
    enabled: !!modalityId && Number.isFinite(stageIndex),
    refetchInterval: 20000,
  });
}

export function useRunPhaseDraw() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (params) => runPhaseDraw(params, user),
    onSuccess: (_data, params) => {
      qc.invalidateQueries({ queryKey: ['matches', params.modalityId] });
      qc.invalidateQueries({ queryKey: ['all-matches', params.modalityId] });
      qc.invalidateQueries({ queryKey: ['matches-tournament', params.tournamentId] });
      qc.invalidateQueries({ queryKey: ['phase-groups', params.modalityId] });
      qc.invalidateQueries({ queryKey: ['ranking', params.modalityId] });
      qc.invalidateQueries({ queryKey: ['ranking-structured', params.modalityId] });
    },
  });
}

export function useMovePhaseEntrant() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (params) => movePhaseEntrantBetweenGroups(params, user),
    onSuccess: (_data, params) => {
      qc.invalidateQueries({ queryKey: ['matches', params.modalityId] });
      qc.invalidateQueries({ queryKey: ['all-matches', params.modalityId] });
      qc.invalidateQueries({ queryKey: ['matches-tournament', params.tournamentId] });
      qc.invalidateQueries({ queryKey: ['phase-groups', params.modalityId] });
      qc.invalidateQueries({ queryKey: ['ranking', params.modalityId] });
      qc.invalidateQueries({ queryKey: ['ranking-structured', params.modalityId] });
    },
  });
}

export function useAdvanceToNextPhase() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (params) => advanceToNextPhase(params, user),
    onSuccess: (_data, params) => {
      qc.invalidateQueries({ queryKey: ['matches', params.modalityId] });
      qc.invalidateQueries({ queryKey: ['all-matches', params.modalityId] });
      qc.invalidateQueries({ queryKey: ['matches-tournament', params.tournamentId] });
      qc.invalidateQueries({ queryKey: ['phase-groups', params.modalityId] });
      qc.invalidateQueries({ queryKey: ['ranking', params.modalityId] });
      qc.invalidateQueries({ queryKey: ['ranking-structured', params.modalityId] });
    },
  });
}

export function useRecordMatchResult(modalityId, scoringConfig) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ matchId, payload }) => recordMatchResult(matchId, payload, scoringConfig, user),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['matches', modalityId] });
      qc.invalidateQueries({ queryKey: ['all-matches', modalityId] });
      qc.invalidateQueries({ queryKey: ['matches-tournament'] });
      qc.invalidateQueries({ queryKey: ['ranking', modalityId] });
      qc.invalidateQueries({ queryKey: ['ranking-structured', modalityId] });
      // O último resultado de uma fase pode gerar a próxima sozinho.
      qc.invalidateQueries({ queryKey: ['phase-groups', modalityId] });
      qc.invalidateQueries({ queryKey: ['stage-built-preview', modalityId] });
    },
  });
}

export function useScheduleMatch(modalityId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ matchId, schedule }) => scheduleMatch(matchId, schedule, user),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['matches', modalityId] });
      qc.invalidateQueries({ queryKey: ['all-matches', modalityId] });
    },
  });
}

export function useSubstitutePlayer(modalityId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ matchId, oldRegistrationId, newRegistrationId }) =>
      substitutePlayer(matchId, { oldRegistrationId, newRegistrationId }, user),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['matches', modalityId] });
      qc.invalidateQueries({ queryKey: ['all-matches', modalityId] });
      qc.invalidateQueries({ queryKey: ['ranking', modalityId] });
      qc.invalidateQueries({ queryKey: ['ranking-structured', modalityId] });
    },
  });
}

export function useMarkMatchInProgress(modalityId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (matchId) => markMatchInProgress(matchId, user),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['matches', modalityId] });
      qc.invalidateQueries({ queryKey: ['all-matches', modalityId] });
    },
  });
}

export function useRevertMatchToScheduled(modalityId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (matchId) => revertMatchToScheduled(matchId, user),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['matches', modalityId] });
      qc.invalidateQueries({ queryKey: ['all-matches', modalityId] });
    },
  });
}

export function useRescheduleMatches(modalityId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ stageIndex = 0, modality, tournament }) =>
      rescheduleMatches(modalityId, stageIndex, modality, tournament, user),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['matches', modalityId] });
      qc.invalidateQueries({ queryKey: ['all-matches', modalityId] });
      qc.invalidateQueries({ queryKey: ['matches-tournament'] });
    },
  });
}

export function useAdvanceStage(modalityId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ tournamentId, stageIndex = 0, modality, tournament }) =>
      advanceStage(tournamentId, modalityId, stageIndex, modality, tournament, user),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['matches', modalityId] });
      qc.invalidateQueries({ queryKey: ['all-matches', modalityId] });
      qc.invalidateQueries({ queryKey: ['matches-tournament'] });
      qc.invalidateQueries({ queryKey: ['ranking', modalityId] });
      qc.invalidateQueries({ queryKey: ['ranking-structured', modalityId] });
    },
  });
}

/** Exceção de desistência (pontos corridos / grupos): grava e resolve os jogos. */
/** Lucky loser num jogo de mata-mata (docs/61): chamar ou desfazer. */
export function useSetLuckyLoser(modalityId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ tournamentId, stageIndex = 0, matchId, undo = false }) =>
      setLuckyLoser({ tournamentId, modalityId, stageIndex, matchId, undo }, user),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['matches', modalityId] });
      qc.invalidateQueries({ queryKey: ['all-matches', modalityId] });
      qc.invalidateQueries({ queryKey: ['matches-tournament'] });
      qc.invalidateQueries({ queryKey: ['ranking', modalityId] });
      qc.invalidateQueries({ queryKey: ['ranking-structured', modalityId] });
    },
  });
}

/** Chave de consolação num mata-mata (docs/61): ligar ou desligar. */
export function useSetConsolation(modalityId, tournamentId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ stageIndex = 0, on }) =>
      setConsolationException({ tournamentId, modalityId, stageIndex, on }, user),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['modalities', tournamentId] });
      qc.invalidateQueries({ queryKey: ['matches', modalityId] });
      qc.invalidateQueries({ queryKey: ['all-matches', modalityId] });
      qc.invalidateQueries({ queryKey: ['matches-tournament'] });
    },
  });
}

export function useSetWithdrawalException(modalityId, tournamentId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ stageIndex = 0, entrantIds, mode, substitutes }) =>
      setWithdrawalException({ tournamentId, modalityId, stageIndex, entrantIds, mode, substitutes }, user),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['modalities', tournamentId] });
      qc.invalidateQueries({ queryKey: ['matches', modalityId] });
      qc.invalidateQueries({ queryKey: ['all-matches', modalityId] });
      qc.invalidateQueries({ queryKey: ['matches-tournament'] });
      qc.invalidateQueries({ queryKey: ['ranking', modalityId] });
      qc.invalidateQueries({ queryKey: ['ranking-structured', modalityId] });
    },
  });
}

/** Exceção de chegada atrasada (Americano): substituto antes da chegada e média por jogo. */
export function useSetLateArrivalException(modalityId, tournamentId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ stageIndex = 0, entrants, substitutes }) =>
      setLateArrivalException({ tournamentId, modalityId, stageIndex, entrants, substitutes }, user),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['modalities', tournamentId] });
      qc.invalidateQueries({ queryKey: ['matches', modalityId] });
      qc.invalidateQueries({ queryKey: ['all-matches', modalityId] });
      qc.invalidateQueries({ queryKey: ['matches-tournament'] });
      qc.invalidateQueries({ queryKey: ['ranking', modalityId] });
      qc.invalidateQueries({ queryKey: ['ranking-structured', modalityId] });
    },
  });
}

/** Exceção do Americano: grava o jogo de complemento da dupla que faltou. */
export function useCreateAmericanoComplement(modalityId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ tournamentId, stageIndex = 0, manualIds }) =>
      createAmericanoComplement({ tournamentId, modalityId, stageIndex, manualIds }, user),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['matches', modalityId] });
      qc.invalidateQueries({ queryKey: ['all-matches', modalityId] });
      qc.invalidateQueries({ queryKey: ['matches-tournament'] });
      qc.invalidateQueries({ queryKey: ['ranking', modalityId] });
      qc.invalidateQueries({ queryKey: ['ranking-structured', modalityId] });
    },
  });
}

export function useReShuffleRemainingMatches(modalityId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (stageIndex) => reShuffleRemainingMatches(modalityId, stageIndex, user),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['matches', modalityId] });
      qc.invalidateQueries({ queryKey: ['all-matches', modalityId] });
    },
  });
}

/**
 * Limpa marcadores de grupo obsoletos e apaga os metadados de grupo órfãos numa
 * fase de grupo único (correção de dados de sorteios antigos). Recebe o documento
 * da modalidade (para ler as fases) e invalida jogos, grupos e ranking ao concluir.
 */
export function useClearStaleSingleGroupMarkers(modalityId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (modality) => clearStaleSingleGroupMarkers(modalityId, modality, user),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['matches', modalityId] });
      qc.invalidateQueries({ queryKey: ['all-matches', modalityId] });
      qc.invalidateQueries({ queryKey: ['stage-groups', modalityId] });
      qc.invalidateQueries({ queryKey: ['phase-groups', modalityId] });
      qc.invalidateQueries({ queryKey: ['ranking', modalityId] });
      qc.invalidateQueries({ queryKey: ['ranking-structured', modalityId] });
    },
  });
}

/* ------------------------------ Ranking -------------------------------- */

export function useModalityRankingStructured(modalityId) {
  return useQuery({
    queryKey: ['ranking-structured', modalityId],
    queryFn: () => computeModalityRankingStructured(modalityId),
    enabled: !!modalityId,
    refetchInterval: 20000,
    refetchOnWindowFocus: true,
  });
}
