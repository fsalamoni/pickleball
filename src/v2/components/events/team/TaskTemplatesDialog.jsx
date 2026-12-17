/**
 * MODELOS DE TAREFAS (docs/65 §8.3): os prontos da plataforma e os que a
 * pessoa guardou. "Guardar este quadro" leva título, prioridade, etiquetas,
 * itens e valor; o prazo vira "N dias antes do 1º dia". Aplicar ACRESCENTA
 * as tarefas, nunca troca as que já estão no quadro.
 */
import React, { useId, useState } from 'react';
import { toast } from 'sonner';
import { Trash2 } from 'lucide-react';
import { t } from '@/core/i18n';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { TASK_TEMPLATES, TASK_TEMPLATE_LABELS, TEAM_LIMITS } from '@/modules/events/domain/eventTeam';
import { useMyTaskTemplates } from '@/modules/events/hooks/useEventTeam';
import { V2Button, V2ErrorState, V2Field, V2Input, V2Skeleton } from '@/v2/ui/primitives';
import { useToolText } from '@/v2/components/events/toolKind';

const erro = (e) => toast.error(e?.message || t('Não foi possível concluir. Tente de novo.'));

export default function TaskTemplatesDialog({ d, acao, onClose }) {
  const tt = useToolText();
  const id = useId();
  const meus = useMyTaskTemplates();
  const [nome, setNome] = useState('');
  const lista = meus.data?.templates || [];

  const aplicar = (template) => acao.mutate({ action: 'team_template_apply', template }, {
    onSuccess: (r) => { toast.success(t('{n} tarefa(s) acrescentada(s).', { n: r.count })); onClose(); },
    onError: erro,
  });
  const guardar = (e) => {
    e.preventDefault();
    acao.mutate({ action: 'team_template_save', name: nome }, {
      onSuccess: (r) => { toast.success(t('Modelo guardado com {n} tarefa(s).', { n: r.count })); setNome(''); },
      onError: erro,
    });
  };
  const apagar = (m) => acao.mutate({ action: 'team_template_delete', template_id: m.id }, {
    onSuccess: () => toast.success(t('Modelo apagado.')),
    onError: erro,
  });

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90dvh] max-w-xl overflow-y-auto">
        <DialogTitle>{t('Modelos de tarefas')}</DialogTitle>
        <DialogDescription>
          {d.event_day
            ? tt('Aplicar acrescenta as tarefas ao quadro, com o prazo contado a partir da data do evento.')
            : tt('O evento ainda não tem data: as tarefas do modelo entram sem prazo.')}
        </DialogDescription>

        <section className="space-y-2">
          <h3 className="text-sm font-bold text-ink">{t('Modelos prontos')}</h3>
          <div className="flex flex-wrap gap-2">
            {TASK_TEMPLATES.map((m) => (
              <V2Button key={m} type="button" variant="secondary" disabled={acao.isPending} onClick={() => aplicar(m)}>
                {t('Usar: {modelo}', { modelo: tt(TASK_TEMPLATE_LABELS[m]) })}
              </V2Button>
            ))}
          </div>
        </section>

        <section className="space-y-2">
          <h3 className="text-sm font-bold text-ink">{t('Meus modelos')}</h3>
          {meus.isLoading && <V2Skeleton className="h-16 rounded-2xl" />}
          {meus.isError && <V2ErrorState inline title={t('Não foi possível carregar os seus modelos')} onRetry={() => meus.refetch()} />}
          {meus.isSuccess && lista.length === 0 && (
            <p className="text-sm text-gray-500">{tt('Você ainda não guardou nenhum modelo. Monte o quadro de um evento e guarde-o aqui para usar nos próximos.')}</p>
          )}
          {lista.length > 0 && (
            <ul className="divide-y divide-gray-100 rounded-2xl border border-gray-100">
              {lista.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <span className="min-w-0 text-sm">
                    <span className="block font-semibold text-ink">{m.name}</span>
                    <span className="text-xs text-gray-500">{t('{n} tarefa(s)', { n: m.count })}</span>
                  </span>
                  <span className="flex gap-1">
                    <V2Button type="button" size="sm" variant="secondary" disabled={acao.isPending} onClick={() => aplicar(`u:${m.id}`)}>{t('Aplicar')}</V2Button>
                    <V2Button type="button" size="sm" variant="ghost" disabled={acao.isPending} aria-label={t('Apagar o modelo {nome}', { nome: m.name })} onClick={() => apagar(m)}>
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </V2Button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {d.tasks.length > 0 && meus.isSuccess && (
          <form className="space-y-2 border-t border-gray-100 pt-4" onSubmit={guardar}>
            <h3 className="text-sm font-bold text-ink">{t('Guardar este quadro como modelo')}</h3>
            {lista.length >= TEAM_LIMITS.myTemplates ? (
              <p className="text-sm text-gray-500">{t('Você já tem {n} modelos. Apague um para guardar outro.', { n: TEAM_LIMITS.myTemplates })}</p>
            ) : (
              <>
                <V2Field label={t('Nome do modelo')} htmlFor={`${id}-n`} hint={t('Vão as tarefas, prioridades, etiquetas, itens e valores. Responsáveis e modalidades não vão.')}>
                  <V2Input id={`${id}-n`} value={nome} maxLength={TEAM_LIMITS.templateName} onChange={(e) => setNome(e.target.value)} placeholder={t('Ex.: Torneio de verão')} />
                </V2Field>
                <V2Button type="submit" disabled={acao.isPending || nome.trim().length < 2}>{t('Guardar modelo')}</V2Button>
              </>
            )}
          </form>
        )}

        <div className="flex justify-end">
          <V2Button type="button" variant="ghost" onClick={onClose}>{t('Fechar')}</V2Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
