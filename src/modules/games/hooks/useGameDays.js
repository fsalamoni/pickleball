/**
 * Hooks do "Dia de jogo do atleta" (flag athlete_game_day).
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import {
  createGameDay, getGameDay, listMyGameDays, listAllGameDaysForAdmin, updateGameDay, deleteGameDay,
  listGameDayParticipants, addGameDayParticipant, removeGameDayParticipant,
  linkGuestParticipantToAccount,
  listGameDayGames, addGameDayGame, updateGameDayGame, deleteGameDayGame,
  replaceGameDayGames, appendGameDayGames, clearGameDayGames,
  joinPublicGameDay, leaveGameDay, publishGameDayToRanking, unpublishGameDayFromRanking,
  getGameDayRankingMeta, getMyGameDayGames,
  createNextPlayGame, createManualPlayGame, finishPlayGame, cancelPlayGame,
  noShowSwapPlayGame, setPlayParticipantSkip, setPlayParticipantPartner, setPlayParticipantPartners,
  createNextAmericanoLiveGame, submitAmericanoLiveResult, updateAmericanoLiveResult,
  createManualAmericanoLiveGame,
  createPlayRoundForFreeCourts, createAmericanoLiveRoundForFreeCourts,
  addGameDayAdmin, removeGameDayAdmin, setGameDayManageMode,
} from '../services/gameDayService.js';

/* ------------------------------ Dias de jogo ---------------------------- */

export function useMyGameDays({ enabled = true } = {}) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['game-days', 'mine', user?.uid],
    queryFn: () => listMyGameDays(user?.uid),
    enabled: enabled && !!user?.uid,
    staleTime: 20_000,
  });
}

/** Todos os dias de jogo (Painel admin → Torneios → Dias de jogo). */
export function useAllGameDaysForAdmin({ enabled = true } = {}) {
  const { isPlatformAdmin } = useAuth();
  return useQuery({
    queryKey: ['game-days', 'admin-all'],
    queryFn: () => listAllGameDaysForAdmin(),
    enabled: enabled && isPlatformAdmin === true,
    staleTime: 30_000,
  });
}

export function useGameDay(id) {
  return useQuery({
    queryKey: ['game-days', 'detail', id],
    queryFn: () => getGameDay(id),
    enabled: !!id,
  });
}

/** Todos os jogos de dia de jogo do atleta (para "Meu desempenho"). */
export function useMyGameDayGames() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['game-days', 'my-games', user?.uid],
    queryFn: () => getMyGameDayGames(user?.uid),
    enabled: !!user?.uid,
    staleTime: 20_000,
  });
}

export function useCreateGameDay() {
  const { user, userProfile } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input) => createGameDay(input, user, userProfile),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['game-days'] });
      qc.invalidateQueries({ queryKey: ['open-games'] });
    },
  });
}

export function useUpdateGameDay() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }) => updateGameDay(id, patch, user),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ['game-days'] });
      qc.invalidateQueries({ queryKey: ['game-days', 'detail', vars.id] });
    },
  });
}

export function useDeleteGameDay() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => deleteGameDay(id, user),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['game-days'] });
      qc.invalidateQueries({ queryKey: ['open-games'] });
    },
  });
}

/**
 * Entrar ou sair mexe em mais de uma tela: a lista do dia, os "com vaga" do
 * início e do Procura-se jogo, a página da arena (dia de ARENA) e a vitrine do
 * jogo aberto (dia de JOGO ABERTO). Invalida pelo prefixo de cada uma — quem
 * entra pelo início e abre a arena em seguida vê a mesma lista.
 */
function invalidarEntradaESaida(qc) {
  qc.invalidateQueries({ queryKey: ['game-days'] });
  qc.invalidateQueries({ queryKey: ['open-games'] });
  qc.invalidateQueries({ queryKey: ['arena-game-days'] });
  qc.invalidateQueries({ queryKey: ['open-slots-global'] });
  qc.invalidateQueries({ queryKey: ['arena-open-slots'] });
  qc.invalidateQueries({ queryKey: ['my-open-slots'] });
  qc.invalidateQueries({ queryKey: ['open-slot'] });
}

/** Entrar sozinho num dia de jogo público ou do meu clube (a arena delega). */
export function useJoinPublicGameDay() {
  const { user, userProfile } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (gameDay) => joinPublicGameDay(gameDay, user, userProfile),
    onSuccess: () => invalidarEntradaESaida(qc),
  });
}

