/**
 * A aba PROGRAMAÇÃO de "Gerir evento" no evento de pessoa (docs/65 §3.4): as
 * atividades fora das competições (abertura, credenciamento, congresso
 * técnico, clínica, festa, premiação…), cada uma com tipo, horário, local e
 * se vai para a página. Tipo próprio = "Outro" com nome (os já usados são
 * oferecidos de novo). A lista inteira vai ao servidor a cada mudança
 * (`pe_schedule`), que confere com a mesma régua (`eventSchedule.js`).
 */
import React, { useState } from 'react';
import { toast } from 'sonner';
import { CalendarDays, EyeOff, MapPin, Pencil, Plus, Trash2 } from 'lucide-react';
import { fmtData, t } from '@/core/i18n';
import { V2Badge, V2Button, V2EmptyState, V2Field, V2Input, V2Select, V2Surface, V2Textarea, V2Toggle } from '@/v2/ui/primitives';
import { usePersonEventAction } from '@/modules/events/hooks/usePersonEvents';
import { fromLocalInput, toLocalInput } from '@/modules/events/domain/personEvent';
import {
  SCHEDULE_KINDS, SCHEDULE_KIND_LABELS, SCHEDULE_LIMITS, activityKindLabel, customKinds, newActivityId, normalizeSchedule,
} from '@/modules/events/domain/eventSchedule';

const quando = (a) => {
  const ini = fmtData(a.starts_ms, { dateStyle: 'short', timeStyle: 'short' });
  return a.ends_ms ? `${ini} – ${fmtData(a.ends_ms, { timeStyle: 'short' })}` : ini;
};

