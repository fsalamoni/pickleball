/**
 * PARCEIROS E CONTRATOS do evento (docs/65 §5): tudo pela `eventManage`
 * (ações `partners_list`, `partner_*`). `alvo` = `{ kind, id }`.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { manageAction } from '@/modules/events/services/eventManageService';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';

const chave = (alvo) => ['eventPartners', alvo?.kind, alvo?.id];

/** Os parceiros, o resumo e se as contas do evento estão fechadas. */
export function useEventPartners(alvo, { enabled = true } = {}) {
  return useQuery({
    queryKey: chave(alvo),
    queryFn: () => manageAction('partners_list', { kind: alvo.kind, id: alvo.id }),
    enabled: enabled && Boolean(alvo?.kind && alvo?.id),
    staleTime: 30_000,
  });
}

/**
 * Os parceiros que podem FORNECER um item extra (docs/65 §8.7): só no evento
 * (de clube ou de pessoa), com a flag `event_partners`, e no torneio, com
 * `tournament_org_tools` (docs/65 §10); só quem organiza lê a lista, então quem
 * não pode recebe vazio, sem erro na tela. → `{ lista, nomes }`.
 */
export function useEventSuppliers(alvo, on) {
  const torneioOn = useFeatureFlag(FEATURE_FLAG.TOURNAMENT_ORG_TOOLS);
  const evento = alvo?.kind === 'club_event' || alvo?.kind === 'person_event';
  const ligado = alvo?.kind === 'tournament' ? torneioOn : on && evento;
  const q = useEventPartners(alvo, { enabled: Boolean(ligado) });
  const lista = (q.data?.partners || []).filter((p) => p.status !== 'declined');
  return { lista, nomes: Object.fromEntries(lista.map((p) => [p.id, p.name])) };
}

/** Uma ação (`partner_save`, `partner_pay`, …); as contas do evento recarregam junto (a parcela paga entra lá). */
export function useEventPartnersAction(alvo) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ action, ...data }) => manageAction(action, { kind: alvo.kind, id: alvo.id, ...data }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: chave(alvo) });
      qc.invalidateQueries({ queryKey: ['eventFinance', alvo.kind, alvo.id] });
    },
  });
}
