import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { bagOf } from '@/modules/tournament/domain/bag';

/** A regra da sacola do torneio na tela (flag `tournament_bag` + espelho `tournaments.bag`), ou `null`. */
export function useTournamentBag(tournament) {
  const on = useFeatureFlag(FEATURE_FLAG.TOURNAMENT_BAG);
  return on ? bagOf(tournament) : null;
}
