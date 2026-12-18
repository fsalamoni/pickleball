import React, { useMemo, useState } from 'react';
import { useRelogio } from '@/core/lib/useRelogio';
import { hojeLocal, isTournamentOpen } from '@/modules/home/domain/freshness';
import { discoverTournaments, sortMyTournaments } from '@/modules/tournament/domain/tournamentDiscovery';
import { effectiveTournamentStatus } from '@/modules/tournament/domain/registrationWindow';
import { useRegionalList } from '@/core/lib/useMyRegion';
import { distanceLabel } from '@/core/domain/region';
import RegionBar, { RegionEmptyHint } from '@/v2/components/region/RegionBar';
import { Link } from 'react-router-dom';
import { Archive, Calendar, Globe, Hash, ListOrdered, Plus, Trophy } from 'lucide-react';
import { useLeaguesVisible } from '@/modules/leagues/hooks/useLeagues';
import { useMyTournaments, usePublicTournaments } from '@/modules/tournament/hooks/useTournament';
import {
  TOURNAMENT_STATUS,
  TOURNAMENT_STATUS_LABELS,
  TOURNAMENT_VISIBILITY,
  TOURNAMENT_VISIBILITY_LABELS,
} from '@/modules/tournament/domain/constants';
import {
  V2Badge,
  V2Button,
  V2EmptyState,
  V2PageIntro,
  V2Skeleton,
  V2Surface, V2ErrorState, V2Page,
} from '@/v2/ui/primitives';
import { t, fmtData } from '@/core/i18n';
import { placeLine, resolvedPlace } from '@/core/domain/venuePlace';
import CompetitionCard from '@/v2/components/competition/CompetitionCard';
import { Quadra } from '@/v2/components/tournament/TournamentHero';
import { coverOf } from '@/modules/tournament/domain/coverImage';
import { CompetitionTabs } from '@/v2/components/competition/CompetitionNav';
import { TournamentSanctionBadge } from '@/v2/components/federations/FedTags';
import ClubTournamentBadge from '@/v2/components/clubs/ClubTournamentBadge';

const STATUS_TONE = {
  [TOURNAMENT_STATUS.IN_PROGRESS]: 'blue',
  [TOURNAMENT_STATUS.REGISTRATIONS_OPEN]: 'green',
  [TOURNAMENT_STATUS.REGISTRATIONS_CLOSED]: 'amber',
  [TOURNAMENT_STATUS.PUBLISHED]: 'blue',
  [TOURNAMENT_STATUS.DRAFT]: 'neutral',
  [TOURNAMENT_STATUS.FINISHED]: 'neutral',
  [TOURNAMENT_STATUS.CANCELLED]: 'red',
};

function parseDate(value) {
  if (!value) return null;
  try {
    const date = typeof value === 'string'
      ? new Date(`${value}T00:00:00`)
      : value?.toDate ? value.toDate() : new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  } catch {
    return null;
  }
}

function formatDateRange(startsAt, endsAt) {
  const start = parseDate(startsAt);
  const end = parseDate(endsAt);
  if (!start && !end) return null;
  const fmt = (v) => fmtData(v, { day: '2-digit', month: 'short' });
  if (start && end) return start.toDateString() === end.toDateString() ? fmt(start) : `${fmt(start)} – ${fmt(end)}`;
  return fmt(start || end);
}

