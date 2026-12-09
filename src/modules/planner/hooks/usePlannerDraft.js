/**
 * O rascunho do planejamento e a pergunta do turno (docs/61 §12.5), sempre
 * pelo servidor (`eventManage`, ações `planner_*`): `event_planner` não tem
 * regra, o navegador nunca o lê direto.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { manageAction } from '@/modules/events/services/eventManageService';

const chave = (eventId) => ['planner', 'draft', eventId];
const chaveTurno = (eventId) => ['planner', 'turn', eventId];

/** Quem organiza: o rascunho guardado e as respostas de turno (uid → turno). */
export function usePlannerDraft(eventId, { enabled = true } = {}) {
  return useQuery({
    queryKey: chave(eventId),
    queryFn: () => manageAction('planner_get', { id: eventId }),
    enabled: Boolean(eventId) && enabled,
    staleTime: 30_000,
  });
}

export function useSavePlannerDraft(eventId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ draft, askTurn }) => manageAction('planner_save', { id: eventId, draft, ask_turn: askTurn }),
    onSuccess: (r) => {
      qc.setQueryData(chave(eventId), (old) => ({ ...(old || {}), draft: r.draft, ask_turn: r.ask_turn, updated_ms: r.updated_ms }));
      qc.invalidateQueries({ queryKey: chaveTurno(eventId) });
    },
  });
}

/** Quem participa: se a organização pergunta o turno, os turnos e a própria resposta. */
export function useEventTurnQuestion(eventId, { enabled = true } = {}) {
  return useQuery({
    queryKey: chaveTurno(eventId),
    queryFn: () => manageAction('planner_turns', { id: eventId }),
    enabled: Boolean(eventId) && enabled,
    staleTime: 60_000,
  });
}

export function useAnswerEventTurn(eventId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (turn) => manageAction('planner_turn_set', { id: eventId, turn }),
    onSuccess: (r) => qc.setQueryData(chaveTurno(eventId), (old) => ({ ...(old || {}), mine: r.mine })),
  });
}
