/**
 * GERIR EVENTO (docs/59 §8) — a administração do evento de clube, FORA da
 * página pública (`/clubes/:clubId/eventos/:eventId`). Lá fica o que quem
 * participa usa (detalhes, a própria resposta, conversa, mural, o próprio
 * pagamento); aqui, o que a organização faz: dados do evento, datas,
 * participantes (visibilidade, vagas, convite por link, tirar da lista),
 * administradores, o financeiro inteiro e, com `event_operations`, a operação
 * do dia (presença, avisos e lembretes, tarefas, duplicar — docs/59 §9).
 *
 * Quem entra é decidido pelo SERVIDOR (`useEventRole`): o documento do evento
 * é gravável por quem participa e não diz quem organiza. Tesoureiro vê só o
 * financeiro; quem é da equipe (docs/65 §4), Equipe e Tarefas — mesmo sem ser
 * do clube. A aba mora na URL (`?aba=`), contrato do aviso ao administrador.
 */
import React, { Suspense, lazy, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Bell, CalendarDays, Copy, ExternalLink, Handshake, Info, LayoutDashboard, ListChecks, Lock, MapPin, Pencil, ShieldCheck, Swords, UserCheck, Users, UsersRound, Wallet } from 'lucide-react';
import { useClubEvent } from '@/modules/clubs/hooks/useClubs';
import { useEventOps, useEventRole } from '@/modules/events/hooks/useEventManage';
import { tabsShown } from '@/modules/events/domain/eventPanel';
import { eventManageTabsWithGames, resolveManageTab } from '@/modules/events/domain/manage';
import { CLUB_EVENT_TYPE, eventTypeLabel, isGameDayEvent, isPrivateEvent } from '@/modules/clubs/domain/constants';
import { EventFormDialog } from '@/modules/clubs/components/EventFormDialog';
import V2EventDatesPanel from '@/v2/components/clubs/V2EventDatesPanel';
import V2EventParticipantsPanel from '@/v2/components/clubs/V2EventParticipantsPanel';
import { V2SubTabs } from '@/v2/ui/V2SectionNav';
import { V2Badge, V2Button, V2EmptyState, V2ErrorState, V2PageHeader, V2Skeleton, V2Surface, V2Page } from '@/v2/ui/primitives';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { plainTextExcerpt } from '@/core/domain/richText';
import { t, fmtData } from '@/core/i18n';

const EventPanel = lazy(() => import('@/v2/components/events/panel/EventPanel'));
const EventAdminsPanel = lazy(() => import('@/v2/components/events/EventAdminsPanel'));
const EventToolsCard = lazy(() => import('@/v2/components/events/EventToolsCard'));
const EventFinancePanel = lazy(() => import('@/v2/components/events/finance/EventFinancePanel'));
const EventCheckinPanel = lazy(() => import('@/v2/components/events/ops/EventCheckinPanel'));
const EventNoticesPanel = lazy(() => import('@/v2/components/events/ops/EventNoticesPanel'));
const EventTasksPanel = lazy(() => import('@/v2/components/events/ops/EventTasksPanel'));
const EventTeamPanel = lazy(() => import('@/v2/components/events/team/EventTeamPanel'));
const EventTasksBoard = lazy(() => import('@/v2/components/events/team/EventTasksBoard'));
const EventDuplicateDialog = lazy(() => import('@/v2/components/events/ops/EventDuplicateDialog'));
const EventPartnersPanel = lazy(() => import('@/v2/components/events/partners/EventPartnersPanel'));
const EventVenuePanel = lazy(() => import('@/v2/components/events/venue/EventVenuePanel'));
const EventGamesPanel = lazy(() => import('@/v2/components/events/games/EventGamesPanel'));
const EventTabsChoice = lazy(() => import('@/v2/components/events/panel/EventTabsChoice'));

// A âncora de cada aba é escrita por extenso: as dicas guiadas conferem que ela existe (`dicas.test.js`).
const ROTULOS = {
  // O painel do evento (docs/65 §4.4): os cartões de cada ferramenta ligada.
  painel: { label: 'Painel', icon: LayoutDashboard, dica: 'evento-gerir-painel' },
  geral: { label: 'Dados do evento', icon: Info, dica: 'evento-gerir-geral' },
  datas: { label: 'Datas', icon: CalendarDays, dica: 'evento-gerir-datas' },
  // Com os jogos do evento (flag `event_games`, docs/59 §12) a aba Datas vira Jogos.
  jogos: { label: 'Jogos', icon: Swords, dica: 'evento-gerir-jogos' },
  participantes: { label: 'Participantes', icon: Users, dica: 'evento-gerir-participantes' },
  // A equipe e o quadro de tarefas (docs/65 §4): quem é da equipe também entra.
  equipe: { label: 'Equipe', icon: UsersRound, dica: 'evento-gerir-equipe' },
  presenca: { label: 'Presença', icon: UserCheck, dica: 'evento-gerir-presenca' },
  avisos: { label: 'Avisos', icon: Bell, dica: 'evento-gerir-avisos' },
  tarefas: { label: 'Tarefas', icon: ListChecks, dica: 'evento-gerir-tarefas' },
  administradores: { label: 'Administradores', icon: ShieldCheck, dica: 'evento-gerir-administradores' },
  financeiro: { label: 'Financeiro', icon: Wallet, dica: 'evento-gerir-financeiro' },
  parceiros: { label: 'Parceiros', icon: Handshake, dica: 'evento-gerir-parceiros' },
  local: { label: 'Local', icon: MapPin, dica: 'evento-gerir-local' },
};

