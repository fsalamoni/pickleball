import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { inviteAction } from '@/modules/events/services/eventInviteService';

/** O link vivo do evento (só quem organiza pergunta). */
export function useEventInviteLink(alvo, { enabled = true } = {}) {
  return useQuery({
    queryKey: ['eventInvite', 'link', alvo?.kind, alvo?.id],
    queryFn: () => inviteAction('link_get', { kind: alvo.kind, id: alvo.id }),
    enabled: enabled && Boolean(alvo?.kind && alvo?.id),
  });
}

/** Gerar (`link_create`, com `days`) ou desligar (`link_revoke`) o link. */
export function useEventInviteLinkAction(alvo) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ action, ...rest }) => inviteAction(action, { kind: alvo.kind, id: alvo.id, ...rest }),
    onSuccess: (r) => qc.setQueryData(['eventInvite', 'link', alvo?.kind, alvo?.id], r),
  });
}

/** O que o link mostra (a chave inclui a conta: entrar muda o "meu"). */
export function useInvitePeek(token, uid) {
  return useQuery({
    queryKey: ['eventInvite', 'peek', token, uid || ''],
    queryFn: () => inviteAction('peek', { token }),
    enabled: Boolean(token),
    retry: false,
  });
}

/**
 * O convidado de fora do clube responde "vou" a uma data com dia de jogo na
 * página do evento: o servidor grava a presença e o põe no dia.
 */
export function useInviteDateJoin(eventId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ dateId }) => inviteAction('date_join', { id: eventId, dateId, join: true }),
    onSuccess: () => ['event-date-rsvps', 'game-days'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })),
  });
}

/** Responder ao evento (`respond`) ou a uma data (`date_join`); o peek recarrega. */
export function useInviteAnswer(token) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ action, ...rest }) => inviteAction(action, { token, ...rest }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['eventInvite', 'peek', token] });
      // As telas do evento e do dia de jogo podem estar em cache.
      ['event-invites', 'my-event-invites', 'available-events', 'event-date-rsvps', 'club-event', 'game-days']
        .forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
    },
  });
}
