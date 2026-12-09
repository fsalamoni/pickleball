/**
 * JOGOS DO EVENTO DE CLUBE (docs/59 §12, flag `event_games`).
 *
 * Um evento tem quantos jogos a organização quiser, com os participantes
 * dele: DIAS DE JOGO (o módulo de dia de jogo, um por data — os jogadores
 * lançam placar e chamam jogos como sempre) e as MODALIDADES de um torneio do
 * evento (o torneio da plataforma, com chaves, resultados e ranking — só a
 * organização mexe).
 *
 * `gerir`: a aba "Jogos" de "Gerir evento" — "Novo jogo", a configuração de
 * cada dia e o painel inteiro do torneio. Sem `gerir`: a página do evento,
 * para acompanhar (dias de jogo, classificação e jogos de cada modalidade) e
 * o telão.
 */
import React, { lazy, Suspense, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Camera, CalendarDays, ExternalLink, MonitorPlay, Plus, Sparkles, Swords, Trophy } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import V2EventDatesPanel from '@/v2/components/clubs/V2EventDatesPanel';
import { V2Badge, V2Button, V2EmptyState, V2ErrorState, V2Skeleton, V2Surface } from '@/v2/ui/primitives';
import { CLUB_EVENT_TYPE, isGameDayEvent } from '@/modules/clubs/domain/constants';
import { useEventDates } from '@/modules/clubs/hooks/useClubs';
import { isModularEventDate } from '@/modules/games/domain/clubGameDay';
import { EVENT_GAME_KIND } from '@/modules/events/domain/eventGames';
import {
  useCreateEventTournament, useEventPlayerPool, useEventTournament, useEventTournamentAccess,
} from '@/modules/events/hooks/useEventGames';
import { useModalities, useTournament } from '@/modules/tournament/hooks/useTournament';
import { RegistrationPeopleContext } from '@/modules/tournament/components/registrationPeople';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { cn } from '@/core/lib/utils';
import { t, tk } from '@/core/i18n';

// O painel do torneio e as visões das modalidades são pesados: só baixam
// quando o evento TEM torneio.
const V2TournamentAdminPanel = lazy(() => import('@/v2/components/tournament/V2TournamentAdminPanel'));
const EventPlannerDialog = lazy(() => import('@/v2/components/events/planner/EventPlannerDialog'));
const EventModalityView = lazy(() => import('@/v2/components/events/games/EventModalityView'));

const OPCOES = [
  {
    kind: EVENT_GAME_KIND.GAME_DAY, icon: Swords, title: tk('Dia de jogo'),
    body: tk('Uma data com sorteio de partidas, placar, ranking do dia e telão. Os próprios jogadores lançam os resultados e chamam os próximos jogos.'),
  },
  {
    kind: EVENT_GAME_KIND.MODALITY, icon: Trophy, title: tk('Modalidade de torneio'),
    body: tk('Simples, duplas ou equipes, com grupos, chaves, resultados e a classificação da modalidade. Só a organização inscreve e lança.'),
  },
  {
    kind: EVENT_GAME_KIND.DATE, icon: CalendarDays, title: tk('Só uma data'),
    body: tk('Local, horário e a presença de cada um, sem jogos. Dá para organizar jogos nela depois.'),
  },
];

