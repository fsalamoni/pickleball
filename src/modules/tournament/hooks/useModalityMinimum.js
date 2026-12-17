import { useMutation, useQueryClient } from '@tanstack/react-query';
import { modalityMinimumAction } from '@/modules/tournament/services/modalityMinimumService';

const TOCADAS = new Set(['modalities', 'modality', 'registrations', 'registrations-tournament', 'tournament-bag']);

/**
 * Juntar, desfazer, cancelar, reabrir, manter e aplicar o plano de uma vez.
 * Depois, relê modalidades e inscrições do torneio (a junção mexe nas duas).
 */
export function useModalityMinimumAction(tournamentId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload) => modalityMinimumAction({ ...payload, tournamentId }),
    onSettled: () => qc.invalidateQueries({ predicate: (q) => TOCADAS.has(q.queryKey[0]) }),
  });
}
