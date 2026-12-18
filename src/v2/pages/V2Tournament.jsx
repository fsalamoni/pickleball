import React, { Suspense, lazy, useMemo, useState } from 'react';
import { isDefaultSport, sportLabel, sportOf } from '@/core/domain/sports';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  Archive, ArrowDown, Calendar, CalendarClock, CalendarPlus, Check, Copy, Eye, EyeOff, FileText, Images, ListOrdered, MapPin, MonitorPlay, MoreHorizontal, Share2, ShieldCheck, Trophy, Users,
} from 'lucide-react';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { coverOf } from '@/modules/tournament/domain/coverImage';
import { bagOf, entryPriceRange } from '@/modules/tournament/domain/bag';
import { TournamentRegisterBar, entryPriceText, entryPriceValue } from '@/v2/components/tournament/TournamentRegisterBar';
import { rolarAte } from '@/v2/ui/rolarAte';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { MyNextMatchStrip, V2FollowPlayers, V2MyParticipation } from '@/v2/components/tournament/TournamentTimeline';
import { useMeInTournament } from '@/modules/tournament/hooks/usePersonalTimeline';
import { buildICS, icsFilename } from '@/modules/tournament/domain/ics';
import { eventTournamentLinks } from '@/modules/events/domain/eventGames';
import { useClipboard } from '@/core/lib/useClipboard';
import { useTournament, useIsTournamentAdmin, useModalities, useRegistrationsByTournament } from '@/modules/tournament/hooks/useTournament';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import TournamentPass, { TournamentStatusPill } from '@/v2/components/tournament/TournamentPass';
import { passAction, passMoment } from '@/modules/tournament/domain/tournamentPass';
import {
  MODALITY_FORMAT_LABELS,
  TOURNAMENT_STATUS,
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
import { HERO_ACTION_LIGHT } from '@/v2/components/competition/CompetitionHero';
import TournamentHero from '@/v2/components/tournament/TournamentHero';
import { TournamentDatesStrip } from '@/v2/components/tournament/TournamentDates';
import { CompetitionTabs } from '@/v2/components/competition/CompetitionNav';
import { t } from '@/core/i18n';
import { tournamentPeriodLabel } from '@/modules/tournament/domain/tournamentPeriod';
import { stripMarkdown, textSummary } from '@/core/domain/richText';
import { TournamentSanctionBadge } from '@/v2/components/federations/FedTags';
import ClubTournamentBadge from '@/v2/components/clubs/ClubTournamentBadge';
import { PublishTournamentBanner, registrationFactText } from '@/v2/components/tournament/RegistrationSchedule';
import { placeFullLine, placeLine, resolvedPlace } from '@/core/domain/venuePlace';
import { REG_WINDOW, registrationWindow } from '@/modules/tournament/domain/registrationWindow';
import TournamentIntegrityNotice from '@/v2/components/federations/integrity/TournamentIntegrityNotice';
import { TournamentRefereeCrew } from '@/v2/components/federations/referees/RefereesPublic';
import { modalityLevelLabel } from '@/modules/tournament/domain/modalityLevel';
import { FINDER_MIN_MODALITIES, finderStatsFrom } from '@/modules/tournament/domain/modalityFinder';

// O regulamento publicado (docs/26 §28.2): só baixa quem abre a aba.
const TournamentRegulationPublic = lazy(() => import('@/v2/components/tournament/regulation/TournamentRegulationPublic'));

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
  // A credencial da capa diz quantas vagas sobram e se você já está inscrito.
  // É a MESMA consulta da Visão geral (mesma chave): nada a mais no banco.
  const { user } = useAuth();
  const { data: registrations = [], isError: registrationsFailed } = useRegistrationsByTournament(tournamentId);
  const stats = useMemo(
    () => finderStatsFrom(modalities, registrations, user?.uid, registrationsFailed),
    [modalities, registrations, user?.uid, registrationsFailed],
  );
  // Muitas modalidades (docs/63 §4): a fileira de etiquetas do topo vira um
  // resumo que leva ao explorador da Visão geral.
  const finderOn = useFeatureFlag(FEATURE_FLAG.TOURNAMENT_MODALITY_FINDER);
  const muitasModalidades = finderOn && modalities.length >= FINDER_MIN_MODALITIES;
  const modalityPagesOn = true;
  // Com modalidades escolhidas, a barra do que foi escolhido substitui a de "Inscrever-se".
  const [comEscolha, setComEscolha] = useState(false);
  const galleryOn = true;
  const calendarExportOn = true;
  const tvModeOn = true;
  const adminConsoleOn = true;
  const { copy, copied } = useClipboard();
  const bagOn = useFeatureFlag(FEATURE_FLAG.TOURNAMENT_BAG);
  const regulamentoOn = useFeatureFlag(FEATURE_FLAG.TOURNAMENT_REGULATION);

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
  // A aba só existe com um regulamento PUBLICADO (o espelho `regulation_public`).
  const temRegulamento = regulamentoOn && Number(tournament.regulation_public?.version) > 0;
  const abaRegulamento = temRegulamento ? ['regulamento'] : [];
  const activeTab = ['visao-geral', 'jogos', 'ranking', 'fotos', 'admin', ...abasPessoais, ...abaRegulamento].includes(tab) ? tab : 'visao-geral';
  // O endereço leva junto a busca, os filtros e a modalidade escolhida no
  // explorador: escolhida em Jogos, ela continua escolhida em Ranking.
  const goTab = (v) => navigate(`/torneios/${tournamentId}/${v}${buscaAtual}`);

  // Quem chega para JOGAR procura uma coisa: em que categoria eu entro e como
  // me inscrevo (docs/26 §25). Um botão principal, que muda com o momento.
  const janela = registrationWindow(tournament);
  const inscricoesAbertas = janela === REG_WINDOW.OPEN && modalities.length > 0;
  const irParaCategorias = () => {
    if (activeTab === 'visao-geral') {
      rolarAte(document.getElementById('torneio-modalidades'));
      return;
    }
    navigate(`/torneios/${tournamentId}/visao-geral${buscaAtual}#torneio-modalidades`);
  };
  const faixaDePreco = entryPriceRange(bagOn ? bagOf(tournament) : null, modalities);
  const precoInscricao = entryPriceText(faixaDePreco);
  // Inscrito: pela linha do tempo (com a flag) ou pela própria inscrição.
  const inscrito = Boolean(personalOn && eu) || Object.values(stats).some((s) => s.mine);
  const passo = passAction(passMoment(tournament), { registered: inscrito, hasModalities: modalities.length > 0 });
  const chamada = {
    participation: personalOn && eu
      ? { label: t('Minha participação'), icon: CalendarClock, onClick: () => goTab('minha-participacao') }
      : { label: t('Ver minhas modalidades'), icon: ArrowDown, onClick: irParaCategorias },
    register: { label: t('Escolher minhas modalidades'), icon: ArrowDown, onClick: irParaCategorias },
    games: { label: t('Jogos e resultados'), icon: ListOrdered, onClick: () => goTab('jogos') },
    standings: { label: t('Ver a classificação'), icon: Trophy, onClick: () => goTab('ranking') },
    modalities: { label: t('Ver modalidades'), icon: ArrowDown, onClick: irParaCategorias },
  }[passo] || null;

  const tabs = [
    // Quem está inscrito vê a própria linha do tempo primeiro na barra.
    ...(personalOn && eu ? [{ value: 'minha-participacao', label: t('Minha participação'), icon: CalendarClock }] : []),
    { value: 'visao-geral', label: t('Visão geral') },
    { value: 'jogos', label: t('Jogos') },
    // O valor 'ranking' é endereço gravado em links; o nome é o certo.
    { value: 'ranking', label: t('Classificação') },
    ...(personalOn ? [{ value: 'acompanhar', label: t('Acompanhar'), icon: Users }] : []),
    ...(temRegulamento ? [{ value: 'regulamento', label: t('Regulamento'), icon: FileText }] : []),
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

      {/* Quem organiza: a gestão numa faixa própria, acima da capa. A capa
          fica para quem chega para jogar (docs/26 §27). */}
      {adminConsoleOn && isAdmin && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gray-200 bg-paper-pure px-4 py-3">
          <p className="flex min-w-0 flex-wrap items-center gap-2 text-sm text-ink">
            <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="font-semibold">{t('Você organiza este torneio')}</span>
            {/* Público/privado é configuração: só quem organiza precisa ver. */}
            <V2Badge tone="neutral">{TOURNAMENT_VISIBILITY_LABELS[tournament.visibility || TOURNAMENT_VISIBILITY.PRIVATE]}</V2Badge>
          </p>
          <Link to={gerirTo} data-dica="torneio-gerenciar" className="btn-press inline-flex items-center gap-2 rounded-full bg-ink px-4 py-2 text-sm font-bold text-white coarse:min-h-11">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" /> {t('Gerenciar torneio')}
          </Link>
        </div>
      )}

      <TournamentHero
        cover={coverOf(tournament)}
        title={tournament.name}
        description={capa.summary || undefined}
        moreTo={capa.more ? `/torneios/${tournament.id}/visao-geral#torneio-sobre` : undefined}
        pills={(
          <>
            <TournamentStatusPill tournament={tournament} />
            <TournamentSanctionBadge tournament={tournament} />
            <ClubTournamentBadge tournament={tournament} />
          </>
        )}
        facts={[
          { key: 'datas', icon: Calendar, tone: 'blue', label: t('Quando'), content: dateRange || t('Datas a definir') },
          {
            key: 'local',
            icon: MapPin,
            tone: 'amber',
            label: t('Onde'),
            content: location || t('Local a definir'),
            // Com nome ou endereço, a Visão geral tem o cartão com o mapa.
            to: location && (lugar.name || lugar.address) ? `/torneios/${tournament.id}/visao-geral#torneio-local` : undefined,
          },
          ...(doEvento ? [{
            key: 'evento',
            icon: CalendarClock,
            tone: 'violet',
            label: t('Evento'),
            content: tournament.event_id ? (doEvento.title || t('Ver o evento')) : t('Ver o evento do clube'),
            to: doEvento.page,
          }] : []),
        ]}
        pass={(
          <TournamentPass
            tournament={tournament}
            modalities={modalities}
            stats={stats}
            registered={inscrito}
            priceText={entryPriceValue(faixaDePreco)}
            action={chamada}
          />
        )}
        actions={(
          <>
            {isPublic && !isDraft && (
              <button type="button" onClick={() => copy(publicUrl, t('Link público copiado!'))} className={HERO_ACTION_LIGHT}>
                <Share2 className="h-4 w-4" aria-hidden="true" /> {t('Compartilhar')}
              </button>
            )}
            {calendarExportOn && toDateSafe(tournament.starts_at) && (
              <button type="button" onClick={downloadTournamentIcs} className={HERO_ACTION_LIGHT}>
                <CalendarPlus className="h-4 w-4" aria-hidden="true" /> {t('Adicionar à agenda')}
              </button>
            )}
            {/* O resto é de quem já sabe o que quer: fica num menu, para o
                topo não virar uma parede de botões. */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" className={HERO_ACTION_LIGHT} aria-label={t('Mais opções do torneio')}>
                  <MoreHorizontal className="h-4 w-4" aria-hidden="true" /> {t('Mais')}
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-[14rem]">
                {tournament.invite_code && (
                  <DropdownMenuItem onSelect={() => copy(tournament.invite_code, t('Código copiado!'))}>
                    {copied ? <Check className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}
                    {t('Copiar o código')} <strong className="ml-1">{tournament.invite_code}</strong>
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

      <TournamentDatesStrip tournament={tournament} className="mt-5" />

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

      {/* A barra das abas acompanha a rolagem (docs/26 §30). No celular ela quebra em
          linhas e, presa no alto, cobriria a tela: ali fica no lugar. */}
      <div className="pointer-events-none relative z-20 mt-6 sm:sticky sm:top-3">
        <CompetitionTabs tabs={tabs} active={activeTab} onSelect={goTab} ariaLabel={t('Abas do torneio')} dica="torneio-abas" variant="dark" className="pointer-events-auto" />
      </div>

      <div className="mt-6">
        {activeTab === 'visao-geral' && <TournamentBagCard tournament={tournament} />}
        {activeTab === 'visao-geral' && <V2TournamentOverview tournament={tournament} isAdmin={isAdmin} onCartChange={setComEscolha} />}
        {activeTab === 'visao-geral' && inscricoesAbertas && !comEscolha && !(personalOn && eu) && (
          <TournamentRegisterBar targetId="torneio-modalidades" afterId="torneio-credencial" priceText={precoInscricao}
            deadline={registrationFactText(tournament)} onGo={irParaCategorias} />
        )}
        {activeTab === 'jogos' && <V2TournamentMatches tournament={tournament} />}
        {activeTab === 'ranking' && <V2TournamentRanking tournament={tournament} />}
        {activeTab === 'minha-participacao' && <V2MyParticipation tournament={tournament} onGoOverview={() => goTab('visao-geral')} />}
        {activeTab === 'acompanhar' && <V2FollowPlayers tournament={tournament} />}
        {activeTab === 'regulamento' && (
          <Suspense fallback={<V2Skeleton className="h-64 w-full" />}>
            <TournamentRegulationPublic tournamentId={tournament.id} />
          </Suspense>
        )}
        {activeTab === 'fotos' && showGallery && <V2TournamentGallery tournamentId={tournament.id} canManage={!!isAdmin} />}
        {activeTab === 'admin' && isAdmin && !adminConsoleOn && <V2TournamentAdminPanel tournament={tournament} />}
      </div>

      {!showGallery && <div className="mt-6"><V2TournamentGallery tournamentId={tournament.id} canManage={!!isAdmin} /></div>}
    </V2Page>
  );
}
