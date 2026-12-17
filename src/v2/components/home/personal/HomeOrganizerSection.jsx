/**
 * "Torneios que você organiza" — o que pede trabalho, com o próximo passo.
 *
 * Rascunho, inscrições abertas, hora do sorteio, acontecendo — e o
 * "esquecido" (data de fim vencida sem encerrar), que é justamente o que o
 * organizador precisa ver. Torneio encerrado não aparece.
 *
 * Com `events_for_all` ligada, os EVENTOS que a pessoa organiza entram
 * embaixo (`organizerEventsView`, a mesma conta da Minha área), com a
 * própria consulta e o próprio erro — um não esconde o outro. O torneio que
 * vive num evento abre na gestão do evento (`eventTournamentLinks`).
 */
import React, { useMemo } from 'react';
import { CalendarDays, ClipboardList, Plus, Trophy } from 'lucide-react';
import { V2ErrorState, V2Skeleton } from '@/v2/ui/primitives';
import { TOURNAMENT_PHASE, TOURNAMENT_PHASE_LABEL } from '@/modules/home/domain/freshness';
import { managedTournamentsForHome, organizerHint, periodoTexto } from '@/modules/home/domain/homeTournaments';
import { HomeAction, HomeEmpty, HomeRow, HomeSection } from './HomeSection';
import { t, fmtData } from '@/core/i18n';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { usePersonEventList } from '@/modules/events/hooks/usePersonEvents';
import { organizerEventsView } from '@/modules/events/domain/personEvent';
import { eventTournamentLinks } from '@/modules/events/domain/eventGames';

const TOM = {
  [TOURNAMENT_PHASE.LIVE]: 'acid',
  [TOURNAMENT_PHASE.STALE]: 'amber',
  [TOURNAMENT_PHASE.OPEN]: 'green',
  [TOURNAMENT_PHASE.UPCOMING]: 'blue',
  [TOURNAMENT_PHASE.DRAFT]: 'neutral',
};

function HomeOrganizerEvents() {
  const q = usePersonEventList('mine');
  const v = useMemo(() => organizerEventsView(q.data), [q.data]);
  if (q.isPending) return <V2Skeleton lines={2} />;
  if (q.isError) {
    return <V2ErrorState inline title={t('Não carregou os seus eventos')} description={t('Os seus eventos continuam lá.')} onRetry={() => q.refetch()} />;
  }
  if (v.proximos.length === 0) return null;
  return (
    <div className="space-y-1">
      <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t('Eventos que organizo')}</p>
      <ul className="space-y-1">
        {v.proximos.slice(0, 3).map((e) => (
          <li key={e.id}>
            <HomeRow
              to={`/eventos/${e.id}/gerir`}
              icon={CalendarDays}
              title={e.title}
              subtitle={[
                e.starts_ms ? fmtData(e.starts_ms, { dateStyle: 'medium', timeStyle: 'short' }) : '',
                e.status === 'draft' ? t('Em rascunho: publique quando estiver pronto') : t('{n} vão', { n: e.going_count || 0 }),
              ].filter(Boolean).join(' · ')}
              highlight={e.status === 'draft'}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function HomeOrganizerSection({ reason, hoje, meus = [], meusQ }) {
  const lista = useMemo(() => managedTournamentsForHome(meus, hoje), [meus, hoje]);
  const eventosOn = useFeatureFlag(FEATURE_FLAG.EVENTS_FOR_ALL);

  return (
    <HomeSection
      id="organizar"
      icon={ClipboardList}
      title={t('Torneios que você organiza')}
      reason={reason}
      action={{ to: '/perfil/torneios', label: t('Todos') }}
    >
      {meusQ?.isLoading ? (
        <V2Skeleton lines={3} />
      ) : meusQ?.isError ? (
        <V2ErrorState inline title={t('Não carregou os seus torneios')} description={t('Os seus torneios continuam lá.')} onRetry={meusQ.refetch} />
      ) : lista.length === 0 ? (
        <HomeEmpty icon={Trophy} actions={<HomeAction to="/torneios/criar" primary><Plus className="h-3.5 w-3.5" aria-hidden="true" /> {t('Criar torneio')}</HomeAction>}>
          {t('Nenhum torneio seu em andamento. Monte o próximo em poucos passos.')}
        </HomeEmpty>
      ) : (
        <div className="space-y-3">
          <ul className="space-y-1">
            {lista.slice(0, 4).map(({ tournament: tor, phase }) => (
              <li key={tor.id}>
                <HomeRow
                  to={eventTournamentLinks(tor)?.manage || `/torneios/${tor.id}/gerenciar`}
                  icon={Trophy}
                  title={tor.name}
                  subtitle={[organizerHint(phase), periodoTexto(tor, hoje)].filter(Boolean).join(' · ')}
                  badge={t(TOURNAMENT_PHASE_LABEL[phase])}
                  badgeTone={TOM[phase]}
                  highlight={phase === TOURNAMENT_PHASE.STALE}
                />
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <HomeAction to="/torneios/criar" primary><Plus className="h-3.5 w-3.5" aria-hidden="true" /> {t('Criar torneio')}</HomeAction>
          </div>
        </div>
      )}
      {eventosOn && <div className="mt-4"><HomeOrganizerEvents /></div>}
    </HomeSection>
  );
}
