import React, { useMemo } from 'react';
import { ArrowDownToLine, AlertTriangle, SkipForward, LifeBuoy } from 'lucide-react';

import { normalizePhases } from '@/modules/tournament/domain/phases';
import { rankedGroupsForAdvance } from '@/modules/tournament/domain/phaseStandings';
import { planDirectEntries } from '@/modules/tournament/domain/directEntry';
import { registrationsToEntrants } from '@/modules/tournament/domain/registrationEntrant';
import { previewPhaseAdvance, describePhaseAdvance } from '@/modules/tournament/domain/phaseAdvancePreview';
import { etapasProgress } from '@/modules/tournament/domain/americanoEtapas';
import { MATCH_STATUS, TOURNAMENT_STAGE_TYPE } from '@/modules/tournament/domain/constants';
import { t } from '@/core/i18n';

const CONCLUIDOS = new Set([MATCH_STATUS.FINISHED, MATCH_STATUS.WALKOVER]);

function Lista({ Icon, tone, titulo, nomes }) {
  if (nomes.length === 0) return null;
  return (
    <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-1">
      <span className={`inline-flex items-center gap-1 font-semibold ${tone}`}>
        <Icon className="h-3.5 w-3.5" />
        {titulo}:
      </span>
      <span className="text-gray-700">{nomes.join(', ')}</span>
    </div>
  );
}

/**
 * Quem vai para a próxima fase — ANTES de clicar em "Gerar próxima fase".
 *
 * Esse botão é o mais irreversível do torneio: classifica os grupos pela ordem
 * de desempate configurada, compara quem veio de grupos de tamanhos
 * diferentes, chama os repescados, encaixa quem entra direto e sorteia a fase
 * seguinte — tudo de uma vez. Antes não dizia nada: quem organizava clicava no
 * escuro e descobria o resultado depois de gravado.
 *
 * A conta sai de `previewPhaseAdvance`, a MESMA função que o serviço usa para
 * gravar. O que está escrito aqui é o que vai acontecer — não uma segunda
 * implementação que pode divergir (é a lição do dia de jogo, em que a previsão
 * anunciava uma partida e o sorteio criava outra).
 */
export default function NextPhasePreview({
  tournament, modality, stageIndex, matches = [], groups = [], registrations = [],
}) {
  const isTeam = Boolean(modality?.team_config);

  const preview = useMemo(() => {
    const phases = normalizePhases(modality?.stages);
    const prevPhase = phases[stageIndex];
    const nextPhase = phases[stageIndex + 1];
    if (!prevPhase || !nextPhase) return null;

    const decididos = matches.filter((m) => CONCLUIDOS.has(m.status));
    if (decididos.length === 0) return null;

    const entrants = registrationsToEntrants(registrations, { isTeam, modality });
    // A MESMA conta da tabela e do serviço que grava (`rankedGroupsForAdvance`):
    // a prévia não reconstrói os grupos por conta própria. Americano em etapas
    // = tabela única (os grupos de cada etapa não classificam).
    const rankedGroups = rankedGroupsForAdvance({
      modality,
      tournament,
      stageIndex,
      matches,
      storedGroups: prevPhase.type === TOURNAMENT_STAGE_TYPE.AMERICANO_ETAPAS ? [] : groups,
      entrantById: new Map(entrants.map((e) => [String(e.id), e])),
    });
    if (rankedGroups.length === 0) return null;

    const { byPhase } = planDirectEntries(entrants, phases);
    return previewPhaseAdvance({
      rankedGroups,
      prevPhase,
      nextPhase,
      // Semente estável: a prévia não pode dançar a cada renderização.
      seed: `previa_${modality.id}_${stageIndex + 1}`,
      directEntrants: byPhase.get(stageIndex + 1) || [],
      isTeam,
    });
  }, [tournament, modality, stageIndex, matches, groups, registrations, isTeam]);

  if (!preview) return null;

  // Parcial: há jogo por decidir — ou, no Americano em etapas, ainda há
  // ETAPA por jogar (entre uma etapa e outra nenhum jogo está pendente, mas
  // a classificação ainda vai mudar).
  const faseEtapas = normalizePhases(modality?.stages)[stageIndex];
  const etapasFaltando = faseEtapas?.type === TOURNAMENT_STAGE_TYPE.AMERICANO_ETAPAS
    && !etapasProgress(matches, faseEtapas).completa;
  const parcial = etapasFaltando || matches.some((m) => !CONCLUIDOS.has(m.status));

  return (
    <div
      className={`rounded-md border p-2.5 text-xs ${preview.blocked
        ? 'border-amber-300 bg-amber-50 text-amber-900'
        : 'border-sky-200 bg-sky-50 text-sky-950'}`}
    >
      <div className="flex items-start gap-2">
        {preview.blocked
          ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          : <ArrowDownToLine className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />}
        <div className="min-w-0 space-y-1.5">
          <p className="font-semibold">
            {preview.blocked ? t('A próxima fase ainda não pode ser gerada') : describePhaseAdvance(preview, { isTeam })}
          </p>

          {preview.blocked && <p className="leading-snug">{preview.blocked.message}</p>}

          {preview.counts.total > 0 && (
            <div className="space-y-1">
              <Lista
                Icon={ArrowDownToLine}
                tone="text-sky-800"
                titulo={t('Classificados')}
                nomes={preview.names.qualifiers}
              />
              <Lista
                Icon={LifeBuoy}
                tone="text-emerald-800"
                titulo={t('Por repescagem')}
                nomes={preview.names.wildcards}
              />
              <Lista
                Icon={SkipForward}
                tone="text-violet-800"
                titulo={t('Entram direto')}
                nomes={preview.names.directs}
              />
            </div>
          )}

          {parcial && (
            <p className="text-[11px] leading-snug opacity-80">
              {etapasFaltando
                ? t('Ainda há etapas por jogar — esta prévia considera só as etapas já jogadas e vai mudar até a última.')
                : t('Ainda há jogos por decidir nesta fase — esta prévia considera só os resultados já lançados e vai mudar até o último jogo.')}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
