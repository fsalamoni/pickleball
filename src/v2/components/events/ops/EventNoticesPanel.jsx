/**
 * AVISOS do evento (docs/59 §9; no evento de pessoa, docs/65 §4.3): os
 * lembretes automáticos (ligados por evento) e o aviso que a organização manda
 * para UM grupo — quem confirmou, quem não respondeu, quem não pagou. A tela
 * mostra quantas pessoas recebem ANTES de enviar e não envia para zero.
 * No TORNEIO (docs/65 §10) quem recebe são os inscritos, de todas as
 * modalidades ou de uma só (`modalities`, `{ id, name }`).
 */
import React, { useId, useState } from 'react';
import { toast } from 'sonner';
import { Send } from 'lucide-react';
import { useEventNoticePreview, useEventOps, useEventOpsAction } from '@/modules/events/hooks/useEventManage';
import { EVENT_NOTICE_SEGMENT_LABELS, EVENT_OPS_LIMITS, EVENT_REMINDER_LABELS, TOURNAMENT_NOTICE_SEGMENT_LABELS, noticeSegmentsFor, reminderKindsFor } from '@/modules/events/domain/ops';
import { V2Button, V2ErrorState, V2Field, V2Select, V2Skeleton, V2Surface, V2Textarea, V2Toggle } from '@/v2/ui/primitives';
import { t, fmtData, tn } from '@/core/i18n';

