import React, { useState } from 'react';
import { isDefaultSport, sportLabel, sportOf } from '@/core/domain/sports';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Calendar, Layers, Plus, ShieldCheck, Trophy, Users } from 'lucide-react';
import TournamentHero from '@/v2/components/tournament/TournamentHero';
import { LevelPill, levelStyleOf } from '@/v2/components/tournament/levelTone';
import { CompetitionTabs } from '@/v2/components/competition/CompetitionNav';
import { coverOf } from '@/modules/tournament/domain/coverImage';
import { tournamentPeriodLabel } from '@/modules/tournament/domain/tournamentPeriod';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { useTournament, useIsTournamentAdmin, useModalities, useRegistrations } from '@/modules/tournament/hooks/useTournament';
import {
  MODALITY_FORMAT_LABELS, GENDER_CATEGORY_LABELS,
  TOURNAMENT_VISIBILITY, TOURNAMENT_STAGE_TYPE_LABELS,
} from '@/modules/tournament/domain/constants';
import { ageCategoryText } from '@/modules/tournament/domain/tournamentLists';
import { isActiveRegistration } from '@/modules/tournament/domain/checkin';
import { modalitySeats, registrantsVisibilityOf } from '@/modules/tournament/domain/registrantsView';
import ModalityRegistrants from '@/v2/components/tournament/ModalityRegistrants';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { countOccupiedRegistrations, isRegistrationCapacityReached } from '@/modules/tournament/domain/capacity';
import V2ModalityInfoContent from '@/v2/components/tournament/V2ModalityInfoContent';
import ModalityRegistrationDialog from '@/modules/tournament/components/ModalityRegistrationDialog';
import { V2ModalityGallery } from '@/v2/components/tournament/V2Gallery';
import { V2ModalityMatches } from '@/v2/components/tournament/V2MatchesBlock';
import { V2ModalityRanking } from '@/v2/components/tournament/V2RankingBlock';
import { V2Badge, V2Button, V2Skeleton, V2Surface, V2ErrorState, V2BackLink, V2Page } from '@/v2/ui/primitives';
import { cn } from '@/core/lib/utils';
import TeamModalityView from '@/v2/components/tournament/TeamModalityView';
import { registrationIncludesUid } from '@/modules/tournament/domain/teamFormat';
import { modalityBlockReason } from '@/modules/tournament/domain/registrationWindow';
import { t, tn } from '@/core/i18n';
import { useTournamentBag } from '@/modules/tournament/hooks/useTournamentBag';
import { modalityPriceView } from '@/modules/tournament/domain/bag';

const ABAS_DA_MODALIDADE = ['info', 'inscricao', 'jogos', 'ranking', 'fotos'];

function competitionLabel(modality) {
  const stages = Array.isArray(modality.stages) ? modality.stages : [];
  if (stages.length > 1) return t('{n} fases encadeadas', { n: stages.length });
  return TOURNAMENT_STAGE_TYPE_LABELS[stages[0]?.type] || t('Formato competitivo definido');
}

function registerLabelFor({ alreadyRegistered, canRegister, slotsFull, isAdmin, isTeam, windowBlock }) {
  // Esta é a página do atleta: o CTA é a inscrição dele. O organizador inscreve
  // e edita equipes no painel (aba Inscrições), não por aqui.
  if (alreadyRegistered) return isTeam ? t('Sua equipe está inscrita') : t('Você já está inscrito');
  if (!canRegister) return windowBlock ? t(windowBlock) : t('Torneio privado: exige código');
  if (slotsFull && !isAdmin) return t('Modalidade lotada');
  if (isTeam) return t('Inscrever equipe');
  return isAdmin ? t('Inscrever jogador') : t('Inscrever-se');
}

