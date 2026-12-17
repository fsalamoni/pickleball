/**
 * Uma TAREFA do quadro do evento (docs/65 §4.2): quem organiza cria e edita
 * tudo; o responsável marca os subitens e muda a coluna; os outros da equipe
 * só leem. O histórico mostra quem mudou o quê.
 */
import React, { Suspense, lazy, useId, useState } from 'react';
import { toast } from 'sonner';
import { Link } from 'react-router-dom';
import { Plus, Receipt, Trash2, X } from 'lucide-react';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { fmtData, fmtMoeda, t } from '@/core/i18n';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { TASK_PRIORITIES, TASK_PRIORITY_LABELS, TEAM_LIMITS, newBoardId, normalizeTask, taskPowers } from '@/modules/events/domain/eventTeam';
import { V2Button, V2Field, V2Input, V2Select, V2Textarea } from '@/v2/ui/primitives';
import { parseBrlCents } from '@/modules/federations/domain/charges';
import { useToolText } from '@/v2/components/events/toolKind';

/** Centavos → texto do campo ("1234,50"). */
const emReais = (c) => (Number.isInteger(c) ? (c / 100).toFixed(2).replace('.', ',') : '');

const erro = (e) => toast.error(e?.message || t('Não foi possível concluir. Tente de novo.'));
const O_QUE = { created: 'criou', edited: 'editou', moved: 'moveu para {coluna}', checked: 'marcou um item' };

const TaskToAccounts = lazy(() => import('./TaskToAccounts'));

