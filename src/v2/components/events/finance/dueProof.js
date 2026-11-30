/** Baixa o comprovante de uma participação (o servidor confere quem pode e registra a organização). */
import { financeAction } from '@/modules/events/services/eventFinanceService';
import { baixarBlob } from '@/v2/components/federations/acervo/acervoFiles';
import { t } from '@/core/i18n';

export async function abrirComprovanteDoEvento(alvo, due) {
  const r = await financeAction('proof', { kind: alvo.kind, id: alvo.id, dueId: due.id });
  const bytes = Uint8Array.from(atob(r.base64), (c) => c.charCodeAt(0));
  const ext = (r.contentType || '').split('/')[1]?.replace('jpeg', 'jpg') || 'bin';
  baixarBlob(new Blob([bytes], { type: r.contentType }), r.name || `${t('Comprovante')} - ${due.payer_name || ''}.${ext}`);
}
