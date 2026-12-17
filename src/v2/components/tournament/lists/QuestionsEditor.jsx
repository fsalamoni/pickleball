/**
 * Editor das PERGUNTAS da inscrição (docs/26 §22.5). Só desenha o rascunho
 * (`questionsToDraft`); quem normaliza e grava é a aba Listas.
 */
import React from 'react';
import { ArrowDown, ArrowUp, Plus, ShieldAlert, X } from 'lucide-react';
import { V2Button, V2Field, V2Input, V2Select } from '@/v2/ui/primitives';
import {
  MAX_LABEL, MAX_QUESTIONS, QUESTION_KIND, QUESTION_KINDS, draftToQuestions, sensitiveQuestions,
} from '@/modules/tournament/domain/registrationQuestions';
import { t } from '@/core/i18n';

export default function QuestionsEditor({ draft, onChange }) {
  const mudar = (i, patch) => onChange(draft.map((q, k) => (k === i ? { ...q, ...patch } : q)));
  const mover = (i, d) => {
    const j = i + d;
    if (j < 0 || j >= draft.length) return;
    const nova = [...draft];
    [nova[i], nova[j]] = [nova[j], nova[i]];
    onChange(nova);
  };
  const sensiveis = sensitiveQuestions(draftToQuestions(draft));

  return (
    <div className="space-y-4">
      <p className="flex gap-2 rounded-2xl border border-gray-100 bg-paper px-4 py-3 text-xs text-gray-600">
        <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{t('Pergunte só o que a organização precisa (camiseta, almoço, transporte). Não peça dados de saúde, religião, CPF ou documentos: a lei (LGPD) trata esses dados como sensíveis. Só a equipe do torneio e quem é da inscrição veem as respostas.')}</span>
      </p>
      {draft.length === 0 && <p className="text-sm text-gray-500">{t('Nenhuma pergunta. A inscrição segue como sempre.')}</p>}
      <ol className="space-y-3">
        {draft.map((q, i) => {
          const id = `pergunta-${i}`;
          return (
            <li key={q.id || id} className="rounded-2xl border border-gray-100 p-4">
              <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
                <V2Field label={t('Pergunta {n}', { n: i + 1 })} htmlFor={`${id}-texto`}>
                  <V2Input id={`${id}-texto`} value={q.label} maxLength={MAX_LABEL} placeholder={t('Ex.: Tamanho da camiseta')} onChange={(e) => mudar(i, { label: e.target.value })} />
                </V2Field>
                <V2Field label={t('Tipo de resposta')} htmlFor={`${id}-tipo`}>
                  <V2Select id={`${id}-tipo`} value={q.kind} onChange={(e) => mudar(i, { kind: e.target.value })}
                    options={QUESTION_KINDS.map((k) => ({ value: k.value, label: t(k.label) }))} />
                </V2Field>
              </div>
              {q.kind === QUESTION_KIND.CHOICE && (
                <V2Field className="mt-3" label={t('Opções (separe por vírgula)')} htmlFor={`${id}-opcoes`}>
                  <V2Input id={`${id}-opcoes`} value={q.optionsText} placeholder={t('Ex.: P, M, G, GG')} onChange={(e) => mudar(i, { optionsText: e.target.value })} />
                </V2Field>
              )}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-ink">
                  <input type="checkbox" checked={q.required === true} onChange={(e) => mudar(i, { required: e.target.checked })} className="h-4 w-4 accent-ink" />
                  {t('Obrigatória')}
                </label>
                <span className="flex-1" />
                <V2Button type="button" size="sm" variant="ghost" onClick={() => mover(i, -1)} disabled={i === 0} aria-label={t('Subir')}><ArrowUp className="h-4 w-4" /></V2Button>
                <V2Button type="button" size="sm" variant="ghost" onClick={() => mover(i, 1)} disabled={i === draft.length - 1} aria-label={t('Descer')}><ArrowDown className="h-4 w-4" /></V2Button>
                <V2Button type="button" size="sm" variant="ghost" onClick={() => onChange(draft.filter((_, k) => k !== i))} aria-label={t('Tirar a pergunta {n}', { n: i + 1 })}><X className="h-4 w-4" /></V2Button>
              </div>
            </li>
          );
        })}
      </ol>
      {sensiveis.length > 0 && (
        <p className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-800">
          {t('Confira: "{label}" parece pedir um dado sensível. Se não for indispensável, tire a pergunta.', { label: sensiveis[0].label })}
        </p>
      )}
      {draft.length < MAX_QUESTIONS && (
        <V2Button type="button" variant="secondary" size="sm"
          onClick={() => onChange([...draft, { id: null, label: '', kind: QUESTION_KIND.CHOICE, required: false, optionsText: '' }])}
        >
          <Plus className="h-4 w-4" /> {t('Acrescentar pergunta')}
        </V2Button>
      )}
    </div>
  );
}