export default function TaskDialog({ d, acao, alvo, tarefa, onClose, linkEquipe = null }) {
  const tt = useToolText();
  const id = useId();
  const poder = taskPowers(d);
  // Tarefa com valor vira previsão nas contas (docs/65 §8.7): quem lança nas contas do evento.
  const financeOn = useFeatureFlag(FEATURE_FLAG.EVENT_FINANCE);
  const podeLancar = Boolean(financeOn && alvo && tarefa && Number.isInteger(tarefa.amount_cents) && (d.org || (d.my_grants || []).includes('finance')));
  const [lancando, setLancando] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const editavel = tarefa ? poder.edita(tarefa) : poder.cria;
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
    amount: emReais(tarefa?.amount_cents),
    modality_id: tarefa?.modality_id || (poder.minhas ? poder.minhas[0] || '' : ''),
  }));
  // Quem coordena modalidades escolhe só entre as suas (docs/65 §8.4).
  const modalidades = (d.modalities || []).filter((m) => !poder.minhas || poder.minhas.includes(m.id));
  const [item, setItem] = useState('');
  const muda = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const nomes = Object.fromEntries(d.team.map((m) => [m.id, m.name]));
  const colunas = Object.fromEntries(d.board.columns.map((c) => [c.id, c.name]));

  const salvar = (e) => {
    e.preventDefault();
    const amount = f.amount.trim() ? parseBrlCents(f.amount) : null;
    if (Number.isNaN(amount)) { toast.error(t('Valor inválido.')); return; }
    const { amount: _a, ...resto } = f;
    const task = { ...resto, amount_cents: amount, due: f.due || null, labels: f.labels.split(',').map((l) => l.trim()).filter(Boolean) };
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
    onSuccess: () => { toast.success(t('Tarefa excluída.')); onClose(); },
    onError: erro,
  });
  const alternarResp = (m) => setF((x) => ({ ...x, assignees: x.assignees.includes(m) ? x.assignees.filter((a) => a !== m) : [...x.assignees, m] }));

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90dvh] max-w-xl overflow-y-auto">
        <DialogTitle>{tarefa ? (editavel ? t('Editar tarefa') : tarefa.title) : t('Nova tarefa')}</DialogTitle>
        <DialogDescription>{editavel ? tt('Responsáveis são da equipe do evento; quem tem conta é avisado.') : t('Você vê a tarefa; quem é responsável marca os itens e muda a coluna.')}</DialogDescription>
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
                    {TASK_PRIORITIES.map((p) => <option key={p} value={p}>{tt(TASK_PRIORITY_LABELS[p])}</option>)}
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
                {d.team.length === 0 ? (
                  <p className="text-sm text-gray-500">
                    {linkEquipe ? <><Link to={linkEquipe} onClick={onClose} className="font-semibold text-ink underline">{t('Monte a equipe')}</Link> {t('para distribuir as tarefas.')}</> : t('Monte a equipe na aba Equipe para dar responsáveis às tarefas.')}
                  </p>
                ) : (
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
              <div className={`grid gap-3 ${modalidades.length ? 'sm:grid-cols-2' : ''}`}>
                <V2Field label={t('Valor previsto (opcional)')} htmlFor={`${id}-v`} hint={tt('Só estimativa: o gasto de verdade entra nas contas do evento.')}>
                  <V2Input id={`${id}-v`} inputMode="decimal" value={f.amount} onChange={muda('amount')} placeholder={t('Ex.: 150,00')} />
                </V2Field>
                {modalidades.length > 0 && (
                  <V2Field label={t('Modalidade (opcional)')} htmlFor={`${id}-m`}>
                    <V2Select id={`${id}-m`} value={f.modality_id} onChange={muda('modality_id')}>
                      {!poder.minhas && <option value="">{tt('Do evento todo')}</option>}
                      {modalidades.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                    </V2Select>
                  </V2Field>
                )}
              </div>
              <V2Field label={t('Etiquetas (separadas por vírgula)')} htmlFor={`${id}-e`}>
                <V2Input id={`${id}-e`} value={f.labels} onChange={muda('labels')} placeholder={t('Ex.: compras, divulgação')} />
              </V2Field>
            </>
          ) : (
            <div className="space-y-2 text-sm text-gray-700">
              {f.desc && <p className="whitespace-pre-line">{f.desc}</p>}
              <p>{t('Coluna: {coluna}', { coluna: t(colunas[f.col] || '') })}{f.due ? ` · ${t('Prazo: {data}', { data: fmtData(`${f.due}T12:00:00`) })}` : ''}</p>
              <p>{f.assignees.length ? f.assignees.map((a) => nomes[a] || t('Pessoa que saiu')).join(', ') : t('Sem responsável')}</p>
              {(Number.isInteger(tarefa?.amount_cents) || f.modality_id) && (
                <p>
                  {Number.isInteger(tarefa?.amount_cents) ? t('Valor previsto: {valor}', { valor: fmtMoeda(tarefa.amount_cents / 100) }) : ''}
                  {Number.isInteger(tarefa?.amount_cents) && f.modality_id ? ' · ' : ''}
                  {f.modality_id ? (modalidades.find((m) => m.id === f.modality_id) || {}).name || '' : ''}
                </p>
              )}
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
            {editavel && tarefa ? (
              confirmando
                ? <V2Button type="button" variant="danger" disabled={acao.isPending} onClick={apagar}><Trash2 className="h-4 w-4" aria-hidden="true" /> {t('Confirmar exclusão')}</V2Button>
                : <V2Button type="button" variant="ghost" disabled={acao.isPending} onClick={() => setConfirmando(true)}><Trash2 className="h-4 w-4" aria-hidden="true" /> {t('Excluir')}</V2Button>
            ) : <span />}
            <div className="flex flex-wrap gap-2">
              {podeLancar && <V2Button type="button" variant="secondary" data-dica="evento-tarefa-lancar" onClick={() => setLancando(true)}><Receipt className="h-4 w-4" aria-hidden="true" /> {t('Lançar nas contas')}</V2Button>}
              <V2Button type="button" variant="ghost" onClick={onClose}>{t('Fechar')}</V2Button>
              {editavel && <V2Button type="submit" disabled={acao.isPending || f.title.trim().length < 2}>{tarefa ? t('Salvar') : t('Criar tarefa')}</V2Button>}
            </div>
          </div>
        </form>
        {lancando && <Suspense fallback={null}><TaskToAccounts alvo={alvo} tarefa={tarefa} onClose={() => setLancando(false)} /></Suspense>}
      </DialogContent>
    </Dialog>
  );
}
