/**
 * PARCEIROS E CONTRATOS do evento (docs/65 §5): tudo pela `eventManage`
 * (ações `partners_list`, `partner_*`). `alvo` = `{ kind, id }`.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { manageAction } from '@/modules/events/services/eventManageService';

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