export default function V2Tournaments() {
  const {
    data: myTournaments = [], isLoading: loadingMine, isError: falhouMeus, refetch: recarregarMeus,
  } = useMyTournaments();
  const {
    data: publicTournaments = [], isLoading: loadingPublic, isError: falhouPublicos, refetch: recarregarPublicos,
  } = usePublicTournaments();
  const [tab, setTab] = useState('public');
  const { visible: ligas } = useLeaguesVisible();

  const { ms: agora } = useRelogio(60_000);
  const hoje = hojeLocal(new Date(agora));
  const isLoading = tab === 'mine' ? loadingMine : loadingPublic;
  // ⚠️ "Você ainda não tem torneios" numa falha de rede faz quem TEM torneios
  // criar um duplicado — e é a porta de entrada de toda a área.
  const falhou = tab === 'mine' ? falhouMeus : falhouPublicos;
  const recarregar = tab === 'mine' ? recarregarMeus : recarregarPublicos;

  // Públicos: o que ainda vale (rolando, aberto, por começar), do mais
  // próximo ao mais distante. O que já passou sai da frente — e só aparece se
  // a pessoa pedir. Meus: tudo, com o que pede atenção primeiro.
  const publicos = useMemo(() => discoverTournaments(publicTournaments, hoje), [publicTournaments, hoje]);
  const meus = useMemo(() => sortMyTournaments(myTournaments, hoje), [myTournaments, hoje]);
  const regional = useRegionalList(publicos.atuais, (tt) => ({ city: tt.city, state: tt.state }));
  const [verEncerrados, setVerEncerrados] = useState(false);

  const sorted = tab === 'mine' ? meus : regional.itens;
  const encerrados = tab === 'mine' ? [] : publicos.encerrados;
  const vazio = sorted.length === 0 && !(tab === 'public' && regional.fora > 0);

  return (
    <V2Page>
      <V2PageIntro
        title={t('Torneios')}
        subtitle={t('Descubra eventos abertos e acompanhe os seus.')}
        action={(
          <div className="flex flex-wrap gap-2">
            {/* A liga mora ao lado, no seu próprio módulo (/ligas): só o atalho aqui. */}
            {ligas && <V2Button asChild variant="ghost"><Link to="/ligas/criar"><ListOrdered className="h-4 w-4" aria-hidden="true" /> {t('Criar liga')}</Link></V2Button>}
            <V2Button asChild><Link to="/torneios/criar" data-dica="torneios-criar"><Plus className="h-4 w-4" /> {t('Criar torneio')}</Link></V2Button>
          </div>
        )}
      />

      <CompetitionTabs
        tabs={[{ value: 'public', label: t('Públicos') }, { value: 'mine', label: t('Meus torneios') }]}
        active={tab}
        onSelect={setTab}
        ariaLabel={t('Torneios públicos ou meus')}
        dica="torneios-abas"
        className="mb-4"
      />

      {tab === 'public' && <RegionBar regional={regional} className="mb-6" nomeItens={['torneio', 'torneios']} />}
      {!(tab === 'public' && regional.ativa) && <div className="mb-4" />}

      {isLoading || (tab === 'public' && regional.carregando) ? (
        <div className="grid gap-6 lg:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3].map((i) => <V2Skeleton key={i} className="h-56 rounded-4xl" />)}
        </div>
      ) : falhou ? (
        <V2Surface>
          <V2ErrorState
            title={t('Não foi possível carregar os torneios')}
            description={t('A conexão falhou no meio do caminho. Nenhum torneio foi perdido.')}
            onRetry={() => recarregar()}
          />
        </V2Surface>
      ) : vazio ? (
        <V2Surface>
          <V2EmptyState
            icon={Trophy}
            title={tab === 'mine' ? t('Você ainda não tem torneios') : t('Nenhum torneio aberto ou por vir')}
            description={tab === 'mine'
              ? t('Crie o seu primeiro evento ou ingresse com um código de convite.')
              : t('Nenhum torneio acontecendo ou com data pela frente{v1}. Assim que houver, ele aparece aqui.', { v1: regional.limita ? ` ${regional.frase}` : '' })}
            action={<V2Button asChild><Link to="/torneios/criar">{t('Criar torneio')}</Link></V2Button>}
          />
        </V2Surface>
      ) : (
        <>
          <RegionEmptyHint regional={tab === 'public' ? regional : null} oque={t('Nenhum torneio aberto ou por vir')} className="mb-6" />
          {sorted.length > 0 && (
            <div data-dica="torneios-lista" className="grid gap-6 lg:grid-cols-2 xl:grid-cols-3">
              {sorted.map((tt) => (
                <TournamentCard
                  key={tt.id}
                  tournament={tt}
                  distancia={tab === 'public' && regional.ativa ? distanceLabel(regional.infoDe(tt)?.km) : null}
                />
              ))}
            </div>
          )}
        </>
      )}

      {/* O que já passou fica fora da frente — mas não some: resultado de
          torneio encerrado continua a um toque. */}
      {tab === 'public' && !isLoading && !falhou && encerrados.length > 0 && (
        <div className="mt-10">
          {verEncerrados ? (
            <>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <p className="text-2xs font-bold uppercase tracking-widest text-gray-500">{t('Encerrados ({n})', { n: encerrados.length })}</p>
                <V2Button variant="ghost" size="sm" onClick={() => setVerEncerrados(false)}>{t('Esconder encerrados')}</V2Button>
              </div>
              <div className="grid gap-6 opacity-80 lg:grid-cols-2 xl:grid-cols-3">
                {encerrados.map((tt) => <TournamentCard key={tt.id} tournament={tt} />)}
              </div>
            </>
          ) : (
            <V2Button variant="secondary" size="sm" onClick={() => setVerEncerrados(true)}>
              <Archive className="h-4 w-4" aria-hidden="true" /> {t('Ver os {n} torneios encerrados', { n: encerrados.length })}
            </V2Button>
          )}
        </div>
      )}
    </V2Page>
  );
}

