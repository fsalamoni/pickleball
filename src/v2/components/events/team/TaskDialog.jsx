/**
 * Uma TAREFA do quadro do evento (docs/65 §4.2): quem organiza cria e edita
 * tudo; o responsável marca os subitens e muda a coluna; os outros da equipe
 * só leem. O histórico mostra quem mudou o quê.
 */
import React, { useId, useState } from 'react';
import { toast } from 'sonner';
import { Plus, Trash2, X } from 'lucide-react';
import { fmtData, t } from '@/core/i18n';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { TASK_PRIORITIES, TASK_PRIORITY_LABELS, TEAM_LIMITS, newBoardId, normalizeTask } from '@/modules/events/domain/eventTeam';
import { V2Button, V2Field, V2Input, V2Select, V2Textarea } from '@/v2/ui/primitives';

const erro = (e) => toast.error(e?.message || t('Não foi possível concluir. Tente de novo.'));
const O_QUE = { created: 'criou', edited: 'editou', moved: 'moveu para {coluna}', checked: 'marcou um item' };

export default function TaskDialog({ d, acao, tarefa, onClose }) {
  const id = useId();
  const editavel = d.org;
  const responsavel = Boolean(tarefa && d.me && tarefa.assignees.includes(d.me));
  const [f, setF] = useState(() => ({
    title: tarefa?.title || '',
    desc: tarefa?.desc || '',
    assignees: tarefa?.assignees || [],
    due: tarefa?.due || '',
    priority: tarefa?.priority || 'normal',
    labels: (tarefa?.labels || []).join(', '),
    checklist: tarefa?.checklist || [],
    col: tarefa?.col || d.board.columns[0].id,
  }));
  const [item, setItem] = useState('');
  const muda = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const nomes = Object.fromEntries(d.team.map((m) => [m.id, m.name]));
  const colunas = Object.fromEntries(d.board.columns.map((c) => [c.id, c.name]));

  const salvar = (e) => {
    e.preventDefault();
    const task = { ...f, due: f.due || null, labels: f.labels.split(',').map((l) => l.trim()).filter(Boolean) };
    const n = normalizeTask(task, { memberIds: d.team.map((m) => m.id), colIds: d.board.columns.map((c) => c.id) });
    if (n.error) { toast.error(t(n.error)); return; }
    acao.mutate({ action: 'team_task_save', task: n.value, ...(tarefa ? { task_id: tarefa.id } : {}) }, {
      onSuccess: () => { toast.success(tarefa ? t('Tarefa salva.') : t('Tarefa criada.')); onClose(); },
      onError: erro,
    });
  };
  const marcar = (i) => {
    if (editavel) { setF((x) => ({ ...x, checklist: x.checklist.map((c) => (c.id === i.id ? { ...c, done: !c.done } : c)) })); return; }
    acao.mutate({ action: 'team_task_check', task_id: tarefa.id, item_id: i.id, done: !i.done }, {
      onSuccess: () => setF((x) => ({ ...x, checklist: x.checklist.map((c) => (c.id === i.id ? { ...c, done: !c.done } : c)) })),
      onError: erro,
    });
  };
  const apagar = () => acao.mutate({ action: 'team_task_delete', task_id: tarefa.id }, {
    onSuccess: () => { toast.success(t('Tarefa apagada.')); onClose(); },
    onError: erro,
  });
  const alternarResp = (m) => setF((x) => ({ ...x, assignees: x.assignees.includes(m) ? x.assignees.filter((a) => a !== m) : [...x.assignees, m] }));

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90dvh] max-w-xl overflow-y-auto">
        <DialogTitle>{tarefa ? (editavel ? t('Editar tarefa') : tarefa.title) : t('Nova tarefa')}</DialogTitle>
        <DialogDescription>{editavel ? t('Responsáveis são da equipe do evento; quem tem conta é avisado.') : t('Você vê a tarefa; quem é responsável marca os itens e muda a coluna.')}</DialogDescription>
        <form className="space-y-4" onSubmit={salvar}>
          {editavel ? (
            <>
              <V2Field label={t('Tarefa')} htmlFor={`${id}-t`}>
                <V2Input id={`${id}-t`} value={f.title} maxLength={TEAM_LIMITS.title} onChange={muda('title')} required />
              </V2Field>
              <V2Field label={t('Descrição (opcional)')} htmlFor={`${id}-d`}>
                <V2Textarea id={`${id}-d`} rows={3} value={f.desc} maxLength={TEAM_LIMITS.desc} onChange={muda('desc')} />
              </V2Field>
              <div className="grid gap-3 sm:grid-cols-3">
                <V2Field label={t('Prazo')} htmlFor={`${id}-p`}>
                  <V2Input id={`${id}-p`} type="date" value={f.due} onChange={muda('due')} />
                </V2Field>
                <V2Field label={t('Prioridade')} htmlFor={`${id}-r`}>
                  <V2Select id={`${id}-r`} value={f.priority} onChange={muda('priority')}>
                    {TASK_PRIORITIES.map((p) => <option key={p} value={p}>{t(TASK_PRIORITY_LABELS[p])}</option>)}
                  </V2Select>
                </V2Field>
                <V2Field label={t('Coluna')} htmlFor={`${id}-c`}>
                  <V2Select id={`${id}-c`} value={f.col} onChange={muda('col')}>
                    {d.board.columns.map((c) => <option key={c.id} value={c.id}>{t(c.name)}</option>)}
                  </V2Select>
                </V2Field>
              </div>
              <fieldset>
                <legend className="mb-2 text-sm font-bold text-ink">{t('Responsáveis')}</legend>
                {d.team.length === 0 ? <p className="text-sm text-gray-500">{t('Monte a equipe na aba Equipe para dar responsáveis às tarefas.')}</p> : (
                  <div className="flex flex-wrap gap-2">
                    {d.team.map((m) => (
                      <label key={m.id} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-2xl border border-gray-100 px-3 text-sm">
                        <input type="checkbox" className="h-4 w-4 accent-ink" checked={f.assignees.includes(m.id)} onChange={() => alternarResp(m.id)} />
                        {m.name}
                      </label>
                    ))}
                  </div>
                )}
              </fieldset>
              <V2Field label={t('Etiquetas (separadas por vírgula)')} htmlFor={`${id}-e`}>
                <V2Input id={`${id}-e`} value={f.labels} onChange={muda('labels')} placeholder={t('Ex.: compras, divulgação')} />
              </V2Field>
            </>
          ) : (
            <div className="space-y-2 text-sm text-gray-700">
              {f.desc && <p className="whitespace-pre-line">{f.desc}</p>}
              <p>{t('Coluna: {coluna}', { coluna: t(colunas[f.col] || '') })}{f.due ? ` · ${t('Prazo: {data}', { data: fmtData(`${f.due}T12:00:00`) })}` : ''}</p>
              <p>{f.assignees.length ? f.assignees.map((a) => nomes[a] || t('Pessoa que saiu')).join(', ') : t('Sem responsável')}</p>
            </div>
          )}

          <fieldset>
            <legend className="mb-2 text-sm font-bold text-ink">{t('Itens')}</legend>
            <ul className="space-y-1">
              {f.checklist.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-2">
                  <label className="flex min-h-11 flex-1 cursor-pointer items-center gap-2 text-sm">
                    <input type="checkbox" className="h-4 w-4 accent-ink" checked={i.done} disabled={!editavel && !responsavel} onChange={() => marcar(i)} />
                    <span className={i.done ? 'text-gray-500 line-through' : ''}>{i.text}</span>
                  </label>
                  {editavel && <V2Button type="button" variant="ghost" size="sm" aria-label={t('Tirar o item {item}', { item: i.text })} onClick={() => setF((x) => ({ ...x, checklist: x.checklist.filter((c) => c.id !== i.id) }))}><X className="h-4 w-4" aria-hidden="true" /></V2Button>}
                </li>
              ))}
            </ul>
            {editavel && f.checklist.length < TEAM_LIMITS.checklist && (
              <div className="mt-2 flex gap-2">
                <V2Input aria-label={t('Novo item')} value={item} maxLength={TEAM_LIMITS.checkText} onChange={(e) => setItem(e.target.value)} placeholder={t('Novo item')} />
                <V2Button type="button" variant="secondary" disabled={!item.trim()} onClick={() => { setF((x) => ({ ...x, checklist: [...x.checklist, { id: newBoardId('i').slice(0, 12), text: item.trim(), done: false }] })); setItem(''); }}>
                  <Plus className="h-4 w-4" aria-hidden="true" /> {t('Item')}
                </V2Button>
              </div>
            )}
            {!editavel && f.checklist.length === 0 && <p className="text-sm text-gray-500">{t('Sem itens.')}</p>}
          </fieldset>

          {tarefa && tarefa.history.length > 0 && (
            <details className="text-xs text-gray-500">
              <summary className="cursor-pointer font-semibold">{t('Histórico')}</summary>
              <ul className="mt-2 space-y-1">
                {tarefa.history.map((h, k) => (
                  <li key={k}>
                    {fmtData(h.ms, { dateStyle: 'short', timeStyle: 'short' })} · {(h.by && nomes[h.by]) || t('Organização')} {t(O_QUE[h.what] || 'mudou', { coluna: t(colunas[h.col] || '') })}
                  </li>
                ))}
              </ul>
            </details>
          )}

          <div className="flex flex-wrap justify-between gap-2">
            {editavel && tarefa ? <V2Button type="button" variant="ghost" disabled={acao.isPending} onClick={apagar}><Trash2 className="h-4 w-4" aria-hidden="true" /> {t('Apagar')}</V2Button> : <span />}
            <div className="flex gap-2">
              <V2Button type="button" variant="ghost" onClick={onClose}>{t('Fechar')}</V2Button>
              {editavel && <V2Button type="submit" disabled={acao.isPending || f.title.trim().length < 2}>{tarefa ? t('Salvar') : t('Criar tarefa')}</V2Button>}
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
