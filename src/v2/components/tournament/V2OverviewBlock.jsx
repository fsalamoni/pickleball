import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { sportOf } from '@/core/domain/sports';
import { SportBadges } from '@/v2/components/sports/SportChips';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  Info,
  Trophy,
  Plus,
  Users,
  Wallet,
} from 'lucide-react';
import V2CollapsibleCard from '@/v2/ui/V2CollapsibleCard';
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
import { FIT, FINDER_FACETS, FINDER_MIN_MODALITIES, finderStatsFrom, modalityFit } from '@/modules/tournament/domain/modalityFinder';
import { chosenTotalCents } from '@/modules/tournament/domain/pageLook';
import { ChooserCart, ChooserSearchToggle, ModalityChooser } from '@/v2/components/tournament/ModalityChooser';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useRespondPartnerInvite, useSelfCheckIn } from '@/modules/tournament/hooks/useTournament';
import { toast } from 'sonner';
import { bagOf, modalityKind, modalityPriceView, tiersText } from '@/modules/tournament/domain/bag';
import { rolarAte } from '@/v2/ui/rolarAte';
import { V2Badge, V2Button, V2ErrorState, V2Surface } from '@/v2/ui/primitives';
import { cn } from '@/core/lib/utils';
import { REG_WINDOW, isPaymentOpen, modalityBlockReason, registrationWindow } from '@/modules/tournament/domain/registrationWindow';
import { describeTiebreakOrder, tiebreakPresetOf } from '@/core/domain/tiebreak';
import { isTeamModality, tournamentTiebreakSummary } from '@/modules/tournament/domain/tournamentTiebreak';
import { BRACKET_FORMATS, normalizePhases } from '@/modules/tournament/domain/phases';
import { textSummary } from '@/core/domain/richText';
import { fmtMoeda, t } from '@/core/i18n';
import { CompetitionAbout } from '@/v2/components/competition/CompetitionText';
import SponsorsStrip from '@/v2/components/sponsors/SponsorsStrip';
import TournamentAwardsShowcase from '@/v2/components/tournament/awards/TournamentAwardsShowcase';
import VenueInfo from '@/v2/components/events/venue/VenueInfo';
import { placeOf } from '@/core/domain/maps';
import { modalitySponsor } from '@/core/domain/sponsors';
import { useHashScroll } from '@/v2/ui/useHashScroll';
import { LevelPill, levelStyleOf } from '@/v2/components/tournament/levelTone';
import {
  CapacityBar, CriteriaCard, RankingRule, ruleOrder,
} from '@/v2/components/competition/CompetitionOverview';

// O explorador só baixa quando a flag está ligada (docs/63).
const ModalityFinder = lazy(() => import('./ModalityFinder'));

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
/** Quem definiu a ordem e qual é — o texto muda com o que a organização escolheu. */
function tiebreakOrigin(resumo, order) {
  const pronta = tiebreakPresetOf(order);
  if (resumo.source === 'default') {
    return t('A organização não mudou a ordem de desempate, então vale a da plataforma: {nome}.', { nome: t(pronta?.label || 'Oficial (USA Pickleball)') });
  }
  return pronta
    ? t('Ordem de desempate escolhida pela organização: {nome}.', { nome: t(pronta.label) })
    : t('Ordem de desempate montada pela própria organização deste torneio.');
}

/** O confronto direto só é citado no rodapé quando está na ordem escolhida. */
const temConfronto = (order) => (order || []).some((k) => String(k).startsWith('head_to_head'));

