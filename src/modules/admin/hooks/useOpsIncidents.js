import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { listOpsIncidents, resolveOpsIncident, setOpsPause } from '@/modules/admin/services/opsService';

const CHAVE = ['admin', 'ops-incidents'];

/** Ocorrências abertas, resolvidas (7 dias) e o estado dos interruptores. */
export function useOpsIncidents() {
  return useQuery({ queryKey: CHAVE, queryFn: listOpsIncidents, staleTime: 30_000 });
}

export function useOpsMutations() {
  const qc = useQueryClient();
  const depois = () => qc.invalidateQueries({ queryKey: CHAVE });
  return {
    resolver: useMutation({ mutationFn: resolveOpsIncident, onSuccess: depois }),
    pausar: useMutation({ mutationFn: setOpsPause, onSuccess: depois }),
  };
}
