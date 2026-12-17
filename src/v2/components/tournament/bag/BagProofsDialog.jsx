/**
 * Conferir os comprovantes de UMA inscrição sem sair da aba Inscrições
 * (docs/64 §8). A inscrição com comprovante a verificar está confirmada
 * provisoriamente; aqui a organização abre cada comprovante e aceita (vira
 * pagamento da sacola) ou recusa com o motivo. Lê o MESMO financeiro da aba
 * Financeiro (`useEventFinance`), só as sacolas que contêm esta inscrição.
 */
import React from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useEventFinance } from '@/modules/events/hooks/useEventFinance';
import { formatBrlCents } from '@/modules/tournament/domain/payment.js';
import { V2Button, V2ErrorState } from '@/v2/ui/primitives';
import DueProofs from '@/v2/components/events/finance/DueProofs';
import { t } from '@/core/i18n';

export default function BagProofsDialog({ tournamentId, registration, open, onClose, onFinanceiro }) {
  const alvo = { kind: 'tournament', id: tournamentId };
  const q = useEventFinance(alvo, { enabled: open });
  const sacolas = (q.data?.dues || []).filter((d) => (d.lines || []).some((l) => l.cat === registration?.id));
  const fechadas = Boolean(q.data?.closing);
  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('Comprovantes desta inscrição')}</DialogTitle>
          <DialogDescription>{t('A inscrição vale enquanto você confere. Aceite cada comprovante que caiu na conta ou recuse com o motivo.')}</DialogDescription>
        </DialogHeader>
        {q.isError && <V2ErrorState inline title={t('Não foi possível carregar a sacola.')} onRetry={q.refetch} />}
        {q.isLoading && <p className="text-sm text-gray-500">{t('Carregando…')}</p>}
        {q.isSuccess && sacolas.length === 0 && <p className="text-sm text-gray-600">{t('Nenhum comprovante desta inscrição chegou à sacola.')}</p>}
        {q.isSuccess && fechadas && <p className="text-sm text-gray-600">{t('As contas estão fechadas: nada muda até alguém da organização reabrir.')}</p>}
        {q.isSuccess && sacolas.map((d) => (
          <div key={d.id} className="space-y-2 border-t border-gray-100 pt-3 first:border-0 first:pt-0">
            <p className="text-sm font-semibold text-ink">
              {d.payer_name} · {t('falta {valor}', { valor: formatBrlCents(Math.max(0, d.balance_cents || 0)) })}
            </p>
            {(d.proofs || []).length
              ? <DueProofs alvo={alvo} due={d} mode="staff" podeConferir={!fechadas} />
              : <p className="text-xs text-gray-500">{t('Sem comprovante enviado.')}</p>}
          </div>
        ))}
        {onFinanceiro && (
          <div className="flex justify-end">
            <V2Button type="button" size="sm" variant="ghost" onClick={() => { onClose(); onFinanceiro(); }}>{t('Abrir o Financeiro')}</V2Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
