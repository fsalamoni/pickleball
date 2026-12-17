/**
 * O ROBÔ CONFERIDOR na tela (docs/64 §8b, flag `payment_proof_check`).
 * - `ProofRobotNote`: no envio, logo depois de escolher o arquivo — "conferindo",
 *   o que foi lido, ou o aviso com "Trocar o arquivo" e "Enviar assim mesmo".
 *   Nunca impede o envio.
 * - `ProofRobotSummary`: para a organização, o selo e o que bateu e o que não.
 */
import React from 'react';
import { Bot, Loader2 } from 'lucide-react';
import { ROBOT_ISSUE_LABELS, robotSeal, robotSenderIssues } from '@/modules/events/domain/proofRobot';
import { formatBrlCents } from '@/modules/tournament/domain/payment.js';
import { V2Badge, V2Button } from '@/v2/ui/primitives';
import { t, fmtData } from '@/core/i18n';

const dia = (iso) => (iso ? fmtData(new Date(`${iso}T12:00:00`), { day: '2-digit', month: 'short', year: 'numeric' }) : '');
const motivo = (i, check, typedCents) => t(ROBOT_ISSUE_LABELS[i] || i, { lido: formatBrlCents(check.amount_cents || 0), digitado: formatBrlCents(typedCents || 0) });

export function ProofRobotNote({ state, typedCents, onReplace, onAccept, onUseAmount }) {
  if (!state) return null;
  if (state.checking) {
    return <p className="flex items-center gap-2 text-xs text-gray-600" role="status"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />{t('Conferindo o comprovante…')}</p>;
  }
  const check = state.check;
  if (!check) return null;
  const avisos = robotSenderIssues(check, typedCents);
  if (!avisos.length || state.accepted) {
    const lido = [check.amount_cents != null ? formatBrlCents(check.amount_cents) : null, dia(check.date) || null].filter(Boolean).join(' · ');
    return (
      <p className="flex items-center gap-2 text-xs text-gray-600" role="status">
        <Bot className="h-4 w-4 shrink-0" aria-hidden="true" />
        {avisos.length ? t('Você escolheu enviar assim mesmo. A organização confere.') : lido ? t('O robô leu: {lido}.', { lido }) : t('Comprovante recebido.')}
      </p>
    );
  }
  return (
    <div className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50 p-3" role="alert">
      <p className="flex items-center gap-2 text-sm font-semibold text-amber-900"><Bot className="h-4 w-4 shrink-0" aria-hidden="true" />{t('Confira antes de enviar')}</p>
      <ul className="list-disc space-y-1 pl-5 text-sm text-amber-900">
        {avisos.map((i) => <li key={i}>{motivo(i, check, typedCents)}</li>)}
      </ul>
      <div className="flex flex-wrap gap-2">
        <V2Button type="button" size="sm" variant="secondary" onClick={onReplace}>{t('Trocar o arquivo')}</V2Button>
        {avisos.includes('amount_differs') && (
          <V2Button type="button" size="sm" variant="secondary" onClick={() => onUseAmount(check.amount_cents)}>{t('Usar {valor}', { valor: formatBrlCents(check.amount_cents) })}</V2Button>
        )}
        <V2Button type="button" size="sm" variant="ghost" onClick={onAccept}>{t('Enviar assim mesmo')}</V2Button>
      </div>
      <p className="text-xs text-amber-900">{t('O robô só ajuda: quem confirma o pagamento é a organização.')}</p>
    </div>
  );
}

export function ProofRobotSummary({ check }) {
  const selo = robotSeal(check);
  if (!selo) return null;
  const lido = [
    check.amount_cents != null ? t('valor {valor}', { valor: formatBrlCents(check.amount_cents) }) : null,
    check.date ? t('data {data}', { data: dia(check.date) }) : null,
    check.key_match === true ? t('chave Pix confere') : null,
    check.name_match === true ? t('nome confere') : null,
    check.has_e2e ? t('código Pix lido') : null,
  ].filter(Boolean);
  return (
    <div className="space-y-1 rounded-2xl bg-paper px-3 py-2">
      <V2Badge tone={selo.tone}><Bot className="h-3.5 w-3.5" aria-hidden="true" />{t(selo.label)}</V2Badge>
      {lido.length > 0 && <p className="text-xs text-gray-600">{t('Leu: {itens}.', { itens: lido.join(', ') })}</p>}
      {(check.issues || []).filter((i) => i !== 'unreadable').map((i) => <p key={i} className="text-xs text-amber-800">{i === 'amount_differs' ? t('O valor lido ({lido}) é diferente do informado.', { lido: formatBrlCents(check.amount_cents || 0) }) : motivo(i, check, 0)}</p>)}
      <p className="text-2xs text-gray-500">{t('Leitura automática: não prova que o comprovante é verdadeiro. Confira no extrato.')}</p>
    </div>
  );
}
