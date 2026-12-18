import { useCallback } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { factoryPatternsByStages } from '@/modules/tournament/domain/formatPatterns';
import { getPlatformFormatPatterns, savePlatformFormatPatterns } from '@/modules/tournament/services/formatPatternsService';

const KEY = ['tournament', 'platform-format-patterns'];

/**
 * Os padrões de formato da plataforma. Falhando a leitura, `data` fica
 * indefinido. Com a montagem por etapas ligada (`tournament_stage_builder`),
 * os de FÁBRICA vêm montados por etapas; a lista que o admin gravou, nunca.
 */
export function usePlatformFormatPatterns({ enabled = true } = {}) {
  const etapas = useFeatureFlag('tournament_stage_builder');
  const select = useCallback(
    (d) => (etapas && d && !d.custom ? { ...d, patterns: factoryPatternsByStages() } : d),
    [etapas],
  );
  return useQuery({ queryKey: KEY, queryFn: getPlatformFormatPatterns, enabled, staleTime: 5 * 60_000, select });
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
