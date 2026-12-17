/**
 * EVENTO DE PESSOA (docs/65 §2): tudo pela função `eventManage` (ações
 * `pe_*`). `person_events` não tem regra: o navegador nunca o lê direto.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { manageAction } from '@/modules/events/services/eventManageService';
import { useAuth } from '@/core/lib/FirebaseAuthContext';

export const personEventKeys = Object.freeze({
  all: ['personEvents'],
  list: (scope, uid) => ['personEvents', 'list', scope, uid],
  one: (id, uid) => ['personEvents', 'one', id, uid],
  people: (id) => ['personEvents', 'people', id],
  admin: () => ['personEvents', 'admin'],
});

/** `mine` (organizo), `going` (respondi ou fui convidado), `region` (abertos a todos). */
export function usePersonEventList(scope, { enabled = true } = {}) {
  const { user } = useAuth();
  return useQuery({
    queryKey: personEventKeys.list(scope, user?.uid),
    queryFn: async () => (await manageAction('pe_list', { scope })).events || [],
    enabled: enabled && Boolean(user?.uid),
    staleTime: 60_000,
  });
}

/** O evento, o papel de quem chama, a própria resposta e (quando a página mostra) quem vai. */
export function usePersonEvent(id, { enabled = true } = {}) {
  const { user } = useAuth();
  return useQuery({
    queryKey: personEventKeys.one(id, user?.uid),
    queryFn: () => manageAction('pe_get', { id }),
    enabled: enabled && Boolean(id) && Boolean(user?.uid),
    retry: (n, err) => n < 2 && !/permission-denied|not-found/.test(String(err?.code || '')),
  });
}

/** Quem organiza: todos os convidados e respostas. */
export function usePersonEventPeople(id, { enabled = true } = {}) {
  return useQuery({
    queryKey: personEventKeys.people(id),
    queryFn: async () => (await manageAction('pe_people', { id })).people || [],
    enabled: enabled && Boolean(id),
  });
}

/** Qualquer ação `pe_*` sobre o evento; recarrega o que ela muda. */
export function usePersonEventAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ action, ...data }) => manageAction(action, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: personEventKeys.all }),
  });
}

/**
 * O torneio dentro do evento (docs/65 §3), para quem ORGANIZA: o servidor
 * acerta a equipe do torneio com quem organiza o evento antes de a tela
 * oferecer as modalidades. Uma vez por abertura.
 */
export function usePersonEventTournament(id, { enabled = true } = {}) {
  return useQuery({
    queryKey: [...personEventKeys.all, 'tournament', id],
    queryFn: () => manageAction('pe_tournament', { id }),
    enabled: enabled && Boolean(id),
    staleTime: 5 * 60_000,
  });
}

/** Ligar e desligar o torneio do evento: o painel do torneio e a lista "meus torneios" também mudam. */
export function usePersonEventTournamentAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ action, ...data }) => manageAction(action, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: personEventKeys.all });
      qc.invalidateQueries({ queryKey: ['tournament'] });
      qc.invalidateQueries({ queryKey: ['my-tournaments'] });
      qc.invalidateQueries({ queryKey: ['my-managed-tournaments'] });
      qc.invalidateQueries({ queryKey: ['is-tournament-admin'] });
    },
  });
}

/** Painel admin: todos os eventos de pessoa, com as denúncias. */
export function useAdminPersonEvents({ enabled = true } = {}) {
  return useQuery({
    queryKey: personEventKeys.admin(),
    queryFn: () => manageAction('pe_admin_list'),
    enabled,
  });
}

/** Exportação de dados (LGPD): os eventos que a pessoa organiza e os que respondeu. */
export async function collectPersonEventsExport() {
  try {
    const [mine, going] = await Promise.all([manageAction('pe_list', { scope: 'mine' }), manageAction('pe_list', { scope: 'going' })]);
    // As tarefas abertas e os convites de equipe (docs/65 §4): falhando, o resto sai e a falha é dita.
    const [r, rm] = await Promise.allSettled([manageAction('team_mine'), manageAction('team_templates_mine')]);
    const equipe = r.status === 'fulfilled' ? r.value : null;
    const modelos = rm.status === 'fulfilled' ? rm.value : null;
    return {
      personEvents: {
        organized: mine.events || [], answered: going.events || [],
        ...(equipe ? { staff_tasks: equipe.tasks || [], staff_invites: equipe.invites || [] } : {}),
        ...(modelos ? { task_templates: modelos.templates || [] } : {}),
      },
      incomplete: [...(equipe ? [] : ['Tarefas de evento']), ...(modelos ? [] : ['Modelos de tarefas'])],
    };
  } catch (_) {
    return { personEvents: undefined, incomplete: ['Eventos'] };
  }
}