export default function PersonEventProgram({ ev }) {
  const acao = usePersonEventAction();
  const lista = ev.schedule || [];
  const [editando, setEditando] = useState(null); // null | 'nova' | id
  const cheio = lista.length >= SCHEDULE_LIMITS.max;

  const salvar = (nova, ok) => {
    const v = normalizeSchedule(nova);
    if (v.error) { toast.error(t(v.error)); return; }
    acao.mutate({ action: 'pe_schedule', id: ev.id, schedule: v.value }, {
      onSuccess: () => { toast.success(ok); setEditando(null); },
      onError: (e) => toast.error(e?.message || t('Não foi possível salvar a programação.')),
    });
  };
  const tirar = (a) => salvar(lista.filter((x) => x.id !== a.id), t('Atividade removida.'));

  return (
    <div className="space-y-6" data-dica="evento-programacao">
      <V2Surface className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-ink">{t('Programação')}</h2>
            <p className="text-sm text-gray-600">{t('O que acontece no evento além dos jogos: credenciamento, congresso técnico, clínicas, festa, premiação. Os torneios e os dias de jogo ficam em Competições.')}</p>
          </div>
          {editando !== 'nova' && (
            <V2Button type="button" onClick={() => setEditando('nova')} disabled={cheio || acao.isPending}>
              <Plus className="h-4 w-4" aria-hidden="true" /> {t('Nova atividade')}
            </V2Button>
          )}
        </div>
        {cheio && <p className="text-xs text-gray-500">{t('A programação chegou ao limite de {n} atividades.', { n: SCHEDULE_LIMITS.max })}</p>}
        {editando === 'nova' && (
          <ActivityForm
            inicial={{ id: newActivityId(lista), kind: 'opening', starts_ms: ev.starts_ms, public: true }}
            proprios={customKinds(lista)}
            enviando={acao.isPending}
            onCancel={() => setEditando(null)}
            onSave={(a) => salvar([...lista, a], t('Atividade incluída.'))}
          />
        )}
        {lista.length === 0 && editando !== 'nova' && (
          <V2EmptyState icon={CalendarDays} title={t('Nenhuma atividade ainda')} description={t('Monte a programação para quem vai saber o que acontece e quando.')} />
        )}
        {lista.length > 0 && (
          <ul className="divide-y divide-gray-100">
            {lista.map((a) => (
              <li key={a.id} className="py-3">
                {editando === a.id ? (
                  <ActivityForm
                    inicial={a}
                    proprios={customKinds(lista)}
                    enviando={acao.isPending}
                    onCancel={() => setEditando(null)}
                    onSave={(nova) => salvar(lista.map((x) => (x.id === a.id ? nova : x)), t('Atividade salva.'))}
                  />
                ) : (
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <p className="text-xs font-semibold text-gray-500">{quando(a)}</p>
                      <p className="font-bold text-ink">{a.title}</p>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500">
                        <V2Badge tone="neutral">{activityKindLabel(a)}</V2Badge>
                        {a.place && <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" aria-hidden="true" />{a.place}</span>}
                        {!a.public && <span className="inline-flex items-center gap-1"><EyeOff className="h-3 w-3" aria-hidden="true" />{t('Só a organização vê')}</span>}
                      </div>
                      {a.notes && <p className="text-sm text-gray-600">{a.notes}</p>}
                    </div>
                    <div className="flex gap-1">
                      <V2Button type="button" variant="ghost" size="sm" onClick={() => setEditando(a.id)} disabled={acao.isPending} aria-label={t('Editar {nome}', { nome: a.title })}>
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                      </V2Button>
                      <V2Button type="button" variant="ghost" size="sm" onClick={() => tirar(a)} disabled={acao.isPending} aria-label={t('Tirar {nome}', { nome: a.title })}>
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </V2Button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </V2Surface>
    </div>
  );
}

function ActivityForm({ inicial, proprios, enviando, onCancel, onSave }) {
  const [a, setA] = useState({ title: '', kind_label: '', place: '', notes: '', ends_ms: null, ...inicial });
  const muda = (k) => (e) => setA((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));
  const pid = `atv-${inicial.id}`;
  return (
    <form
      className="grid gap-3 rounded-2xl border border-gray-100 p-4 sm:grid-cols-2"
      onSubmit={(e) => { e.preventDefault(); onSave(a); }}
    >
      <V2Field label={t('Tipo')} htmlFor={`${pid}-tipo`}>
        <V2Select id={`${pid}-tipo`} value={a.kind} onChange={muda('kind')}>
          {SCHEDULE_KINDS.map((k) => <option key={k} value={k}>{t(SCHEDULE_KIND_LABELS[k])}</option>)}
        </V2Select>
      </V2Field>
      {a.kind === 'other' ? (
        <V2Field label={t('Nome do tipo')} htmlFor={`${pid}-tipo-nome`} hint={t('Ex.: sorteio de brindes. Os nomes já usados aparecem como sugestão.')}>
          <V2Input id={`${pid}-tipo-nome`} list={`${pid}-proprios`} value={a.kind_label} onChange={muda('kind_label')} maxLength={SCHEDULE_LIMITS.kindLabel} />
          <datalist id={`${pid}-proprios`}>{proprios.map((p) => <option key={p} value={p} />)}</datalist>
        </V2Field>
      ) : <div className="hidden sm:block" />}
      <V2Field label={t('Nome')} htmlFor={`${pid}-nome`}>
        <V2Input id={`${pid}-nome`} value={a.title} onChange={muda('title')} maxLength={SCHEDULE_LIMITS.title} required />
      </V2Field>
      <V2Field label={t('Local')} htmlFor={`${pid}-local`} hint={t('Opcional. Ex.: quadra central, salão.')}>
        <V2Input id={`${pid}-local`} value={a.place} onChange={muda('place')} maxLength={SCHEDULE_LIMITS.place} />
      </V2Field>
      <V2Field label={t('Começa')} htmlFor={`${pid}-ini`}>
        <V2Input id={`${pid}-ini`} type="datetime-local" value={toLocalInput(a.starts_ms)} onChange={(e) => setA((x) => ({ ...x, starts_ms: fromLocalInput(e.target.value) }))} required />
      </V2Field>
      <V2Field label={t('Termina')} htmlFor={`${pid}-fim`} hint={t('Opcional.')}>
        <V2Input id={`${pid}-fim`} type="datetime-local" value={toLocalInput(a.ends_ms)} onChange={(e) => setA((x) => ({ ...x, ends_ms: fromLocalInput(e.target.value) }))} />
      </V2Field>
      <div className="sm:col-span-2">
        <V2Field label={t('Observações')} htmlFor={`${pid}-obs`} hint={t('Opcional. Aparece junto da atividade.')}>
          <V2Textarea id={`${pid}-obs`} rows={2} value={a.notes} onChange={muda('notes')} maxLength={SCHEDULE_LIMITS.notes} />
        </V2Field>
      </div>
      <div className="sm:col-span-2">
        <V2Toggle id={`${pid}-pub`} checked={a.public !== false} onChange={(v) => setA((x) => ({ ...x, public: v }))} label={t('Aparece na página do evento')} hint={t('Desligado, só a organização vê (ex.: reunião da equipe).')} />
      </div>
      <div className="flex justify-end gap-2 sm:col-span-2">
        <V2Button type="button" variant="ghost" onClick={onCancel}>{t('Cancelar')}</V2Button>
        <V2Button type="submit" disabled={enviando}>{enviando ? t('Salvando…') : t('Salvar')}</V2Button>
      </div>
    </form>
  );
}
