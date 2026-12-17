/**
 * CONFIGURAR O QUADRO (docs/65 §4.2): quadro ou lista como padrão do evento,
 * as colunas (renomear, criar até 8, reordenar, apagar) e qual delas é
 * "feito". Tarefa numa coluna apagada vai para a primeira (o servidor move).
 */
import React, { useState } from 'react';
import { toast } from 'sonner';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { t } from '@/core/i18n';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { TEAM_LIMITS, newBoardId, normalizeBoard } from '@/modules/events/domain/eventTeam';
import { V2Button, V2Input, V2Select } from '@/v2/ui/primitives';
import { useToolText } from '@/v2/components/events/toolKind';

export default function BoardSettingsDialog({ board, acao, onClose }) {
  const tt = useToolText();
  const [mode, setMode] = useState(board.mode);
  const [cols, setCols] = useState(board.columns.map((c) => ({ ...c, name: t(c.name) })));
  const [feito, setFeito] = useState(board.done_col);
  const trocar = (i, j) => setCols((x) => { const n = [...x]; [n[i], n[j]] = [n[j], n[i]]; return n; });

  const salvar = () => {
    const n = normalizeBoard({ mode, columns: cols, done_col: feito });
    if (n.error) { toast.error(t(n.error)); return; }
    acao.mutate({ action: 'team_board_save', board: n.value }, {
      onSuccess: () => { toast.success(t('Quadro salvo.')); onClose(); },
      onError: (e) => toast.error(e?.message || t('Não foi possível concluir. Tente de novo.')),
    });
  };

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto">
        <DialogTitle>{t('Configurar o quadro')}</DialogTitle>
        <DialogDescription>{tt('O jeito padrão do evento. Cada pessoa ainda pode escolher ver em quadro ou lista.')}</DialogDescription>
        <div className="space-y-4">
          <label className="flex items-center justify-between gap-3 text-sm font-semibold text-ink">
            {t('Mostrar como')}
            <V2Select value={mode} onChange={(e) => setMode(e.target.value)} className="max-w-[12rem]">
              <option value="board">{t('Quadro (colunas)')}</option>
              <option value="list">{t('Lista')}</option>
            </V2Select>
          </label>
          <fieldset>
            <legend className="mb-2 text-sm font-bold text-ink">{t('Colunas')}</legend>
            <ul className="space-y-2">
              {cols.map((c, i) => (
                <li key={c.id} className="flex items-center gap-1">
                  <V2Input aria-label={t('Nome da coluna {n}', { n: i + 1 })} value={c.name} maxLength={TEAM_LIMITS.columnName} onChange={(e) => setCols((x) => x.map((y) => (y.id === c.id ? { ...y, name: e.target.value } : y)))} />
                  <label className="flex min-h-11 shrink-0 cursor-pointer items-center gap-1 px-2 text-xs text-gray-600">
                    <input type="radio" name="coluna-feito" className="accent-ink" checked={feito === c.id} onChange={() => setFeito(c.id)} /> {t('Feito')}
                  </label>
                  <V2Button type="button" variant="ghost" size="sm" aria-label={t('Subir a coluna {nome}', { nome: c.name })} disabled={i === 0} onClick={() => trocar(i, i - 1)}><ArrowUp className="h-4 w-4" aria-hidden="true" /></V2Button>
                  <V2Button type="button" variant="ghost" size="sm" aria-label={t('Descer a coluna {nome}', { nome: c.name })} disabled={i === cols.length - 1} onClick={() => trocar(i, i + 1)}><ArrowDown className="h-4 w-4" aria-hidden="true" /></V2Button>
                  <V2Button type="button" variant="ghost" size="sm" aria-label={t('Apagar a coluna {nome}', { nome: c.name })} disabled={cols.length <= 2} onClick={() => setCols((x) => x.filter((y) => y.id !== c.id))}><Trash2 className="h-4 w-4" aria-hidden="true" /></V2Button>
                </li>
              ))}
            </ul>
            {cols.length < TEAM_LIMITS.columns && (
              <V2Button type="button" variant="secondary" size="sm" className="mt-2" onClick={() => setCols((x) => [...x, { id: newBoardId('c'), name: t('Nova coluna') }])}>
                <Plus className="h-4 w-4" aria-hidden="true" /> {t('Coluna')}
              </V2Button>
            )}
            <p className="mt-2 text-xs text-gray-500">{t('Tarefas de uma coluna apagada vão para a primeira.')}</p>
          </fieldset>
          <div className="flex justify-end gap-2">
            <V2Button type="button" variant="ghost" onClick={onClose}>{t('Cancelar')}</V2Button>
            <V2Button type="button" disabled={acao.isPending} onClick={salvar}>{t('Salvar')}</V2Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
