import React from 'react';
import { isDefaultSport, sportLabel, sportOf } from '@/core/domain/sports';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  Archive, ArrowDown, Calendar, CalendarClock, CalendarPlus, Check, Copy, Eye, EyeOff, Hash, Images, ListOrdered, MapPin, MonitorPlay, MoreHorizontal, Share2, ShieldCheck, Trophy, Users,
} from 'lucide-react';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { coverOf } from '@/modules/tournament/domain/coverImage';
import { bagOf, entryPriceRange } from '@/modules/tournament/domain/bag';
import { TournamentRegisterBar, entryPriceText } from '@/v2/components/tournament/TournamentRegisterBar';
import { rolarAte } from '@/v2/ui/rolarAte';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { MyNextMatchStrip, V2FollowPlayers, V2MyParticipation } from '@/v2/components/tournament/TournamentTimeline';
import { useMeInTournament } from '@/modules/tournament/hooks/usePersonalTimeline';
import { buildICS, icsFilename } from '@/modules/tournament/domain/ics';
import { eventTournamentLinks } from '@/modules/events/domain/eventGames';
import { useClipboard } from '@/core/lib/useClipboard';
import { useTournament, useIsTournamentAdmin, useModalities } from '@/modules/tournament/hooks/useTournament';
import {
  MODALITY_FORMAT_LABELS,
  TOURNAMENT_STATUS,
  TOURNAMENT_STATUS_LABELS,
  TOURNAMENT_VISIBILITY,
  TOURNAMENT_VISIBILITY_LABELS,
} from '@/modules/tournament/domain/constants';
import V2TournamentAdminPanel from '@/v2/components/tournament/V2TournamentAdminPanel';
import { V2TournamentOverview } from '@/v2/components/tournament/V2OverviewBlock';
import TournamentBagCard from '@/v2/components/tournament/bag/TournamentBagCard';
import { V2TournamentMatches } from '@/v2/components/tournament/V2MatchesBlock';
import { V2TournamentRanking } from '@/v2/components/tournament/V2RankingBlock';
import { V2TournamentGallery } from '@/v2/components/tournament/V2Gallery';
import { V2Badge, V2EmptyState, V2ErrorState, V2Skeleton, V2Surface, V2BackLink, V2Page } from '@/v2/ui/primitives';
import { CompetitionHero, HERO_ACTION, HERO_ACTION_PRIMARY, HERO_CHIP, HeroAdminChip } from '@/v2/components/competition/CompetitionHero';
import { CompetitionTabs } from '@/v2/components/competition/CompetitionNav';
import { t } from '@/core/i18n';
import { tournamentPeriodLabel } from '@/modules/tournament/domain/tournamentPeriod';
import { stripMarkdown, textSummary } from '@/core/domain/richText';
import { TournamentSanctionBadge } from '@/v2/components/federations/FedTags';
import ClubTournamentBadge from '@/v2/components/clubs/ClubTournamentBadge';
import { PublishTournamentBanner, RegistrationWindowNote, registrationFactText } from '@/v2/components/tournament/RegistrationSchedule';
import { placeFullLine, placeLine, resolvedPlace } from '@/core/domain/venuePlace';
import { REG_WINDOW, effectiveTournamentStatus, registrationWindow } from '@/modules/tournament/domain/registrationWindow';
import TournamentIntegrityNotice from '@/v2/components/federations/integrity/TournamentIntegrityNotice';
import { TournamentRefereeCrew } from '@/v2/components/federations/referees/RefereesPublic';
import { modalityLevelLabel } from '@/modules/tournament/domain/modalityLevel';
import { FINDER_MIN_MODALITIES } from '@/modules/tournament/domain/modalityFinder';

