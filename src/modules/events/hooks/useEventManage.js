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

const chaveOps = (eventId) => ['eventManage', 'ops', eventId];

/** A operação do evento (presença, tarefas, avisos enviados, lembretes) — só quem organiza, com a flag. */
export function useEventOps(eventId, { enabled = true } = {}) {
  return useQuery({
    queryKey: chaveOps(eventId),
    queryFn: () => manageAction('ops', { id: eventId }),
    enabled: enabled && Boolean(eventId),
  });
}

/** Quantas pessoas cada grupo de aviso alcança, antes de enviar. */
export function useEventNoticePreview(eventId, { enabled = true } = {}) {
  return useQuery({
    queryKey: ['eventManage', 'notice-preview', eventId],
    queryFn: () => manageAction('notice_preview', { id: eventId }),
    enabled: enabled && Boolean(eventId),
  });
}

/** Uma ação da operação (`checkin`, `task_add`, `notify`, …); atualiza a operação ao terminar. */
export function useEventOpsAction(eventId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ action, ...data }) => manageAction(action, { id: eventId, ...data }),
    onSuccess: () => qc.invalidateQueries({ queryKey: chaveOps(eventId) }),
  });
}
