/**
 * Central da arena → Reservas → "Pedidos de eventos" (flag `event_venue`,
 * docs/65 §6): os pedidos de quadras que eventos da plataforma mandaram.
 * Confirmar grava os bloqueios no calendário (pelo servidor); se o horário já
 * estiver ocupado, a tela mostra o choque e só confirma com "Confirmar mesmo
 * assim". Recusar pede o motivo, que vai ao evento.
 */
import React, { useState } from 'react';
import { toast } from 'sonner';
import { Check, PartyPopper, X } from 'lucide-react';
import { fmtData, t } from '@/core/i18n';
import { useArenaEventDecide, useArenaEventRequests } from '@/modules/events/hooks/useEventVenue';
import { useArenaCourts } from '@/modules/arenas/hooks/useArenas';
import { REQUEST_STATUS_LABELS } from '@/modules/events/domain/venue';
import { formatBrlCents } from '@/modules/tournament/domain/payment.js';
import { V2Badge, V2Button, V2ErrorState, V2Field, V2Skeleton, V2Surface, V2Textarea } from '@/v2/ui/primitives';

const dia = (iso) => fmtData(`${iso}T12:00:00`, { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });
const TOM = { pending: 'amber', confirmed: 'green', declined: 'red', cancelled: 'neutral' };

function Pedido({ r, nomeDa, decidir, ocupado }) {
  const [choques, setChoques] = useState(null);
  const [recusando, setRecusando] = useState(false);
  const [motivo, setMotivo] = useState('');

  const confirmar = (force = false) => decidir({ request_id: r.id, decision: 'confirm', force }, (res) => {
    if (res?.ok === false && Array.isArray(res.conflicts)) { setChoques(res.conflicts); return; }
    toast.success(t('Quadras confirmadas. Os horários estão bloqueados no calendário.'));
  });
  const recusar = () => decidir({ request_id: r.id, decision: 'decline', reason: motivo }, () => toast.success(t('Pedido recusado. O evento foi avisado.')));

  return (
    <li className="rounded-3xl border border-gray-100 p-4 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-ink">{r.event_title || t('Evento')}</span>
        <V2Badge tone={TOM[r.status] || 'neutral'}>{t(REQUEST_STATUS_LABELS[r.status] || r.status)}</V2Badge>
        {r.price_cents > 0 && <span className="text-sm text-gray-500">{t('Valor combinado: {v}', { v: formatBrlCents(r.price_cents) })}</span>}
      </div>
      <ul className="text-sm text-gray-700 space-y-0.5">
        {r.slots.map((s, i) => (
          <li key={i}>{dia(s.date)} · {s.start_time}–{s.end_time} · {(s.court_ids || []).map(nomeDa).join(', ')}</li>
        ))}
      </ul>
      {r.note && <p className="text-sm text-gray-500">{r.note}</p>}
      {r.decline_reason && <p className="text-sm text-gray-500">{t('Motivo da recusa: {m}', { m: r.decline_reason })}</p>}
      {r.cancel_reason && <p className="text-sm text-gray-500">{t('O evento cancelou: {m}', { m: r.cancel_reason })}</p>}

      {r.status === 'pending' && (
        <div className="space-y-2 pt-1">
          {choques && (
            <div role="alert" className="rounded-2xl bg-amber-50 p-3 text-sm text-amber-900">
              <p className="font-semibold">{t('Estes horários já estão ocupados:')}</p>
              <ul className="list-disc pl-5">
                {choques.map((c, i) => <li key={i}>{dia(c.date)} · {c.start_time}–{c.end_time}{c.court_id ? ` · ${nomeDa(c.court_id)}` : ` · ${t('arena inteira')}`}</li>)}
              </ul>
              <p className="mt-1">{t('Confirmar mesmo assim bloqueia os dois. Resolva a outra reserva antes, se puder.')}</p>
            </div>
          )}
          {recusando ? (
            <div className="space-y-2">
              <V2Field label={t('Motivo da recusa (vai ao evento)')}>
                <V2Textarea rows={2} maxLength={300} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
              </V2Field>
              <div className="flex flex-wrap gap-2">
                <V2Button type="button" variant="danger" size="sm" disabled={ocupado || motivo.trim().length < 3} onClick={recusar}>{t('Recusar pedido')}</V2Button>
                <V2Button type="button" variant="ghost" size="sm" onClick={() => setRecusando(false)}>{t('Voltar')}</V2Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <V2Button type="button" size="sm" disabled={ocupado} onClick={() => confirmar(Boolean(choques))}>
                <Check className="h-4 w-4" aria-hidden />{choques ? t('Confirmar mesmo assim') : t('Confirmar quadras')}
              </V2Button>
              <V2Button type="button" variant="secondary" size="sm" disabled={ocupado} onClick={() => setRecusando(true)}>
                <X className="h-4 w-4" aria-hidden />{t('Recusar')}
              </V2Button>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

export default function ArenaEventRequestsPanel({ arena }) {
  const q = useArenaEventRequests(arena?.id);
  const quadras = useArenaCourts(arena?.id);
  const decide = useArenaEventDecide(arena?.id);
  const nomes = new Map((quadras.data || []).map((c) => [c.id, c.name]));
  const nomeDa = (id) => nomes.get(id) || t('quadra');
  const decidir = (data, ok) => decide.mutate(data, {
    onSuccess: ok,
    onError: (e) => toast.error(e?.message || t('Não foi possível concluir. Tente de novo.')),
  });

  if (q.isLoading) return <V2Skeleton className="h-40 rounded-4xl" />;
  if (q.isError) {
    return <V2Surface><V2ErrorState title={t('Não foi possível abrir os pedidos de eventos')} description={t('A conexão falhou. Nada foi perdido.')} onRetry={() => q.refetch()} /></V2Surface>;
  }
  const lista = q.data?.requests || [];
  return (
    <V2Surface className="space-y-4">
      <div className="flex items-center gap-2">
        <PartyPopper className="h-5 w-5 text-gray-500" aria-hidden />
        <h2 className="text-lg font-semibold text-ink">{t('Pedidos de eventos')}</h2>
      </div>
      <p className="text-sm text-gray-500">
        {t('Eventos da plataforma pedem quadras aqui. Confirmado, os horários ficam bloqueados no seu calendário e o evento é avisado.')}
      </p>
      {lista.length === 0 ? (
        <p className="text-sm text-gray-500">{t('Nenhum evento pediu quadras ainda.')}</p>
      ) : (
        <ul className="space-y-3">
          {lista.map((r) => <Pedido key={r.id} r={r} nomeDa={nomeDa} decidir={decidir} ocupado={decide.isPending} />)}
        </ul>
      )}
    </V2Surface>
  );
}
