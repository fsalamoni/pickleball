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

/**
 * Administrador de FORA da plataforma (nome e e-mail): `admin_email_add` e
 * `admin_email_remove`. Atualiza o papel, que traz a lista dos que esperam.
 */
export function useEventAdminEmail(eventId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ action, ...data }) => manageAction(action, { id: eventId, ...data }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: chave(eventId) });
      qc.invalidateQueries({ queryKey: ['game-days'] });
    },
  });
}

const chaveEmail = (eventId) => ['eventManage', 'guest-email', eventId];

/** Quem foi convidado pelo e-mail e ainda não tem conta — só quem organiza. */
export function useEventGuestEmails(eventId, { enabled = true } = {}) {
  return useQuery({
    queryKey: chaveEmail(eventId),
    queryFn: () => manageAction('guest_email_list', { id: eventId }),
    enabled: enabled && Boolean(eventId),
  });
}

/** Convidar (`guest_email_add`) ou tirar (`guest_email_remove`) alguém pelo e-mail. */
export function useEventGuestEmailAction(eventId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ action, ...data }) => manageAction(action, { id: eventId, ...data }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: chaveEmail(eventId) });
      qc.invalidateQueries({ queryKey: ['event-invites'] });
    },
  });
}

const chaveOps = (eventId, kind = 'club_event') => ['eventManage', 'ops', kind, eventId];
/** O evento de pessoa e o torneio levam `kind` (docs/65 §4.3 e §10); o de clube vai como sempre foi. */
const comKind = (kind, data) => (kind === 'person_event' || kind === 'tournament' ? { ...data, kind } : data);

/** A operação do evento (presença, tarefas, avisos enviados, lembretes) — só quem organiza, com a flag. */
export function useEventOps(eventId, { enabled = true, kind = 'club_event' } = {}) {
  return useQuery({
    queryKey: chaveOps(eventId, kind),
    queryFn: () => manageAction('ops', comKind(kind, { id: eventId })),
    enabled: enabled && Boolean(eventId),
  });
}

/**
 * A lista do dia para quem marca a presença pela função da equipe (docs/65
 * §8.4): quem confirmou e as marcas, sem contato. Fica sob a chave da
 * operação, então marcar uma chegada atualiza esta lista também.
 */
export function useEventCheckinPeople(eventId, { enabled = true, kind = 'club_event' } = {}) {
  return useQuery({
    queryKey: [...chaveOps(eventId, kind), 'checkin-people'],
    queryFn: () => manageAction('checkin_people', comKind(kind, { id: eventId })),
    enabled: enabled && Boolean(eventId),
  });
}

/** Quantas pessoas cada grupo de aviso alcança, antes de enviar. */
export function useEventNoticePreview(eventId, { enabled = true, kind = 'club_event', modalityId = '' } = {}) {
  return useQuery({
    queryKey: ['eventManage', 'notice-preview', kind, eventId, modalityId],
    // No torneio a contagem pode ser só de uma modalidade (docs/65 §10).
    queryFn: () => manageAction('notice_preview', comKind(kind, modalityId ? { id: eventId, modality_id: modalityId } : { id: eventId })),
    enabled: enabled && Boolean(eventId),
  });
}

/** Uma ação da operação (`checkin`, `task_add`, `notify`, …); atualiza a operação ao terminar. */
export function useEventOpsAction(eventId, { kind = 'club_event' } = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ action, ...data }) => manageAction(action, comKind(kind, { id: eventId, ...data })),
    onSuccess: () => qc.invalidateQueries({ queryKey: chaveOps(eventId, kind) }),
  });
}