/** Sair sozinho de um dia de jogo (de qualquer origem). */
export function useLeaveGameDay() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (gameDayId) => leaveGameDay(gameDayId, user?.uid, user),
    onSuccess: () => invalidarEntradaESaida(qc),
  });
}

/* ---------------------------- Administradores --------------------------- */

/**
 * Nomear/remover administrador e trocar o modo de gestão mudam o DOC do dia de
 * jogo, então invalidam o detalhe e as listas — e também o telão, que tem
 * consultas próprias e não veria a mudança até o próximo refetch.
 */
function useGameDayAdminInvalidate(gdId) {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ['game-days'] });
    qc.invalidateQueries({ queryKey: ['gameday-telao', gdId] });
  };
}

export function useAddGameDayAdmin(gdId) {
  const { user } = useAuth();
  const invalidate = useGameDayAdminInvalidate(gdId);
  return useMutation({
    mutationFn: (uid) => addGameDayAdmin(gdId, uid, user),
    onSuccess: invalidate,
  });
}

export function useRemoveGameDayAdmin(gdId) {
  const { user } = useAuth();
  const invalidate = useGameDayAdminInvalidate(gdId);
  return useMutation({
    mutationFn: (uid) => removeGameDayAdmin(gdId, uid, user),
    onSuccess: invalidate,
  });
}

export function useSetGameDayManageMode(gdId) {
  const { user } = useAuth();
  const invalidate = useGameDayAdminInvalidate(gdId);
  return useMutation({
    mutationFn: (mode) => setGameDayManageMode(gdId, mode, user),
    onSuccess: invalidate,
  });
}

/* ------------------------------ Participantes --------------------------- */

export function useGameDayParticipants(gdId) {
  return useQuery({
    queryKey: ['game-days', gdId, 'participants'],
    queryFn: () => listGameDayParticipants(gdId),
    enabled: !!gdId,
  });
}

export function useAddGameDayParticipant(gdId, { gameDay = null } = {}) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    // `gameDay` liga o grupo automático de quem chega (flag `play_groups`); sem
    // ele, ou num dia sem grupos, nada é lido a mais.
    mutationFn: (entry) => addGameDayParticipant(gdId, entry, user, { gameDay }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['game-days', gdId, 'participants'] });
      qc.invalidateQueries({ queryKey: ['game-days'] });
    },
  });
}

/** Vincula um convidado (só nome) à conta do atleta — ver o serviço. */
export function useLinkGuestParticipant(gdId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ pid, athlete }) => linkGuestParticipantToAccount(gdId, pid, athlete, user),
    onSuccess: () => {
      // `['game-days']` cobre participantes, jogos, metadados de publicação e
      // os jogos publicados de cada atleta (perfil e "Meu desempenho").
      qc.invalidateQueries({ queryKey: ['game-days'] });
      qc.invalidateQueries({ queryKey: ['athlete-profile'] });
      qc.invalidateQueries({ queryKey: ['head-to-head'] });
    },
  });
}

export function useRemoveGameDayParticipant(gdId) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (pid) => removeGameDayParticipant(gdId, pid, user),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['game-days', gdId, 'participants'] });
      qc.invalidateQueries({ queryKey: ['game-days'] });
    },
  });
}

/* --------------------------------- Jogos -------------------------------- */

export function useGameDayGames(gdId) {
  return useQuery({
    queryKey: ['game-days', gdId, 'games'],
    queryFn: () => listGameDayGames(gdId),
    enabled: !!gdId,
  });
}

function useGamesInvalidate(gdId) {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ['game-days', gdId, 'games'] });
}

export function useAddGameDayGame(gdId) {
  const { user } = useAuth();
  const invalidate = useGamesInvalidate(gdId);
  return useMutation({ mutationFn: (game) => addGameDayGame(gdId, game, user), onSuccess: invalidate });
}

export function useUpdateGameDayGame(gdId) {
  const { user } = useAuth();
  const invalidate = useGamesInvalidate(gdId);
  return useMutation({ mutationFn: ({ gameId, updates }) => updateGameDayGame(gdId, gameId, updates, user), onSuccess: invalidate });
}

export function useDeleteGameDayGame(gdId) {
  const { user } = useAuth();
  const invalidate = useGamesInvalidate(gdId);
  return useMutation({ mutationFn: (gameId) => deleteGameDayGame(gdId, gameId, user), onSuccess: invalidate });
}

export function useReplaceGameDayGames(gdId) {
  const { user } = useAuth();
  const invalidate = useGamesInvalidate(gdId);
  return useMutation({ mutationFn: (games) => replaceGameDayGames(gdId, games, user), onSuccess: invalidate });
}

