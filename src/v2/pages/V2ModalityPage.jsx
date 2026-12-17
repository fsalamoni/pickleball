import React, { useState } from 'react';
import { isDefaultSport, sportLabel, sportOf } from '@/core/domain/sports';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { Calendar, Layers, Plus, ShieldCheck, Target, Trophy, Users, Wallet } from 'lucide-react';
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
import { V2Badge, V2Button, V2Skeleton, V2Surface, V2ErrorState, V2BackLink, V2Page, HERO_TITLE } from '@/v2/ui/primitives';
import { cn } from '@/core/lib/utils';
import TeamModalityView from '@/v2/components/tournament/TeamModalityView';
import { registrationIncludesUid } from '@/modules/tournament/domain/teamFormat';
import { modalityBlockReason } from '@/modules/tournament/domain/registrationWindow';
import { t, tn } from '@/core/i18n';
import { useTournamentBag } from '@/modules/tournament/hooks/useTournamentBag';
import { modalityPriceView } from '@/modules/tournament/domain/bag';
import { modalityLevelLabel } from '@/modules/tournament/domain/modalityLevel';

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

  const badges = [
    ...(isDefaultSport(modality) ? [] : [sportLabel(sportOf(modality))]),
    isTeam ? t('Equipes') : MODALITY_FORMAT_LABELS[modality.format],
    modalityLevelLabel(modality),
    GENDER_CATEGORY_LABELS[modality.gender_category],
    ageCategoryText(modality),
  ].filter(Boolean);

  const preco = modalityPriceView(sacola, modality);
  const facts = [
    { icon: Layers, label: t('Formato'), value: competitionLabel(modality) },
    { icon: Target, label: t('Perfil'), value: modalityLevelLabel(modality) },
    { icon: Users, label: t('Inscrições'), value: seats.unlimited ? tn(seats.occupied, '{n} inscrita, sem limite', '{n} inscritas, sem limite') : tn(seats.free, '{occupiedCount}/{max_entries} ocupadas · {n} livre', '{occupiedCount}/{max_entries} ocupadas · {n} livres', { occupiedCount: seats.occupied, max_entries: seats.max }) },
    // Sacola cobrando pela contagem: a modalidade não fala de valor (docs/64 §5).
    ...(preco.kind === 'bag' ? [] : [{ icon: Wallet, label: t('Taxa'), value: preco.kind === 'fee' ? `R$ ${(preco.cents / 100).toFixed(2).replace('.', ',')}` : t('Gratuita') }]),
  ].filter(Boolean);

  const tabs = [
    { value: 'info', label: t('Visão geral') },
    { value: 'inscricao', label: t('Inscrição') },
    { value: 'jogos', label: t('Jogos') },
    { value: 'ranking', label: t('Ranking') },
    { value: 'fotos', label: t('Fotos') },
  ];

  return (
    <V2Page>
      <V2BackLink to={`/torneios/${tournamentId}`} className="mb-5">{tournament.name}</V2BackLink>

      {/* Hero */}
      <div className="relative overflow-hidden rounded-4xl bg-mesh p-8 shadow-organic">
        <div className="absolute -right-10 -top-10 h-56 w-56 rounded-full bg-acid opacity-20 blur-[80px]" />
        <div className="relative z-10">
          <span className="rounded-full border border-white/10 bg-white/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-acid">{t('Modalidade do torneio')}</span>
          <div className="mt-4 flex flex-wrap items-start gap-3">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/10 text-white backdrop-blur-sm"><Trophy className="h-6 w-6" /></div>
            <div className="min-w-0 flex-1">
              <h1 className={HERO_TITLE}>{modality.name}</h1>
              <div className="mt-3 flex flex-wrap gap-2">
                {badges.map((b) => <span key={b} className="rounded-full bg-white/15 px-3 py-1 text-xs font-bold text-white">{b}</span>)}
                {alreadyRegistered && <span className="rounded-full bg-acid px-3 py-1 text-xs font-bold text-ink"><ShieldCheck className="mr-1 inline h-3 w-3" /> {t('Inscrito')}</span>}
              </div>
            </div>
          </div>

          <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {facts.map(({ icon: Icon, label, value }) => (
              <div key={label} className="rounded-2.5xl border border-white/10 bg-white/10 p-4 backdrop-blur-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-2xs font-bold uppercase tracking-widest text-white/60">{label}</span>
                  <Icon className="h-4 w-4 text-white/70" />
                </div>
                <p className="mt-2 text-sm font-medium text-white">{value}</p>
              </div>
            ))}
          </div>

          <div className="mt-6 flex flex-wrap gap-2">
            <V2Button onClick={() => setRegisterOpen(true)} disabled={alreadyRegistered || !canRegister || (slotsFull && !isAdmin)}>
              <Plus className="h-4 w-4" /> {registerLabel}
            </V2Button>
            <V2Button asChild variant="ghost" className="border-white/20 bg-white/10 text-white hover:border-white/40">
              <Link to={`/torneios/${tournamentId}/jogos`}>{t('Ver jogos do torneio')}</Link>
            </V2Button>
          </div>
        </div>
      </div>

      <ModalityRegistrationDialog modality={modality} tournament={tournament} isAdmin={!!isAdmin} open={registerOpen} onClose={() => setRegisterOpen(false)} />

      {isTeam ? (
        <div className="mt-6">
          <TeamModalityView tournament={tournament} modality={modality} isAdmin={!!isAdmin} />
        </div>
      ) : (
        <>
      {/* Tabs */}
      <div className="mt-6 overflow-x-auto">
        <div className="inline-flex gap-1.5 rounded-full border border-gray-100 bg-paper-pure p-1.5 shadow-sm">
          {tabs.map((tt) => (
            <button key={tt.value} onClick={() => setTab(tt.value)}
              className={cn('whitespace-nowrap rounded-full px-5 py-2.5 text-sm font-semibold transition-colors', tab === tt.value ? 'bg-ink text-white shadow-md' : 'text-gray-500 hover:text-ink')}>
              {tt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-6">
        {tab === 'info' && <V2Surface><V2ModalityInfoContent modality={modality} tournament={tournament} registrationsCount={confirmed.length} sacola={sacola} /></V2Surface>}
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
