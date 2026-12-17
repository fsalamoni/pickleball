import React, { lazy, Suspense, useMemo, useState } from 'react';
import { sportOf } from '@/core/domain/sports';
import { SportBadges } from '@/v2/components/sports/SportChips';
import { Link } from 'react-router-dom';
import {
  Calendar,
  Clock,
  Globe,
  Info,
  MapPin,
  ShieldCheck,
  Sparkles,
  Trophy,
  Plus,
  Users,
  Wallet,
} from 'lucide-react';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import TournamentFormatRules from '@/v2/components/tournament/formatPatterns/TournamentFormatRules';
import { useModalities, useRegistrationsByTournament } from '@/modules/tournament/hooks/useTournament';
import {
  MODALITY_FORMAT_LABELS,
  GENDER_CATEGORY_LABELS,
  RULESET_LABELS,
  TOURNAMENT_STAGE_TYPE_LABELS,
  REGISTRATION_STATUS,
  TOURNAMENT_VISIBILITY,
} from '@/modules/tournament/domain/constants';
import { ageCategoryText } from '@/modules/tournament/domain/tournamentLists';
import {
  countOccupiedRegistrations,
  getCapacityProgress,
  isRegistrationCapacityReached,
} from '@/modules/tournament/domain/capacity';
import { modalitySeats } from '@/modules/tournament/domain/registrantsView';
import { ModalitySeatsSummary } from '@/v2/components/tournament/ModalityRegistrants';
import ModalityInfoModal from '@/modules/tournament/components/ModalityInfoModal';
import ModalityRegistrationDialog from '@/modules/tournament/components/ModalityRegistrationDialog';
import PixPaymentDialog from '@/modules/tournament/components/PixPaymentDialog';
import { tournamentHasPixConfig } from '@/modules/tournament/domain/payment';
import {
  canRespondToPartnerInvite,
  partnerInviteBadge,
} from '@/modules/tournament/domain/partnerInvite';
import { hasCheckedIn, isActiveRegistration, selfCheckInState } from '@/modules/tournament/domain/checkin';
import { registrationIncludesUid } from '@/modules/tournament/domain/teamFormat';
import { finderStatsFrom } from '@/modules/tournament/domain/modalityFinder';
import { useRespondPartnerInvite, useSelfCheckIn } from '@/modules/tournament/hooks/useTournament';
import { toast } from 'sonner';
import { bagOf, modalityKind } from '@/modules/tournament/domain/bag';
import { rolarAte } from '@/v2/ui/rolarAte';
import { V2Badge, V2Button, V2ErrorState, V2Surface } from '@/v2/ui/primitives';
import { cn } from '@/core/lib/utils';
import { isPaymentOpen, modalityBlockReason } from '@/modules/tournament/domain/registrationWindow';
import { formatInstant } from './RegistrationSchedule';
import { describeTiebreakOrder } from '@/core/domain/tiebreak';
import { tournamentTiebreakSummary } from '@/modules/tournament/domain/tournamentTiebreak';
import { t, fmtData } from '@/core/i18n';
import { CompetitionAbout } from '@/v2/components/competition/CompetitionText';
import SponsorsStrip from '@/v2/components/sponsors/SponsorsStrip';
import TournamentAwardsShowcase from '@/v2/components/tournament/awards/TournamentAwardsShowcase';
import VenueInfo from '@/v2/components/events/venue/VenueInfo';
import { placeOf } from '@/core/domain/maps';
import { modalitySponsor } from '@/core/domain/sponsors';
import { useHashScroll } from '@/v2/ui/useHashScroll';
import { modalityLevelLabel } from '@/modules/tournament/domain/modalityLevel';
import {
  CapacityBar, CriteriaCard, InfoSurface, RankingRule, SummaryTile, ruleOrder,
} from '@/v2/components/competition/CompetitionOverview';

// O explorador só baixa quando a flag está ligada (docs/63).
const ModalityFinder = lazy(() => import('./ModalityFinder'));

function formatDate(value) {
  if (!value) return null;
  try {
    const date = typeof value === 'string'
      ? new Date(`${value}T00:00:00`)
      : value?.toDate
        ? value.toDate()
        : new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    return fmtData(date, { dateStyle: 'short' });
  } catch {
    return null;
  }
}

