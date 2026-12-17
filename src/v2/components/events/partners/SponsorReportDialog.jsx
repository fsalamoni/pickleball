/**
 * O RELATÓRIO AO PATROCINADOR (docs/65 §5.4): o texto pronto para copiar e
 * mandar à marca (e-mail, WhatsApp). Os números saem na hora pela ação
 * `partner_report` (só contagens); se ela falhar, o relatório sai sem eles e
 * a tela diz.
 */
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, Copy } from 'lucide-react';
import { fmtData, t } from '@/core/i18n';
import { useClipboard } from '@/core/lib/useClipboard';
import { manageAction } from '@/modules/events/services/eventManageService';
import { sponsorReportLines } from '@/modules/events/domain/sponsorReport';
import { formatBrlCents } from '@/modules/tournament/domain/payment.js';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { V2Button, V2ErrorState, V2Skeleton } from '@/v2/ui/primitives';
import { useToolText } from '@/v2/components/events/toolKind';

const dia = (iso) => fmtData(`${iso}T12:00:00`, { day: '2-digit', month: '2-digit', year: 'numeric' });

export default function SponsorReportDialog({ alvo, partner, title, hoje, onClose }) {
  const tt = useToolText();
  const q = useQuery({
    queryKey: ['eventPartnerReport', alvo.kind, alvo.id, partner.id],
    queryFn: () => manageAction('partner_report', { kind: alvo.kind, id: alvo.id, partner_id: partner.id }),
    staleTime: 60_000,
  });
  const { copy, copied } = useClipboard();
  const texto = sponsorReportLines({ partner, numbers: q.data?.numbers || null, title, hoje, money: formatBrlCents, date: dia }).join('\n');

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
        <DialogTitle>{t('Relatório ao patrocinador')}</DialogTitle>
        <DialogDescription>{t('Copie e mande à marca. Os números são só contagens: nenhum nome nem contato vai junto.')}</DialogDescription>
        {q.isLoading ? <V2Skeleton className="h-48 rounded-3xl" /> : (
          <>
            {q.isError && <V2ErrorState inline title={tt('Não deu para contar os números do evento')} description={t('O relatório abaixo saiu sem eles.')} onRetry={() => q.refetch()} />}
            <pre className="whitespace-pre-wrap rounded-2xl bg-paper p-4 font-sans text-sm text-gray-800">{texto}</pre>
            <div className="flex justify-end gap-2">
              <V2Button type="button" variant="ghost" onClick={onClose}>{t('Fechar')}</V2Button>
              <V2Button type="button" onClick={() => copy(texto)}>
                {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
                {copied ? t('Copiado') : t('Copiar relatório')}
              </V2Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
