/**
 * TAREFAS do evento em QUADRO (kanban) ou LISTA (docs/65 §4.2): colunas que
 * quem organiza renomeia, cria (até 8), reordena e diz qual é "feito";
 * responsáveis da equipe, prazo, prioridade, etiquetas, subitens e histórico.
 * Mover: arrastar o cartão (mouse) ou a alça (dedo), ou "Mover para…" em
 * qualquer aparelho (teclado e leitor de tela) — `useCardDrag`. No cartão,
 * quem pode editar tem Editar, Excluir (com confirmação) e "Responsável" para
 * distribuir a tarefa à equipe sem abrir nada. Cada pessoa escolhe ver em quadro ou lista (no navegador,
 * por conta). Quem é da equipe vê tudo e move as suas; quem organiza faz tudo.
 */
import React, { lazy, Suspense, useId, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, CalendarClock, ClipboardList, GripVertical, LayoutGrid, LayoutTemplate, List, Pencil, Plus, Settings2, Trash2 } from 'lucide-react';
import { fmtData, fmtMoeda, t } from '@/core/i18n';
import { Link } from 'react-router-dom';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { readViewPreference, writeViewPreference } from '@/core/lib/viewPreference';
import { useEventTeam, useEventTeamAction } from '@/modules/events/hooks/useEventTeam';
import {
  TASK_PRIORITY_LABELS, TASK_TEMPLATES, TASK_TEMPLATE_LABELS, filterTasks, isTaskOverdue, normalizeTask, sortTasks, taskCostSummary, taskPowers,
} from '@/modules/events/domain/eventTeam';
import { V2Badge, V2Button, V2EmptyState, V2ErrorState, V2FilterChip, V2Select, V2Skeleton, V2Surface } from '@/v2/ui/primitives';
import { useToolText } from '@/v2/components/events/toolKind';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useCardDrag } from './useCardDrag';

const TaskDialog = lazy(() => import('./TaskDialog'));
const BoardSettingsDialog = lazy(() => import('./BoardSettingsDialog'));
const TaskTemplatesDialog = lazy(() => import('./TaskTemplatesDialog'));

const erro = (e) => toast.error(e?.message || t('Não foi possível concluir. Tente de novo.'));
const hojeISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const FILTROS = [['all', 'Todas'], ['mine', 'Minhas'], ['late', 'Atrasadas'], ['unassigned', 'Sem responsável']];

