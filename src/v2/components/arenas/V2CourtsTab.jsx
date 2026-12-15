/**
 * V2CourtsTab — gerenciamento de quadras em uma arena.
 *
 * Sprint 1 (ARE-01) do roadmap arena. Substitui o simples `court_count`
 * por uma lista real de quadras nomeadas, cada uma com tipo, superfície,
 * status ativo e ordem configurável.
 *
 * Features:
 * - Lista quadras existentes com drag-free reorder (botões ↑/↓)
 * - Adicionar nova quadra (form modal-like inline)
 * - Editar quadra existente (inline)
 * - Ativar/desativar (soft delete: `is_active: false`)
 * - Excluir permanentemente (com ConfirmDialog)
 * - Renumeração automática de sort_order (max+1 ao criar)
 * - Botão "Reordenar" para normalizar depois de muitas edições
 *
 * Por que drag-and-drop NÃO: react-dnd adiciona 20KB e a arena tem
 * tipicamente 2-6 quadras — botões são mais acessíveis e mais leves.
 */

import React, { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, ChevronDown, ChevronUp, Clock, Pencil, Plus, Trash2 } from 'lucide-react';
import { cn } from '@/core/lib/utils';
import { normalizeCourtInput, COURT, nextSortOrder, sortCourts, surfaceChoices } from '@/modules/arenas/domain/court';
import { sportsOf } from '@/core/domain/sports';
import { useSports } from '@/core/lib/useSports';
import { SportBadges, SportPicker } from '@/v2/components/sports/SportChips';
import { courtScheduleStatus, courtsWithoutSchedule } from '@/modules/arenas/domain/court_schedule';
import {
  useArenaCourts, useArenaCourtSchedules, useCreateCourt, useUpdateCourt, useDeleteCourt,
  useReorderCourts, useNormalizeCourtOrder,
} from '@/modules/arenas/hooks/useArenas';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import V2CourtSchedulesModal from '@/v2/components/arenas/V2CourtSchedulesModal';
import { V2Badge, V2Button, V2ErrorState, V2Field, V2Input, V2Select, V2Surface, V2Textarea } from '@/v2/ui/primitives';
import { t, tn, tk } from '@/core/i18n';

const COURT_TYPE_OPTIONS = Object.entries(COURT.TYPE_LABELS).map(([value, label]) => ({ value, label }));
const SEM_PISO = { value: '', label: tk('Não informado') };

