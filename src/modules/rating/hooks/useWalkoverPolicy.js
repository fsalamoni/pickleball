import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { getWalkoverPolicy, saveWalkoverPolicy } from '@/modules/rating/services/rankingPolicyService';

const KEY = ['ranking', 'walkover-policy'];

/** A regra do W.O. no ranking. Falhando a leitura, `data` fica indefinido. */
export function useWalkoverPolicy({ enabled = true } = {}) {
  return useQuery({ queryKey: KEY, queryFn: getWalkoverPolicy, enabled, staleTime: 5 * 60_000 });
}

export function useSaveWalkoverPolicy() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: ({ policy, antes }) => saveWalkoverPolicy(policy, user, antes),
    onSuccess: (p) => qc.setQueryData(KEY, p),
  });
}
