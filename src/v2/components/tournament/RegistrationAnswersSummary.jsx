/**
 * Resumo das respostas às perguntas da inscrição (docs/26 §22.5), na aba
 * Inscrições, só para quem organiza: quantos pediram cada opção. Falha na
 * leitura é dita — nunca vira "ninguém respondeu" (docs/27).
 */
import React from 'react';
import { V2ErrorState } from '@/v2/ui/primitives';
import V2Collapsible from '@/v2/components/tournament/V2Collapsible';
import { QUESTION_KIND, answersSummary } from '@/modules/tournament/domain/registrationQuestions';
import { isActiveRegistration } from '@/modules/tournament/domain/checkin';
import { t } from '@/core/i18n';

export default function RegistrationAnswersSummary({ questions, registrations, query }) {
  const ativas = (registrations || []).filter(isActiveRegistration);
  const resumo = query.isSuccess ? answersSummary(questions, ativas, query.data.answers) : [];
  return (
      <V2Collapsible title={t('Respostas das perguntas ({n} inscrições confirmadas)', { n: ativas.length })} defaultOpen={false} persistId="torneio-respostas">
        {query.isError && <V2ErrorState inline title={t('Não deu para carregar as respostas')} onRetry={query.refetch} />}
        {query.isLoading && <p className="text-sm text-gray-500">{t('Carregando…')}</p>}
        {query.isSuccess && query.data.failed > 0 && (
          <p className="mb-3 text-xs font-medium text-amber-800">{t('Não deu para ler as respostas de {n} inscrições; a contagem abaixo está incompleta.', { n: query.data.failed })}</p>
        )}
        {query.isSuccess && (
          <ul className="space-y-3">
            {resumo.map(({ question: q, answered, people, rows }) => (
              <li key={q.id} className="text-sm">
                <p className="font-semibold text-ink">{q.label}</p>
                <p className="text-xs text-gray-500">{t('{a} de {p} pessoas responderam', { a: answered, p: people })}</p>
                {q.kind !== QUESTION_KIND.TEXT && rows.length > 0 && (
                  <p className="mt-1 text-gray-700">{rows.map((r) => `${r.label}: ${r.count}`).join(' · ')}</p>
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-gray-500">{t('Cada resposta, por inscrição e jogador, sai na planilha (Exportar inscrições).')}</p>
      </V2Collapsible>
  );
}
