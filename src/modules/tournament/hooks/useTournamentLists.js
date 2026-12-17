import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { resolveTournamentLists } from '../domain/tournamentLists.js';
import { getPlatformTournamentLists, savePlatformTournamentLists } from '../services/tournamentListsService.js';

const KEY = ['platform_settings', 'tournament_lists'];

/** O padrão do admin da plataforma (só consulta com `enabled`). */
export function usePlatformTournamentLists({ enabled = true } = {}) {
  return useQuery({ queryKey: KEY, queryFn: getPlatformTournamentLists, enabled, staleTime: 10 * 60 * 1000 });
}

export function useSavePlatformTournamentLists() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (lists) => savePlatformTournamentLists(lists, user),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

/**
 * As listas que VALEM no torneio (docs/26 §22.4). Flag desligada: as de
 * sempre, sem consultar nada. O padrão da plataforma que falhou ao carregar
 * vale o de sempre (o seletor nunca fica vazio); `platformError` diz isso.
 */
export function useTournamentLists(tournament) {
  const on = useFeatureFlag(FEATURE_FLAG.TOURNAMENT_LISTS);
  const plat = usePlatformTournamentLists({ enabled: on });
  return {
    on,
    lists: resolveTournamentLists(tournament, plat.data || null, { on }),
    platform: plat.data || null,
    platformLoading: on && plat.isLoading,
    platformError: on && plat.isError,
    retryPlatform: plat.refetch,
  };
}