function formatBRL(cents) {
  const value = Number(cents || 0) / 100;
  return `R$ ${value.toFixed(2).replace('.', ',')}`;
}

/**
 * O critério de classificação que VALE no torneio — a mesma ordem que a tabela,
 * o avanço de fase e o pódio usam (`tournamentTiebreak.js`). Antes este cartão
 * era texto fixo (vitórias → saldo → pontos) e não batia com o que o
 * organizador configurava, nem com o confronto direto que a plataforma aplica.
 */
function TiebreakCard({ tournament, modalities, modalitiesFailed }) {
  const resumo = tournamentTiebreakSummary(tournament, modalities);
  // Torneio antigo sem a ordem nas regras gerais: a ordem pode estar nas fases,
  // e sem as modalidades não dá para afirmar qual vale.
  const incerto = modalitiesFailed && resumo.source !== 'tournament';
  return (
    <CriteriaCard title={t('Como o ranking é calculado.')} dica="torneio-criterio">
      {incerto ? (
        <p className="mt-3 text-sm leading-7 text-white/60 sm:text-base" role="status">
          {t('Não deu para carregar as modalidades agora, então não dá para mostrar a ordem de desempate deste torneio. Recarregue a página para tentar de novo.')}
        </p>
      ) : resumo.uniform ? (
        <>
          <p className="mt-3 text-sm leading-7 text-white/60 sm:text-base">
            {t('A mesma ordem vale em todas as modalidades do torneio. Quando um critério separa os empatados, os que continuam empatados são comparados de novo, só entre eles.')}
          </p>
          <ol className="mt-6 space-y-3">
            {describeTiebreakOrder(resumo.order).map((c) => (
              <li key={c.key}>
                <RankingRule order={ruleOrder(c.position - 1)} title={c.label} description={c.help} />
              </li>
            ))}
          </ol>
        </>
      ) : (
        <>
          <p className="mt-3 text-sm leading-7 text-white/60 sm:text-base">
            {t('Neste torneio, cada modalidade segue a ordem de desempate escolhida para ela:')}
          </p>
          <div className="mt-6 space-y-3">
            {resumo.variants.map((v) => (
              <div key={v.order.join('|')} className="rounded-3xl border border-white/10 bg-white/5 p-4">
                <div className="font-display text-sm font-bold text-white">
                  {[...new Set(v.where.map((w) => w.modalityName || t('Modalidade')))].join(', ')}
                </div>
                <p className="mt-1 text-sm leading-6 text-white/60">
                  {describeTiebreakOrder(v.order).map((c) => c.label).join(' → ')}
                </p>
              </div>
            ))}
          </div>
        </>
      )}
      <p className="mt-4 text-xs leading-5 text-white/50">
        {t('Nas chaves (mata-mata), passa quem vence o jogo. Critério que não se aplica, como o confronto direto entre quem não se enfrentou, é pulado.')}
      </p>
      {resumo.hasTeamModality && (
        <p className="mt-2 text-xs leading-5 text-white/50">
          {t('Modalidades de equipes seguem os critérios do formato de equipes: vitórias de confronto → saldo de etapas → saldo de pontos → confronto direto.')}
        </p>
      )}
    </CriteriaCard>
  );
}

