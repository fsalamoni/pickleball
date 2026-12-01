import React, { useState } from 'react';
import { AlertTriangle, Check, PauseCircle, PlayCircle, Siren } from 'lucide-react';
import { toast } from 'sonner';
import { V2Badge, V2Button, V2ErrorState, V2Input, V2Skeleton, V2Surface } from '@/v2/ui/primitives';
import { useOpsIncidents, useOpsMutations } from '@/modules/admin/hooks/useOpsIncidents';
import { GRAVIDADE_META, INTERRUPTOR_META, contarUrgentes, ordenarOcorrencias } from '@/modules/admin/domain/opsIncidents';
import { formatarMomento } from '@/modules/rating/domain/rankingWorkerStatus';
import { t, tn } from '@/core/i18n';
import { cn } from '@/core/lib/utils';

/**
 * Painel admin → Sistema → Ocorrências (docs/60 §4 e §7.1).
 *
 * As falhas do servidor chegam agrupadas e classificadas (P1 avisa na hora,
 * P2 quando repete, P3 acumula, P4 só registra). Daqui se marca uma como
 * resolvida (volta a abrir se acontecer de novo) e se pausa um serviço que
 * custa dinheiro a cada uso — com motivo, que vai para a Auditoria.
 */
function Interruptor({ chave, pausado, pausar }) {
  const [aberto, setAberto] = useState(false);
  const [motivo, setMotivo] = useState('');
  const meta = INTERRUPTOR_META[chave];
  const enviar = async () => {
    try {
      await pausar.mutateAsync({ key: chave, on: !pausado, reason: motivo });
      toast.success(pausado ? t('Serviço retomado.') : t('Serviço pausado.'));
      setAberto(false);
      setMotivo('');
    } catch (err) {
      toast.error(err.message);
    }
  };
  return (
    <div className={cn('rounded-[1.25rem] border p-4', pausado ? 'border-amber-200 bg-amber-50/60' : 'border-gray-100 bg-paper-pure')}>
      <div className="flex items-start gap-3">
        <div className="flex-1">
          <div className="font-semibold text-ink">{t(meta.rotulo)}</div>
          <p className="text-xs leading-5 text-gray-500">{t(meta.efeito)}</p>
        </div>
        {pausado
          ? <V2Badge tone="amber">{t('Pausado')}</V2Badge>
          : <V2Badge tone="green">{t('Ligado')}</V2Badge>}
      </div>
      {aberto ? (
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <V2Input
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            maxLength={300}
            placeholder={t('Motivo (vai para a Auditoria)')}
            aria-label={t('Motivo')}
          />
          <V2Button type="button" size="sm" onClick={enviar} disabled={motivo.trim().length < 5 || pausar.isPending}>
            {pausado ? t('Retomar') : t('Pausar')}
          </V2Button>
          <V2Button type="button" size="sm" variant="ghost" onClick={() => setAberto(false)}>{t('Cancelar')}</V2Button>
        </div>
      ) : (
        <V2Button type="button" size="sm" variant="ghost" className="mt-3" onClick={() => setAberto(true)}>
          {pausado ? <PlayCircle aria-hidden="true" className="mr-1.5 h-4 w-4" /> : <PauseCircle aria-hidden="true" className="mr-1.5 h-4 w-4" />}
          {pausado ? t('Retomar…') : t('Pausar…')}
        </V2Button>
      )}
    </div>
  );
}

