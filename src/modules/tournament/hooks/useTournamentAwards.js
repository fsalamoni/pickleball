/**
 * PREMIAÇÃO E BRINDES do torneio (docs/65 §11): tudo pela `eventManage`
 * (ações `awards_list`, `award_save`, `award_delete`, `awards_add`).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { manageAction } from '@/modules/events/services/eventManageService';

const chave = (id) => ['tournamentAwards', id];

export function useTournamentAwards(tournamentId, { enabled = true } = {}) {
  return useQuery({
    queryKey: chave(tournamentId),
    queryFn: () => manageAction('awards_list', { kind: 'tournament', id: tournamentId }),
    enabled: enabled && Boolean(tournamentId),
    staleTime: 30_000,
  });
}

/** Uma ação; recarrega a lista, as contas (a previsão) e o torneio (a vitrine `awards_public`). */
export function useTournamentAwardsAction(tournamentId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ action, ...data }) => manageAction(action, { kind: 'tournament', id: tournamentId, ...data }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: chave(tournamentId) });
      qc.invalidateQueries({ queryKey: ['eventFinance', 'tournament', tournamentId] });
      qc.invalidateQueries({ queryKey: ['tournament', tournamentId] });
    },
  });
}