/** Sorteio aditivo: adiciona novos jogos e (opcionalmente) remove os sem resultado. */
export function useAppendGameDayGames(gdId) {
  const { user } = useAuth();
  const invalidate = useGamesInvalidate(gdId);
  return useMutation({ mutationFn: (plan) => appendGameDayGames(gdId, plan, user), onSuccess: invalidate });
}

export function useClearGameDayGames(gdId) {
  const { user } = useAuth();
  const invalidate = useGamesInvalidate(gdId);
  return useMutation({ mutationFn: () => clearGameDayGames(gdId, user), onSuccess: invalidate });
}

/* ---------------------------- Play (open play) --------------------------- */

/** Invalida jogos + participantes (o Play cruza os dois). */
function usePlayInvalidate(gdId) {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ['game-days', gdId, 'games'] });
    qc.invalidateQueries({ queryKey: ['game-days', gdId, 'participants'] });
  };
}

/* ---------------- Americano aprimorado (americano_live) ------------------ */

export function useCreateNextAmericanoLiveGame(gdId) {
  const { user } = useAuth();
  const invalidate = usePlayInvalidate(gdId);
  return useMutation({
    mutationFn: (opts = {}) => createNextAmericanoLiveGame(gdId, user, opts),
    onSuccess: invalidate,
  });
}

export function useSubmitAmericanoLiveResult(gdId) {
  const { user } = useAuth();
  const invalidate = usePlayInvalidate(gdId);
  return useMutation({
    mutationFn: ({ gid, scoreA, scoreB, sets }) => (
      submitAmericanoLiveResult(gdId, gid, { scoreA, scoreB, sets }, user)
    ),
    onSuccess: invalidate,
  });
}

export function useUpdateAmericanoLiveResult(gdId) {
  const { user } = useAuth();
  const invalidate = usePlayInvalidate(gdId);
  return useMutation({
    mutationFn: ({ gid, scoreA, scoreB, sets }) => (
      updateAmericanoLiveResult(gdId, gid, { scoreA, scoreB, sets }, user)
    ),
    onSuccess: invalidate,
  });
}

export function useCreateManualAmericanoLiveGame(gdId) {
  const { user } = useAuth();
  const invalidate = usePlayInvalidate(gdId);
  return useMutation({
    mutationFn: (data) => createManualAmericanoLiveGame(gdId, data, user),
    onSuccess: invalidate,
  });
}

export function useCreateNextPlayGame(gdId) {
  const { user } = useAuth();
  const invalidate = usePlayInvalidate(gdId);
  return useMutation({
    mutationFn: (opts = {}) => createNextPlayGame(gdId, user, opts),
    onSuccess: invalidate,
  });
}

export function useCreateManualPlayGame(gdId) {
  const { user } = useAuth();
  const invalidate = usePlayInvalidate(gdId);
  return useMutation({
    mutationFn: (data) => createManualPlayGame(gdId, data, user),
    onSuccess: invalidate,
  });
}

/**
 * Conclui a partida da quadra.
 *
 * Aceita o id cru (`mutate(gid)`) — como sempre, criando já a próxima partida
 * NA MESMA quadra — ou `{ gid, createNext: false }`, que só libera a quadra.
 * Liberar sem sortear é o que permite esperar as outras quadras e então
 * sortear todas juntas, misturando os grupos.
 */
export function useFinishPlayGame(gdId) {
  const { user } = useAuth();
  const invalidate = usePlayInvalidate(gdId);
  return useMutation({
    mutationFn: (arg) => {
      const gid = typeof arg === 'string' ? arg : arg?.gid;
      const createNext = typeof arg === 'string' ? true : arg?.createNext !== false;
      // `kind` (Onda CF): o tipo que a quadra terá na próxima partida, quando
      // quem organiza o trocou. Ausente, vale o da partida que acabou.
      const kind = typeof arg === 'string' ? null : (arg?.kind || null);
      return finishPlayGame(gdId, gid, user, { createNext, kind });
    },
    onSuccess: invalidate,
  });
}

/** Sorteia as próximas partidas de TODAS as quadras livres, de uma vez. */
export function useCreatePlayRound(gdId) {
  const { user } = useAuth();
  const invalidate = usePlayInvalidate(gdId);
  return useMutation({
    // `courtKinds` (Onda CF): o tipo que a tela mostra em cada quadra.
    // `courtGroups` (flag `play_groups`): o grupo escolhido à mão por quadra.
    mutationFn: (opts = {}) => createPlayRoundForFreeCourts(gdId, user, {
      courtKinds: opts?.courtKinds || null,
      courtGroups: opts?.courtGroups || null,
    }),
    onSuccess: invalidate,
  });
}

