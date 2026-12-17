import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { getPlatformFormatPatterns, savePlatformFormatPatterns } from '@/modules/tournament/services/formatPatternsService';

const KEY = ['tournament', 'platform-format-patterns'];

/** Os padrões de formato da plataforma. Falhando a leitura, `data` fica indefinido. */
export function usePlatformFormatPatterns({ enabled = true } = {}) {
  return useQuery({ queryKey: KEY, queryFn: getPlatformFormatPatterns, enabled, staleTime: 5 * 60_000 });
}

/** Grava a lista da plataforma (`null` volta aos de fábrica). */
export function useSavePlatformFormatPatterns() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: (list) => savePlatformFormatPatterns(list, user),
    onSuccess: (r) => qc.setQueryData(KEY, r),
  });
}
