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
    return { personEvents: { organized: mine.events || [], answered: going.events || [] }, incomplete: [] };
  } catch (_) {
    return { personEvents: undefined, incomplete: ['Eventos'] };
  }
}