export default function EventTasksBoard({ alvo, legacy = null }) {
  const tt = useToolText();
  const id = useId();
  const { user } = useAuth();
  const q = useEventTeam(alvo);
  const acao = useEventTeamAction(alvo);
  const prefId = `eventos:tarefas:visao`;
  const [visao, setVisao] = useState(() => readViewPreference(user?.uid, prefId));
  const [filtro, setFiltro] = useState('all');
  const [pessoa, setPessoa] = useState('');
  const [etiqueta, setEtiqueta] = useState('');
  const [modalidade, setModalidade] = useState('');
  const [aberta, setAberta] = useState(null); // null | 'nova' | tarefa
  const [config, setConfig] = useState(false);
  const [modelos, setModelos] = useState(false);
  const [excluir, setExcluir] = useState(null);
  const hoje = hojeISO();
  const mover = (x, col) => {
    if (!col || col === x.col) return;
    acao.mutate({ action: 'team_task_move', task_id: x.id, col }, { onError: erro });
  };
  const drag = useCardDrag({ onDrop: mover });

  const d = q.data;
  const etiquetas = useMemo(() => [...new Set((d?.tasks || []).flatMap((x) => x.labels))].sort(), [d]);
  if (q.isLoading) return <V2Skeleton className="h-64 rounded-4xl" />;
  if (q.isError) return <V2ErrorState title={t('Não foi possível carregar as tarefas')} onRetry={() => q.refetch()} />;
  if (d.invite) return null; // quem foi convidado responde na aba Equipe

  const modo = visao === 'board' || visao === 'list' ? visao : d.board.mode;
  const trocarVisao = (v) => { setVisao(v); writeViewPreference(user?.uid, prefId, v); };
  const nomes = Object.fromEntries(d.team.map((m) => [m.id, m.name]));
  const poder = taskPowers(d);
  const podeMover = poder.move;
  // Distribuir: troca o responsável direto no cartão (a mesma gravação do diálogo).
  const distribuir = (x, membro) => {
    const n = normalizeTask({ ...x, assignees: membro ? [membro] : [] }, { memberIds: d.team.map((m) => m.id), colIds: d.board.columns.map((c) => c.id) });
    if (n.error) { toast.error(t(n.error)); return; }
    acao.mutate({ action: 'team_task_save', task_id: x.id, task: n.value }, {
      onSuccess: () => toast.success(membro ? t('Tarefa entregue a {nome}.', { nome: nomes[membro] || '' }) : t('Tarefa ficou sem responsável.')),
      onError: erro,
    });
  };
  const apagar = () => acao.mutate({ action: 'team_task_delete', task_id: excluir.id }, {
    onSuccess: () => { toast.success(t('Tarefa excluída.')); setExcluir(null); },
    onError: erro,
  });
  const linkEquipe = { search: alvo?.kind === 'tournament' ? '?secao=equipe' : '?aba=equipe' };
  const visiveis = sortTasks(filterTasks(d.tasks, { filter: filtro, me: d.me, person: pessoa, label: etiqueta, modality: modalidade, today: hoje, doneCol: d.board.done_col }));
  const modalidades = d.modalities || [];
  const nomeDaModalidade = Object.fromEntries(modalidades.map((m) => [m.id, m.name]));
  const custo = taskCostSummary(visiveis, d.board.done_col);
  const atrasadas = d.tasks.filter((x) => isTaskOverdue(x, hoje, d.board.done_col)).length;
  const aplicarModelo = (template) => acao.mutate({ action: 'team_template_apply', template }, {
    onSuccess: (r) => toast.success(t('{n} tarefas acrescentadas.', { n: r.count })),
    onError: erro,
  });

  const cartao = (x) => {
    const late = isTaskOverdue(x, hoje, d.board.done_col);
    const feitos = x.checklist.filter((i) => i.done).length;
    return (
      <li
        key={x.id}
        onPointerDown={podeMover(x) && modo === 'board' ? drag.iniciar(x) : undefined}
        onClickCapture={drag.cliqueCapturado}
        className={`select-none rounded-2xl border border-gray-100 bg-white p-3 shadow-sm ${drag.arrastando?.id === x.id ? 'opacity-40' : ''}`}
      >
        {podeMover(x) && modo === 'board' && (
          <span
            role="presentation"
            title={t('Arraste para outra coluna')}
            onPointerDown={drag.iniciar(x, { alca: true })}
            className="float-right -mr-1 -mt-1 flex h-9 w-9 cursor-grab touch-none items-center justify-center rounded-xl text-gray-500 hover:bg-paper"
          >
            <GripVertical className="h-4 w-4" aria-hidden="true" />
          </span>
        )}
        <button type="button" className="block w-full text-left" onClick={() => setAberta(x)}>
          <span className={`block text-sm font-semibold ${x.col === d.board.done_col ? 'text-gray-500 line-through' : 'text-ink'}`}>{x.title}</span>
          <span className="mt-2 flex flex-wrap items-center gap-1">
            {x.due && (
              <V2Badge tone={late ? 'red' : 'neutral'}>
                {late ? <AlertTriangle className="mr-1 h-3 w-3" aria-hidden="true" /> : <CalendarClock className="mr-1 h-3 w-3" aria-hidden="true" />}
                {fmtData(`${x.due}T12:00:00`, { day: '2-digit', month: '2-digit' })}
                {late && <span className="sr-only"> {t('(atrasada)')}</span>}
              </V2Badge>
            )}
            {x.priority === 'high' && <V2Badge tone="amber">{t(TASK_PRIORITY_LABELS.high)}</V2Badge>}
            {x.labels.map((l) => <V2Badge key={l} tone="purple">{l}</V2Badge>)}
            {Number.isInteger(x.amount_cents) && <V2Badge>{fmtMoeda(x.amount_cents / 100)}</V2Badge>}
            {x.modality_id && nomeDaModalidade[x.modality_id] && <V2Badge tone="blue">{nomeDaModalidade[x.modality_id]}</V2Badge>}
            {x.checklist.length > 0 && <V2Badge>{t('{n}/{total} itens', { n: feitos, total: x.checklist.length })}</V2Badge>}
          </span>
          <span className="mt-2 block text-xs text-gray-500">
            {x.assignees.length ? x.assignees.map((a) => nomes[a] || t('Pessoa que saiu')).join(', ') : t('Sem responsável')}
          </span>
        </button>
        {(podeMover(x) || poder.edita(x)) && (
          <div className="mt-2 space-y-2">
            {poder.edita(x) && d.team.length > 0 && (
              <label className="flex items-center gap-2 text-xs text-gray-500">
                <span className="w-20 shrink-0">{t('Responsável')}</span>
                <V2Select
                  className="h-9 py-1 text-xs"
                  value={x.assignees.length > 1 ? '__varios' : (x.assignees[0] || '')}
                  disabled={acao.isPending}
                  onChange={(e) => distribuir(x, e.target.value)}
                >
                  <option value="">{t('Sem responsável')}</option>
                  {x.assignees.length > 1 && <option value="__varios" disabled>{t('{n} pessoas', { n: x.assignees.length })}</option>}
                  {d.team.filter((m) => m.status === 'active' || x.assignees.includes(m.id)).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </V2Select>
              </label>
            )}
            {poder.edita(x) && d.team.length === 0 && (
              <p className="text-xs text-gray-500">
                <Link to={linkEquipe} className="font-semibold text-ink underline">{t('Monte a equipe')}</Link> {t('para distribuir as tarefas.')}
              </p>
            )}
            {podeMover(x) && (
              <label className="flex items-center gap-2 text-xs text-gray-500">
                <span className="w-20 shrink-0">{t('Mover para')}</span>
                <V2Select className="h-9 py-1 text-xs" value={x.col} disabled={acao.isPending} onChange={(e) => mover(x, e.target.value)}>
                  {d.board.columns.map((c) => <option key={c.id} value={c.id}>{t(c.name)}</option>)}
                </V2Select>
              </label>
            )}
            {poder.edita(x) && (
              <div className="flex justify-end gap-1">
                <V2Button type="button" variant="ghost" size="sm" aria-label={t('Editar a tarefa {tarefa}', { tarefa: x.title })} onClick={() => setAberta(x)}><Pencil className="h-4 w-4" aria-hidden="true" /> {t('Editar')}</V2Button>
                <V2Button type="button" variant="ghost" size="sm" aria-label={t('Excluir a tarefa {tarefa}', { tarefa: x.title })} disabled={acao.isPending} onClick={() => setExcluir(x)}><Trash2 className="h-4 w-4" aria-hidden="true" /> {t('Excluir')}</V2Button>
              </div>
            )}
          </div>
        )}
      </li>
    );
  };

  return (
    <div className="space-y-4" data-dica="evento-quadro-tarefas">
      <V2Surface className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t('Filtrar tarefas')}>
            {FILTROS.map(([v, rotulo]) => (
              <V2FilterChip key={v} active={filtro === v} onClick={() => setFiltro(v)}>
                {t(rotulo)}{v === 'late' && atrasadas > 0 ? ` (${atrasadas})` : ''}
              </V2FilterChip>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-2xl border border-gray-100 p-0.5" role="group" aria-label={t('Ver como')}>
              <V2Button type="button" size="sm" variant={modo === 'board' ? 'secondary' : 'ghost'} aria-pressed={modo === 'board'} onClick={() => trocarVisao('board')}><LayoutGrid className="h-4 w-4" aria-hidden="true" /> {t('Quadro')}</V2Button>
              <V2Button type="button" size="sm" variant={modo === 'list' ? 'secondary' : 'ghost'} aria-pressed={modo === 'list'} onClick={() => trocarVisao('list')}><List className="h-4 w-4" aria-hidden="true" /> {t('Lista')}</V2Button>
            </div>
            {d.org && <V2Button type="button" variant="ghost" size="sm" onClick={() => setModelos(true)}><LayoutTemplate className="h-4 w-4" aria-hidden="true" /> {t('Modelos')}</V2Button>}
            {d.org && <V2Button type="button" variant="ghost" size="sm" onClick={() => setConfig(true)}><Settings2 className="h-4 w-4" aria-hidden="true" /> {t('Configurar')}</V2Button>}
            {poder.cria && <V2Button type="button" onClick={() => setAberta('nova')}><Plus className="h-4 w-4" aria-hidden="true" /> {t('Nova tarefa')}</V2Button>}
          </div>
        </div>
        {(d.team.length > 0 || etiquetas.length > 0 || modalidades.length > 0) && (
          <div className="flex flex-wrap gap-3">
            {modalidades.length > 0 && (
              <label className="flex items-center gap-2 text-sm text-gray-600" htmlFor={`${id}-m`}>
                {t('Modalidade')}
                <V2Select id={`${id}-m`} value={modalidade} onChange={(e) => setModalidade(e.target.value)}>
                  <option value="">{t('Todas')}</option>
                  {modalidades.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </V2Select>
              </label>
            )}
            {d.team.length > 0 && (
              <label className="flex items-center gap-2 text-sm text-gray-600" htmlFor={`${id}-p`}>
                {t('Pessoa')}
                <V2Select id={`${id}-p`} value={pessoa} onChange={(e) => setPessoa(e.target.value)}>
                  <option value="">{t('Todas')}</option>
                  {d.team.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </V2Select>
              </label>
            )}
            {etiquetas.length > 0 && (
              <label className="flex items-center gap-2 text-sm text-gray-600" htmlFor={`${id}-e`}>
                {t('Etiqueta')}
                <V2Select id={`${id}-e`} value={etiqueta} onChange={(e) => setEtiqueta(e.target.value)}>
                  <option value="">{t('Todas')}</option>
                  {etiquetas.map((l) => <option key={l} value={l}>{l}</option>)}
                </V2Select>
              </label>
            )}
          </div>
        )}
        {custo.count > 0 && (
          <p className="text-sm text-gray-600" data-testid="custo-tarefas">
            {t('Valor previsto nas tarefas mostradas: {total} · ainda a fazer: {aberto}', { total: fmtMoeda(custo.total / 100), aberto: fmtMoeda(custo.open / 100) })}
          </p>
        )}
      </V2Surface>

      {d.tasks.length === 0 ? (
        <V2Surface className="space-y-4">
          <V2EmptyState icon={ClipboardList} title={t('Nenhuma tarefa ainda')} description={d.org ? tt('Comece do zero ou com um modelo pronto: os prazos são contados a partir da data do evento.') : t('Quem organiza ainda não criou tarefas.')} />
          {d.org && (
            <div className="flex flex-wrap justify-center gap-2">
              {TASK_TEMPLATES.map((m) => <V2Button key={m} type="button" variant="secondary" disabled={acao.isPending} onClick={() => aplicarModelo(m)}>{t('Usar: {modelo}', { modelo: tt(TASK_TEMPLATE_LABELS[m]) })}</V2Button>)}
              <V2Button type="button" variant="ghost" onClick={() => setModelos(true)}><LayoutTemplate className="h-4 w-4" aria-hidden="true" /> {t('Meus modelos')}</V2Button>
            </div>
          )}
          {d.org && !d.event_day && <p className="text-center text-xs text-gray-500">{tt('O evento ainda não tem data: as tarefas do modelo entram sem prazo.')}</p>}
        </V2Surface>
      ) : modo === 'board' ? (
        <div ref={drag.quadro} className="grid auto-cols-[minmax(16rem,1fr)] grid-flow-col gap-3 overflow-x-auto pb-2">
          {d.board.columns.map((c) => {
            const daColuna = visiveis.filter((x) => x.col === c.id);
            return (
              <section
                key={c.id}
                aria-label={t(c.name)}
                data-coluna={c.id}
                className={`rounded-3xl bg-paper p-3 ${drag.arrastando && drag.arrastando.col !== c.id ? `ring-2 ${drag.sobre === c.id ? 'ring-acid' : 'ring-acid/40'}` : ''}`}
              >
                <h3 className="mb-2 flex items-center justify-between px-1 text-sm font-black text-ink">
                  {t(c.name)} <span className="text-xs font-semibold text-gray-500">{daColuna.length}</span>
                </h3>
                <ul className="space-y-2">{daColuna.map(cartao)}</ul>
              </section>
            );
          })}
        </div>
      ) : (
        <V2Surface>
          {visiveis.length === 0 ? <p className="text-sm text-gray-500">{t('Nenhuma tarefa com este filtro.')}</p> : (
            <ul className="space-y-2">{visiveis.map(cartao)}</ul>
          )}
        </V2Surface>
      )}

      {d.org && d.tasks.length > 0 && (
        <details className="text-sm text-gray-600">
          <summary className="cursor-pointer font-semibold">{t('Acrescentar tarefas de um modelo')}</summary>
          <div className="mt-2 flex flex-wrap gap-2">
            {TASK_TEMPLATES.map((m) => <V2Button key={m} type="button" size="sm" variant="ghost" disabled={acao.isPending} onClick={() => aplicarModelo(m)}>{tt(TASK_TEMPLATE_LABELS[m])}</V2Button>)}
          </div>
        </details>
      )}

      {d.legacy_tasks && legacy && (
        <details className="rounded-3xl border border-gray-100 p-4">
          <summary className="cursor-pointer text-sm font-semibold text-ink">{t('Tarefas simples (de antes)')}</summary>
          <p className="mt-1 text-xs text-gray-500">{tt('A lista que o evento já tinha segue aqui, como estava. As novas entram no quadro acima.')}</p>
          <div className="mt-3">{legacy}</div>
        </details>
      )}

      {drag.arrastando && (
        <div ref={drag.fantasma} aria-hidden="true" className="pointer-events-none fixed left-0 top-0 z-50 max-w-[16rem] rounded-2xl border border-gray-100 bg-white p-3 text-sm font-semibold text-ink shadow-lg">
          {drag.arrastando.title}
        </div>
      )}
      <ConfirmDialog
        open={Boolean(excluir)}
        onOpenChange={(o) => { if (!o) setExcluir(null); }}
        title={t('Excluir a tarefa?')}
        description={excluir ? t('"{tarefa}" sai do quadro de todos. Não dá para desfazer.', { tarefa: excluir.title }) : ''}
        confirmLabel={t('Excluir')}
        destructive
        loading={acao.isPending}
        onConfirm={apagar}
      />
      <Suspense fallback={null}>
        {aberta !== null && <TaskDialog d={d} acao={acao} alvo={alvo} linkEquipe={linkEquipe} tarefa={aberta === 'nova' ? null : aberta} onClose={() => setAberta(null)} />}
        {config && <BoardSettingsDialog board={d.board} acao={acao} onClose={() => setConfig(false)} />}
        {modelos && <TaskTemplatesDialog d={d} acao={acao} onClose={() => setModelos(false)} />}
      </Suspense>
    </div>
  );
}