export function V2TournamentOverview({ tournament, isAdmin }) {
  const { user, userProfile } = useAuth();
  const finderOn = useFeatureFlag(FEATURE_FLAG.TOURNAMENT_MODALITY_FINDER);
  const sacolaDoTorneio = useFeatureFlag(FEATURE_FLAG.TOURNAMENT_BAG) ? bagOf(tournament) : null;
  // "Ler a descrição completa" da capa chega com #torneio-sobre.
  useHashScroll();
  const { data: modalities = [], isError: modalitiesFailed, refetch: refetchModalities } = useModalities(tournament.id);
  const { data: registrations = [], isError: registrationsFailed } = useRegistrationsByTournament(tournament.id);
  const [infoModalityId, setInfoModalityId] = useState(null);
  const [registerModalityId, setRegisterModalityId] = useState(null);

  const confirmedByModality = (mid) =>
    registrations.filter((r) => r.modality_id === mid && isActiveRegistration(r)).length;

  // Os números de cada modalidade para o explorador. Inscrições que falharam
  // ⇒ sem números: a lista não afirma "com vaga" nem "lotada" (docs/27).
  const finderStats = useMemo(
    () => finderStatsFrom(modalities, registrations, user?.uid, registrationsFailed),
    [modalities, registrations, registrationsFailed, user?.uid],
  );

  const renderCard = (m, onAfterAction) => (
    <ModalityCard
      key={m.id}
      modality={m}
      tournament={tournament}
      currentUserId={user?.uid}
      allRegistrations={registrations}
      isAdmin={isAdmin}
      onInfo={() => { onAfterAction?.(); setInfoModalityId(m.id); }}
      onRegister={() => { onAfterAction?.(); setRegisterModalityId(m.id); }}
    />
  );

  const startsAt = formatDate(tournament.starts_at);
  const endsAt = formatDate(tournament.ends_at);
  const deadline = formatInstant(tournament.registration_closes_ms) || formatDate(tournament.registration_deadline);

  const infoModality = modalities.find((m) => m.id === infoModalityId) || null;
  const registerModality = modalities.find((m) => m.id === registerModalityId) || null;

  const hasPrivateAccess =
    typeof window !== 'undefined' && Boolean(sessionStorage.getItem(`tournament_access_${tournament.id}`));
  const isPublic = (tournament.visibility || TOURNAMENT_VISIBILITY.PRIVATE) === TOURNAMENT_VISIBILITY.PUBLIC;
  const confirmedRegistrations = registrations.filter(isActiveRegistration).length;

  const datesText = startsAt || endsAt
    ? (startsAt && endsAt ? (startsAt === endsAt ? startsAt : `${startsAt} a ${endsAt}`) : startsAt || endsAt)
    : t('Período ainda não definido.');

  return (
    <div className="space-y-6">
      <section className="grid grid-cols-1 gap-4 xl:grid-cols-[1.1fr,0.9fr]">
        <V2Surface className="bg-mesh shadow-glow">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/10 px-3 py-1 text-xs font-bold text-acid">
            <Sparkles className="h-3.5 w-3.5" /> {t('Visão geral do torneio')}
          </div>
          <h3 className="mt-5 font-display text-3xl font-bold text-white">{t('Tudo o que atletas e organização precisam ler primeiro')}</h3>
          <p className="mt-3 max-w-2xl text-sm leading-7 text-white/70 sm:text-base">
            {t('Datas, local, regra esportiva e contexto das modalidades do torneio.')}
          </p>

          <div className="mt-8 grid gap-3 sm:grid-cols-3">
            <SummaryTile icon={Trophy} label={t('Modalidades')} value={modalities.length} description={t('frentes esportivas ativas neste torneio')} />
            <SummaryTile icon={Users} label={t('Inscrições confirmadas')} value={confirmedRegistrations} description={t('confirmadas até agora neste torneio')} />
            <SummaryTile
              icon={isPublic ? Globe : ShieldCheck}
              label={t('Acesso')}
              value={isPublic ? t('Público') : t('Privado')}
              description={isPublic ? t('qualquer atleta pode explorar e seguir para inscrição') : t('exige código para liberar as modalidades')}
            />
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <InfoSurface icon={Calendar} title={t('Datas do torneio')} description={datesText} />
            <InfoSurface icon={Clock} title={t('Inscrições até')} description={deadline || t('Prazo ainda não definido pelo admin.')} />
            <InfoSurface icon={MapPin} title={t('Local da competição')} description={tournament.venue || t('Quadra ou clube ainda não informado.')} />
            <InfoSurface
              icon={Trophy}
              title={t('Regras-base do torneio')}
              description={RULESET_LABELS[tournament.scoring?.ruleset || tournament.ruleset]
                ? t('{v1} · a pontuação é definida dentro de cada modalidade e fase', { v1: RULESET_LABELS[tournament.scoring?.ruleset || tournament.ruleset] })
                : t('A pontuação é definida dentro de cada modalidade e fase')}
            />
          </div>

          <CompetitionAbout id="torneio-sobre" title={t('Sobre o torneio')} text={tournament.description} />
        </V2Surface>

        <SponsorsStrip doc={tournament} />
        {/* O local que a organização marcou "Mostrar na página" (aba Local). */}
        <VenueInfo doc={tournament} fallback={placeOf(tournament.venue, tournament.city, tournament.state)} />
        <TournamentAwardsShowcase tournament={tournament} modalities={modalities} />

        <TiebreakCard tournament={tournament} modalities={modalities} modalitiesFailed={modalitiesFailed} />

        {!modalitiesFailed && <TournamentFormatRules tournament={tournament} modalities={modalities} />}

      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="font-display text-xs font-bold uppercase tracking-widest text-gray-500">{t('Modalidades')}</div>
            <h3 className="mt-2 font-display text-2xl font-bold text-ink">{t('Escolha onde jogar ou o que acompanhar')}</h3>
            <p className="mt-1 max-w-3xl text-sm leading-6 text-gray-500">
              {t('Cada card mostra formato, nível, capacidade e ação disponível para cada modalidade.')}
            </p>
          </div>
          {!isPublic && !hasPrivateAccess && !isAdmin && (
            <div className="rounded-full border border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">
              {t('Torneio privado: use o código recebido em')} <strong>{t('Ingressar com código')}</strong> {t('para liberar inscrições.')}
            </div>
          )}
        </div>

        {modalitiesFailed ? (
          <V2ErrorState inline onRetry={refetchModalities} />
        ) : modalities.length === 0 ? (
          <V2Surface className="text-center">
            <p className="py-6 text-sm text-gray-500">
              {isAdmin
                ? t('Vá em "Admin" para criar a primeira modalidade e abrir a experiência competitiva do torneio.')
                : t('O admin ainda não cadastrou modalidades para este torneio.')}
            </p>
          </V2Surface>
        ) : finderOn ? (
          <Suspense fallback={<div className="h-40 animate-pulse rounded-3xl bg-gray-50" />}>
            <ModalityFinder
              modalities={modalities}
              stats={finderStats}
              profile={userProfile || null}
              uid={user?.uid || null}
              tournament={tournament}
              renderDetail={(m, close) => renderCard(m, close)}
            />
          </Suspense>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {modalities.map((m) => renderCard(m))}
          </div>
        )}
      </section>

      <ModalityInfoModal
        modality={infoModality}
        tournament={tournament}
        registrationsCount={infoModality ? confirmedByModality(infoModality.id) : 0}
        sacola={sacolaDoTorneio}
        open={Boolean(infoModality)}
        onClose={() => setInfoModalityId(null)}
      />
      <ModalityRegistrationDialog
        modality={registerModality}
        tournament={tournament}
        isAdmin={isAdmin}
        open={Boolean(registerModality)}
        onClose={() => setRegisterModalityId(null)}
      />
    </div>
  );
}

