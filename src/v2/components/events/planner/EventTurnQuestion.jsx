/**
 * EventTurnQuestion — "Em que turno você joga?" (flag `format_planner`,
 * docs/61 §12.5). Aparece para quem vai ao evento SÓ quando a organização
 * ligou a pergunta no "Sugerir modalidades"; a resposta vai ao servidor
 * (`planner_turn_set`) e só a organização a vê. Sem a pergunta, não desenha
 * nada.
 */
import React from 'react';
import { toast } from 'sonner';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { useAnswerEventTurn, useEventTurnQuestion } from '@/modules/planner/hooks/usePlannerDraft';
import { ALL_TURNS } from '@/modules/planner/domain/planner';
import { V2Button, V2ErrorState } from '@/v2/ui/primitives';
import { t } from '@/core/i18n';

export default function EventTurnQuestion({ eventId }) {
  const ligada = useFeatureFlag(FEATURE_FLAG.FORMAT_PLANNER);
  const q = useEventTurnQuestion(eventId, { enabled: ligada });
  const responder = useAnswerEventTurn(eventId);
  if (!ligada || q.isLoading) return null;
  if (q.isError) return <V2ErrorState inline title={t('Não foi possível ver se a organização pergunta o seu turno')} onRetry={() => q.refetch()} />;
  if (!q.data?.ask) return null;

  const escolher = async (turn) => {
    try {
      await responder.mutateAsync(turn);
      toast.success(t('Turno enviado à organização.'));
    } catch (err) {
      toast.error(t(err?.message || 'Não foi possível concluir. Tente de novo.'));
    }
  };
  const opcoes = [
    ...q.data.turns.map((x) => ({ id: x.id, label: `${x.label} · ${x.start}–${x.end}` })),
    { id: ALL_TURNS, label: t('O dia todo') },
  ];

  return (
    <fieldset className="space-y-2" data-dica="evento-pergunta-turno">
      <legend className="text-sm font-bold text-ink">{t('Em que turno você joga?')}</legend>
      <div className="flex flex-wrap gap-2">
        {opcoes.map((o) => (
          <V2Button key={o.id} type="button" size="sm" variant={q.data.mine === o.id ? 'primary' : 'ghost'}
            aria-pressed={q.data.mine === o.id} disabled={responder.isPending} onClick={() => escolher(o.id)}>
            {o.label}
          </V2Button>
        ))}
      </div>
      <p className="text-xs text-gray-500">{t('A organização usa a resposta para montar as modalidades. Só ela vê.')}</p>
    </fieldset>
  );
}