export default function EventNoticesPanel({ event, financeOn = false, kind = 'club_event', modalities = [] }) {
  const id = useId();
  const torneio = kind === 'tournament';
  const [segment, setSegment] = useState(torneio ? 'all' : 'going');
  const [modalityId, setModalityId] = useState('');
  const [message, setMessage] = useState('');
  const ops = useEventOps(event.id, { kind });
  const previa = useEventNoticePreview(event.id, { kind, modalityId: torneio ? modalityId : '' });
  const acao = useEventOpsAction(event.id, { kind });
  const pessoa = kind === 'person_event';
  const rotulos = torneio ? TOURNAMENT_NOTICE_SEGMENT_LABELS : EVENT_NOTICE_SEGMENT_LABELS;

  if (ops.isLoading) return <V2Skeleton className="h-48 rounded-3xl" />;
  if (ops.isError) {
    return <V2ErrorState inline title={t('Não foi possível carregar os avisos')} onRetry={() => ops.refetch()} />;
  }
  const d = ops.data || {};
  // O evento de pessoa não tem "talvez" nem lista de espera; o torneio tem inscritos.
  const grupos = noticeSegmentsFor(kind, financeOn);
  const conta = previa.data?.counts?.[segment];
  const esperar = d.next_notice_ms && d.next_notice_ms > Date.now();

  const desligados = d.reminders_off || [];
  const lembretes = async (on) => {
    try {
      await acao.mutateAsync({ action: 'reminders_set', on });
      toast.success(on ? t('Lembretes ligados') : t('Lembretes desligados'));
    } catch (err) {
      toast.error(err.message || t('Não foi possível concluir. Tente de novo.'));
    }
  };
  // Cada lembrete liga e desliga sozinho (docs/65 §8.1); o geral continua valendo.
  const umLembrete = async (k, on) => {
    const off = on ? desligados.filter((x) => x !== k) : [...desligados, k];
    try {
      await acao.mutateAsync({ action: 'reminders_set', on: true, off });
    } catch (err) {
      toast.error(err.message || t('Não foi possível concluir. Tente de novo.'));
    }
  };
  const enviar = async (e) => {
    e.preventDefault();
    try {
      const r = await acao.mutateAsync({ action: 'notify', segment, message, ...(torneio && modalityId ? { modality_id: modalityId } : {}) });
      toast.success(tn(r.count, 'Aviso enviado para {n} pessoa', 'Aviso enviado para {n} pessoas'));
      setMessage('');
    } catch (err) {
      toast.error(err.message || t('Não foi possível concluir. Tente de novo.'));
    }
  };

  return (
    <div className="space-y-4">
      <V2Surface data-dica="evento-lembretes">
        <V2Toggle
          id={`${id}-lembretes`}
          checked={d.reminders_on === true}
          disabled={acao.isPending}
          onChange={lembretes}
          label={t('Lembretes automáticos')}
          hint={torneio
            ? t('Na véspera do torneio, os inscritos recebem "é amanhã". Perto do prazo de pagamento, quem deve é lembrado.')
            : pessoa
            ? t('Na véspera do evento, quem vai recebe "é amanhã". Perto do prazo de pagamento, quem deve é lembrado.')
            : t('Na véspera de cada data, quem confirmou recebe "é amanhã". Perto do prazo, quem não respondeu é lembrado de responder e quem deve, de pagar.')}
        />
        {d.reminders_on === true && (
          <fieldset className="mt-4 space-y-3 border-t border-gray-100 pt-4">
            <legend className="sr-only">{t('Quais lembretes')}</legend>
            {reminderKindsFor(kind).map((k) => (
              <V2Toggle
                key={k}
                id={`${id}-lembrete-${k}`}
                checked={!desligados.includes(k)}
                disabled={acao.isPending}
                onChange={(on) => umLembrete(k, on)}
                label={t(EVENT_REMINDER_LABELS[k])}
              />
            ))}
          </fieldset>
        )}
      </V2Surface>

      <V2Surface>
        <form className="space-y-4" onSubmit={enviar} data-dica="evento-aviso">
          <h2 className="text-base font-black text-ink">{t('Mandar um aviso')}</h2>
          {torneio && modalities.length > 1 && (
            <V2Field label={t('Modalidade')} htmlFor={`${id}-mod`}>
              <V2Select id={`${id}-mod`} value={modalityId} onChange={(e) => setModalityId(e.target.value)}>
                <option value="">{t('Todas as modalidades')}</option>
                {modalities.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </V2Select>
            </V2Field>
          )}
          <V2Field label={t('Para quem')} htmlFor={`${id}-seg`}>
            <V2Select id={`${id}-seg`} value={segment} onChange={(e) => setSegment(e.target.value)}>
              {grupos.map((s) => (
                <option key={s} value={s}>
                  {t(rotulos[s])}
                  {previa.data ? ` (${previa.data.counts[s] || 0})` : ''}
                </option>
              ))}
            </V2Select>
          </V2Field>
          <V2Field
            label={t('Aviso')}
            htmlFor={`${id}-msg`}
            hint={torneio
              ? t('{n} de {max} caracteres. Chega no sino e leva à página do torneio.', { n: message.length, max: EVENT_OPS_LIMITS.NOTICE_MAX })
              : t('{n} de {max} caracteres. Chega no sino e leva à página do evento.', { n: message.length, max: EVENT_OPS_LIMITS.NOTICE_MAX })}
          >
            <V2Textarea id={`${id}-msg`} value={message} maxLength={EVENT_OPS_LIMITS.NOTICE_MAX} onChange={(e) => setMessage(e.target.value)} rows={3} required />
          </V2Field>
          {previa.isError && <p className="text-sm text-gray-600">{t('Não deu para contar quem recebe agora. O envio confere de novo.')}</p>}
          {esperar && <p className="text-sm text-gray-600">{t('Espere alguns minutos entre um aviso e outro.')}</p>}
          <V2Button type="submit" disabled={acao.isPending || esperar || conta === 0 || message.trim().length < 3}>
            <Send className="h-4 w-4" aria-hidden="true" />
            {conta != null ? tn(conta, 'Enviar para {n} pessoa', 'Enviar para {n} pessoas') : t('Enviar')}
          </V2Button>
        </form>
      </V2Surface>

      {Array.isArray(d.notices) && d.notices.length > 0 && (
        <V2Surface>
          <h2 className="text-base font-black text-ink">{t('Avisos enviados')}</h2>
          <ul className="mt-2 divide-y divide-gray-100">
            {d.notices.map((n) => (
              <li key={n.ms} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                <span className="font-semibold text-ink">{t(rotulos[n.segment] || 'Aviso')}</span>
                <span className="text-gray-500">
                  {tn(n.count, '{n} pessoa', '{n} pessoas')} · {fmtData(new Date(n.ms), { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                </span>
              </li>
            ))}
          </ul>
        </V2Surface>
      )}
    </div>
  );
}
