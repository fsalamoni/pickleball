/**
 * O mata-mata montado por etapas andando (docs/26 §32, parte 3): a prévia do que
 * nasce, "Gerar/Atualizar o mata-mata" e o sorteio da chave quando o
 * mata-mata é a 1ª etapa.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import {
  drawStageBuiltKnockout, previewStageBuilt, syncStageBuiltGames,
} from '../services/stageBuiltService.js';

function invalidar(qc, { tournamentId, modalityId }) {
  ['matches', 'all-matches', 'phase-groups', 'ranking', 'ranking-structured', 'stage-built-preview']
    .forEach((k) => qc.invalidateQueries({ queryKey: [k, modalityId] }));
  qc.invalidateQueries({ queryKey: ['matches-tournament', tournamentId] });
  qc.invalidateQueries({ queryKey: ['modalities', tournamentId] });
}

/** O que o próximo "Gerar o mata-mata" faria. Só lê. */
export function useStageBuiltPreview(tournamentId, modalityId, { enabled = true, version = '' } = {}) {
  return useQuery({
    // `version` muda quando um placar muda, e a prévia é refeita.
    queryKey: ['stage-built-preview', modalityId, version],
    queryFn: () => previewStageBuilt({ tournamentId, modalityId }),
    enabled: Boolean(enabled && tournamentId && modalityId),
  });
}

export function useSyncStageBuilt() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (params) => syncStageBuiltGames({ ...params, confirm: true }, user),
    onSuccess: (_d, params) => invalidar(qc, params),
  });
}

export function useDrawStageBuiltKnockout() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (params) => drawStageBuiltKnockout(params, user),
    onSuccess: (_d, params) => invalidar(qc, params),
  });
}
