/**
 * Painel admin → Eventos (docs/65 §2): os eventos de qualquer pessoa, com as
 * denúncias primeiro. Ocultar pede motivo (o dono recebe) e tira o evento da
 * lista e da página; mostrar de novo limpa as denúncias. Tudo pela função
 * `eventManage` (`pe_admin_list`, `pe_admin_hide`), com auditoria.
 */
import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Flag, PartyPopper } from 'lucide-react';
import { fmtData, t } from '@/core/i18n';
import { V2Badge, V2Button, V2EmptyState, V2ErrorState, V2Input, V2Skeleton, V2Surface } from '@/v2/ui/primitives';
import { useAdminPersonEvents, usePersonEventAction } from '@/modules/events/hooks/usePersonEvents';
import { PERSON_EVENT_REPORT_LABELS } from '@/modules/events/domain/personEvent';
import { PersonEventStatusBadge, organizerLine } from '@/v2/components/events/person/personEventUi';

export default function AdminPersonEvents() {
  const q = useAdminPersonEvents();
  const [soDenunciados, setSoDenunciados] = useState(true);
  const lista = useMemo(() => {
    const todos = [...(q.data?.events || [])].sort((a, b) => (b.reports_count || 0) - (a.reports_count || 0) || (b.created_ms || 0) - (a.created_ms || 0));
    return soDenunciados ? todos.filter((e) => e.reports_count > 0 || e.hidden) : todos;
  }, [q.data, soDenunciados]);

  if (q.isLoading) return <V2Skeleton className="h-40 rounded-3xl" />;
  if (q.isError) return <V2Surface><V2ErrorState title={t('Não foi possível carregar os eventos')} onRetry={() => q.refetch()} /></V2Surface>;
  return (
    <V2Surface className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-black text-ink">{t('Eventos de pessoas')}</h2>
          <p className="text-sm text-gray-500">{t('Os eventos que qualquer pessoa cria em "Eventos". Denunciados primeiro.')}</p>
        </div>
        <V2Button type="button" variant="secondary" size="sm" onClick={() => setSoDenunciados((x) => !x)}>
          {soDenunciados ? t('Ver todos') : t('Só denunciados e ocultos')}
        </V2Button>
      </div>
      {q.data?.truncated && <p className="text-xs text-amber-700">{t('Mostrando os 500 primeiros eventos.')}</p>}
      {lista.length === 0
        ? <V2EmptyState icon={PartyPopper} title={soDenunciados ? t('Nenhum evento denunciado') : t('Nenhum evento criado ainda')} />
        : <ul className="divide-y divide-gray-100">{lista.map((ev) => <Linha key={ev.id} ev={ev} />)}</ul>}
    </V2Surface>
  );
}

function Linha({ ev }) {
  const acao = usePersonEventAction();
  const [motivo, setMotivo] = useState('');
  const [aberto, setAberto] = useState(false);
  const mudar = (hidden) => acao.mutate({ action: 'pe_admin_hide', id: ev.id, hidden, reason: motivo }, {
    onSuccess: () => { toast.success(hidden ? t('Evento ocultado. O dono foi avisado.') : t('Evento visível de novo.')); setAberto(false); setMotivo(''); },
    onError: (e) => toast.error(e?.message || t('Não foi possível concluir.')),
  });
  return (
    <li className="space-y-2 py-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link to={`/eventos/${ev.id}`} className="font-semibold text-ink hover:underline">{ev.title}</Link>
        <PersonEventStatusBadge ev={ev} />
        {ev.reports_count > 0 && <V2Badge tone="red"><Flag className="h-3 w-3" aria-hidden="true" /> {t('{n} denúncias', { n: ev.reports_count })}</V2Badge>}
      </div>
      <p className="text-xs text-gray-500">
        {organizerLine(ev)}{ev.starts_ms ? ` · ${fmtData(ev.starts_ms, { dateStyle: 'short', timeStyle: 'short' })}` : ''}
        {ev.reasons?.length ? ` · ${ev.reasons.map((r) => t(PERSON_EVENT_REPORT_LABELS[r] || r)).join(', ')}` : ''}
      </p>
      {ev.notes?.length > 0 && <ul className="list-disc pl-5 text-xs text-gray-600">{ev.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
      {ev.hidden && <p className="text-xs text-red-700">{t('Oculto: {motivo}', { motivo: ev.hidden_reason || '—' })}</p>}
      {ev.hidden
        ? <V2Button type="button" size="sm" variant="secondary" disabled={acao.isPending} onClick={() => mudar(false)}>{t('Mostrar de novo')}</V2Button>
        : aberto ? (
          <div className="flex flex-wrap items-center gap-2">
            <V2Input aria-label={t('Motivo (o dono recebe)')} placeholder={t('Motivo (o dono recebe)')} value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} className="max-w-md" />
            <V2Button type="button" size="sm" disabled={motivo.trim().length < 5 || acao.isPending} onClick={() => mudar(true)}>{t('Ocultar')}</V2Button>
            <V2Button type="button" size="sm" variant="ghost" onClick={() => setAberto(false)}>{t('Voltar')}</V2Button>
          </div>
        ) : <V2Button type="button" size="sm" variant="ghost" onClick={() => setAberto(true)}>{t('Ocultar evento')}</V2Button>}
    </li>
  );
}
