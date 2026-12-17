/**
 * Uma modalidade do torneio do evento, para quem ACOMPANHA (docs/59 §12):
 * classificação e jogos — as mesmas peças da página da modalidade, sem
 * nenhum comando (lançar e sortear é da gestão do evento).
 */
import React, { useState } from 'react';
import { isDefaultSport, sportLabel, sportOf } from '@/core/domain/sports';
import { Link } from 'react-router-dom';
import { ExternalLink } from 'lucide-react';
import { V2ModalityMatches } from '@/v2/components/tournament/V2MatchesBlock';
import { V2ModalityRanking } from '@/v2/components/tournament/V2RankingBlock';
import TeamModalityView from '@/v2/components/tournament/TeamModalityView';
import { V2Surface } from '@/v2/ui/primitives';
import {
  MODALITY_FORMAT_LABELS, GENDER_CATEGORY_LABELS,
} from '@/modules/tournament/domain/constants';
import { ageCategoryText } from '@/modules/tournament/domain/tournamentLists';
import { cn } from '@/core/lib/utils';
import { t } from '@/core/i18n';
import { modalityLevelLabel } from '@/modules/tournament/domain/modalityLevel';

export default function EventModalityView({ tournament, modality }) {
  const [aba, setAba] = useState('classificacao');
  const isTeam = !!modality.team_config;
  const badges = [
    ...(isDefaultSport(modality) ? [] : [sportLabel(sportOf(modality))]),
    isTeam ? t('Equipes') : MODALITY_FORMAT_LABELS[modality.format],
    modalityLevelLabel(modality),
    GENDER_CATEGORY_LABELS[modality.gender_category],
    ageCategoryText(modality),
  ].filter(Boolean);
  const abas = [
    { value: 'classificacao', label: t('Classificação') },
    { value: 'jogos', label: t('Jogos') },
  ];

  return (
    <V2Surface className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h4 className="font-display text-base font-bold text-ink">{modality.name}</h4>
          {badges.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {badges.map((b) => <span key={b} className="rounded-full bg-paper px-2.5 py-1 text-xs font-semibold text-gray-600">{b}</span>)}
            </div>
          )}
        </div>
        <Link
          to={`/torneios/${tournament.id}/modalidades/${modality.id}`}
          className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-ink hover:underline"
        >
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /> {t('Abrir a modalidade')}
        </Link>
      </div>

      {isTeam ? (
        <TeamModalityView tournament={tournament} modality={modality} isAdmin={false} />
      ) : (
        <>
          <div className="inline-flex gap-1 rounded-full border border-gray-100 bg-paper-pure p-1" role="tablist" aria-label={t('Ver')}>
            {abas.map((a) => (
              <button
                key={a.value}
                type="button"
                role="tab"
                aria-selected={aba === a.value}
                onClick={() => setAba(a.value)}
                className={cn('min-h-11 rounded-full px-4 text-sm font-semibold transition-colors', aba === a.value ? 'bg-ink text-white' : 'text-gray-500 hover:text-ink')}
              >
                {a.label}
              </button>
            ))}
          </div>
          {aba === 'classificacao'
            ? <V2ModalityRanking modality={modality} />
            : <V2ModalityMatches tournament={tournament} modality={modality} isAdmin={false} />}
        </>
      )}
    </V2Surface>
  );
}
