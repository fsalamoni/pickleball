import React, { Suspense, lazy, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { CalendarDays, Globe, Images, Info, Lock, MapPin, MessageSquare, Repeat, Settings, Users, Wallet } from 'lucide-react';
import { useMyMembership, useClubEvent, useEventInvites } from '@/modules/clubs/hooks/useClubs';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { CLUB_EVENT_TYPE, eventTypeLabel, isGameDayEvent, isPrivateEvent } from '@/modules/clubs/domain/constants';
import { useEventRole } from '@/modules/events/hooks/useEventManage';
import { selfEntry } from '@/modules/events/domain/seats';
import V2EventDatesPanel from '@/v2/components/clubs/V2EventDatesPanel';
import { V2SubTabs } from '@/v2/ui/V2SectionNav';
import V2EventParticipantsPanel from '@/v2/components/clubs/V2EventParticipantsPanel';
import V2EventChat from '@/v2/components/clubs/V2EventChat';
import { V2Badge, V2EmptyState, V2Skeleton, V2Surface, V2BackLink, V2Page, HERO_TITLE } from '@/v2/ui/primitives';
import { MarkdownContent } from '@/components/ui/markdown-content';
import SponsorsStrip from '@/v2/components/sponsors/SponsorsStrip';
import VenueInfo from '@/v2/components/events/venue/VenueInfo';
import { mapDirectionsUrl } from '@/core/domain/maps';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { plainTextExcerpt } from '@/core/domain/richText';
import { t, fmtData } from '@/core/i18n';
import AddToCalendarButton from '@/modules/tournament/components/AddToCalendarButton';

// O mural só baixa quando a aba abre (flag `event_wall`, docs/59 §3).
const EventWall = lazy(() => import('@/v2/components/events/EventWall'));
// O financeiro também (flag `event_finance`, docs/59 §6).
const EventFinancePanel = lazy(() => import('@/v2/components/events/finance/EventFinancePanel'));
// Os jogos do evento (flag `event_games`, docs/59 §12) moram em "Detalhes e jogos".
const EventGamesPanel = lazy(() => import('@/v2/components/events/games/EventGamesPanel'));
const ABAS = ['detalhes', 'participantes', 'conversa', 'mural', 'financeiro'];

/** O financeiro do evento com a categoria e os acompanhantes que a pessoa já disse (sugerem a escolha). */
function ClubEventFinance({ event, uid }) {
  const { data: invites = [] } = useEventInvites(event.id);
  const meu = invites.find((i) => i.user_id === uid);
  const self = meu ? selfEntry(meu) : null;
  return <EventFinancePanel alvo={{ kind: 'club_event', id: event.id }} title={event.title} party={meu?.party || []} self={self} view="participant" />;
}

function formatDateTime(value) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return fmtData(d, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export default function V2EventDetail() {
  const { clubId, eventId } = useParams();
  const { data: membership } = useMyMembership(clubId);
  const { data: event, isLoading, isError } = useClubEvent(eventId);
  // Quem organiza decide o SERVIDOR (inclui os administradores do evento, docs/59 §8).
  const papel = useEventRole(eventId);
  // A aba mora na URL (`?aba=mural`): é o link do aviso de comentário.
  const [params, setParams] = useSearchParams();
  const pedida = params.get('aba');
  // `?aba=jogos` (link dos jogos do evento) abre os detalhes, onde eles moram.
  const [tab, setTabState] = useState(ABAS.includes(pedida) ? pedida : 'detalhes');
  const setTab = (v) => {
    setTabState(v);
    const p = new URLSearchParams(params);
    if (v === 'detalhes') p.delete('aba'); else p.set('aba', v);
    setParams(p, { replace: true });
  };
  // Descrição formatada (flag `event_rich_text`, docs/59): na capa vai só um
  // resumo sem marcação; o texto formatado fica em "Sobre o evento".
  const richText = useFeatureFlag(FEATURE_FLAG.EVENT_RICH_TEXT);
  const muralOn = useFeatureFlag(FEATURE_FLAG.EVENT_WALL);
  const convitesOn = useFeatureFlag(FEATURE_FLAG.EVENT_INVITE_LINKS);
  const financeiroOn = useFeatureFlag(FEATURE_FLAG.EVENT_FINANCE);
  const jogosOn = useFeatureFlag(FEATURE_FLAG.EVENT_GAMES);
  const { user, isPlatformAdmin = false } = useAuth();

  if (isLoading) {
    return (
      <V2Page className="space-y-6">
        <V2Skeleton className="h-44 rounded-4xl" />
        <V2Skeleton className="h-72 rounded-4xl" />
      </V2Page>
    );
  }

  if (isError || !event) {
    return (
      <V2Page>
        <V2Surface>
          <V2EmptyState
            icon={membership ? CalendarDays : Lock}
            title={membership ? t('Evento não encontrado') : t('Evento indisponível')}
            description={membership
              ? t('O evento que você procura não existe ou foi removido.')
              : t('Este evento é privado ou foi removido. Você precisa de convite ou de ser membro do clube para acessá-lo.')}
            action={<Link to={membership ? `/clubes/${clubId}?tab=events` : `/clubes/${clubId}`} className="rounded-full bg-ink px-6 py-3 text-sm font-bold text-white">{membership ? t('Voltar para eventos') : t('Ir para o clube')}</Link>}
          />
        </V2Surface>
      </V2Page>
    );
  }

  const gameDay = isGameDayEvent(event.type);
  const showGames = gameDay || event.type === CLUB_EVENT_TYPE.TOURNAMENT;
  const isPrivate = isPrivateEvent(event);
  const when = formatDateTime(event.starts_at);

  const tabs = [
    { value: 'detalhes', label: jogosOn ? t('Detalhes e jogos') : showGames ? t('Detalhes e dias de jogo') : t('Detalhes e datas'), icon: Info },
    { value: 'participantes', label: t('Participantes'), icon: Users },
    { value: 'conversa', label: t('Conversa'), icon: MessageSquare },
    // O mural é escolha de quem organiza (`wall_on`, gravado pelo servidor; liga-se em "Gerir evento").
    ...(muralOn && event.wall_on === true ? [{ value: 'mural', label: t('Mural'), icon: Images, dica: 'evento-mural-aba' }] : []),
  ];
  // A aba aparece só depois que a organização liga o financeiro (`finance_on`,
  // gravado pelo servidor); configurar e o caixa ficam em "Gerir evento".
  const financeiroVisivel = financeiroOn && event.finance_on === true;
  // "Gerir evento" (docs/59 §8): a administração fica FORA desta página. Sem a
  // resposta do servidor, quem criou e quem administra o clube ainda chegam lá.
  const organizaAqui = user?.uid === event.created_by || membership?.role === 'admin' || isPlatformAdmin === true;
  const gere = papel.data ? papel.data.organizer === true || papel.data.treasurer === true || Boolean(papel.data.staff) : organizaAqui;
  if (financeiroVisivel) tabs.push({ value: 'financeiro', label: t('Financeiro'), icon: Wallet, dica: 'evento-financeiro-aba' });
  const abaAtiva = (tab === 'mural' && !(muralOn && event.wall_on === true)) || (tab === 'financeiro' && !financeiroVisivel) ? 'detalhes' : tab;

  return (
    <V2Page>
      <V2BackLink to={`/clubes/${clubId}?tab=events`} className="mb-5">{t('Voltar para eventos')}</V2BackLink>

      {/* Hero */}
      <div className="relative overflow-hidden rounded-4xl bg-mesh p-8 shadow-organic">
        <div className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <V2Badge tone="acid">{eventTypeLabel(event.type)}</V2Badge>
              <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1 text-xs font-bold text-white">
                {isPrivate ? <Lock className="h-3 w-3" /> : <Globe className="h-3 w-3" />} {isPrivate ? t('Privado') : t('Público')}
              </span>
              {event.recurring && <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1 text-xs font-bold text-white"><Repeat className="h-3 w-3" /> {t('Recorrente')}</span>}
            </div>
            <h1 className={`mt-3 ${HERO_TITLE}`}>{event.title}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gray-300">
              {when && <span className="inline-flex items-center gap-1"><CalendarDays className="h-4 w-4" /> {when}</span>}
              {event.location && <span className="inline-flex items-center gap-1"><MapPin className="h-4 w-4" /> {event.location}</span>}
            </div>
            {convitesOn && (when || event.location) && (
              <div className="mt-3 flex flex-wrap gap-2">
                {when && (
                  <AddToCalendarButton
                    variant="ghost"
                    label={t('Adicionar à agenda')}
                    className="border-white/20 bg-white/10 text-white hover:border-white/40"
                    event={{
                      uid: `club-event-${event.id}@picklerush`,
                      start: new Date(event.starts_at),
                      title: event.title,
                      location: event.location || '',
                      url: `${window.location.origin}/clubes/${clubId}/eventos/${event.id}`,
                    }}
                  />
                )}
                {event.location && (
                  <a
                    href={mapDirectionsUrl(event.location)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-9 items-center gap-1 rounded-full border border-white/20 bg-white/10 px-4 text-sm font-bold text-white hover:border-white/40 coarse:min-h-11"
                  >
                    <MapPin className="h-4 w-4" /> {t('Como chegar')}
                  </a>
                )}
              </div>
            )}
          </div>
          {gere && (
            <Link
              to={`/clubes/${clubId}/eventos/${event.id}/gerir`}
              data-dica="evento-gerir"
              className="inline-flex min-h-9 shrink-0 items-center gap-1.5 self-start rounded-full border border-white/20 bg-white/10 px-4 text-sm font-bold text-white hover:border-white/40 coarse:min-h-11"
            >
              <Settings className="h-4 w-4" aria-hidden="true" /> {t('Gerir evento')}
            </Link>
          )}
        </div>
        {event.description && (richText
          ? <p className="relative z-10 mt-4 max-w-2xl text-sm leading-7 text-gray-300">{plainTextExcerpt(event.description, 220)}</p>
          : <p className="relative z-10 mt-4 max-w-2xl whitespace-pre-wrap text-sm leading-7 text-gray-300">{event.description}</p>)}
      </div>

      {/* Tabs */}
      <div className="mt-6">
        <V2SubTabs tabs={tabs} activeValue={abaAtiva} onSelect={(aba) => setTab(aba.value)} />
      </div>

      <div className="mt-6">
        {abaAtiva === 'detalhes' && (
          <>
            {event.description && (
              <V2Surface className="mb-4">
                <h3 className="font-display text-base font-bold text-ink">{t('Sobre o evento')}</h3>
                {richText
                  ? <MarkdownContent preserveBreaks className="mt-2">{event.description}</MarkdownContent>
                  : <p className="mt-1 whitespace-pre-wrap text-sm leading-7 text-gray-600">{event.description}</p>}
              </V2Surface>
            )}
            <SponsorsStrip doc={event} className="mb-4" />
            <VenueInfo doc={event} fallback={{ name: event.location }} className="mb-4" />
            {jogosOn ? (
              <Suspense fallback={<V2Skeleton className="h-72 rounded-4xl" />}>
                <EventGamesPanel event={event} clubId={clubId} />
              </Suspense>
            ) : (
              <V2EventDatesPanel event={event} clubId={clubId} showGames={showGames} gerir={false} />
            )}
          </>
        )}
        {abaAtiva === 'participantes' && <V2EventParticipantsPanel event={event} clubId={clubId} />}
        {abaAtiva === 'conversa' && <V2EventChat eventId={eventId} />}
        {abaAtiva === 'mural' && (
          <Suspense fallback={<V2Skeleton className="h-40 rounded-4xl" />}>
            <EventWall alvo={{ kind: 'club_event', id: eventId }} />
          </Suspense>
        )}
        {abaAtiva === 'financeiro' && (
          <Suspense fallback={<V2Skeleton className="h-40 rounded-4xl" />}>
            <ClubEventFinance event={event} uid={user?.uid} />
          </Suspense>
        )}
      </div>

    </V2Page>
  );
}