function ModalityCard({ modality, tournament, currentUserId, allRegistrations, isAdmin, onInfo, onRegister }) {
  const fee = Number(modality.entry_fee_cents || 0);
  const apresenta = modalitySponsor(tournament, modality.id);
  const stageCount = modality.stages?.length || 0;
  const stageType = modality.stages?.[0]?.type;
  const stageBadgeLabel = stageCount > 1 ? t('{stageCount} fases', { stageCount }) : (stageType ? TOURNAMENT_STAGE_TYPE_LABELS[stageType] : null);
  const hasPrivateAccess =
    typeof window !== 'undefined' && Boolean(sessionStorage.getItem(`tournament_access_${tournament.id}`));
  const isPublic = (tournament.visibility || TOURNAMENT_VISIBILITY.PRIVATE) === TOURNAMENT_VISIBILITY.PUBLIC;
  const alreadyRegistered = allRegistrations.some(
    (r) => r.modality_id === modality.id && registrationIncludesUid(r, currentUserId),
  );
  // Fora da janela (rascunho, antes de abrir, depois de encerrar) só a equipe
  // do torneio inscreve; a pessoa vê o motivo no lugar do botão.
  const windowBlock = modalityBlockReason(tournament, modality, { isAdmin });
  const canRegister = !windowBlock && (isAdmin || isPublic || hasPrivateAccess);
  const modalityRegs = allRegistrations.filter((r) => r.modality_id === modality.id);
  const partnerInvitesOn = true;
  const paymentOn = true;
  const respondMutation = useRespondPartnerInvite();
  const [payOpen, setPayOpen] = useState(false);
  // Com a sacola ligada (docs/64) o pagamento é um só, na sacola do torneio.
  const sacola = useFeatureFlag(FEATURE_FLAG.TOURNAMENT_BAG) ? bagOf(tournament) : null;
  const tipoNaSacola = sacola?.mode === 'count' && !modality.team_config ? modalityKind(sacola, modality.id) : null;
  // Convite de dupla endereçado a mim, ainda pendente (flag partner_invites).
  const inviteForMe = partnerInvitesOn
    ? modalityRegs.find((r) => canRespondToPartnerInvite(r, currentUserId)) || null
    : null;
  const myRegistration = modalityRegs.find(
    (r) => r.user_id === currentUserId || r.player_a_user_id === currentUserId || r.player_b_user_id === currentUserId,
  ) || null;
  const myInviteBadge = partnerInvitesOn && myRegistration ? partnerInviteBadge(myRegistration) : null;
  // Pagamento PIX da própria inscrição pendente (flag payment_instructions).
  const canPayOwn = Boolean(
    paymentOn
    && tournamentHasPixConfig(tournament)
    && myRegistration
    && !sacola
    && myRegistration.status === REGISTRATION_STATUS.PENDING_PAYMENT
    // O pagamento fica à vista da abertura até o prazo para pagamento.
    && isPaymentOpen(tournament)
    && (myRegistration.created_by === currentUserId || myRegistration.player_a_user_id === currentUserId),
  );

  // Self check-in (flag athlete_self_checkin).
  const selfCheckinOn = true;
  const selfCheckInMutation = useSelfCheckIn();
  const checkInState = myRegistration
    ? selfCheckInState({ tournament, registration: myRegistration, uid: currentUserId })
    : null;
  const canCheckInOwn = Boolean(selfCheckinOn && checkInState?.pode);
  // Inscrito por outra pessoa (a organização, ou a dupla): a regra do banco não
  // deixa esta conta mudar a inscrição — então nada de botão que falha; a tela
  // diz onde o check-in se faz.
  const checkInWithOthers = Boolean(selfCheckinOn && checkInState?.motivo === 'outra_pessoa');

  async function handleSelfCheckIn() {
    if (!myRegistration) return;
    try {
      await selfCheckInMutation.mutateAsync(myRegistration.id);
      toast.success(t('Check-in feito. Bom jogo!'));
    } catch (err) {
      toast.error(err?.message || t('Não foi possível fazer o check-in.'));
    }
  }

  async function handleRespondInvite(accept) {
    if (!inviteForMe) return;
    try {
      await respondMutation.mutateAsync({ id: inviteForMe.id, accept });
      toast.success(accept ? t('Dupla confirmada! Boa sorte no torneio.') : t('Convite recusado.'));
    } catch (err) {
      toast.error(err?.message || t('Não foi possível responder ao convite.'));
    }
  }
  const occupied = countOccupiedRegistrations(modalityRegs);
  const slotsFull = isRegistrationCapacityReached(occupied, modality.max_entries);
  const waitlistOn = true;
  const canWaitlist = slotsFull && waitlistOn && !alreadyRegistered && !isAdmin;
  const modalityPagesOn = true;
  const teamsOn = true;
  const isTeam = teamsOn && !!modality.team_config;
  const modalityHref = `/torneios/${tournament.id}/modalidades/${modality.id}`;
  const seats = modalitySeats(modalityRegs, modality.max_entries);
  const pct = getCapacityProgress(seats.occupied, modality.max_entries);
  const pendingRegistrations = seats.pending;

  return (
    <div
      className={cn(
        'flex h-full flex-col rounded-4xl border border-gray-100 bg-paper-pure p-5 shadow-organic-sm sm:p-6',
        alreadyRegistered && 'border-acid/40 bg-acid/5',
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {modalityPagesOn ? (
              <Link to={modalityHref} className="font-display text-xl font-bold text-ink hover:underline">{modality.name}</Link>
            ) : (
              <h4 className="font-display text-xl font-bold text-ink">{modality.name}</h4>
            )}
            {alreadyRegistered && <V2Badge tone="green">{t('Você está inscrito')}</V2Badge>}
            {myInviteBadge && <V2Badge tone={myInviteBadge.tone}>{myInviteBadge.text}</V2Badge>}
          </div>
          {apresenta && (
            <p className="mt-1 flex items-center gap-2 text-xs text-gray-500">
              {apresenta.logo_url && <img src={apresenta.logo_url} alt="" loading="lazy" className="h-6 max-w-[5rem] object-contain" />}
              {apresenta.link ? (
                <a href={apresenta.link} target="_blank" rel="noopener noreferrer sponsored" className="hover:underline">{t('Apresentada por {nome}', { nome: apresenta.name })}</a>
              ) : t('Apresentada por {nome}', { nome: apresenta.name })}
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-1.5">
            <SportBadges sports={[sportOf(modality)]} />
            <V2Badge tone="neutral">{MODALITY_FORMAT_LABELS[modality.format]}</V2Badge>
            <V2Badge tone="neutral">{modalityLevelLabel(modality)}</V2Badge>
            <V2Badge tone="neutral">{GENDER_CATEGORY_LABELS[modality.gender_category]}</V2Badge>
            <V2Badge tone="neutral">{ageCategoryText(modality)}</V2Badge>
            {stageBadgeLabel && <V2Badge tone="neutral">{stageBadgeLabel}</V2Badge>}
          </div>
        </div>
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-ink text-acid">
          <Trophy className="h-4.5 w-4.5" />
        </div>
      </div>

      {inviteForMe && (
        <div className="mt-4 rounded-3xl border border-acid/40 bg-acid/10 p-4">
          <p className="text-sm font-semibold text-ink">
            {inviteForMe.player_a_name || t('Um atleta')} {t('te convidou para jogar como dupla nesta modalidade.')}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <V2Button size="sm" disabled={respondMutation.isPending} onClick={() => handleRespondInvite(true)}>
              {t('Aceitar convite')}
            </V2Button>
            <V2Button size="sm" variant="ghost" disabled={respondMutation.isPending} onClick={() => handleRespondInvite(false)}>
              {t('Recusar')}
            </V2Button>
          </div>
        </div>
      )}

      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <V2Surface variant="plano">
          <div className="text-2xs font-bold uppercase tracking-widest text-gray-500">{t('Vagas')}</div>
          {/* A vaga ocupada é a mesma conta que decide "lotado": a inscrição
              aguardando pagamento já segura a vaga (docs/26 §23). */}
          <ModalitySeatsSummary seats={seats} modality={modality} className="mt-2" />
          <div className="mt-3">
            {pct !== null ? (
              <CapacityBar value={seats.occupied} max={modality.max_entries} full={slotsFull} />
            ) : (
              <div className="rounded-2xl border border-dashed border-acid/40 bg-acid/10 px-3 py-2 text-2xs text-ink">
                {t('Vagas abertas sem limite definido para esta modalidade.')}
              </div>
            )}
          </div>
          {modalityPagesOn && (
            <Link to={`${modalityHref}?aba=inscricao`} className="mt-3 inline-block text-xs font-bold text-ink underline">
              {t('Ver inscritos')}
            </Link>
          )}
        </V2Surface>

        <V2Surface variant="plano">
          <div className="text-2xs font-bold uppercase tracking-widest text-gray-500">{t('Inscrição')}</div>
          <div className="mt-2 flex items-center gap-2 text-sm font-medium text-ink">
            <Wallet className="h-4 w-4 text-ink" />
            {tipoNaSacola === 'count'
              ? t('Cobrada na sacola de inscrições do torneio')
              : tipoNaSacola === 'free' || !(fee > 0) ? t('Gratuita') : formatBRL(fee)}
          </div>
          <p className="mt-3 text-xs leading-5 text-gray-500">
            {pendingRegistrations > 0
              ? t('Há {pendingRegistrations} inscrição(ões) adicional(is) aguardando confirmação ou processamento.', { pendingRegistrations })
              : t('Sem pendências extras registradas no momento.')}
          </p>
        </V2Surface>
      </div>

      <div className="mt-auto pt-5">
        <div className="mb-4 text-xs leading-5 text-gray-500">
          {alreadyRegistered
            ? t('Sua participação nesta modalidade já está registrada.')
            : canRegister
              ? slotsFull
                ? t('A modalidade atingiu a capacidade configurada para novas confirmações.')
                : isAdmin
                  ? t('Como admin, você pode adicionar jogadores diretamente por aqui.')
                  : t('Abra o diálogo para concluir sua inscrição nesta modalidade.')
              : windowBlock
                ? t(windowBlock)
                : t('Modalidade bloqueada até que o código de acesso do torneio privado seja validado.')}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          {modalityPagesOn ? (
            <V2Button asChild variant="ghost" size="sm">
              <Link to={modalityHref}><Info className="h-4 w-4" /> {t('Ver modalidade')}</Link>
            </V2Button>
          ) : (
            <V2Button variant="ghost" size="sm" onClick={onInfo}><Info className="h-4 w-4" /> {t('Informações')}</V2Button>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {alreadyRegistered && sacola && (
              <V2Button size="sm" variant="secondary" onClick={() => rolarAte(document.getElementById('torneio-sacola'))}>
                <Wallet className="h-4 w-4" />
                {t('Ver sacola')}
              </V2Button>
            )}
            {alreadyRegistered && canPayOwn && (
              <V2Button size="sm" variant="secondary" onClick={() => setPayOpen(true)}>
                <Wallet className="h-4 w-4" />
                {myRegistration?.payment_declared_at ? t('Pagamento informado') : t('Pagar inscrição')}
              </V2Button>
            )}
            {canCheckInOwn && (
              <V2Button size="sm" onClick={handleSelfCheckIn} disabled={selfCheckInMutation.isPending}>
                {selfCheckInMutation.isPending ? t('Confirmando…') : t('Fazer check-in')}
              </V2Button>
            )}
            {selfCheckinOn && hasCheckedIn(myRegistration) && (
              <V2Badge tone="green">{t('Check-in feito')}</V2Badge>
            )}
            {checkInWithOthers && (
              <span className="text-xs font-medium text-gray-500">{t('Check-in com quem fez a inscrição ou na mesa da organização')}</span>
            )}
            {isTeam ? (
              /* Equipes: inscreve pelo modal de equipes; a gestão do elenco e
                 os confrontos ficam na página da modalidade. */
              <>
                <V2Button asChild size="sm" variant="ghost">
                  <Link to={modalityHref}><Users className="h-4 w-4" /> {t('Ver equipes')}</Link>
                </V2Button>
                {alreadyRegistered ? (
                  <V2Badge tone="green">{t('Sua equipe está inscrita')}</V2Badge>
                ) : canRegister ? (
                  <V2Button size="sm" onClick={onRegister} disabled={slotsFull && !isAdmin} data-dica="torneio-inscrever">
                    <Plus className="h-4 w-4" />
                    {slotsFull && !isAdmin ? t('Modalidade lotada') : t('Inscrever equipe')}
                  </V2Button>
                ) : (
                  <V2Badge tone="neutral">{windowBlock ? t(windowBlock) : t('Privado: exige código')}</V2Badge>
                )}
              </>
            ) : alreadyRegistered ? (
              <V2Badge tone="green">{t('Inscrito')}</V2Badge>
            ) : canRegister ? (
              <V2Button size="sm" onClick={onRegister} disabled={slotsFull && !canWaitlist} data-dica="torneio-inscrever">
                <Plus className="h-4 w-4" />
                {canWaitlist ? t('Entrar na lista de espera') : slotsFull ? t('Modalidade lotada') : isAdmin ? t('Inscrever jogador') : t('Inscrever-se')}
              </V2Button>
            ) : (
              <V2Badge tone="neutral">{windowBlock ? t(windowBlock) : t('Privado: exige código')}</V2Badge>
            )}
          </div>
        </div>
      </div>

      {canPayOwn && payOpen && (
        <PixPaymentDialog
          open
          onClose={() => setPayOpen(false)}
          tournament={tournament}
          modality={modality}
          registrationId={myRegistration.id}
          paymentDeclared={Boolean(myRegistration.payment_declared_at)}
        />
      )}
    </div>
  );
}