export default function V2Tournament() {
  const { tournamentId, tab = 'visao-geral' } = useParams();
  const navigate = useNavigate();
  const { search: buscaAtual } = useLocation();
  const { data: tournament, isLoading, isError, error, refetch } = useTournament(tournamentId);
  const { data: isAdmin } = useIsTournamentAdmin(tournamentId);
  // "Minha participação" e "Acompanhar" (docs/55): com a flag desligada,
  // nenhuma consulta a mais é feita (o id nulo desliga as três).
  const personalOn = useFeatureFlag(FEATURE_FLAG.TOURNAMENT_PERSONAL_VIEW);
  const { eu } = useMeInTournament(personalOn ? tournamentId : null);
  const { data: modalities = [] } = useModalities(tournamentId);
  // Muitas modalidades (docs/63 §4): a fileira de etiquetas do topo vira um
  // resumo que leva ao explorador da Visão geral.
  const finderOn = useFeatureFlag(FEATURE_FLAG.TOURNAMENT_MODALITY_FINDER);
  const muitasModalidades = finderOn && modalities.length >= FINDER_MIN_MODALITIES;
  const modalityPagesOn = true;
  const galleryOn = true;
  const calendarExportOn = true;
  const tvModeOn = true;
  const adminConsoleOn = true;
  const { copy, copied } = useClipboard();
  const bagOn = useFeatureFlag(FEATURE_FLAG.TOURNAMENT_BAG);

  if (isLoading) {
    return (
      <V2Page className="space-y-6">
        <V2Skeleton className="h-64 rounded-4xl" />
        <V2Skeleton className="h-96 rounded-4xl" />
      </V2Page>
    );
  }

  // ⚠️ FALHA não é ausência. "Torneio não encontrado — verifique o link" numa
  // queda de rede manda o organizador conferir um link que está certo e
  // concluir que apagaram o torneio.
  // Rascunho (ou arquivado) de outra pessoa: a regra recusa a leitura. Não é
  // queda de rede — tentar de novo não muda nada —, então a tela diz o que é.
  if (isError && error?.code === 'permission-denied') {
    return (
      <V2Page>
        <V2Surface>
          <V2EmptyState icon={EyeOff} title={t('Este torneio ainda não está disponível')}
            description={t('A organização ainda não o publicou, ou ele foi arquivado. Quando for publicado, este mesmo link passa a abrir.')}
            action={<Link to="/torneios" className="rounded-full bg-ink px-6 py-3 text-sm font-bold text-white">{t('Voltar aos torneios')}</Link>} />
        </V2Surface>
      </V2Page>
    );
  }
  if (isError) {
    return (
      <V2Page>
        <V2Surface>
          <V2ErrorState
            title={t('Não foi possível carregar o torneio')}
            description={t('A conexão falhou no meio do caminho. Ele continua lá — tente de novo.')}
            onRetry={refetch}
          />
        </V2Surface>
      </V2Page>
    );
  }
  if (!tournament) {
    return (
      <V2Page>
        <V2Surface>
          <V2EmptyState icon={Trophy} title={t('Torneio não encontrado')}
            description={t('Verifique o link ou volte para a lista de torneios.')}
            action={<Link to="/torneios" className="rounded-full bg-ink px-6 py-3 text-sm font-bold text-white">{t('Voltar aos torneios')}</Link>} />
        </V2Surface>
      </V2Page>
    );
  }

  const showGallery = modalityPagesOn && galleryOn;
  const isPublic = (tournament.visibility || TOURNAMENT_VISIBILITY.PRIVATE) === TOURNAMENT_VISIBILITY.PUBLIC;
  const publicUrl = typeof window !== 'undefined' ? `${window.location.origin}/p/${tournament.id}` : '';
  const dateRange = tournamentPeriodLabel(tournament);
  const isDraft = tournament.status === TOURNAMENT_STATUS.DRAFT;
  const statusAgora = effectiveTournamentStatus(tournament);
  // O local que vale é o da aba Local, quando publicado (docs/66 §5).
  const lugar = resolvedPlace(tournament);
  const location = placeLine(lugar);

  const toDateSafe = (v) => {
    if (!v) return null;
    if (typeof v.toDate === 'function') return v.toDate();
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? null : d;
  };
  const downloadTournamentIcs = () => {
    const start = toDateSafe(tournament.starts_at);
    if (!start) return;
    const end = toDateSafe(tournament.ends_at) || new Date(start.getTime() + 2 * 60 * 60 * 1000);
    const content = buildICS({
      uid: `tournament-${tournament.id}@picklerush`,
      start, end,
      title: tournament.name,
      description: stripMarkdown(tournament.description) || t('Torneio'),
      location: placeFullLine(lugar),
      url: publicUrl,
    });
    if (!content) return;
    const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = icsFilename(tournament.name);
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Console dedicado ligado: a gestão sai da página pública. Um /admin direto
  // redireciona para a página de gestão.
  // Torneio de um EVENTO de clube (docs/59 §12): a gestão mora na aba Jogos
  // de "Gerir evento", junto dos dias de jogo do evento; de um evento de
  // PESSOA (docs/65 §3), na aba Competições.
  const doEvento = eventTournamentLinks(tournament);
  const gerirTo = doEvento?.manage || `/torneios/${tournamentId}/gerenciar`;
  if (adminConsoleOn && isAdmin && tab === 'admin') {
    return <Navigate to={gerirTo} replace />;
  }

  const abasPessoais = personalOn ? ['minha-participacao', 'acompanhar'] : [];
  const activeTab = ['visao-geral', 'jogos', 'ranking', 'fotos', 'admin', ...abasPessoais].includes(tab) ? tab : 'visao-geral';
  // O endereço leva junto a busca, os filtros e a modalidade escolhida no
  // explorador: escolhida em Jogos, ela continua escolhida em Ranking.
  const goTab = (v) => navigate(`/torneios/${tournamentId}/${v}${buscaAtual}`);

  // Quem chega para JOGAR procura uma coisa: em que categoria eu entro e como
  // me inscrevo (docs/26 §25). Um botão principal, que muda com o momento.
  const janela = registrationWindow(tournament);
  const inscricoesAbertas = janela === REG_WINDOW.OPEN && modalities.length > 0;
  const emJogo = [TOURNAMENT_STATUS.IN_PROGRESS, TOURNAMENT_STATUS.FINISHED].includes(statusAgora);
  const irParaCategorias = () => {
    if (activeTab === 'visao-geral') {
      rolarAte(document.getElementById('torneio-modalidades'));
      return;
    }
    navigate(`/torneios/${tournamentId}/visao-geral${buscaAtual}#torneio-modalidades`);
  };
  const precoInscricao = entryPriceText(entryPriceRange(bagOn ? bagOf(tournament) : null, modalities));
  const chamada = personalOn && eu
    ? { label: t('Minha participação'), icon: CalendarClock, onClick: () => goTab('minha-participacao') }
    : inscricoesAbertas
      ? { label: t('Ver modalidades e se inscrever'), icon: ArrowDown, onClick: irParaCategorias }
      : emJogo
        ? { label: t('Jogos e resultados'), icon: ListOrdered, onClick: () => goTab('jogos') }
        : modalities.length > 0
          ? { label: t('Ver modalidades'), icon: ArrowDown, onClick: irParaCategorias }
          : null;

  const tabs = [
    // Quem está inscrito vê a própria linha do tempo primeiro na barra.
    ...(personalOn && eu ? [{ value: 'minha-participacao', label: t('Minha participação'), icon: CalendarClock }] : []),
    { value: 'visao-geral', label: t('Visão geral') },
    { value: 'jogos', label: t('Jogos') },
    // O valor 'ranking' é endereço gravado em links; o nome é o certo.
    { value: 'ranking', label: t('Classificação') },
    ...(personalOn ? [{ value: 'acompanhar', label: t('Acompanhar'), icon: Users }] : []),
    ...(showGallery ? [{ value: 'fotos', label: t('Fotos'), icon: Images }] : []),
    // Aba "Admin" embutida só quando o console dedicado está desligado.
    ...(isAdmin && !adminConsoleOn ? [{ value: 'admin', label: t('Admin'), icon: ShieldCheck }] : []),
  ];
  // A capa mostra o primeiro parágrafo; o texto inteiro mora em "Sobre o torneio".
  const capa = textSummary(tournament.description);

  return (
    <V2Page>
      <V2BackLink to="/torneios" className="mb-5">{t('Voltar aos torneios')}</V2BackLink>

      {tournament.archived && (
        <div className="mb-5 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <Archive className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="flex-1">
            <p className="font-semibold">{t('Este torneio está arquivado.')}</p>
            <p className="mt-1 text-amber-800/80">
              {t('Saiu das listagens públicas. Você ainda consegue abrir essa página porque é o criador ou admin da plataforma.')}
              {isAdmin && t(' Use o painel Admin para desarquivar quando quiser reativar.')}
            </p>
          </div>
        </div>
      )}

      {isAdmin && isDraft && <div className="mb-5"><PublishTournamentBanner tournament={tournament} /></div>}

      <CompetitionHero
        icon={Trophy}
        cover={coverOf(tournament)}
        title={tournament.name}
        description={capa.summary || t('Acompanhe as modalidades, os jogos e a classificação do torneio.')}
        moreTo={capa.more ? `/torneios/${tournament.id}/visao-geral#torneio-sobre` : undefined}
        chips={(
          <>
            <span className={HERO_CHIP}>{TOURNAMENT_STATUS_LABELS[statusAgora] || statusAgora}</span>
            {/* Público/privado é configuração: só quem organiza precisa ver. */}
            {isAdmin && <span className={HERO_CHIP}>{TOURNAMENT_VISIBILITY_LABELS[tournament.visibility || TOURNAMENT_VISIBILITY.PRIVATE]}</span>}
            {isAdmin && <HeroAdminChip />}
            <TournamentSanctionBadge tournament={tournament} />
            <ClubTournamentBadge tournament={tournament} />
          </>
        )}
        facts={[
          {
            icon: MapPin,
            label: t('Local'),
            // Com nome ou endereço, a Visão geral tem o cartão com o mapa.
            value: location && (lugar.name || lugar.address)
              ? <Link to={`/torneios/${tournament.id}/visao-geral#torneio-local`} className="underline decoration-white/30 underline-offset-4 hover:decoration-white">{location}</Link>
              : location || t('A definir'),
          },
          { icon: Calendar, label: t('Datas'), value: dateRange || t('A definir') },
          { icon: Hash, label: t('Inscrições'), value: registrationFactText(tournament) },
        ]}
        note={<RegistrationWindowNote tournament={tournament} className="mt-4 text-sm leading-6 text-gray-300" />}
        actions={(
          <>
            {adminConsoleOn && isAdmin && (
              <Link to={gerirTo} data-dica="torneio-gerenciar" className={HERO_ACTION_PRIMARY}>
                <ShieldCheck className="h-4 w-4" /> {t('Gerenciar torneio')}
              </Link>
            )}
            {chamada && (
              <button type="button" onClick={chamada.onClick} data-dica="torneio-chamada"
                className={adminConsoleOn && isAdmin ? HERO_ACTION : HERO_ACTION_PRIMARY}>
                <chamada.icon className="h-4 w-4" /> {chamada.label}
              </button>
            )}
            {doEvento && (
              <Link to={doEvento.page} className={HERO_ACTION}>
                <CalendarClock className="h-4 w-4" /> {tournament.event_id ? t('Parte do evento {nome}', { nome: doEvento.title || '' }).trim() : t('Ver o evento do clube')}
              </Link>
            )}
            {isPublic && !isDraft && (
              <button type="button" onClick={() => copy(publicUrl, t('Link público copiado!'))} className={HERO_ACTION}>
                <Share2 className="h-4 w-4" /> {t('Compartilhar link')}
              </button>
            )}
            {/* O resto é de quem já sabe o que quer: fica num menu, para o
                topo não virar uma parede de botões. */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" className={HERO_ACTION} aria-label={t('Mais opções do torneio')}>
                  <MoreHorizontal className="h-4 w-4" /> {t('Mais')}
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-[14rem]">
                {tournament.invite_code && (
                  <DropdownMenuItem onSelect={() => copy(tournament.invite_code, t('Código copiado!'))}>
                    {copied ? <Check className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}
                    {t('Copiar o código')} <strong className="ml-1">{tournament.invite_code}</strong>
                  </DropdownMenuItem>
                )}
                {calendarExportOn && toDateSafe(tournament.starts_at) && (
                  <DropdownMenuItem onSelect={downloadTournamentIcs}>
                    <CalendarPlus className="mr-2 h-4 w-4" /> {t('Adicionar ao calendário')}
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem asChild>
                  <a href={`/p/${tournament.id}`} target="_blank" rel="noopener noreferrer">
                    <Eye className="mr-2 h-4 w-4" /> {t('Visão pública')}
                  </a>
                </DropdownMenuItem>
                {tvModeOn && (
                  <DropdownMenuItem asChild>
                    <a href={`/torneios/${tournament.id}/telao`} target="_blank" rel="noopener noreferrer">
                      <MonitorPlay className="mr-2 h-4 w-4" /> {t('Telão')}
                    </a>
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )}
      />

      <TournamentIntegrityNotice tournament={tournament} className="mt-6" />

      {/* Atalhos para as modalidades nas outras abas: a Visão geral já as lista. */}
      {activeTab !== 'visao-geral' && muitasModalidades && (
        <div className="mt-6">
          <button type="button" onClick={() => goTab('visao-geral')} className="inline-flex items-center gap-2 rounded-full border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-ink hover:border-ink coarse:min-h-11">
            {t('{n} modalidades', { n: modalities.length })} · <span className="underline">{t('Ver e filtrar')}</span>
          </button>
        </div>
      )}
      {activeTab !== 'visao-geral' && !muitasModalidades && modalities.length > 0 && (
        <div className="mt-6 flex flex-wrap gap-2">
          {modalities.map((m) => (
            <Link key={m.id} to={`/torneios/${tournamentId}/modalidades/${m.id}`}>
              <V2Badge tone="neutral">
                {m.name} · {isDefaultSport(m) ? '' : `${sportLabel(sportOf(m))} · `}{MODALITY_FORMAT_LABELS[m.format] || m.format}{m.skill_level ? ` · ${modalityLevelLabel(m)}` : ''}
              </V2Badge>
            </Link>
          ))}
        </div>
      )}

      <TournamentRefereeCrew tournament={tournament} className="mt-6" />

      {personalOn && eu && activeTab !== 'minha-participacao' && (
        <MyNextMatchStrip tournament={tournament} onOpen={() => goTab('minha-participacao')} />
      )}

      <CompetitionTabs tabs={tabs} active={activeTab} onSelect={goTab} ariaLabel={t('Abas do torneio')} dica="torneio-abas" className="mt-6" />

      <div className="mt-6">
        {activeTab === 'visao-geral' && <TournamentBagCard tournament={tournament} />}
        {activeTab === 'visao-geral' && <V2TournamentOverview tournament={tournament} isAdmin={isAdmin} />}
        {activeTab === 'visao-geral' && inscricoesAbertas && !(personalOn && eu) && (
          <TournamentRegisterBar targetId="torneio-modalidades" priceText={precoInscricao}
            deadline={registrationFactText(tournament)} onGo={irParaCategorias} />
        )}
        {activeTab === 'jogos' && <V2TournamentMatches tournament={tournament} />}
        {activeTab === 'ranking' && <V2TournamentRanking tournament={tournament} />}
        {activeTab === 'minha-participacao' && <V2MyParticipation tournament={tournament} onGoOverview={() => goTab('visao-geral')} />}
        {activeTab === 'acompanhar' && <V2FollowPlayers tournament={tournament} />}
        {activeTab === 'fotos' && showGallery && <V2TournamentGallery tournamentId={tournament.id} canManage={!!isAdmin} />}
        {activeTab === 'admin' && isAdmin && !adminConsoleOn && <V2TournamentAdminPanel tournament={tournament} />}
      </div>

      {!showGallery && <div className="mt-6"><V2TournamentGallery tournamentId={tournament.id} canManage={!!isAdmin} /></div>}
    </V2Page>
  );
}
