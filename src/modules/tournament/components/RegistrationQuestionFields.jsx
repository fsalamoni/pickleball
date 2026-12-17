/**
 * Os campos das PERGUNTAS da inscrição (docs/26 §22.5) para um jogador.
 * `value` é `{ q1: 'M', q2: 'yes' }`; quem normaliza é o domínio.
 */
import React from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MAX_TEXT_ANSWER, QUESTION_KIND } from '@/modules/tournament/domain/registrationQuestions';
import { t } from '@/core/i18n';

const SELECT = 'w-full h-10 rounded-md border border-input bg-background px-3 text-sm';

export default function RegistrationQuestionFields({ questions, value = {}, onChange, title, prefix, showRequired = true }) {
  const set = (id, v) => onChange({ ...value, [id]: v });
  return (
    <fieldset className="space-y-3 rounded-md border border-gray-200 p-3">
      <legend className="px-1 text-sm font-semibold">{title}</legend>
      {questions.map((q) => {
        const id = `${prefix}-${q.id}`;
        const rotulo = <Label htmlFor={id}>{q.label}{showRequired && q.required && <span aria-hidden="true"> *</span>}</Label>;
        if (q.kind === QUESTION_KIND.TEXT) {
          return (
            <div key={q.id}>{rotulo}
              <Input id={id} value={value[q.id] || ''} maxLength={MAX_TEXT_ANSWER} onChange={(e) => set(q.id, e.target.value)} />
            </div>
          );
        }
        const opcoes = q.kind === QUESTION_KIND.YESNO
          ? [{ v: 'yes', l: t('Sim') }, { v: 'no', l: t('Não') }]
          : q.options.map((o) => ({ v: o, l: o }));
        return (
          <div key={q.id}>{rotulo}
            <select id={id} className={SELECT} value={value[q.id] || ''} onChange={(e) => set(q.id, e.target.value || null)}>
              <option value="">{t('Selecione')}</option>
              {opcoes.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
            </select>
          </div>
        );
      })}
    </fieldset>
  );
}