function TiebreakCard({ tournament, modalities, modalitiesFailed }) {
  const resumo = tournamentTiebreakSummary(tournament, modalities);
  // Torneio antigo sem a ordem nas regras gerais: a ordem pode estar nas fases,
  // e sem as modalidades não dá para afirmar qual vale.
  const incerto = modalitiesFailed && resumo.source !== 'tournament';
  // Tudo em chave (mata-mata): não há tabela, avança quem vence o jogo.
  const fases = modalitiesFailed ? [] : modalities.filter((m) => !isTeamModality(m)).flatMap((m) => normalizePhases(m.stages));
  const soChave = !resumo.hasTeamModality && fases.length > 0 && fases.every((f) => BRACKET_FORMATS.has(f.type));
  if (soChave) {
    return (
      <CriteriaCard
        title={t('Como a classificação é definida')}
        description={t('Todas as modalidades são em chave (mata-mata): avança quem vence cada jogo, até a final. Não há tabela de pontos nem critério de desempate.')}
      />
    );
  }
  return (
    <CriteriaCard title={t('Como a classificação é definida')}>
      {incerto ? (
        <p className="mt-3 text-sm leading-7 text-white/60 sm:text-base" role="status">
          {t('Não deu para carregar as modalidades agora, então não dá para mostrar a ordem de desempate deste torneio. Recarregue a página para tentar de novo.')}
        </p>
      ) : resumo.uniform ? (
        <>
          <p className="mt-3 text-sm font-semibold leading-7 text-white sm:text-base">{tiebreakOrigin(resumo, resumo.order)}</p>
          <p className="mt-1 text-sm leading-7 text-white/60 sm:text-base">
            {t('A tabela de cada grupo ordena os inscritos por estes critérios, nesta ordem: o seguinte só conta quando o anterior empata, e quem continua empatado é comparado de novo, só entre si. A mesma ordem vale em todas as modalidades, em quem avança de fase e no pódio.')}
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
                {tiebreakPresetOf(v.order) && (
                  <p className="mt-1 text-xs font-semibold text-white/70">{t(tiebreakPresetOf(v.order).label)}</p>
                )}
                <p className="mt-1 text-sm leading-6 text-white/60">
                  {describeTiebreakOrder(v.order).map((c) => c.label).join(' → ')}
                </p>
              </div>
            ))}
          </div>
        </>
      )}
      <p className="mt-4 text-xs leading-5 text-white/50">
        {(resumo.uniform ? temConfronto(resumo.order) : resumo.variants.some((v) => temConfronto(v.order)))
          ? t('Nas chaves (mata-mata), passa quem vence o jogo. Critério que não se aplica, como o confronto direto entre quem não se enfrentou, é pulado.')
          : t('Nas chaves (mata-mata), passa quem vence o jogo.')}
      </p>
      {resumo.hasTeamModality && (
        <p className="mt-2 text-xs leading-5 text-white/50">
          {t('Modalidades de equipes têm critérios próprios do formato, que a organização não muda: vitórias de confronto → saldo de etapas → saldo de pontos → confronto direto.')}
        </p>
      )}
    </CriteriaCard>
  );
}