function NewGameDialog({ open, onClose, onPick, busy }) {
  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v && !busy) onClose(); }}>
      <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto">
        <DialogTitle>{t('Novo jogo')}</DialogTitle>
        <DialogDescription>{t('Escolha o que vai acontecer. Quem joga sai dos participantes do evento.')}</DialogDescription>
        <div className="mt-4 grid gap-3">
          {OPCOES.map(({ kind, icon: Icon, title, body }) => (
            <button
              key={kind}
              type="button"
              disabled={busy}
              onClick={() => onPick(kind)}
              data-dica={`evento-novo-jogo-${kind}`}
              className="flex min-h-11 items-start gap-3 rounded-2xl border border-gray-100 bg-white p-4 text-left transition-colors hover:border-ink/30 hover:bg-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink disabled:opacity-60"
            >
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-paper text-ink"><Icon className="h-5 w-5" aria-hidden="true" /></span>
              <span className="min-w-0">
                <span className="block font-display text-base font-bold text-ink">{t(title)}</span>
                <span className="mt-0.5 block text-sm leading-6 text-gray-500">{t(body)}</span>
              </span>
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function SectionTitle({ icon: Icon, title, description, children }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h3 className="flex items-center gap-2 font-display text-lg font-bold text-ink">
          <Icon className="h-5 w-5 text-gray-500" aria-hidden="true" /> {title}
        </h3>
        {description && <p className="mt-1 text-sm text-gray-500">{description}</p>}
      </div>
      {children}
    </div>
  );
}

/** O torneio do evento na GESTÃO: o painel inteiro do torneio, com os participantes do evento na inscrição. */
function TournamentManage({ event, tournament, novaModalidade }) {
  const { isPlatformAdmin = false } = useAuth();
  // O servidor acerta a equipe do torneio com quem organiza o evento antes de
  // a tela oferecer as ferramentas (sem isso as gravações seriam recusadas).
  const acesso = useEventTournamentAccess(event.id);
  const pool = useEventPlayerPool(event.id);
  const pessoas = useMemo(
    () => ({ label: t('Participantes do evento'), people: pool.people, isLoading: pool.isLoading, isError: pool.isError }),
    [pool.people, pool.isLoading, pool.isError],
  );
  if (acesso.isLoading && !isPlatformAdmin) return <V2Skeleton className="h-64 rounded-4xl" />;
  if (acesso.isError && !isPlatformAdmin) {
    return (
      <V2ErrorState
        title={t('Não foi possível abrir o torneio do evento')}
        description={t('A conexão falhou. As modalidades continuam lá.')}
        onRetry={() => acesso.refetch()}
      />
    );
  }
  return (
    <RegistrationPeopleContext.Provider value={pessoas}>
      <Suspense fallback={<V2Skeleton className="h-64 rounded-4xl" />}>
        <V2TournamentAdminPanel tournament={tournament} embedded initialTab="modalidades" novaModalidade={novaModalidade} />
      </Suspense>
    </RegistrationPeopleContext.Provider>
  );
}

/** O torneio do evento na PÁGINA do evento: cada modalidade com a classificação e os jogos. */
function TournamentPublic({ tournament }) {
  const { data: modalities = [], isLoading, isError, refetch } = useModalities(tournament.id);
  const [escolhida, setEscolhida] = useState(null);
  if (isLoading) return <V2Skeleton className="h-40 rounded-4xl" />;
  if (isError) {
    return <V2ErrorState inline title={t('Não foi possível carregar as modalidades')} onRetry={refetch} />;
  }
  if (modalities.length === 0) {
    return <p className="text-sm text-gray-500">{t('A organização ainda não abriu as modalidades do torneio.')}</p>;
  }
  const atual = modalities.find((m) => m.id === escolhida) || modalities[0];
  return (
    <div className="space-y-4">
      {modalities.length > 1 && (
        <div className="flex flex-wrap gap-2" role="tablist" aria-label={t('Modalidades do torneio')}>
          {modalities.map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={m.id === atual.id}
              onClick={() => setEscolhida(m.id)}
              className={cn(
                'min-h-11 rounded-full px-4 text-sm font-semibold transition-colors',
                m.id === atual.id ? 'bg-ink text-white' : 'border border-gray-100 bg-white text-gray-600 hover:text-ink',
              )}
            >
              {m.name}
            </button>
          ))}
        </div>
      )}
      <Suspense fallback={<V2Skeleton className="h-40 rounded-4xl" />}>
        <EventModalityView key={atual.id} tournament={tournament} modality={atual} />
      </Suspense>
    </div>
  );
}