/** O mesmo para o Americano aprimorado. */
export function useCreateAmericanoLiveRound(gdId) {
  const { user } = useAuth();
  const invalidate = usePlayInvalidate(gdId);
  return useMutation({
    mutationFn: (opts = {}) => createAmericanoLiveRoundForFreeCourts(gdId, user, { courtKinds: opts?.courtKinds || null }),
    onSuccess: invalidate,
  });
}

export function useCancelPlayGame(gdId) {
  const { user } = useAuth();
  const invalidate = usePlayInvalidate(gdId);
  return useMutation({
    mutationFn: (gid) => cancelPlayGame(gdId, gid, user),
    onSuccess: invalidate,
  });
}

export function useNoShowSwapPlayGame(gdId) {
  const { user } = useAuth();
  const invalidate = usePlayInvalidate(gdId);
  return useMutation({
    // `replacementId` opcional: ausente dele, entra o próximo da ordem
    // (comportamento histórico); presente, entra quem foi escolhido.
    mutationFn: ({ gid, absentId, replacementId = null }) => (
      noShowSwapPlayGame(gdId, gid, absentId, user, { replacementId })
    ),
    onSuccess: invalidate,
  });
}

export function useSetPlayParticipantSkip(gdId) {
  const { user } = useAuth();
  const invalidate = usePlayInvalidate(gdId);
  return useMutation({
    mutationFn: ({ pid, count }) => setPlayParticipantSkip(gdId, pid, count, user),
    onSuccess: invalidate,
  });
}

export function useSetPlayParticipantPartner(gdId) {
  const { user } = useAuth();
  const invalidate = usePlayInvalidate(gdId);
  return useMutation({
    mutationFn: ({ pid, partnerId }) => setPlayParticipantPartner(gdId, pid, partnerId, user),
    onSuccess: invalidate,
  });
}

/** Várias duplas vinculadas num lote só (Sugerir duplas). */
export function useSetPlayParticipantPartners(gdId) {
  const { user } = useAuth();
  const invalidate = usePlayInvalidate(gdId);
  return useMutation({
    mutationFn: ({ pairs }) => setPlayParticipantPartners(gdId, pairs, user),
    onSuccess: invalidate,
  });
}

/* ------------------------------- Ranking -------------------------------- */

export function useGameDayRankingMeta(gdId) {
  return useQuery({
    queryKey: ['game-days', gdId, 'ranking-meta'],
    queryFn: () => getGameDayRankingMeta(gdId),
    enabled: !!gdId,
    staleTime: 10_000,
  });
}

export function usePublishGameDayRanking() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (gameDay) => publishGameDayToRanking(gameDay, user),
    onSuccess: (_, gameDay) => {
      qc.invalidateQueries({ queryKey: ['game-days', gameDay.id, 'ranking-meta'] });
      qc.invalidateQueries({ queryKey: ['game-days', 'detail', gameDay.id] });
      // O que entrou ou saiu do ranking muda os jogos publicados de cada atleta
      // (perfil público, confronto direto e "Meu desempenho").
      qc.invalidateQueries({ queryKey: ['game-days', 'published-games'] });
      qc.invalidateQueries({ queryKey: ['game-days', 'my-games'] });
      qc.invalidateQueries({ queryKey: ['athlete-profile'] });
      qc.invalidateQueries({ queryKey: ['head-to-head'] });
    },
  });
}

export function useUnpublishGameDayRanking() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (gameDay) => unpublishGameDayFromRanking(gameDay, user),
    onSuccess: (_, gameDay) => {
      qc.invalidateQueries({ queryKey: ['game-days', gameDay.id, 'ranking-meta'] });
      qc.invalidateQueries({ queryKey: ['game-days', 'detail', gameDay.id] });
      // O que entrou ou saiu do ranking muda os jogos publicados de cada atleta
      // (perfil público, confronto direto e "Meu desempenho").
      qc.invalidateQueries({ queryKey: ['game-days', 'published-games'] });
      qc.invalidateQueries({ queryKey: ['game-days', 'my-games'] });
      qc.invalidateQueries({ queryKey: ['athlete-profile'] });
      qc.invalidateQueries({ queryKey: ['head-to-head'] });
    },
  });
}