function quando(value) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : fmtData(d, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export default function V2EventManage() {
  const { clubId, eventId } = useParams();
  const evento = useClubEvent(eventId);
  const papel = useEventRole(eventId);
  const adminsOn = useFeatureFlag(FEATURE_FLAG.EVENT_ADMINS);
  const financeOn = useFeatureFlag(FEATURE_FLAG.EVENT_FINANCE);
  const opsOn = useFeatureFlag(FEATURE_FLAG.EVENT_OPERATIONS);
  const partnersOn = useFeatureFlag(FEATURE_FLAG.EVENT_PARTNERS);
  const venueOn = useFeatureFlag(FEATURE_FLAG.EVENT_VENUE);
  const gamesOn = useFeatureFlag(FEATURE_FLAG.EVENT_GAMES);
  const [editOpen, setEditOpen] = useState(false);
  const [dupOpen, setDupOpen] = useState(false);
  const [params, setParams] = useSearchParams();
  const publica = `/clubes/${clubId}/eventos/${eventId}`;
  // As abas que quem organiza desligou neste evento (docs/65 §7.4).
  const opsQ = useEventOps(eventId, { enabled: Boolean(papel.data?.organizer) && opsOn });
  const desligadas = opsQ.data?.tabs_off || [];

  if (evento.isLoading || papel.isLoading) {
    return (
      <V2Page className="space-y-6">
        <V2Skeleton className="h-24 rounded-4xl" />
        <V2Skeleton className="h-72 rounded-4xl" />
      </V2Page>
    );
  }
  // Quem é só da EQUIPE (docs/65 §4) pode não ser do clube e não ler o
  // documento do evento: a Equipe e as Tarefas vêm do servidor, e o título também.
  // Quem é da equipe e virou tesoureiro pela função (docs/65 §8.4) também pode ser de fora do clube.
  const soEquipe = Boolean(papel.data?.staff) && !papel.data?.organizer;
  if (papel.isError || (evento.isError && !soEquipe)) {
    return (
      <V2Page>
        <V2ErrorState
          title={t('Não foi possível abrir a gestão do evento')}
          description={t('A conexão falhou. O evento continua lá.')}
          onRetry={() => { evento.refetch(); papel.refetch(); }}
        />
      </V2Page>
    );
  }
  const event = evento.data || (soEquipe ? { id: eventId, title: papel.data.title || t('Evento') } : null);
  const todas = event ? eventManageTabsWithGames(papel.data, { adminsOn, financeOn, opsOn, gamesOn, partnersOn, venueOn }) : [];
  const abas = papel.data?.organizer ? tabsShown(todas, desligadas) : todas;
  if (!event || abas.length === 0) {
    return (
      <V2Page>
        <V2Surface>
          <V2EmptyState
            icon={Lock}
            title={t('Área da organização do evento')}
            description={t('Só quem organiza o evento (e, no financeiro, os tesoureiros) abre esta área.')}
            action={<Link to={publica} className="rounded-full bg-ink px-6 py-3 text-sm font-bold text-white">{t('Ver o evento')}</Link>}
          />
        </V2Surface>
      </V2Page>
    );
  }

  const pedida = params.get('aba');
  const aba = resolveManageTab(pedida, abas);
  const setAba = (v) => {
    const p = new URLSearchParams(params);
    if (v === abas[0]) p.delete('aba'); else p.set('aba', v);
    setParams(p, { replace: true });
  };
  const showGames = isGameDayEvent(event.type) || event.type === CLUB_EVENT_TYPE.TOURNAMENT;
  const when = quando(event.starts_at);

  return (
    <V2Page>
      <V2PageHeader
        voltarPara={publica}
        voltarLabel={t('Ver a página do evento')}
        title={event.title}
        subtitle={t('Gerir evento: o que a organização faz. Quem participa usa a página do evento.')}
      />

      <V2SubTabs
        tabs={abas.map((v) => ({ value: v, label: t(ROTULOS[v].label), icon: ROTULOS[v].icon, dica: ROTULOS[v].dica }))}
        activeValue={aba}
        onSelect={(x) => setAba(x.value)}
      />

      <div className="mt-6 space-y-4">
        {aba === 'painel' && (
          <Suspense fallback={<V2Skeleton className="h-40 rounded-4xl" />}>
            <EventPanel alvo={{ kind: 'club_event', id: event.id }} event={event} abas={abas} financeOn={financeOn} onGo={setAba} />
          </Suspense>
        )}
        {aba === 'geral' && (
          <V2Surface className="space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap gap-2">
                  <V2Badge tone="acid">{eventTypeLabel(event.type)}</V2Badge>
                  <V2Badge tone="neutral">{isPrivateEvent(event) ? t('Privado') : t('Público')}</V2Badge>
                </div>
                {when && <p className="text-sm text-gray-600">{when}</p>}
                {event.location && <p className="text-sm text-gray-600">{event.location}</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                <V2Button type="button" size="sm" onClick={() => setEditOpen(true)}>
                  <Pencil className="h-4 w-4" /> {t('Editar evento')}
                </V2Button>
                {opsOn && (
                  <V2Button type="button" size="sm" variant="ghost" onClick={() => setDupOpen(true)} data-dica="evento-duplicar">
                    <Copy className="h-4 w-4" aria-hidden="true" /> {t('Duplicar')}
                  </V2Button>
                )}
              </div>
            </div>
            {event.description && <p className="text-sm leading-6 text-gray-600">{plainTextExcerpt(event.description, 280)}</p>}
            <Link to={publica} className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-ink hover:underline">
              <ExternalLink className="h-4 w-4" aria-hidden="true" /> {t('Ver como quem participa')}
            </Link>
          </V2Surface>
        )}
        {aba === 'geral' && (
          <Suspense fallback={null}>
            <EventToolsCard event={event} abas={abas} onGo={setAba} />
            {opsQ.isSuccess && (
              <div className="mt-4">
                <EventTabsChoice alvo={{ kind: 'club_event', id: event.id }} abas={todas} off={desligadas} rotuloDe={(a) => t(ROTULOS[a].label)} />
              </div>
            )}
          </Suspense>
        )}
        {aba === 'datas' && <V2EventDatesPanel event={event} clubId={clubId} showGames={showGames} gerir />}
        {aba === 'jogos' && (
          <Suspense fallback={<V2Skeleton className="h-72 rounded-4xl" />}>
            <EventGamesPanel event={event} clubId={clubId} gerir />
          </Suspense>
        )}
        {aba === 'participantes' && <V2EventParticipantsPanel event={event} clubId={clubId} gestao />}
        {['presenca', 'avisos'].includes(aba) && (
          <V2Surface>
            <Suspense fallback={<V2Skeleton className="h-40 rounded-3xl" />}>
              {aba === 'presenca' && <EventCheckinPanel event={event} staff={!papel.data?.organizer} financeOn={financeOn && event.finance_on === true && Boolean(papel.data?.organizer || papel.data?.treasurer)} />}
              {aba === 'avisos' && <EventNoticesPanel event={event} financeOn={financeOn && event.finance_on === true} />}
            </Suspense>
          </V2Surface>
        )}
        {['equipe', 'tarefas'].includes(aba) && (
          <Suspense fallback={<V2Skeleton className="h-40 rounded-3xl" />}>
            {aba === 'equipe' && <EventTeamPanel alvo={{ kind: 'club_event', id: event.id }} />}
            {aba === 'tarefas' && <EventTasksBoard alvo={{ kind: 'club_event', id: event.id }} legacy={<EventTasksPanel event={event} />} />}
          </Suspense>
        )}
        {aba === 'administradores' && (
          <V2Surface>
            <Suspense fallback={<V2Skeleton className="h-24 rounded-3xl" />}>
              <EventAdminsPanel event={event} role={papel.data} />
            </Suspense>
          </V2Surface>
        )}
        {aba === 'financeiro' && (
          <Suspense fallback={<V2Skeleton className="h-40 rounded-4xl" />}>
            <EventFinancePanel alvo={{ kind: 'club_event', id: event.id }} title={event.title} view="staff" />
          </Suspense>
        )}
        {aba === 'parceiros' && (
          <Suspense fallback={<V2Skeleton className="h-40 rounded-4xl" />}>
            <EventPartnersPanel alvo={{ kind: 'club_event', id: event.id }} title={event.title} financeOn={financeOn} onGo={setAba} />
          </Suspense>
        )}
        {aba === 'local' && (
          <Suspense fallback={<V2Skeleton className="h-40 rounded-4xl" />}>
            <EventVenuePanel alvo={{ kind: 'club_event', id: event.id }} partnersOn={partnersOn} onGo={setAba} />
          </Suspense>
        )}
      </div>

      <EventFormDialog clubId={clubId} event={event} open={editOpen} onClose={() => setEditOpen(false)} />
      {dupOpen && (
        <Suspense fallback={null}>
          <EventDuplicateDialog event={event} clubId={clubId} open={dupOpen} onClose={() => setDupOpen(false)} />
        </Suspense>
      )}
    </V2Page>
  );
}
