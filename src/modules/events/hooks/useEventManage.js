import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { manageAction } from '@/modules/events/services/eventManageService';

const chave = (eventId) => ['eventManage', 'role', eventId];

/**
 * O papel de quem chama no evento de clube, decidido pelo SERVIDOR
 * (`organizer`, `owner`, `treasurer` e, para quem organiza, `admins`). O
 * documento do evento é gravável por quem participa, então não serve para
 * dizer quem organiza.
 */
export function useEventRole(eventId, { enabled = true } = {}) {
  return useQuery({
    queryKey: chave(eventId),
    queryFn: () => manageAction('role', { id: eventId }),
    enabled: enabled && Boolean(eventId),
    staleTime: 60_000,
  });
}

/** Troca a lista de administradores do evento (só o dono). */
export function useSetEventAdmins(eventId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (uids) => manageAction('admins_set', { id: eventId, uids }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: chave(eventId) });
      qc.invalidateQueries({ queryKey: ['game-days'] });
    },
  });
}
