import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { financeAction } from '@/modules/events/services/eventFinanceService';
import { personEventKeys } from '@/modules/events/hooks/usePersonEvents';

const chave = (alvo) => ['eventFinance', alvo?.kind, alvo?.id];

/** O financeiro do evento como QUEM CHAMA pode ver (ajustes, a sua participação e, da organização, a lista). */
export function useEventFinance(alvo, { enabled = true } = {}) {
  return useQuery({
    queryKey: chave(alvo),
    queryFn: () => financeAction('get', { kind: alvo.kind, id: alvo.id }),
    enabled: enabled && Boolean(alvo?.kind && alvo?.id),
    staleTime: 30_000,
  });
}

/** "Precisa de você" (Minha área): os eventos em que ainda falta pagar e não houve "Já paguei". */
export function useMyEventDues({ enabled = true } = {}) {
  return useQuery({
    queryKey: ['eventFinance', 'pending'],
    queryFn: () => financeAction('pending'),
    enabled,
    staleTime: 60_000,
  });
}

/** Qualquer ação do financeiro; ao terminar, o financeiro (e o evento, pelo sinal `finance_on`) recarregam. */
export function useEventFinanceAction(alvo) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ action, ...payload }) => financeAction(action, { kind: alvo.kind, id: alvo.id, ...payload }),
    onSuccess: (_r, vars) => {
      qc.invalidateQueries({ queryKey: chave(alvo) });
      qc.invalidateQueries({ queryKey: ['eventFinance', 'pending'] });
      // No torneio a sacola confirma inscrições (docs/64): o quadro e o espelho `bag` mudam.
      if (alvo.kind === 'tournament') {
        qc.invalidateQueries({ queryKey: ['tournament', alvo.id] });
        qc.invalidateQueries({ queryKey: ['registrations-tournament', alvo.id] });
        qc.invalidateQueries({ queryKey: ['registrations'] });
      }
      if (vars?.action === 'save') {
        qc.invalidateQueries({ queryKey: ['club-event'] });
        qc.invalidateQueries({ queryKey: ['game-days', 'detail'] });
        qc.invalidateQueries({ queryKey: personEventKeys.all });
      }
    },
  });
}
