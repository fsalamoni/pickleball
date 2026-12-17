/**
 * LOCAL E RESERVAS do evento (docs/65 §6): tudo pela `eventManage`
 * (ações `venue_*`, `court_request*` e, do lado da arena, `arena_court_*`).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { manageAction } from '@/modules/events/services/eventManageService';
import { arenaKeys } from '@/modules/arenas/hooks/arenaKeys';

const chave = (alvo) => ['eventVenue', alvo?.kind, alvo?.id];
const chaveArena = (arenaId) => ['arenaEventRequests', arenaId];

/** O local e os pedidos de quadras de um evento (só quem organiza). */
export function useEventVenue(alvo, { enabled = true } = {}) {
  return useQuery({
    queryKey: chave(alvo),
    queryFn: () => manageAction('venue_get', { kind: alvo.kind, id: alvo.id }),
    enabled: enabled && Boolean(alvo?.kind && alvo?.id),
    staleTime: 30_000,
  });
}

/** `venue_save`, `court_request`, `court_request_cancel`. A locação e as contas recarregam junto. */
export function useEventVenueAction(alvo) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ action, ...data }) => manageAction(action, { kind: alvo.kind, id: alvo.id, ...data }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: chave(alvo) });
      qc.invalidateQueries({ queryKey: ['eventPartners', alvo.kind, alvo.id] });
      qc.invalidateQueries({ queryKey: ['eventFinance', alvo.kind, alvo.id] });
    },
  });
}

/** A arena: os pedidos de quadras que recebeu de eventos. */
export function useArenaEventRequests(arenaId, { enabled = true } = {}) {
  return useQuery({
    queryKey: chaveArena(arenaId),
    queryFn: () => manageAction('arena_court_requests', { arena_id: arenaId }),
    enabled: enabled && Boolean(arenaId),
    staleTime: 30_000,
  });
}

/** A arena confirma ou recusa; confirmado, o calendário dela recarrega (bloqueios novos). */
export function useArenaEventDecide(arenaId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => manageAction('arena_court_decide', data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: chaveArena(arenaId) });
      qc.invalidateQueries({ queryKey: arenaKeys.bloqueiosDaArena(arenaId) });
    },
  });
}