function TournamentCard({ tournament, distancia = null }) {
  const dateRange = formatDateRange(tournament.starts_at, tournament.ends_at);
  // O local que vale é o da aba Local, quando publicado (docs/66 §5).
  const location = placeLine(resolvedPlace(tournament)) || t('Local a definir');
  const capa = coverOf(tournament);

  return (
    <CompetitionCard
      to={`/torneios/${tournament.id}`}
      icon={Trophy}
      title={tournament.name}
      // A mesma capa da página do torneio: quem viu o cartão reconhece a página.
      media={capa?.url
        ? <img src={capa.url} alt="" className="absolute inset-0 h-full w-full object-cover" loading="lazy" decoding="async" />
        : <Quadra small />}
      status={(
        <>
          <V2Badge tone={STATUS_TONE[effectiveTournamentStatus(tournament)] || 'neutral'}>
            {TOURNAMENT_STATUS_LABELS[effectiveTournamentStatus(tournament)] || tournament.status}
          </V2Badge>
          {tournament.archived && (
            <V2Badge tone="neutral">
              <Archive className="h-3 w-3" /> {t('Arquivado')}
            </V2Badge>
          )}
        </>
      )}
      location={`${location}${distancia ? ` · ${distancia}` : ''}`}
      description={tournament.description}
      badges={(
        <>
          {dateRange && <V2Badge tone="neutral"><Calendar className="h-3 w-3" /> {dateRange}</V2Badge>}
          <V2Badge tone="neutral"><Globe className="h-3 w-3" /> {TOURNAMENT_VISIBILITY_LABELS[tournament.visibility || TOURNAMENT_VISIBILITY.PRIVATE]}</V2Badge>
          {tournament.invite_code && <V2Badge tone="neutral"><Hash className="h-3 w-3" /> {tournament.invite_code}</V2Badge>}
          <TournamentSanctionBadge tournament={tournament} link={false} />
          <ClubTournamentBadge tournament={tournament} link={false} />
        </>
      )}
      /* Com a inscrição aberta, o cartão diz o que dá para FAZER nele: é lá
         dentro, em cada modalidade, que fica o "Inscrever-se". */
      footer={isTournamentOpen(tournament, hojeLocal()) ? t('Ver modalidades e se inscrever') : t('Abrir torneio')}
    />
  );
}