function CourtForm({ initial = {}, onCancel, onSubmit, busy }) {
  const { choicesFor } = useSports();
  const [form, setForm] = useState({
    name: initial.name || '',
    court_type: initial.court_type || 'outdoor',
    surface_type: initial.surface_type || '',
    is_active: initial.is_active !== false,
    notes: initial.notes || '',
    sort_order: initial.sort_order ?? '',
    sports: sportsOf(initial),
  });
  const [errors, setErrors] = useState({});
  // O seletor de esportes só existe quando há o que escolher: mais de um
  // esporte liberado, ou a quadra já é de outro esporte (docs/62). Sem ele, o
  // formulário não manda `sports` e o campo da quadra não é tocado.
  const escolheEsporte = choicesFor(sportsOf(initial)).length > 1;
  // Os pisos são os dos esportes marcados (só pickleball = a lista de sempre).
  const pisos = [SEM_PISO, ...surfaceChoices(form.sports, form.surface_type)
    .map((value) => ({ value, label: COURT.SURFACE_LABELS[value] }))];
  const setField = (key) => (e) => {
    const v = e?.target ? e.target.value : e;
    setForm((p) => ({ ...p, [key]: v }));
  };
  const handleSubmit = (e) => {
    e?.preventDefault?.();
    const { sports, ...resto } = form;
    const { valid, errors: errs, value } = normalizeCourtInput({
      ...resto,
      ...(escolheEsporte ? { sports } : {}),
      sort_order: form.sort_order === '' ? undefined : Number(form.sort_order),
    });
    if (!valid) { setErrors(errs); return; }
    onSubmit(value);
  };
  return (
    <form onSubmit={handleSubmit} className="space-y-3 rounded-2xl border border-gray-100 bg-paper p-4">
      {escolheEsporte && (
        <V2Field
          label={t('Esportes desta quadra')}
          required
          error={errors.sports}
          hint={t('Marque todos os esportes que se jogam nela. A mesma quadra pode receber mais de um.')}
        >
          <SportPicker label={t('Esportes desta quadra')} value={form.sports} onChange={setField('sports')} />
        </V2Field>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <V2Field label={t('Nome da quadra')} required error={errors.name}>
          <V2Input value={form.name} onChange={setField('name')} placeholder={t('Ex.: Quadra 1, Coberta A')} maxLength={60} />
        </V2Field>
        <V2Field label={t('Tipo')} error={errors.court_type}>
          <V2Select value={form.court_type} onChange={setField('court_type')} options={COURT_TYPE_OPTIONS.map((o) => ({ ...o, label: t(o.label) }))} />
        </V2Field>
        <V2Field label={t('Superfície')} error={errors.surface_type}>
          <V2Select value={form.surface_type} onChange={setField('surface_type')} options={pisos.map((o) => ({ ...o, label: t(o.label) }))} />
        </V2Field>
        <V2Field label={t('Ordem')} hint={t('Menor aparece primeiro. Deixe vazio para automático.')}>
          <V2Input
            type="number"
            min="0"
            max="9999"
            value={form.sort_order}
            onChange={setField('sort_order')}
            placeholder={t('Auto')}
          />
        </V2Field>
      </div>
      <V2Field label={t('Observações')} hint={t('Opcional, até 500 caracteres.')}>
        <V2Textarea value={form.notes} onChange={setField('notes')} maxLength={500} rows={2} />
      </V2Field>
      <label className="flex items-center gap-2 text-sm text-gray-700">
        <input
          type="checkbox"
          checked={form.is_active}
          onChange={(e) => setField('is_active')(e.target.checked)}
          className="h-4 w-4 rounded border-gray-300 text-ink focus:ring-ink"
        />
        {t('Quadra ativa (visível para reservas)')}
      </label>
      {Object.keys(errors).length > 0 && (
        <p className="text-xs text-red-600">{Object.values(errors)[0]}</p>
      )}
      <div className="flex justify-end gap-2 pt-1">
        <V2Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>{t('Cancelar')}</V2Button>
        <V2Button type="submit" disabled={busy}>
          {busy ? t('Salvando…') : (initial.id ? t('Salvar alterações') : t('Adicionar quadra'))}
        </V2Button>
      </div>
    </form>
  );
}

export default function V2CourtsTab({ arena }) {
  const {
    data: courts = [], isLoading, isError: quadrasFalharam, refetch: recarregarQuadras,
  } = useArenaCourts(arena.id);
  // Sem janela de horário, a quadra é INVISÍVEL: não entra no calendário, não
  // aceita reserva, não entra em dia de jogo. Até aqui nada dizia isso ao dono
  // — ele cadastrava a quadra, ela sumia da página pública, e a única forma de
  // descobrir era alguém reclamar.
  const { data: schedules = [], isSuccess: janelasCarregadas } = useArenaCourtSchedules(arena.id);
  // Só se afirma "sem horário" com as janelas NA MÃO: com a consulta falhando
  // a lista vem vazia e toda quadra pareceria invisível — um alarme falso de
  // "ninguém consegue reservar" que manda a arena recadastrar horários.
  const semHorario = useMemo(
    () => (janelasCarregadas ? courtsWithoutSchedule(courts, schedules) : []),
    [janelasCarregadas, courts, schedules],
  );
  const horarioDe = (court) => courtScheduleStatus(schedules, court.id);
  const createCourt = useCreateCourt(arena.id);
  const updateCourt = useUpdateCourt(arena.id);
  const deleteCourt = useDeleteCourt(arena.id);
  const reorder = useReorderCourts(arena.id);
  const normalize = useNormalizeCourtOrder(arena.id);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(null); // court sendo editado
  const [deleting, setDeleting] = useState(null);
  const [schedulesCourt, setSchedulesCourt] = useState(null); // court com modal de horários aberto

  const active = courts.filter((c) => c.is_active !== false).length;
  const inactive = courts.length - active;

  async function handleAdd(value) {
    try {
      await createCourt.mutateAsync({ ...value, arena_id: arena.id });
      toast.success(t('Quadra "{nome}" adicionada.', { nome: value.name }));
      setAdding(false);
    } catch (err) {
      toast.error(err?.message || t('Não foi possível adicionar a quadra.'));
    }
  }

  async function handleEdit(value) {
    if (!editing) return;
    try {
      await updateCourt.mutateAsync({ courtId: editing.id, input: { ...value, arena_id: arena.id } });
      toast.success(t('Quadra atualizada.'));
      setEditing(null);
    } catch (err) {
      toast.error(err?.message || t('Não foi possível atualizar a quadra.'));
    }
  }

  async function handleDelete() {
    if (!deleting) return;
    try {
      await deleteCourt.mutateAsync(deleting.id);
      toast.success(t('Quadra "{nome}" removida.', { nome: deleting.name }));
      setDeleting(null);
    } catch (err) {
      toast.error(err?.message || t('Não foi possível remover a quadra.'));
    }
  }

  async function move(court, dir) {
    const sorted = sortCourts(courts);
    const idx = sorted.findIndex((c) => c.id === court.id);
    if (idx < 0) return;
    const target = idx + dir;
    if (target < 0 || target >= sorted.length) return;
    const next = [...sorted];
    [next[idx], next[target]] = [next[target], next[idx]];
    try {
      await reorder.mutateAsync(next.map((c) => c.id));
    } catch (err) {
      toast.error(err?.message || t('Não foi possível reordenar.'));
    }
  }

  async function handleNormalize() {
    try {
      await normalize.mutateAsync();
      toast.success(t('Ordem das quadras normalizada.'));
    } catch (err) {
      toast.error(err?.message || t('Não foi possível normalizar.'));
    }
  }

  return (
    <V2Surface className="space-y-4 p-5 sm:p-6" data-dica="arena-quadras">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="font-display text-lg font-bold text-ink">{t('Quadras')}</h3>
            <V2Badge tone="neutral">{tn(active, '{n} ativa', '{n} ativas')}</V2Badge>
            {inactive > 0 && <V2Badge tone="amber">{tn(inactive, '{n} inativa', '{n} inativas')}</V2Badge>}
          </div>
          <p className="mt-1 text-sm text-gray-500">
            {t('Cadastre cada quadra individualmente. Atletas veem só as ativas.')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {courts.length > 1 && (
            <V2Button variant="ghost" size="sm" onClick={handleNormalize} disabled={normalize.isPending}>
              {t('Reordenar')}
            </V2Button>
          )}
          {/* Sem saber quais quadras existem, "Nova quadra" é convite a
              duplicar uma que já está cadastrada. */}
          {!adding && !quadrasFalharam && (
            <V2Button size="sm" onClick={() => setAdding(true)} data-dica="arena-nova-quadra">
              <Plus className="mr-1 h-4 w-4" /> {t('Nova quadra')}
            </V2Button>
          )}
        </div>
      </div>

      {adding && (
        <CourtForm
          initial={{ sort_order: nextSortOrder(courts) }}
          onCancel={() => setAdding(false)}
          onSubmit={handleAdd}
          busy={createCourt.isPending}
        />
      )}

      {semHorario.length > 0 && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 p-3.5">
          <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div className="text-sm text-amber-800">
            <p className="font-bold">
              {tn(semHorario.length, '{n} quadra sem horário de funcionamento', '{n} quadras sem horário de funcionamento')}
            </p>
            <p className="mt-0.5 text-xs leading-5">
              {semHorario.map((c) => c.name).join(', ')} {t('— sem horário definido,')}
              {' '}<strong>{t('ninguém consegue reservar')}</strong> {t('e a quadra não aparece no calendário da arena nem no dia de jogo. Abra o relógio (🕐) na linha da quadra e defina os dias e horários em que ela funciona.')}
            </p>
          </div>
        </div>
      )}

      {isLoading ? (
        <p className="text-sm text-gray-500">{t('Carregando quadras…')}</p>
      ) : quadrasFalharam ? (
        <V2ErrorState
          inline
          title={t('Não foi possível carregar as quadras')}
          description={t('Sem a lista, não dá para saber o que já está cadastrado. Tente de novo antes de adicionar.')}
          onRetry={() => recarregarQuadras()}
        />
      ) : courts.length === 0 && !adding ? (
        <div className="rounded-2xl border border-dashed border-gray-200 bg-paper p-6 text-center">
          <p className="text-sm text-gray-500">
            {t('Nenhuma quadra cadastrada ainda. Comece adicionando a primeira.')}
          </p>
          <V2Button size="sm" onClick={() => setAdding(true)} className="mt-3" data-dica="arena-nova-quadra">
            <Plus className="mr-1 h-4 w-4" /> {t('Adicionar quadra')}
          </V2Button>
        </div>
      ) : (
        <ul className="divide-y divide-gray-100 rounded-2xl border border-gray-100 bg-paper">
          {courts.map((c, idx) => {
            const inactive = c.is_active === false;
            return (
              <li key={c.id} className="flex flex-wrap items-center gap-3 p-3 sm:p-4">
                <div className="flex flex-col">
                  <button
                    type="button"
                    onClick={() => move(c, -1)}
                    disabled={idx === 0 || reorder.isPending}
                    className="flex h-5 w-6 items-center justify-center rounded text-gray-400 hover:bg-gray-100 hover:text-ink disabled:opacity-30"
                    aria-label={t('Mover para cima')}
                  >
                    <ChevronUp className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => move(c, 1)}
                    disabled={idx === courts.length - 1 || reorder.isPending}
                    className="flex h-5 w-6 items-center justify-center rounded text-gray-400 hover:bg-gray-100 hover:text-ink disabled:opacity-30"
                    aria-label={t('Mover para baixo')}
                  >
                    <ChevronDown className="h-3 w-3" />
                  </button>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className={cn('truncate font-semibold text-ink', inactive && 'text-gray-400 line-through')}>
                      {c.name}
                    </span>
                    {inactive && <V2Badge tone="neutral">{t('Inativa')}</V2Badge>}
                  </div>
                  <SportBadges sports={sportsOf(c)} className="mt-1" />
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-gray-500">
                    <span>{t(COURT.TYPE_LABELS[c.court_type] || c.court_type || '')}</span>
                    {c.surface_type && <span>· {t(COURT.SURFACE_LABELS[c.surface_type] || '')}</span>}
                    <span>· {t('ordem {n}', { n: c.sort_order ?? 0 })}</span>
                    {c.notes && <span className="truncate italic">· {c.notes}</span>}
                  </div>
                  {/* O horário é o que faz a quadra existir para o atleta.
                      Mostrado na própria linha, não escondido atrás do modal. */}
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                    <Clock aria-hidden="true" className="h-3 w-3 shrink-0 text-gray-400" />
                    {horarioDe(c).bookable ? (
                      <span className="text-gray-600">{horarioDe(c).summary}</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setSchedulesCourt(c)}
                        className="font-bold text-amber-700 underline underline-offset-2 hover:text-amber-800"
                      >
                        {inactive ? t('Sem horário definido') : t('Sem horário — defina para aceitar reservas')}
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setSchedulesCourt(c)}
                    className="flex h-9 w-9 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 hover:text-ink"
                    aria-label={t('Gerenciar horários')}
                    title={t('Gerenciar horários')}
                    data-dica="arena-horarios-quadra"
                  >
                    <Clock className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditing(c)}
                    className="flex h-9 w-9 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 hover:text-ink"
                    aria-label={t('Editar quadra')}
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleting(c)}
                    className="flex h-9 w-9 items-center justify-center rounded-full text-red-500 hover:bg-red-50"
                    aria-label={t('Excluir quadra')}
                    title={t('Excluir quadra')}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {editing && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-ink/40 p-4 sm:items-center" onClick={() => setEditing(null)}>
          <div className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-paper-pure p-4 sm:p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="mb-3 font-display text-lg font-bold text-ink">{t('Editar quadra')}</h3>
            <CourtForm
              initial={editing}
              onCancel={() => setEditing(null)}
              onSubmit={handleEdit}
              busy={updateCourt.isPending}
            />
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={deleting ? t('Excluir "{nome}"?', { nome: deleting.name }) : ''}
        description={t('A quadra será removida permanentemente. Reservas existentes manterão referência histórica.')}
        confirmLabel={t('Excluir')}
        onConfirm={handleDelete}
        loading={deleteCourt.isPending}
      />

      {schedulesCourt && (
        <V2CourtSchedulesModal
          arenaId={arena.id}
          court={schedulesCourt}
          open={!!schedulesCourt}
          onClose={() => setSchedulesCourt(null)}
        />
      )}
    </V2Surface>
  );
}