export default function V2ModalityPage() {
  const { tournamentId, modalityId } = useParams();
  const { user, isPlatformAdmin } = useAuth();
  const {
    data: tournament, isLoading: loadingT, isError: erroTorneio, refetch: recarregarTorneio,
  } = useTournament(tournamentId);
  const { data: isAdmin } = useIsTournamentAdmin(tournamentId);
  const sacola = useTournamentBag(tournament);
  const {
    data: modalities = [], isLoading: loadingM, isError: erroModalidades, refetch: recarregarModalidades,
  } = useModalities(tournamentId);
  const registrationsQuery = useRegistrations(modalityId);
  const registrations = registrationsQuery.data || [];
  const visibilityOn = useFeatureFlag(FEATURE_FLAG.TOURNAMENT_REGISTRANTS_VIEW);
  const [registerOpen, setRegisterOpen] = useState(false);
  // `?aba=inscricao` (o "Ver inscritos" do cartão da modalidade) abre direto
  // na lista; o valor é contrato de link.
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState(() => (ABAS_DA_MODALIDADE.includes(searchParams.get('aba')) ? searchParams.get('aba') : 'info'));

  if (loadingT || loadingM) {
    return <V2Page className="space-y-6"><V2Skeleton className="h-64 rounded-4xl" /><V2Skeleton className="h-96 rounded-4xl" /></V2Page>;
  }

  // ⚠️ FALHA não é ausência: a modalidade "não encontrada" por uma queda de
  // rede manda o atleta concluir que a categoria dele saiu do torneio.
  if (erroTorneio || erroModalidades) {
    return (
      <V2Page>
        <V2Surface>
          <V2ErrorState
            title={t('Não foi possível carregar a modalidade')}
            description={t('A conexão falhou no meio do caminho. Ela continua lá — tente de novo.')}
            onRetry={() => { recarregarTorneio(); recarregarModalidades(); }}
          />
        </V2Surface>
      </V2Page>
    );
  }

  const modality = modalities.find((m) => m.id === modalityId);
  if (!tournament || !modality) {
    return (
      <V2Page>
        <V2Surface className="text-center">
          <Trophy className="mx-auto h-10 w-10 text-gray-300" />
          <h2 className="mt-3 font-display text-lg font-bold text-ink">{t('Modalidade não encontrada')}</h2>
          <Link to={`/torneios/${tournamentId}`} className="mt-2 inline-block text-sm font-bold text-ink underline">{t('Voltar ao torneio')}</Link>
        </V2Surface>
      </V2Page>
    );
  }

  // Modalidade de EQUIPES: substitui a inscrição/abas padrão pela visão de
  // equipes (inscrição de elenco, confrontos e classificação). Modalidades
  // comuns seguem exatamente como antes.
  const isTeam = !!modality.team_config;

  const confirmed = registrations.filter(isActiveRegistration);
  // Quem organiza vê todas as inscrições com a situação (a pedida pela
  // sacola, aguardando pagamento, também); o público vê a escolha do torneio.
  const organizer = Boolean(isAdmin || isPlatformAdmin || (user?.uid && tournament.creator_uid === user.uid));
  const visibility = registrantsVisibilityOf(tournament, visibilityOn);
  const seats = modalitySeats(registrations, modality.max_entries);
  const occupiedCount = countOccupiedRegistrations(registrations);
  const slotsFull = isRegistrationCapacityReached(occupiedCount, modality.max_entries);
  const hasPrivateAccess = typeof window !== 'undefined' && Boolean(sessionStorage.getItem(`tournament_access_${tournament.id}`));
  const isPublic = (tournament.visibility || TOURNAMENT_VISIBILITY.PRIVATE) === TOURNAMENT_VISIBILITY.PUBLIC;
  // Fora da janela (rascunho, antes de abrir, depois de encerrar) só a equipe inscreve.
  const windowBlock = modalityBlockReason(tournament, modality, { isAdmin: !!isAdmin });
  const canRegister = !windowBlock && (!!isAdmin || isPublic || hasPrivateAccess);
  const alreadyRegistered = registrations.some((r) => registrationIncludesUid(r, user?.uid));
  const registerLabel = registerLabelFor({ alreadyRegistered, canRegister, slotsFull, isAdmin: !!isAdmin, isTeam, windowBlock });

  // A categoria vai na etiqueta colorida (LevelPill); aqui o resto.
  const badges = [
    ...(isDefaultSport(modality) ? [] : [sportLabel(sportOf(modality))]),
    isTeam ? t('Equipes') : MODALITY_FORMAT_LABELS[modality.format],
    GENDER_CATEGORY_LABELS[modality.gender_category],
    ageCategoryText(modality),
  ].filter(Boolean);
  const tom = levelStyleOf(modality);

  // Sacola cobrando pela contagem: a modalidade não fala de valor (docs/64 §5).
  const preco = modalityPriceView(sacola, modality);
  const precoTexto = preco.kind === 'fee' ? `R$ ${(preco.cents / 100).toFixed(2).replace('.', ',')}` : t('Gratuita');
  const facts = [
    { key: 'formato', icon: Layers, tone: 'violet', label: t('Formato'), content: competitionLabel(modality) },
    { key: 'quando', icon: Calendar, tone: 'blue', label: t('Quando'), content: tournamentPeriodLabel(tournament) || t('Datas a definir') },
  ];

  const tabs = [
    { value: 'info', label: t('Visão geral') },
    { value: 'inscricao', label: t('Inscrição') },
    { value: 'jogos', label: t('Jogos') },
    { value: 'ranking', label: t('Classificação') },
    { value: 'fotos', label: t('Fotos') },
  ];

  return (
    <V2Page>
      <V2BackLink to={`/torneios/${tournamentId}`} className="mb-5">{tournament.name}</V2BackLink>

      {/* A capa da modalidade é a do torneio (docs/26 §31): mesma quadra (ou
          capa enviada), a cor da categoria e o cartão da inscrição por cima. */}
      <TournamentHero
        cover={coverOf(tournament)}
        title={modality.name}
        pills={(
          <>
            <LevelPill modality={modality} />
            {badges.map((b) => <span key={b} className="inline-flex items-center rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-bold text-gray-700">{b}</span>)}
          </>
        )}
        facts={facts}
        pass={(
          <section aria-label={t('Inscrição na modalidade')} className="flex flex-col gap-3.5 rounded-[1.75rem] bg-paper-pure p-5 text-ink shadow-organic sm:p-6">
            {alreadyRegistered && (
              <span className="inline-flex w-fit items-center gap-1 rounded-full bg-green-100 px-2.5 py-1 text-xs font-bold text-green-800">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> {isTeam ? t('Sua equipe está inscrita') : t('Você está inscrito')}
              </span>
            )}
            <p className="font-display text-2xl font-bold leading-tight text-ink">
              {seats.unlimited
                ? tn(seats.occupied, '{n} inscrição feita', '{n} inscrições feitas')
                : seats.full ? t('Modalidade lotada') : tn(seats.free, '{n} vaga livre', '{n} vagas livres')}
            </p>
            {!seats.unlimited && seats.max > 0 && (
              <div className="h-2 overflow-hidden rounded-full bg-gray-100" role="progressbar" aria-label={t('Vagas preenchidas')}
                aria-valuenow={Math.min(seats.occupied, seats.max)} aria-valuemin={0} aria-valuemax={seats.max}>
                <div className={cn('h-full rounded-full', seats.full ? 'bg-amber-500' : (tom?.bar || 'bg-ink'))}
                  style={{ width: `${Math.min(100, Math.round((seats.occupied / seats.max) * 100))}%` }} />
              </div>
            )}
            {preco.kind !== 'bag' && (
              <p className="text-sm text-gray-500">{t('Valor')}: <strong className="font-semibold text-ink">{precoTexto}</strong></p>
            )}
            {!alreadyRegistered && (
              <button type="button" onClick={() => setRegisterOpen(true)} disabled={!canRegister || (slotsFull && !isAdmin)}
                className="btn-press flex min-h-[3.25rem] w-full items-center justify-center gap-2.5 rounded-full bg-acid px-5 text-base font-bold text-ink hover:brightness-95 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ink/30 disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-500 disabled:hover:brightness-100">
                <Plus className="h-5 w-5" aria-hidden="true" /> {registerLabel}
              </button>
            )}
            <Link to={`/torneios/${tournamentId}/jogos`} className="text-center text-sm font-semibold text-ink underline underline-offset-4 hover:no-underline">
              {t('Ver jogos do torneio')}
            </Link>
          </section>
        )}
      />

      <ModalityRegistrationDialog modality={modality} tournament={tournament} isAdmin={!!isAdmin} open={registerOpen} onClose={() => setRegisterOpen(false)} />

      {isTeam ? (
        <div className="mt-6">
          <TeamModalityView tournament={tournament} modality={modality} isAdmin={!!isAdmin} />
        </div>
      ) : (
        <>
      {/* As mesmas abas escuras da página do torneio. */}
      <div className="pointer-events-none relative z-20 mt-6 sm:sticky sm:top-3">
        <CompetitionTabs tabs={tabs} active={tab} onSelect={setTab} ariaLabel={t('Abas da modalidade')} variant="dark" className="pointer-events-auto" />
      </div>

      <div className="mt-6">
        {tab === 'info' && <V2Surface><V2ModalityInfoContent modality={modality} tournament={tournament} registrationsCount={confirmed.length} sacola={sacola} hideBadges /></V2Surface>}
        {tab === 'inscricao' && (
          <V2Surface>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold text-ink">{t('Inscrição na modalidade')}</h3>
                <p className="mt-1 text-sm text-gray-500">{t('{n} inscrição(ões) confirmada(s)', { n: seats.confirmed })}{seats.pending > 0 ? t(' · {n} aguardando', { n: seats.pending }) : ''}{!isPublic && !hasPrivateAccess && !isAdmin ? t(' · torneio privado (use o código)') : ''}</p>
              </div>
              {canRegister ? (
                <V2Button onClick={() => setRegisterOpen(true)} disabled={alreadyRegistered || (slotsFull && !isAdmin)}><Plus className="h-4 w-4" /> {registerLabel}</V2Button>
              ) : <V2Badge tone="neutral">{windowBlock ? t(windowBlock) : t('Privado: exige código')}</V2Badge>}
            </div>
            <div className="mt-5">
              <h4 className="mb-3 flex items-center gap-2 text-sm font-bold text-ink"><Users className="h-4 w-4" /> {t('Inscritos')}</h4>
              <ModalityRegistrants
                tournament={tournament}
                modality={modality}
                query={registrationsQuery}
                visibility={visibility}
                organizer={organizer}
                uid={user?.uid}
              />
            </div>
          </V2Surface>
        )}
        {tab === 'jogos' && <V2ModalityMatches tournament={tournament} modality={modality} isAdmin={!!isAdmin} />}
        {tab === 'ranking' && <V2ModalityRanking modality={modality} />}
        {tab === 'fotos' && <V2ModalityGallery tournamentId={tournament.id} modalityId={modality.id} canManage={!!isAdmin} />}
      </div>

        </>
      )}
    </V2Page>
  );
}
