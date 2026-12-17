/**
 * EQUIPE E TAREFAS do evento (docs/65 §4): tudo pela `eventManage` (ações
 * `team_*`). `alvo` = `{ kind: 'club_event' | 'person_event', id }`.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { manageAction } from '@/modules/events/services/eventManageService';

const chave = (alvo) => ['eventTeam', alvo?.kind, alvo?.id];

/** A equipe, as funções próprias, o quadro e as tarefas (ou só o convite, para quem foi chamado). */
export function useEventTeam(alvo, { enabled = true } = {}) {
  return useQuery({
    queryKey: chave(alvo),
    queryFn: () => manageAction('team_get', { kind: alvo.kind, id: alvo.id }),
    enabled: enabled && Boolean(alvo?.id),
  });
}

/** "Precisa de você" (Minha área): as minhas tarefas abertas e os convites de equipe, de todos os eventos. */
export function useMyEventWork({ enabled = true } = {}) {
  return useQuery({
    queryKey: ['eventTeam', 'mine'],
    queryFn: () => manageAction('team_mine'),
    enabled,
    staleTime: 60_000,
  });
}

/** Os modelos de tarefas que a pessoa guardou (docs/65 §8.3). */
export function useMyTaskTemplates({ enabled = true } = {}) {
  return useQuery({
    queryKey: ['eventTeam', 'templates'],
    queryFn: () => manageAction('team_templates_mine'),
    enabled,
  });
}

/** Uma ação (`team_member_save`, `team_task_move`, …); recarrega a equipe e o papel ao terminar. */
export function useEventTeamAction(alvo) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ action, ...data }) => manageAction(action, { kind: alvo.kind, id: alvo.id, ...data }),
    onSuccess: (_r, vars) => {
      qc.invalidateQueries({ queryKey: chave(alvo) });
      qc.invalidateQueries({ queryKey: ['eventTeam', 'mine'] });
      if (vars.action === 'team_template_save' || vars.action === 'team_template_delete') qc.invalidateQueries({ queryKey: ['eventTeam', 'templates'] });
      if (vars.action === 'team_respond' || vars.action === 'team_member_remove') {
        qc.invalidateQueries({ queryKey: ['eventManage', 'role', alvo.id] });
        qc.invalidateQueries({ queryKey: ['personEvents', 'one', alvo.id] });
      }
    },
  });
}
