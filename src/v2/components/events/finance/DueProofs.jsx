/**
 * OS COMPROVANTES de uma participação (docs/64 §8). Um componente para os dois
 * lados: quem pagou vê a situação de cada um, abre e tira o que mandou por
 * engano (só enquanto ninguém o conferiu); a organização abre, aceita (o valor
 * pode ser corrigido para o que caiu na conta) ou recusa com o motivo.
 * Cada comprovante é conferido sozinho — nunca em lote.
 */
import React, { useState } from 'react';
import { toast } from 'sonner';
import { FileText } from 'lucide-react';
import { useEventFinanceAction } from '@/modules/events/hooks/useEventFinance';
import { PROOF_STATUS, PROOF_STATUS_LABELS, PROOF_STATUS_TONES } from '@/modules/events/domain/finance';
import { parseBrlCents } from '@/modules/federations/domain/charges';
import { formatBrlCents } from '@/modules/tournament/domain/payment.js';
import { V2Badge, V2Button, V2Field, V2Input } from '@/v2/ui/primitives';
import { t, fmtData } from '@/core/i18n';
import { abrirComprovanteDoEvento } from './dueProof';
import { ProofRobotSummary } from './ProofRobot';

const quando = (ms) => (ms ? fmtData(new Date(ms), { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const reais = (c) => (c / 100).toFixed(2).replace('.', ',');

/** Aceitar com o valor (já preenchido com o que a pessoa disse) ou recusar com o motivo. */
function Conferir({ alvo, due, proof, onFim }) {
  const acao = useEventFinanceAction(alvo);
  const [modo, setModo] = useState('aceitar');
  const [valor, setValor] = useState(reais(proof.amount_cents));
  const [motivo, setMotivo] = useState('');
  const id = `cf-${proof.id}`;
  async function ok(e) {
    e.preventDefault();
    const aceitar = modo === 'aceitar';
    const cents = parseBrlCents(valor);
    if (aceitar && !(cents > 0)) { toast.error(t('Valor inválido.')); return; }
    try {
      await acao.mutateAsync({
        action: 'proof_review', dueId: due.id, proofId: proof.id, decision: aceitar ? 'accept' : 'reject',
        ...(aceitar ? { amount_cents: cents } : { reason: motivo }),
      });
      toast.success(aceitar ? t('Comprovante aceito. O pagamento foi registrado.') : t('Comprovante recusado. A pessoa foi avisada.'));
      onFim();
    } catch (er) { toast.error(er.message); }
  }
  return (
    <form className="space-y-2 rounded-2xl bg-paper p-3" onSubmit={ok}>
      <div className="flex flex-wrap gap-2" role="group" aria-label={t('Decisão sobre o comprovante')}>
        <V2Button type="button" size="sm" variant={modo === 'aceitar' ? 'primary' : 'ghost'} aria-pressed={modo === 'aceitar'} onClick={() => setModo('aceitar')}>{t('Aceitar')}</V2Button>
        <V2Button type="button" size="sm" variant={modo === 'recusar' ? 'primary' : 'ghost'} aria-pressed={modo === 'recusar'} onClick={() => setModo('recusar')}>{t('Recusar')}</V2Button>
      </div>
      {modo === 'aceitar'
        ? (
          <V2Field label={t('Valor que caiu na conta (R$)')} htmlFor={`${id}-v`} hint={t('Confira no extrato. Se for diferente do informado, corrija aqui.')}>
            <V2Input id={`${id}-v`} inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} />
          </V2Field>
        )
        : (
          <V2Field label={t('Motivo da recusa')} htmlFor={`${id}-m`} hint={t('A pessoa recebe o motivo e pode enviar outro comprovante.')}>
            <V2Input id={`${id}-m`} maxLength={200} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder={t('Ex.: valor não caiu na conta, comprovante ilegível')} />
          </V2Field>
        )}
      <div className="flex justify-end gap-2">
        <V2Button type="button" size="sm" variant="ghost" onClick={onFim}>{t('Cancelar')}</V2Button>
        <V2Button type="submit" size="sm" disabled={acao.isPending}>{acao.isPending ? t('Salvando…') : modo === 'aceitar' ? t('Aceitar comprovante') : t('Recusar comprovante')}</V2Button>
      </div>
    </form>
  );
}

/**
 * `mode`: 'owner' (quem pagou) ou 'staff' (organização). `podeConferir` desliga
 * os botões de conferir quando as contas estão fechadas.
 */
export default function DueProofs({ alvo, due, mode = 'owner', podeConferir = true }) {
  const acao = useEventFinanceAction(alvo);
  const [aberto, setAberto] = useState(null);
  const lista = due?.proofs || [];
  if (!lista.length) return null;
  const staff = mode === 'staff';

  async function remover(p) {
    try {
      await acao.mutateAsync({ action: 'proof_remove', proofId: p.id });
      toast.success(t('Comprovante retirado.'));
    } catch (er) { toast.error(er.message); }
  }

  return (
    <section className="space-y-2" aria-label={staff ? t('Comprovantes desta pessoa') : t('Seus comprovantes')}>
      <p className="text-2xs font-bold uppercase tracking-widest text-gray-500">{staff ? t('Comprovantes') : t('Seus comprovantes')}</p>
      <ul className="space-y-2">
        {lista.map((p) => (
          <li key={p.id} className="space-y-2 rounded-2xl border border-gray-100 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <FileText className="h-4 w-4 shrink-0 text-gray-500" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-ink">{formatBrlCents(p.amount_cents)}{p.name ? ` · ${p.name}` : ''}</p>
                  <p className="text-xs text-gray-500">{t('Enviado em {data}', { data: quando(p.sent_ms) })}</p>
                </div>
              </div>
              <V2Badge tone={PROOF_STATUS_TONES[p.status] || 'neutral'}>{t(PROOF_STATUS_LABELS[p.status] || p.status)}</V2Badge>
            </div>
            {staff && p.check && <ProofRobotSummary check={p.check} />}
            {p.status === PROOF_STATUS.REJECTED && p.reason && <p className="text-xs text-red-600">{t('Recusado: {motivo}', { motivo: p.reason })}</p>}
            {p.status !== PROOF_STATUS.PENDING && p.reviewed_by_name && (
              <p className="text-xs text-gray-500">{t('Conferido por {nome} em {data}', { nome: p.reviewed_by_name, data: quando(p.reviewed_ms) })}</p>
            )}
            <div className="flex flex-wrap gap-2">
              <V2Button type="button" size="sm" variant="ghost" onClick={() => abrirComprovanteDoEvento(alvo, due, p.id).catch((e) => toast.error(e.message))}>{t('Ver comprovante')}</V2Button>
              {!staff && p.status === PROOF_STATUS.PENDING && (
                <V2Button type="button" size="sm" variant="ghost" disabled={acao.isPending} onClick={() => remover(p)}>{t('Retirar')}</V2Button>
              )}
              {staff && podeConferir && p.status === PROOF_STATUS.PENDING && aberto !== p.id && (
                <V2Button type="button" size="sm" variant="secondary" onClick={() => setAberto(p.id)}>{t('Conferir')}</V2Button>
              )}
            </div>
            {staff && aberto === p.id && <Conferir alvo={alvo} due={due} proof={p} onFim={() => setAberto(null)} />}
          </li>
        ))}
      </ul>
    </section>
  );
}