function Ocorrencia({ o, resolver }) {
  const [nota, setNota] = useState('');
  const [aberto, setAberto] = useState(false);
  const meta = GRAVIDADE_META[o.gravidade] || GRAVIDADE_META.P3;
  const fechar = async () => {
    try {
      await resolver.mutateAsync({ id: o.id, note: nota });
      toast.success(t('Ocorrência resolvida. Se voltar a acontecer, ela reabre sozinha.'));
    } catch (err) {
      toast.error(err.message);
    }
  };
  return (
    <li className="rounded-[1.25rem] border border-gray-100 bg-paper-pure p-4">
      <div className="flex flex-wrap items-center gap-2">
        <V2Badge tone={meta.tom}>{t(meta.rotulo)}</V2Badge>
        <span className="text-sm font-semibold text-ink">{o.origem}</span>
        {o.reopened && <V2Badge tone="purple">{t('Voltou a acontecer')}</V2Badge>}
      </div>
      <p className="mt-2 break-words font-mono text-xs leading-5 text-gray-600">{o.mensagem}</p>
      <p className="mt-1 text-xs text-gray-500">
        {tn(o.count || 0, '{n} vez', '{n} vezes', { n: o.count || 0 })}
        {' · '}{t('primeira: {a}', { a: formatarMomento(o.first_ms) })}
        {' · '}{t('última: {b}', { b: formatarMomento(o.last_ms) })}
      </p>
      {resolver && (aberto ? (
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <V2Input value={nota} onChange={(e) => setNota(e.target.value)} maxLength={300} placeholder={t('O que foi feito (opcional)')} aria-label={t('Nota')} />
          <V2Button type="button" size="sm" onClick={fechar} disabled={resolver.isPending}>{t('Resolver')}</V2Button>
          <V2Button type="button" size="sm" variant="ghost" onClick={() => setAberto(false)}>{t('Cancelar')}</V2Button>
        </div>
      ) : (
        <V2Button type="button" size="sm" variant="ghost" className="mt-3" onClick={() => setAberto(true)}>
          <Check aria-hidden="true" className="mr-1.5 h-4 w-4" />{t('Marcar como resolvida…')}
        </V2Button>
      ))}
      {!resolver && o.resolved_note && <p className="mt-1 text-xs text-gray-500">{t('Nota: {n}', { n: o.resolved_note })}</p>}
    </li>
  );
}

export default function OpsIncidentsPanel() {
  const { data, isLoading, isError, refetch } = useOpsIncidents();
  const { resolver, pausar } = useOpsMutations();
  if (isLoading) return <V2Skeleton className="h-64 w-full" />;
  if (isError) return <V2ErrorState title={t('Não deu para ler as ocorrências')} onRetry={refetch} />;
  const abertas = ordenarOcorrencias(data.open);
  const resolvidas = ordenarOcorrencias(data.resolved);
  const urgentes = contarUrgentes(abertas);
  return (
    <div className="space-y-4">
      <V2Surface>
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-ink text-acid"><Siren aria-hidden="true" className="h-4.5 w-4.5" /></div>
          <div className="flex-1">
            <h2 className="font-display text-xl font-bold text-ink">{t('Ocorrências do servidor')}</h2>
            <p className="mt-1 text-sm leading-6 text-gray-500">
              {t('As falhas chegam agrupadas pela causa. P1 avisa você na hora; P2 avisa quando se repete 3 vezes em 1 hora; P3 acumula e vira P2 com 10 na hora; P4 só fica registrada.')}
            </p>
          </div>
        </div>
        {abertas.length === 0 ? (
          <p className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700">
            <Check aria-hidden="true" className="h-4 w-4" />{t('Nenhuma ocorrência aberta.')}
          </p>
        ) : (
          <>
            {urgentes > 0 && (
              <p className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-amber-700">
                <AlertTriangle aria-hidden="true" className="h-4 w-4" />
                {tn(urgentes, '{n} pede atenção', '{n} pedem atenção', { n: urgentes })}
              </p>
            )}
            <ul className="mt-3 space-y-2">{abertas.map((o) => <Ocorrencia key={o.id} o={o} resolver={resolver} />)}</ul>
          </>
        )}
        {resolvidas.length > 0 && (
          <details className="mt-5">
            <summary className="cursor-pointer text-sm font-semibold text-ink">
              {tn(resolvidas.length, '{n} resolvida nos últimos 7 dias', '{n} resolvidas nos últimos 7 dias', { n: resolvidas.length })}
            </summary>
            <ul className="mt-3 space-y-2">{resolvidas.map((o) => <Ocorrencia key={o.id} o={o} />)}</ul>
          </details>
        )}
      </V2Surface>

      <V2Surface>
        <h2 className="font-display text-lg font-bold text-ink">{t('Interruptores de emergência')}</h2>
        <p className="mt-1 text-sm leading-6 text-gray-500">
          {t('Para quando um serviço que custa a cada uso disparar (conta alta, abuso, provedor com defeito). Pausar não apaga nada e vale em até 1 minuto.')}
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {Object.keys(INTERRUPTOR_META).map((k) => (
            <Interruptor key={k} chave={k} pausado={Boolean(data.paused && data.paused[k])} pausar={pausar} />
          ))}
        </div>
      </V2Surface>
    </div>
  );
}
