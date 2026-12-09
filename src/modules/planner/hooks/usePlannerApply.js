/** Liga a gravação de um cenário (`plannerApplyService`) à tela e atualiza o que ela mostra. */
import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { applyPlannerActions, undoPlannerActions } from '../services/plannerApplyService';

/** No torneio avulso, `event` é null e `tournamentId` diz onde criar. */
export function usePlannerApply(event, club, tournamentId = null) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const atualizar = useCallback(() => {
    ['event-dates', 'game-days', 'event-games', 'modalities', 'registrations'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  }, [qc]);
  const apply = useCallback(async ({ actions, progress, onStep }) => {
    try {
      return await applyPlannerActions({ event, club, tournamentId, actions, progress, actor: user, onStep });
    } finally {
      atualizar();
    }
  }, [event, club, tournamentId, user, atualizar]);
  const undo = useCallback(async (created) => {
    try {
      return await undoPlannerActions({ event, created, actor: user });
    } finally {
      atualizar();
    }
  }, [event, user, atualizar]);
  return { apply, undo };
}