export function V2TournamentOverview({ tournament, isAdmin, onCartChange }) {
  const { user, userProfile } = useAuth();
  const finderOn = useFeatureFlag(FEATURE_FLAG.TOURNAMENT_MODALITY_FINDER);
  const sacolaDoTorneio = useFeatureFlag(FEATURE_FLAG.TOURNAMENT_BAG) ? bagOf(tournament) : null;
  // "Ler a descrição completa" da capa chega com #torneio-sobre; o botão
  // "Ver modalidades" de outra aba chega com #torneio-modalidades.
  useHashScroll();
  const [hashAtual] = useState(() => (typeof window !== 'undefined' ? window.location.hash : ''));
  const { data: modalities = [], isError: modalitiesFailed, refetch: refetchModalities } = useModalities(tournament.id);
  const { data: registrations = [], isError: registrationsFailed } = useRegistrationsByTournament(tournament.id);
  const [infoModalityId, setInfoModalityId] = useState(null);
  const [registerModalityId, setRegisterModalityId] = useState(null);
  // Os cartões que se marcam (docs/26 §30): o detalhe completo, a escolha, o
  // filtro rápido e a busca completa (o explorador) quando há muitas.
  const [detailId, setDetailId] = useState(null);
  const [escolhidas, setEscolhidas] = useState([]);
  const [filtro, setFiltro] = useState('eu');
  const comParametrosDeBusca = typeof window !== 'undefined'
    && ['q', 'para', 'modalidade', ...FINDER_FACETS].some((k) => new URLSearchParams(window.location.search).has(k));
  const [buscaCompleta, setBuscaCompleta] = useState(comParametrosDeBusca);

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


  const infoModality = modalities.find((m) => m.id === infoModalityId) || null;
  const registerModality = modalities.find((m) => m.id === registerModalityId) || null;

  const hasPrivateAccess =
    typeof window !== 'undefined' && Boolean(sessionStorage.getItem(`tournament_access_${tournament.id}`));
  const isPublic = (tournament.visibility || TOURNAMENT_VISIBILITY.PRIVATE) === TOURNAMENT_VISIBILITY.PUBLIC;
  const confirmedRegistrations = registrations.filter(isActiveRegistration).length;
  const abertas = registrationWindow(tournament) === REG_WINDOW.OPEN;

  // Os cartões que se marcam (docs/26 §30). Marca quem pode se inscrever
  // sozinho agora; o resto (inscrito, lotada, fora do prazo, não serve, a
  // equipe do torneio) abre o detalhe completo. Sem os números das inscrições
  // nada se marca: a tela não afirma vaga que não conferiu (docs/27).
  const podeInscrever = isPublic || hasPrivateAccess;
  const fits = useMemo(
    () => Object.fromEntries(modalities.map((m) => [m.id, modalityFit(m, userProfile || null, { tournament })])),
    [modalities, userProfile, tournament],
  );
  const convites = useMemo(
    () => new Set(registrations.filter((r) => canRespondToPartnerInvite(r, user?.uid)).map((r) => r.modality_id)),
    [registrations, user?.uid],
  );
  const marcavel = (m) => {
    const s = finderStats[m.id];
    return Boolean(!isAdmin && podeInscrever && s && !s.mine && !s.full && !convites.has(m.id)
      && !modalityBlockReason(tournament, m) && fits[m.id]?.status !== FIT.BLOCKED);
  };
  const escolhidasAgora = escolhidas.map((id) => modalities.find((m) => m.id === id)).filter((m) => m && marcavel(m));
  // O total estimado: na sacola por número de inscrições, as que a pessoa já tem contam antes.
  const jaTenho = modalities.filter((m) => finderStats[m.id]?.mine && modalityPriceView(sacolaDoTorneio, m).kind === 'bag').length;
  const totalEscolhido = chosenTotalCents(sacolaDoTorneio, escolhidasAgora, jaTenho);
  const temEscolha = escolhidasAgora.length > 0;
  useEffect(() => { onCartChange?.(temEscolha); }, [temEscolha, onCartChange]);
  const alternar = (m) => setEscolhidas((atual) => (atual.includes(m.id) ? atual.filter((x) => x !== m.id) : [...atual, m.id]));
  const detailModality = modalities.find((m) => m.id === detailId) || null;
  const muitas = finderOn && modalities.length >= FINDER_MIN_MODALITIES;
  const valorDaSacola = sacolaDoTorneio?.mode === 'count' && sacolaDoTorneio.tiers?.length
    ? tiersText(sacolaDoTorneio.tiers, (c) => fmtMoeda(c / 100))
    : '';
  const regrasDoJogo = RULESET_LABELS[tournament.scoring?.ruleset || tournament.ruleset] || t('Oficiais do esporte');
  // Quanta gente já entrou. O valor está na credencial da capa, e o explorador
  // conta as modalidades (com ele, a contagem não se repete aqui).
  const resumoModalidades = modalitiesFailed || modalities.length === 0 ? '' : [
    muitas && buscaCompleta ? null : modalities.length === 1 ? t('1 modalidade') : t('{n} modalidades', { n: modalities.length }),
    registrationsFailed ? null
      : confirmedRegistrations === 1 ? t('1 inscrição confirmada') : t('{n} inscrições confirmadas', { n: confirmedRegistrations }),
  ].filter(Boolean).join(' · ');

  // A capa mostra o primeiro parágrafo; o texto inteiro só aparece aqui
  // quando há mais que isso (senão seria a mesma frase duas vezes).
  const sobreCompleto = textSummary(tournament.description).more;

  return (
    <div className="space-y-6">
      {/* Quem chega procura primeiro ONDE jogar (docs/26 §25): as modalidades
          abrem a página. O resto vem depois, do mais pedido ao mais técnico. */}
      <section id="torneio-modalidades" className="scroll-mt-20 space-y-4" aria-labelledby="torneio-modalidades-titulo">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <h2 id="torneio-modalidades-titulo" className="font-display text-2xl font-bold text-ink sm:text-3xl">
              {abertas ? t('Escolha suas modalidades') : t('Modalidades')}
            </h2>
            {valorDaSacola && <p className="mt-1.5 text-[0.9375rem] text-gray-600">{t('Valor das inscrições: {valor}.', { valor: valorDaSacola })}</p>}
            {resumoModalidades && <p className="mt-1 text-sm text-gray-500">{resumoModalidades}</p>}
          </div>
          {muitas && <ChooserSearchToggle on={buscaCompleta} onClick={() => setBuscaCompleta((v) => !v)} />}
        </div>
        {!isPublic && !hasPrivateAccess && !isAdmin && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
            {t('Torneio privado: use o código recebido em')} <strong>{t('Ingressar com código')}</strong> {t('para liberar inscrições.')}
          </div>
        )}

        {modalitiesFailed ? (
          <V2ErrorState inline onRetry={refetchModalities} />
        ) : modalities.length === 0 ? (
          <V2Surface className="text-center">
            <p className="py-6 text-sm text-gray-500">
              {isAdmin
                ? t('Crie a primeira modalidade em "Gerenciar torneio" → Modalidades.')
                : t('A organização ainda não cadastrou as modalidades deste torneio.')}
            </p>
          </V2Surface>
        ) : muitas && buscaCompleta ? (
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
          <>
            {registrationsFailed && (
              <p className="text-sm text-amber-800" role="status">
                {t('Não deu para conferir as vagas agora. Abra a modalidade para se inscrever.')}
              </p>
            )}
            <ModalityChooser
              modalities={modalities}
              stats={finderStats}
              fits={fits}
              selected={escolhidas}
              isSelectable={marcavel}
              invites={convites}
              hasProfile={Boolean(userProfile)}
              filter={filtro}
              onFilter={setFiltro}
              onToggle={alternar}
              onOpen={(m) => setDetailId(m.id)}
            />
          </>
        )}
      </section>

      <SponsorsStrip doc={tournament} />

      {/* Sobre e local lado a lado no computador; um só ocupa a linha toda. */}
      <section className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2 lg:[&>*:only-child]:col-span-2">
        {sobreCompleto && (
          <V2Surface className="bg-mesh">
            <CompetitionAbout id="torneio-sobre" title={t('Sobre o torneio')} text={tournament.description} />
          </V2Surface>
        )}
        {/* O local que a organização marcou "Mostrar na página" (aba Local). */}
        <VenueInfo id="torneio-local" doc={tournament} fallback={placeOf(tournament.venue, tournament.city, tournament.state)} />
      </section>

      <TournamentAwardsShowcase tournament={tournament} modalities={modalities} />

      {/* Regras e desempate: quem precisa abre. Recolhido, o cabeçalho diz as
          regras do jogo, que é o que a maioria quer saber. */}
      <V2CollapsibleCard
        icon={BookOpen}
        iconClassName="text-ink"
        title={t('Regras e classificação')}
        summary={regrasDoJogo}
        sectionId="torneio:regras"
        defaultCollapsed
        forceOpen={['#torneio-criterio', '#torneio-formatos'].includes(hashAtual)}
        dica="torneio-criterio"
        id="torneio-regras"
        bodyClassName="space-y-4"
      >
        <p className="text-sm text-gray-600">
          <strong className="text-ink">{t('Regras do jogo:')}</strong> {regrasDoJogo}. {t('A pontuação de cada modalidade está na página dela.')}
        </p>
        <TiebreakCard tournament={tournament} modalities={modalities} modalitiesFailed={modalitiesFailed} />
        {!modalitiesFailed && <TournamentFormatRules tournament={tournament} modalities={modalities} />}
      </V2CollapsibleCard>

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
      {/* O detalhe: o cartão completo de sempre (convite, pagamento, check-in,
          lista de espera e o botão da inscrição) — uma porta de inscrição só. */}
      <Dialog open={Boolean(detailModality)} onOpenChange={(o) => !o && setDetailId(null)}>
        <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto p-3 sm:p-4">
          <DialogHeader className="sr-only">
            <DialogTitle>{detailModality?.name}</DialogTitle>
            <DialogDescription>{t('Detalhes e inscrição da modalidade')}</DialogDescription>
          </DialogHeader>
          {detailModality && fits[detailModality.id]?.reasons?.length > 0 && !finderStats[detailModality.id]?.mine && (
            <ul className={cn(
              'mb-3 list-disc rounded-3xl border p-4 pl-8 text-sm leading-6',
              fits[detailModality.id].status === FIT.BLOCKED ? 'border-red-200 bg-red-50 text-red-900' : 'border-amber-200 bg-amber-50 text-amber-900',
            )}>
              {fits[detailModality.id].reasons.map((r) => <li key={r}>{r}</li>)}
            </ul>
          )}
          {detailModality && renderCard(detailModality, () => setDetailId(null))}
        </DialogContent>
      </Dialog>
      <ChooserCart
        chosen={escolhidasAgora}
        totalCents={totalEscolhido}
        onRegister={() => setRegisterModalityId(escolhidasAgora[0].id)}
        onClear={() => setEscolhidas([])}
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
  // A cor da categoria (docs/26 §28): a faixa da borda, o ícone e a barra das vagas.
  const estilo = levelStyleOf(modality);

  return (
    <div
      className={cn(
        'relative flex h-full flex-col overflow-hidden rounded-4xl border border-gray-100 bg-paper-pure p-5 shadow-organic-sm sm:p-6',
        alreadyRegistered && 'border-acid/40 bg-acid/5',
      )}
    >
      {estilo && <span className={cn('absolute inset-y-0 left-0 w-1.5', estilo.stripe)} aria-hidden="true" />}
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
            <LevelPill modality={modality} />
            <SportBadges sports={[sportOf(modality)]} />
            <V2Badge tone="neutral">{MODALITY_FORMAT_LABELS[modality.format]}</V2Badge>
            <V2Badge tone="neutral">{GENDER_CATEGORY_LABELS[modality.gender_category]}</V2Badge>
            <V2Badge tone="neutral">{ageCategoryText(modality)}</V2Badge>
            {stageBadgeLabel && <V2Badge tone="neutral">{stageBadgeLabel}</V2Badge>}
          </div>
        </div>
        <div className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl', estilo?.pill || 'bg-ink text-acid')}>
          <Trophy className="h-4.5 w-4.5" aria-hidden="true" />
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
              <CapacityBar value={seats.occupied} max={modality.max_entries} full={slotsFull} barClass={estilo?.bar} />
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
