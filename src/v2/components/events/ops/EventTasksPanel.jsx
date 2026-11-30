/**
 * TAREFAS da organização do evento de clube (flag `event_operations`, docs/59
 * §9): "quem leva o quê", com responsável e feito. Só quem organiza vê. Cada
 * mudança é uma transação no servidor: duas pessoas não se atropelam.
 */
import React, { useId, useState } from 'react';
import { toast } from 'sonner';
import { ListChecks, Plus, Trash2 } from 'lucide-react';
import { useEventOps, useEventOpsAction } from '@/modules/events/hooks/useEventManage';
import { EVENT_OPS_LIMITS } from '@/modules/events/domain/ops';
import { V2Button, V2EmptyState, V2ErrorState, V2Field, V2Input, V2Skeleton } from '@/v2/ui/primitives';
import { t } from '@/core/i18n';

export default function EventTasksPanel({ event }) {
  const id = useId();
  const ops = useEventOps(event.id);
  const acao = useEventOpsAction(event.id);
  const [text, setText] = useState('');
  const [who, setWho] = useState('');

  if (ops.isLoading) return <V2Skeleton className="h-40 rounded-3xl" />;
  if (ops.isError) {
    return <V2ErrorState inline title={t('Não foi possível carregar as tarefas')} onRetry={() => ops.refetch()} />;
  }
  const tarefas = ops.data?.tasks || [];
  const feitas = tarefas.filter((x) => x.done).length;

  const rodar = async (dados, depois) => {
    try {
      await acao.mutateAsync(dados);
      if (depois) depois();
    } catch (err) {
      toast.error(err.message || t('Não foi possível concluir. Tente de novo.'));
    }
  };
  const adicionar = (e) => {
    e.preventDefault();
    rodar({ action: 'task_add', text, who }, () => { setText(''); setWho(''); });
  };

  return (
    <div className="space-y-4" data-dica="evento-tarefas">
      <form className="grid gap-3 sm:grid-cols-[2fr_1fr_auto] sm:items-end" onSubmit={adicionar}>
        <V2Field label={t('Tarefa')} htmlFor={`${id}-t`}>
          <V2Input id={`${id}-t`} value={text} maxLength={EVENT_OPS_LIMITS.TASK_TEXT_MAX} onChange={(e) => setText(e.target.value)} placeholder={t('Ex.: levar as bolas')} required />
        </V2Field>
        <V2Field label={t('Quem faz')} htmlFor={`${id}-w`}>
          <V2Input id={`${id}-w`} value={who} maxLength={EVENT_OPS_LIMITS.WHO_MAX} onChange={(e) => setWho(e.target.value)} placeholder={t('Opcional')} />
        </V2Field>
        <V2Button type="submit" disabled={acao.isPending || !text.trim() || tarefas.length >= EVENT_OPS_LIMITS.TASKS_MAX}>
          <Plus className="h-4 w-4" aria-hidden="true" /> {t('Adicionar')}
        </V2Button>
      </form>

      {tarefas.length === 0 ? (
        <V2EmptyState icon={ListChecks} title={t('Nenhuma tarefa')} description={t('Anote o que precisa ser feito e quem cuida de cada coisa. Só a organização vê.')} />
      ) : (
        <>
          <p className="text-sm text-gray-600">{t('{n} de {total} feitas', { n: feitas, total: tarefas.length })}</p>
          <ul className="divide-y divide-gray-100">
            {tarefas.map((x) => (
              <li key={x.id} className="flex items-center justify-between gap-3 py-2">
                <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    className="h-5 w-5 shrink-0 accent-ink"
                    checked={x.done}
                    disabled={acao.isPending}
                    onChange={() => rodar({ action: 'task_toggle', task_id: x.id })}
                  />
                  <span className="min-w-0">
                    <span className={`block text-sm font-semibold ${x.done ? 'text-gray-500 line-through' : 'text-ink'}`}>{x.text}</span>
                    {x.who && <span className="block text-xs text-gray-500">{x.who}</span>}
                  </span>
                </label>
                <V2Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={t('Apagar a tarefa {tarefa}', { tarefa: x.text })}
                  disabled={acao.isPending}
                  onClick={() => rodar({ action: 'task_remove', task_id: x.id })}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </V2Button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