export default function EventGamesPanel({ event, clubId, gerir = false }) {
  const torneio = useEventTournament(event);
  // O documento vivo do torneio (a mesma chave do painel do torneio, que a
  // invalida a cada mudança); a lista do evento só diz QUAL é.
  const vivo = useTournament(torneio.tournament?.id);
  const criar = useCreateEventTournament(event.id);
  const linhasOn = useFeatureFlag(FEATURE_FLAG.LINE_CONTROL);
  const plannerOn = useFeatureFlag(FEATURE_FLAG.FORMAT_PLANNER);
  const [sugerir, setSugerir] = useState(false);
  const [escolher, setEscolher] = useState(false);
  const [novaData, setNovaData] = useState(null);
  const [novaModalidade, setNovaModalidade] = useState(0);
  const showGames = isGameDayEvent(event.type) || event.type === CLUB_EVENT_TYPE.TOURNAMENT;
  const tournament = torneio.tournament ? (vivo.data || torneio.tournament) : null;
  const telao = `/clubes/${clubId}/eventos/${event.id}/telao`;
  // A mesma consulta do painel de datas (cache): o telão só é oferecido a
  // quem acompanha quando há o que mostrar nele.
  const { data: datas = [] } = useEventDates(event.id);
  const temJogos = Boolean(tournament) || datas.some(isModularEventDate);
  // Na página do evento, a seção do torneio só aparece quando ele existe (ou
  // quando não deu para saber — aí se diz que falhou).
  const mostraTorneio = gerir || torneio.isLoading || torneio.isError || Boolean(tournament);

  const escolherTipo = async (kind) => {
    if (kind !== EVENT_GAME_KIND.MODALITY) {
      setNovaData((n) => ({ kind, n: (n?.n || 0) + 1 }));
      setEscolher(false);
      return;
    }
    try {
      if (!tournament) await criar.mutateAsync();
      setNovaModalidade((n) => n + 1);
      setEscolher(false);
    } catch (err) {
      toast.error(err.message || t('Não foi possível criar o torneio do evento.'));
    }
  };

  return (
    <div className="space-y-6">
      {!gerir && temJogos && (
        <div className="flex justify-end">
          <V2Button asChild size="sm" variant="ghost">
            <a href={telao} target="_blank" rel="noopener noreferrer"><MonitorPlay className="h-4 w-4" aria-hidden="true" /> {t('Telão do evento')}</a>
          </V2Button>
        </div>
      )}
      {gerir && (
        <V2Surface className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold text-ink">{t('Jogos do evento')}</h2>
            <p className="mt-1 text-sm text-gray-500">
              {t('Dias de jogo e modalidades de torneio com os participantes do evento. Quem participa acompanha tudo na página do evento e no telão.')}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <V2Button asChild size="sm" variant="ghost">
              <a href={telao} target="_blank" rel="noopener noreferrer" data-dica="evento-telao"><MonitorPlay className="h-4 w-4" aria-hidden="true" /> {t('Telão do evento')}</a>
            </V2Button>
            {plannerOn && (
              <V2Button type="button" size="sm" variant="ghost" onClick={() => setSugerir(true)} data-dica="evento-sugerir-modalidades">
                <Sparkles className="h-4 w-4" aria-hidden="true" /> {t('Sugerir modalidades')}
              </V2Button>
            )}
            <V2Button type="button" size="sm" onClick={() => setEscolher(true)} data-dica="evento-novo-jogo">
              <Plus className="h-4 w-4" aria-hidden="true" /> {t('Novo jogo')}
            </V2Button>
          </div>
        </V2Surface>
      )}
      {gerir && plannerOn && sugerir && (
        <Suspense fallback={null}>
          <EventPlannerDialog event={event} open={sugerir} onOpenChange={setSugerir} />
        </Suspense>
      )}

      <section className="space-y-3" aria-label={t('Dias de jogo e datas')}>
        <SectionTitle
          icon={Swords}
          title={t('Dias de jogo e datas')}
          description={gerir
            ? t('Cada dia de jogo tem o próprio formato, quadras e quem organiza as partidas. Os jogadores lançam os resultados e chamam os jogos.')
            : t('Responda a sua presença e acompanhe as partidas de cada dia.')}
        />
        <V2EventDatesPanel
          event={event}
          clubId={clubId}
          showGames={showGames}
          gerir={gerir}
          jogosOn
          novo={novaData}
          semCabecalho
        />
      </section>

      {mostraTorneio && <section className="space-y-3" aria-label={t('Torneio')}>
        <SectionTitle
          icon={Trophy}
          title={t('Torneio')}
          description={tournament
            ? (gerir ? t('O painel completo do torneio: modalidades, inscrições, sorteio, chaves e resultados.') : t('A classificação e os jogos de cada modalidade, atualizados a cada resultado.'))
            : null}
        >
          {tournament && gerir && (
            <V2Badge tone="neutral">{tournament.visibility === 'private' ? t('Privado') : t('Público')}</V2Badge>
          )}
        </SectionTitle>
        {torneio.isLoading ? (
          <V2Skeleton className="h-32 rounded-4xl" />
        ) : torneio.isError ? (
          <V2ErrorState inline title={t('Não foi possível conferir o torneio do evento')} onRetry={() => torneio.refetch()} />
        ) : tournament ? (
          gerir
            ? <TournamentManage event={event} tournament={tournament} novaModalidade={novaModalidade} />
            : <TournamentPublic tournament={tournament} />
        ) : gerir ? (
          <V2Surface>
            <V2EmptyState
              icon={Trophy}
              title={t('Nenhuma modalidade de torneio')}
              description={t('Crie modalidades de simples, duplas ou equipes, com chaves, resultados e ranking — inscrevendo os participantes do evento.')}
              action={(
                <V2Button type="button" onClick={() => escolherTipo(EVENT_GAME_KIND.MODALITY)} disabled={criar.isPending}>
                  <Plus className="h-4 w-4" aria-hidden="true" /> {criar.isPending ? t('Criando…') : t('Nova modalidade de torneio')}
                </V2Button>
              )}
            />
          </V2Surface>
        ) : null}
      </section>}

      {gerir && tournament && (
        <div className="flex flex-wrap gap-x-4 text-sm text-gray-500">
          <Link to={`/torneios/${tournament.id}`} className="inline-flex min-h-11 items-center gap-1 font-semibold text-ink hover:underline">
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /> {t('Ver a página do torneio')}
          </Link>
          {linhasOn && (
            <Link to={`/torneios/${tournament.id}/linhas`} className="inline-flex min-h-11 items-center gap-1 font-semibold text-ink hover:underline">
              <Camera className="h-3.5 w-3.5" aria-hidden="true" /> {t('Controle de linhas')}
            </Link>
          )}
        </div>
      )}

      <NewGameDialog open={escolher} onClose={() => setEscolher(false)} onPick={escolherTipo} busy={criar.isPending} />
    </div>
  );
}
