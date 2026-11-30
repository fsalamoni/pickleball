/**
 * A MINHA PARTICIPAÇÃO no financeiro do evento (docs/59 §6): escolho quem vai
 * (categorias) e os extras, vejo o total, pago pelo Pix com o valor certo e
 * informo "Já paguei" com o comprovante. Nunca me marco como pago: quem
 * confirma é a organização.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { CheckCircle2, Clock, QrCode } from 'lucide-react';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { useEventFinanceAction } from '@/modules/events/hooks/useEventFinance';
import { uploadProof } from '@/modules/events/services/eventFinanceService';
import { DUE_STATUS, DUE_STATUS_TONES, PAY_METHOD_LABELS, duePixPayload, dueStatusLabel, suggestSelection } from '@/modules/events/domain/finance';
import { formatBrlCents } from '@/modules/tournament/domain/payment.js';
import { V2Badge, V2Button, V2Surface, V2Textarea } from '@/v2/ui/primitives';
import CopyCodeButton from '@/v2/ui/CopyCodeButton';
import { ChargeProofField } from '@/v2/components/federations/ChargeProof';
import { useQrDataUrl } from '@/v2/components/federations/federationUi';
import { t, fmtData } from '@/core/i18n';
import DueSelection, { selectionPayload, selectionState, selectionTotal } from './DueSelection';
import { abrirComprovanteDoEvento } from './dueProof';

const dataHora = (ms) => (ms ? fmtData(new Date(ms), { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

export default function MyEventDue({ alvo, settings, my, party, title, contasFechadas = false }) {
  const { user } = useAuth();
  const acao = useEventFinanceAction(alvo);
  const grupo = JSON.stringify(party || []);
  const inicial = useMemo(() => selectionState(my || suggestSelection(settings, JSON.parse(grupo))), [my, settings, grupo]);
  const [escolha, setEscolha] = useState(inicial);
  const [editando, setEditando] = useState(!my);
  const [nota, setNota] = useState('');
  const [arquivo, setArquivo] = useState(null);
  const [enviando, setEnviando] = useState(false);
  useEffect(() => { setEscolha(inicial); }, [inicial]);

  const payload = my ? duePixPayload(my, settings, title) : null;
  const qr = useQrDataUrl(payload, { width: 280 });
  const total = selectionTotal(settings, escolha);
  const temEscolha = selectionPayload(escolha).lines.length > 0;
  const fechada = my && (my.status === DUE_STATUS.WAIVED || my.status === DUE_STATUS.CANCELLED);
  const podeInformar = my && [DUE_STATUS.OPEN, DUE_STATUS.PARTIAL].includes(my.status) && my.balance_cents > 0;

  async function salvarEscolha() {
    try {
      await acao.mutateAsync({ action: 'choose', ...selectionPayload(escolha) });
      setEditando(false);
      toast.success(t('Participação salva.'));
    } catch (e) { toast.error(e.message); }
  }

  async function informar(e) {
    e.preventDefault();
    setEnviando(true);
    try {
      const proof = arquivo ? await uploadProof(user?.uid, arquivo) : undefined;
      await acao.mutateAsync({ action: 'declare', note: nota, proof });
      setArquivo(null);
      setNota('');
      toast.success(t('Pagamento informado. A organização confere e confirma.'));
    } catch (er) { toast.error(er.message); } finally { setEnviando(false); }
  }

  return (
    <V2Surface variant="compacto" className="space-y-4 p-4" data-dica="evento-financeiro-meu">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-2xs font-bold uppercase tracking-widest text-gray-500">{t('Sua participação')}</p>
          {my && !editando ? (
            <>
              <p className="font-display text-lg font-bold text-ink">{formatBrlCents(my.amount_cents)}</p>
              <p className="text-sm text-gray-600">{[...my.lines.map((l) => `${l.qty}× ${l.name}`), ...my.extras.map((x) => `${x.qty}× ${x.name}${x.option ? ` (${x.option})` : ''}`)].join(' · ')}</p>
              {my.adjust_cents !== 0 && <p className="text-xs text-gray-500">{t('Ajuste da organização: {valor} ({motivo})', { valor: formatBrlCents(my.adjust_cents), motivo: my.adjust_reason })}</p>}
              {my.split_cents > 0 && <p className="text-xs text-gray-500">{t('Sua parte nas despesas: {valor}', { valor: formatBrlCents(my.split_cents) })}</p>}
              {my.paid_cents > 0 && my.balance_cents > 0 && <p className="text-sm font-semibold text-amber-700">{t('Pago {pago} · falta {falta}', { pago: formatBrlCents(my.paid_cents), falta: formatBrlCents(my.balance_cents) })}</p>}
            </>
          ) : (
            <p className="text-sm text-gray-600">{t('Escolha quem vai com você e os extras. O valor sai na hora.')}</p>
          )}
        </div>
        {my && <V2Badge tone={DUE_STATUS_TONES[my.status]}>{dueStatusLabel(my)}</V2Badge>}
      </div>

      {fechada && <p className="text-sm text-gray-600">{my.status === DUE_STATUS.WAIVED ? t('A organização dispensou o pagamento: {motivo}', { motivo: my.waived_reason }) : t('A organização cancelou esta participação: {motivo}', { motivo: my.cancelled_reason })}</p>}

      {editando && !fechada && (
        <div className="space-y-3">
          <DueSelection settings={settings} value={escolha} onChange={setEscolha} idPrefix="meu" />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-display text-lg font-bold text-ink">{t('Total: {valor}', { valor: formatBrlCents(total) })}</p>
            <div className="flex gap-2">
              {my && <V2Button type="button" size="sm" variant="ghost" onClick={() => { setEscolha(inicial); setEditando(false); }}>{t('Cancelar')}</V2Button>}
              <V2Button type="button" size="sm" disabled={!temEscolha || acao.isPending} onClick={salvarEscolha}>{acao.isPending ? t('Salvando…') : t('Salvar participação')}</V2Button>
            </div>
          </div>
        </div>
      )}
      {my && !editando && !fechada && !contasFechadas && <V2Button type="button" size="sm" variant="secondary" onClick={() => setEditando(true)}>{t('Mudar quem vai')}</V2Button>}

      {my && !editando && payload && (
        <div className="grid gap-4 sm:grid-cols-[auto_1fr] sm:items-center">
          {/* No celular o QR vem depois do copia e cola: ninguém lê o QR com a câmera do próprio aparelho. */}
          {qr
            ? <img src={qr} alt={t('QR Pix do evento')} className="order-2 mx-auto h-44 w-44 rounded-2xl bg-white p-2 shadow-sm sm:order-1" />
            : <span className="order-2 mx-auto flex h-44 w-44 items-center justify-center rounded-2xl bg-paper sm:order-1"><QrCode className="h-8 w-8 text-gray-500" aria-hidden="true" /></span>}
          <div className="order-1 space-y-2 text-sm sm:order-2">
            <p className="text-gray-700">{t('Pague pelo app do seu banco: copie o código "Pix copia e cola" ou leia o QR. O valor já vai preenchido.')}</p>
            <CopyCodeButton code={payload} label={t('Copiar o código Pix copia e cola')} successMessage={t('Código Pix copiado. Cole no app do banco.')} className="max-w-full truncate" />
            <p className="text-xs text-gray-500">{t('Recebedor: {nome}', { nome: settings.receiver_name || title })}</p>
          </div>
        </div>
      )}
      {my && !editando && my.balance_cents > 0 && !settings.pix_key && !fechada && (
        <p className="text-sm text-amber-700">{t('A organização ainda não cadastrou a chave Pix. Combine o pagamento com quem organiza.')}</p>
      )}
      {settings.instructions && my?.balance_cents > 0 && (
        <div className="rounded-2xl bg-paper px-4 py-3 text-sm text-gray-700">
          <p className="text-2xs font-bold uppercase tracking-widest text-gray-500">{t('Instruções da organização')}</p>
          <p className="whitespace-pre-line">{settings.instructions}</p>
        </div>
      )}
      {settings.pay_by_ms && my?.balance_cents > 0 && (
        <p className={my.overdue ? 'text-sm font-semibold text-red-600' : 'text-xs text-gray-500'}>{t('Pagar até {data}', { data: dataHora(settings.pay_by_ms) })}{my.overdue ? ` · ${t('prazo vencido')}` : ''}</p>
      )}

      {my?.status === DUE_STATUS.DECLARED && (
        <p className="flex items-center gap-2 text-sm text-blue-700"><Clock className="h-4 w-4" aria-hidden="true" />{t('Você informou o pagamento em {data}. Falta a organização confirmar.', { data: dataHora(my.declared_ms) })}</p>
      )}
      {my?.has_proof && <V2Button type="button" size="sm" variant="ghost" onClick={() => abrirComprovanteDoEvento(alvo, my).catch((e) => toast.error(e.message))}>{t('Ver meu comprovante')}</V2Button>}

      {podeInformar && !editando && (
        <form className="space-y-2" onSubmit={informar}>
          <V2Textarea rows={2} maxLength={300} value={nota} onChange={(e) => setNota(e.target.value)} placeholder={t('Opcional: nome de quem pagou, se for diferente do seu, ou o horário.')} aria-label={t('Observação do pagamento')} />
          <ChargeProofField file={arquivo} onChange={setArquivo} id={`comprovante-evento-${alvo.id}`} />
          <V2Button type="submit" size="sm" disabled={enviando}><CheckCircle2 className="h-4 w-4" />{enviando ? t('Enviando…') : t('Já paguei')}</V2Button>
        </form>
      )}

      {my?.payments?.some((p) => !p.reverted_ms) && (
        <ul className="space-y-1 text-xs text-gray-600">
          {my.payments.filter((p) => !p.reverted_ms).map((p) => (
            <li key={p.id}>{t('{valor} em {data} · {forma}', { valor: formatBrlCents(p.amount_cents), data: dataHora(p.at_ms), forma: t(PAY_METHOD_LABELS[p.method] || p.method) })}</li>
          ))}
        </ul>
      )}
    </V2Surface>
  );
}
