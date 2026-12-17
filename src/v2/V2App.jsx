import React, { Suspense, lazy } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { loginComVolta } from '@/core/domain/internalLink';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import V2Layout from '@/v2/components/V2Layout';
import GamificationErrorBoundary from '@/v2/components/GamificationErrorBoundary';
import V2RouteBoundary from '@/v2/components/V2RouteBoundary';

// Páginas nativas v2 (design Athleisure Premium).
const V2Dashboard = lazy(() => import('@/v2/pages/V2Dashboard'));
const V2Arenas = lazy(() => import('@/v2/pages/V2Arenas'));
const V2ArenaDetail = lazy(() => import('@/v2/pages/V2ArenaDetail'));
const V2Tournaments = lazy(() => import('@/v2/pages/V2Tournaments'));
const V2Tournament = lazy(() => import('@/v2/pages/V2Tournament'));
const V2TournamentAdmin = lazy(() => import('@/v2/pages/V2TournamentAdmin'));
const V2MyTournamentsAdmin = lazy(() => import('@/v2/pages/V2MyTournamentsAdmin'));
const V2Athletes = lazy(() => import('@/v2/pages/V2Athletes'));
const V2AthleteProfile = lazy(() => import('@/v2/pages/V2AthleteProfile'));
const V2Ranking = lazy(() => import('@/v2/pages/V2Ranking'));
const V2FindPlayers = lazy(() => import('@/v2/pages/V2FindPlayers'));
const V2OpenGames = lazy(() => import('@/v2/pages/V2OpenGames'));
const V2Community = lazy(() => import('@/v2/pages/V2Community'));
const V2Partners = lazy(() => import('@/v2/pages/V2Partners'));
const V2Clubs = lazy(() => import('@/v2/pages/V2Clubs'));
const V2ClubDetail = lazy(() => import('@/v2/pages/V2ClubDetail'));
const V2ClubManage = lazy(() => import('@/v2/pages/V2ClubManage'));
const V2Performance = lazy(() => import('@/v2/pages/V2Performance'));
const V2Achievements = lazy(() => import('@/v2/pages/V2Achievements'));
const V2GamificationHome = lazy(() => import('@/v2/pages/V2GamificationHome'));
const V2HallOfFame = lazy(() => import('@/v2/pages/V2HallOfFame'));
const V2GamificationReview = lazy(() => import('@/v2/pages/V2GamificationReview'));
const V2GamificationSettings = lazy(() => import('@/v2/pages/V2GamificationSettings'));
const V2GamificationGuide = lazy(() => import('@/v2/pages/V2GamificationGuide'));
const V2PublicAchievements = lazy(() => import('@/v2/pages/V2PublicAchievements'));
const V2SocialBonds = lazy(() => import('@/v2/pages/V2SocialBonds'));
const V2Bookings = lazy(() => import('@/v2/pages/V2Bookings'));
const V2Profile = lazy(() => import('@/v2/pages/V2Profile'));
const V2Chat = lazy(() => import('@/v2/pages/V2Chat'));

// Páginas nativas v2 de autoria e admin.
const V2CreateTournament = lazy(() => import('@/v2/pages/V2CreateTournament'));
// Ligas (flags leagues_*): ao lado dos torneios, módulo próprio (docs/57).
const V2Leagues = lazy(() => import('@/v2/pages/V2Leagues'));
const V2CreateLeague = lazy(() => import('@/v2/pages/V2CreateLeague'));
const V2Events = lazy(() => import('@/v2/pages/V2Events'));
const V2PersonEventCreate = lazy(() => import('@/v2/pages/V2PersonEventCreate'));
const V2PersonEvent = lazy(() => import('@/v2/pages/V2PersonEvent'));
const V2PersonEventManage = lazy(() => import('@/v2/pages/V2PersonEventManage'));
const V2League = lazy(() => import('@/v2/pages/V2League'));
const V2LeagueAdmin = lazy(() => import('@/v2/pages/V2LeagueAdmin'));
const V2JoinTournament = lazy(() => import('@/v2/pages/V2JoinTournament'));
const V2CreateArena = lazy(() => import('@/v2/pages/V2CreateArena'));
const V2CreateClub = lazy(() => import('@/v2/pages/V2CreateClub'));
const V2Circuits = lazy(() => import('@/v2/pages/V2Circuits'));
const V2CircuitManage = lazy(() => import('@/v2/pages/V2CircuitManage'));
const V2Coaches = lazy(() => import('@/v2/pages/V2Coaches'));
const V2CoachProfile = lazy(() => import('@/v2/pages/V2CoachProfile'));
const V2CoachAgenda = lazy(() => import('@/v2/pages/V2CoachAgenda'));
const V2StudentLessons = lazy(() => import('@/v2/pages/V2StudentLessons'));
const V2ProfileEdit = lazy(() => import('@/v2/pages/V2ProfileEdit'));

const V2AdminConsole = lazy(() => import('@/v2/pages/V2AdminConsole'));
const V2AdminOwnerRestore = lazy(() => import('@/v2/pages/V2AdminOwnerRestore'));
const V2AdminOwnerDebug = lazy(() => import('@/v2/pages/V2AdminOwnerDebug'));

// Ainda reutilizando as páginas provadas do app atual dentro do shell v2
// (conteúdo estático, gestão de arena, modalidade e evento).
// Autoria/gestão/conteúdo — nativo v2.
const V2FormatsGuide = lazy(() => import('@/v2/pages/V2FormatsGuide'));
const V2ModalityPage = lazy(() => import('@/v2/pages/V2ModalityPage'));
const V2ArenaManage = lazy(() => import('@/v2/pages/V2ArenaManage'));
const V2ArenaOnboarding = lazy(() => import('@/v2/pages/V2ArenaOnboarding'));
const V2ArenaModules = lazy(() => import('@/v2/pages/V2ArenaModules'));
const V2ArenaGameDays = lazy(() => import('@/v2/pages/V2ArenaGameDays'));
const V2ArenaOpenMatch = lazy(() => import('@/v2/pages/V2ArenaOpenMatch'));
const V2ArenaAdminOpenMatch = lazy(() => import('@/v2/pages/V2ArenaAdminOpenMatch'));
const V2ArenaMatchmaking = lazy(() => import('@/v2/pages/V2ArenaMatchmaking'));
const V2ArenaMembers = lazy(() => import('@/v2/pages/V2ArenaMembers'));
const V2ArenaAdminMembers = lazy(() => import('@/v2/pages/V2ArenaAdminMembers'));
const V2ArenaPDV = lazy(() => import('@/v2/pages/V2ArenaPDV'));
const V2ArenaAdminPDV = lazy(() => import('@/v2/pages/V2ArenaAdminPDV'));
const V2ArenaClasses = lazy(() => import('@/v2/pages/V2ArenaClasses'));
const V2ArenaCoaches = lazy(() => import('@/v2/pages/V2ArenaCoaches'));
const V2ArenaLeagues = lazy(() => import('@/v2/pages/V2ArenaLeagues'));
const V2ArenaCampaign = lazy(() => import('@/v2/pages/V2ArenaCampaign'));
// Divulgação da plataforma e dos professores (Onda CG, flags `platform_marketing` / `coach_marketing`).
const V2PromoCampaign = lazy(() => import('@/v2/pages/V2PromoCampaign'));
const V2Promotions = lazy(() => import('@/v2/pages/V2Promotions'));
const V2ArenaMarketing = lazy(() => import('@/v2/pages/V2ArenaMarketing'));
const V2ArenaOperations = lazy(() => import('@/v2/pages/V2ArenaOperations'));
const V2ArenaCheckin = lazy(() => import('@/v2/pages/V2ArenaCheckin'));
const V2ArenaAttendance = lazy(() => import('@/v2/pages/V2ArenaAttendance'));
const V2ArenaAdvanced = lazy(() => import('@/v2/pages/V2ArenaAdvanced'));
const V2EventDetail = lazy(() => import('@/v2/pages/V2EventDetail'));
const V2EventManage = lazy(() => import('@/v2/pages/V2EventManage'));
const V2NotFound = lazy(() => import('@/v2/pages/V2NotFound'));
const V2DoublesRanking = lazy(() => import('@/v2/pages/V2DoublesRanking'));
const V2Help = lazy(() => import('@/v2/pages/V2Help'));
const V2MyGames = lazy(() => import('@/v2/pages/V2MyGames'));
const V2GameDays = lazy(() => import('@/v2/pages/V2GameDays'));
const V2LineControl = lazy(() => import('@/v2/pages/V2LineControl'));
const V2TournamentLineControl = lazy(() => import('@/v2/pages/V2TournamentLineControl'));
const V2Legal = lazy(() => import('@/v2/pages/V2Legal'));
const V2LegalDocument = lazy(() => import('@/v2/pages/V2LegalDocument'));
const V2Settings = lazy(() => import('@/v2/pages/V2Settings'));
const V2Notifications = lazy(() => import('@/v2/pages/V2Notifications'));
const V2Market = lazy(() => import('@/v2/pages/V2Market'));
const V2MarketListing = lazy(() => import('@/v2/pages/V2MarketListing'));
const V2MarketSeller = lazy(() => import('@/v2/pages/V2MarketSeller'));
const V2MarketFavorites = lazy(() => import('@/v2/pages/V2MarketFavorites'));
const V2MarketSearches = lazy(() => import('@/v2/pages/V2MarketSearches'));
const V2MarketGiftCards = lazy(() => import('@/v2/pages/V2MarketGiftCards'));
const V2MarketCart = lazy(() => import('@/v2/pages/V2MarketCart'));
const V2MarketOrders = lazy(() => import('@/v2/pages/V2MarketOrders'));
const V2MarketOrder = lazy(() => import('@/v2/pages/V2MarketOrder'));
const V2MarketOffer = lazy(() => import('@/v2/pages/V2MarketOffer'));
const V2MarketSell = lazy(() => import('@/v2/pages/V2MarketSell'));
const V2Federations = lazy(() => import('@/v2/pages/V2Federations'));
const V2FederationApply = lazy(() => import('@/v2/pages/V2FederationApply'));
const V2FederationDetail = lazy(() => import('@/v2/pages/V2FederationDetail'));
const V2FederationJoin = lazy(() => import('@/v2/pages/V2FederationJoin'));
const V2FederationManage = lazy(() => import('@/v2/pages/V2FederationManage'));
const V2MarketListingEditor = lazy(() => import('@/v2/pages/V2MarketListingEditor'));
const V2MarketStoreApply = lazy(() => import('@/v2/pages/V2MarketStoreApply'));
// Centro de Treino (flag `training_center`): cada tela se fecha sozinha com a flag desligada.
const V2Training = lazy(() => import('@/v2/pages/V2Training'));
// Carreira (flag `athlete_career`): a tela se fecha sozinha com a flag desligada.
const V2Career = lazy(() => import('@/v2/pages/V2Career'));
const V2AvatarStudio = lazy(() => import('@/v2/pages/V2AvatarStudio'));
// O link de convite da dupla sem conta (PR 6); sem login, o App.jsx mostra a explicação.
const V2CareerInvite = lazy(() => import('@/v2/pages/V2CareerInvite'));
// O link de convite do evento (docs/59 §4); sem login, o App.jsx mostra o evento e leva ao login.
const V2EventInvite = lazy(() => import('@/v2/pages/V2EventInvite'));
const V2TrainingItem = lazy(() => import('@/v2/pages/V2TrainingItem'));
const V2TrainingEditor = lazy(() => import('@/v2/pages/V2TrainingEditor'));
const V2TrainingPlan = lazy(() => import('@/v2/pages/V2TrainingPlan'));
const V2TrainingTechniques = lazy(() => import('@/v2/pages/V2TrainingTechniques'));
const V2Search = lazy(() => import('@/v2/pages/V2Search'));

// Conteúdo de referência — nativo v2.
const V2Rules = lazy(() => import('@/v2/pages/V2Rules'));
const V2Leveling = lazy(() => import('@/v2/pages/V2Leveling'));
const V2History = lazy(() => import('@/v2/pages/V2History'));
const V2Conduct = lazy(() => import('@/v2/pages/V2Conduct'));
const V2Privacy = lazy(() => import('@/v2/pages/V2Privacy'));

/**
 * Isola uma rota de gamificação: um erro dentro dela vira o fallback amigável
 * do boundary em vez de derrubar a árvore inteira do app.
 */
function Gamified({ children }) {
  return <GamificationErrorBoundary>{children}</GamificationErrorBoundary>;
}

/**
 * Isola uma tela: o erro vira um cartão NO LUGAR DELA, dentro do layout, em
 * vez de subir até o boundary global — que fica acima do Router, nunca reseta
 * e substituía o aplicativo inteiro, tirando a barra lateral e a navegação de
 * quem só queria sair daquela tela. Ver `V2RouteBoundary`.
 */
function Isolada({ nome, children }) {
  return <V2RouteBoundary name={nome}>{children}</V2RouteBoundary>;
}

function V2Spinner({ full = true }) {
  return (
    <div className={full ? 'v2-root flex h-[100dvh] w-full items-center justify-center bg-paper' : 'flex min-h-[60vh] w-full items-center justify-center'}>
      <div className="h-10 w-10 animate-spin rounded-full border-2 border-ink border-t-transparent" />
    </div>
  );
}

/**
 * V2App — "Athleisure Premium", a camada de apresentação OFICIAL e INTEGRAL
 * da plataforma PickleRush.
 *
 * É montada em `/*` pelo `App.jsx` raiz para todo usuário autenticado, e a
 * camada V2 também atende as rotas públicas (landing, login, espectador,
 * impressão) por meio do mesmo `App.jsx`.
 *
 * Reutiliza integralmente a camada de dados (`src/modules/*` — hooks,
 * services, Firestore) como fonte única de domínio.
 */
export default function V2App() {
  const { isAuthenticated, isLoadingAuth, isAuthAvailable } = useAuth();
  const allowLocalPreview = import.meta.env.DEV && !isAuthAvailable;
  const location = useLocation();

  if (isLoadingAuth) return <V2Spinner />;
  if (!isAuthenticated && !allowLocalPreview) return <Navigate to={loginComVolta(location)} replace />;

  return (
    <V2Layout>
      <Suspense fallback={<V2Spinner full={false} />}>
        <Routes>
          <Route index element={<V2Dashboard />} />

          {/* Arenas */}
          <Route path="arenas" element={<V2Arenas />} />
          <Route path="arenas/criar" element={<V2CreateArena />} />
          <Route path="arenas/:arenaId" element={<V2ArenaDetail />} />
          <Route path="arenas/:arenaId/gerir" element={<V2ArenaManage />} />
          <Route path="arenas/:arenaId/onboarding" element={<V2ArenaOnboarding />} />
          <Route path="arenas/:arenaId/gerir/modulos" element={<V2ArenaModules />} />
          {/* Dia de jogo da arena (flag `arena_game_day`): a lista e a condução
              de um dia. Rota própria, no ambiente da ARENA — o ambiente do
              atleta segue sendo `/dia-de-jogo/:id`, com o mesmo miolo. */}
          <Route path="arenas/:arenaId/gerir/dia-de-jogo" element={<Isolada nome="dia-de-jogo-arena"><V2ArenaGameDays /></Isolada>} />
          <Route path="arenas/:arenaId/gerir/dia-de-jogo/:gameDayId" element={<Isolada nome="dia-de-jogo-arena"><V2ArenaGameDays /></Isolada>} />
          <Route path="arenas/:arenaId/gerir/open-match" element={<V2ArenaAdminOpenMatch />} />
          <Route path="arenas/:arenaId/open-match" element={<V2ArenaOpenMatch />} />
          <Route path="arenas/:arenaId/matchmaking" element={<V2ArenaMatchmaking />} />
          <Route path="arenas/:arenaId/membros" element={<V2ArenaMembers />} />
          <Route path="arenas/:arenaId/gerir/membros" element={<V2ArenaAdminMembers />} />
          <Route path="arenas/:arenaId/gerir/professores" element={<V2ArenaCoaches />} />
          <Route path="arenas/:arenaId/loja" element={<V2ArenaPDV />} />
          <Route path="arenas/:arenaId/gerir/pdv" element={<V2ArenaAdminPDV />} />
          <Route path="arenas/:arenaId/aulas" element={<V2ArenaClasses />} />
          <Route path="arenas/:arenaId/gerir/aulas" element={<V2ArenaClasses />} />
          <Route path="arenas/:arenaId/torneios" element={<V2ArenaLeagues />} />
          <Route path="arenas/:arenaId/gerir/torneios" element={<V2ArenaLeagues />} />
          {/* A página "saiba mais" de uma campanha — para onde o banner e o
              aviso levam quando o destino é "Detalhes da campanha" (Onda CC). */}
          <Route path="arenas/:arenaId/campanhas/:campaignId" element={<V2ArenaCampaign />} />
          <Route path="campanhas/:campaignId" element={<Isolada nome="campanha"><V2PromoCampaign /></Isolada>} />
          <Route path="promocoes" element={<Isolada nome="promocoes"><V2Promotions /></Isolada>} />
          <Route path="arenas/:arenaId/marketing" element={<V2ArenaMarketing />} />
          <Route path="arenas/:arenaId/gerir/marketing" element={<V2ArenaMarketing />} />
          <Route path="arenas/:arenaId/gerir/operacoes" element={<V2ArenaOperations />} />
          <Route path="arenas/:arenaId/chegada" element={<V2ArenaCheckin />} />
          <Route path="arenas/:arenaId/gerir/presenca" element={<V2ArenaAttendance />} />
          <Route path="circuits" element={<V2Circuits />} />
          <Route path="circuits/:circuitId" element={<V2CircuitManage />} />
          <Route path="coaches" element={<V2Coaches />} />
          <Route path="coaches/:coachId" element={<V2CoachProfile />} />
          <Route path="aulas" element={<V2CoachAgenda />} />
          <Route path="minhas-aulas" element={<V2StudentLessons />} />
          <Route path="arenas/:arenaId/avancado" element={<V2ArenaAdvanced />} />
          <Route path="arenas/:arenaId/gerir/avancado" element={<V2ArenaAdvanced />} />
          <Route path="minhas-reservas" element={<V2Bookings />} />

          {/* Torneios */}
          <Route path="torneios" element={<Isolada nome="torneios"><V2Tournaments /></Isolada>} />
          <Route path="torneios/publicos" element={<Navigate to="/torneios" replace />} />
          <Route path="torneios/criar" element={<Isolada nome="criar-torneio"><V2CreateTournament /></Isolada>} />
          <Route path="torneios/ingressar" element={<V2JoinTournament />} />
          <Route path="torneios/guia" element={<Isolada nome="guia-formatos"><V2FormatsGuide /></Isolada>} />
          <Route path="torneios/:tournamentId" element={<Isolada nome="torneio"><V2Tournament /></Isolada>} />
          <Route path="torneios/:tournamentId/gerenciar" element={<Isolada nome="gerir-torneio"><V2TournamentAdmin /></Isolada>} />
          <Route path="torneios/:tournamentId/linhas" element={<Isolada nome="controle-de-linhas-torneio"><V2TournamentLineControl /></Isolada>} />
          <Route path="torneios/:tournamentId/modalidades/:modalityId" element={<Isolada nome="modalidade"><V2ModalityPage /></Isolada>} />
          <Route path="torneios/:tournamentId/:tab" element={<Isolada nome="torneio"><V2Tournament /></Isolada>} />
          <Route path="ligas" element={<Isolada nome="ligas"><V2Leagues /></Isolada>} />
          <Route path="ligas/criar" element={<Isolada nome="criar-liga"><V2CreateLeague /></Isolada>} />
          <Route path="ligas/:leagueId" element={<Isolada nome="liga"><V2League /></Isolada>} />
          <Route path="ligas/:leagueId/gerenciar" element={<Isolada nome="gerir-liga"><V2LeagueAdmin /></Isolada>} />
          <Route path="ligas/:leagueId/:tab" element={<Isolada nome="liga"><V2League /></Isolada>} />
          <Route path="eventos" element={<Isolada nome="eventos"><V2Events /></Isolada>} />
          <Route path="eventos/criar" element={<Isolada nome="criar-evento"><V2PersonEventCreate /></Isolada>} />
          <Route path="eventos/:id" element={<Isolada nome="evento"><V2PersonEvent /></Isolada>} />
          <Route path="eventos/:id/gerir" element={<Isolada nome="gerir-evento"><V2PersonEventManage /></Isolada>} />

          {/* Comunidade */}
          <Route path="atletas" element={<V2Athletes />} />
          <Route path="buscar" element={<V2Search />} />
          <Route path="atleta/:uid" element={<V2AthleteProfile />} />
          <Route path="clubes" element={<V2Clubs />} />
          <Route path="clubes/criar" element={<V2CreateClub />} />
          <Route path="clubes/:clubId" element={<V2ClubDetail />} />
          <Route path="clubes/:clubId/gerir" element={<Isolada nome="central-do-clube"><V2ClubManage /></Isolada>} />
          <Route path="clubes/:clubId/eventos/:eventId" element={<Isolada nome="evento-de-clube"><V2EventDetail /></Isolada>} />
          <Route path="clubes/:clubId/eventos/:eventId/gerir" element={<Isolada nome="gerir-evento"><V2EventManage /></Isolada>} />
          <Route path="novidades" element={<V2Community />} />
          <Route path="chat" element={<V2Chat />} />

          {/* Jogo e rating */}
          <Route path="ranking" element={<V2Ranking />} />
          <Route path="ranking/duplas" element={<V2DoublesRanking />} />
          <Route path="meus-jogos" element={<V2MyGames />} />
          <Route path="dia-de-jogo" element={<Isolada nome="dia-de-jogo"><V2GameDays /></Isolada>} />
          <Route path="dia-de-jogo/:gameDayId" element={<Isolada nome="dia-de-jogo"><V2GameDays /></Isolada>} />
          <Route path="dia-de-jogo/:gameDayId/linhas" element={<Isolada nome="controle-de-linhas"><V2LineControl /></Isolada>} />
          <Route path="encontrar-jogadores" element={<V2FindPlayers />} />
          <Route path="procura-jogo" element={<V2OpenGames />} />
          <Route path="parceiros" element={<V2Partners />} />

          {/* Você */}
          <Route path="meu-desempenho" element={<Isolada nome="meu-desempenho"><V2Performance /></Isolada>} />
          {/* Gamificação V2 — cada rota isolada num ErrorBoundary: se a
              seção quebrar, o resto da plataforma continua de pé. */}
          <Route path="conquistas" element={<Gamified><V2Achievements /></Gamified>} />
          <Route path="conquistas/:uid" element={<Gamified><V2PublicAchievements /></Gamified>} />
          <Route path="gamification" element={<Gamified><V2GamificationHome /></Gamified>} />
          <Route path="gamification/revisao" element={<Gamified><V2GamificationReview /></Gamified>} />
          <Route path="gamification/configuracoes" element={<Gamified><V2GamificationSettings /></Gamified>} />
          <Route path="gamification/como-funciona" element={<Gamified><V2GamificationGuide /></Gamified>} />
          <Route path="hall-da-fama" element={<Gamified><V2HallOfFame /></Gamified>} />
          <Route path="vinculos" element={<Gamified><V2SocialBonds /></Gamified>} />
          <Route path="perfil" element={<Isolada nome="perfil"><V2Profile /></Isolada>} />
          <Route path="perfil/torneios" element={<V2MyTournamentsAdmin />} />
          <Route path="perfil/editar" element={<V2ProfileEdit />} />
          <Route path="configuracoes" element={<V2Settings />} />
          {/* Central de notificações (flag notifications_center): todos os avisos, os novos e os antigos. */}
          <Route path="notificacoes" element={<Isolada nome="notificacoes"><V2Notifications /></Isolada>} />
          <Route path="mercado" element={<Isolada nome="mercado"><V2Market /></Isolada>} />
          <Route path="mercado/anuncio/:listingId" element={<Isolada nome="mercado"><V2MarketListing /></Isolada>} />
          <Route path="mercado/vendedor/:sellerKey" element={<Isolada nome="mercado"><V2MarketSeller /></Isolada>} />
          <Route path="mercado/favoritos" element={<Isolada nome="mercado"><V2MarketFavorites /></Isolada>} />
          <Route path="mercado/buscas" element={<Isolada nome="mercado"><V2MarketSearches /></Isolada>} />
          <Route path="mercado/vales" element={<Isolada nome="mercado"><V2MarketGiftCards /></Isolada>} />
          <Route path="mercado/carrinho" element={<Isolada nome="mercado"><V2MarketCart /></Isolada>} />
          <Route path="mercado/pedidos" element={<Isolada nome="mercado"><V2MarketOrders /></Isolada>} />
          <Route path="mercado/pedidos/:orderId" element={<Isolada nome="mercado"><V2MarketOrder /></Isolada>} />
          <Route path="mercado/vendas/:orderId" element={<Isolada nome="mercado"><V2MarketOrder /></Isolada>} />
          <Route path="mercado/ofertas/:offerId" element={<Isolada nome="mercado"><V2MarketOffer /></Isolada>} />
          <Route path="mercado/vender" element={<Isolada nome="mercado"><V2MarketSell /></Isolada>} />
          {/* Federações (flag `federations`): diretório, abrir, página, filiar e a Central da equipe. */}
          <Route path="federacoes" element={<Isolada nome="federacoes"><V2Federations /></Isolada>} />
          <Route path="federacoes/abrir" element={<Isolada nome="federacoes"><V2FederationApply /></Isolada>} />
          <Route path="federacoes/:federationId" element={<Isolada nome="federacoes"><V2FederationDetail /></Isolada>} />
          <Route path="federacoes/:federationId/filiar" element={<Isolada nome="federacoes"><V2FederationJoin /></Isolada>} />
          <Route path="federacoes/:federationId/gerir" element={<Isolada nome="federacoes"><V2FederationManage /></Isolada>} />
          <Route path="mercado/vender/anuncio/novo" element={<Isolada nome="mercado"><V2MarketListingEditor /></Isolada>} />
          <Route path="mercado/loja/abrir" element={<Isolada nome="mercado"><V2MarketStoreApply /></Isolada>} />
          <Route path="mercado/vender/anuncio/:listingId" element={<Isolada nome="mercado"><V2MarketListingEditor /></Isolada>} />
          <Route path="carreira" element={<Isolada nome="carreira"><V2Career /></Isolada>} />
          <Route path="avatar" element={<Isolada nome="avatar"><V2AvatarStudio /></Isolada>} />
          <Route path="carreira/convite/:token" element={<Isolada nome="carreira"><V2CareerInvite /></Isolada>} />
          <Route path="convite/evento/:token" element={<Isolada nome="convite-evento"><V2EventInvite /></Isolada>} />
          <Route path="treino" element={<Isolada nome="treino"><V2Training /></Isolada>} />
          <Route path="treino/golpes" element={<Isolada nome="treino"><V2TrainingTechniques /></Isolada>} />
          <Route path="treino/novo" element={<Isolada nome="treino"><V2TrainingEditor /></Isolada>} />
          <Route path="treino/item/:itemId" element={<Isolada nome="treino"><V2TrainingItem /></Isolada>} />
          <Route path="treino/item/:itemId/editar" element={<Isolada nome="treino"><V2TrainingEditor /></Isolada>} />
          <Route path="treino/planos/:planId" element={<Isolada nome="treino"><V2TrainingPlan /></Isolada>} />

          {/* Conteúdo do esporte */}
          <Route path="ajuda" element={<V2Help />} />
          <Route path="regras" element={<V2Rules />} />
          <Route path="nivelamento" element={<V2Leveling />} />
          <Route path="historia" element={<V2History />} />
          <Route path="conduta" element={<V2Conduct />} />
          <Route path="legal" element={<V2Legal />} />
          <Route path="legal/:docRoute" element={<V2LegalDocument />} />
          <Route path="politica-uso" element={<V2Privacy />} />

          {/* Admin geral */}
          {/* As páginas admin paralelas às abas viraram as abas (Fase 3.4). */}
          <Route path="admin/torneios" element={<Navigate to="/admin/painel?tab=tournaments" replace />} />
          <Route path="admin/metricas" element={<Navigate to="/admin/painel?tab=overview" replace />} />
          <Route path="admin/parceiros" element={<Navigate to="/admin/painel?tab=partners" replace />} />
          <Route path="admin/perfis" element={<Navigate to="/admin/painel?tab=profiles" replace />} />
          <Route path="admin/painel" element={<V2AdminConsole />} />
          <Route path="admin/owner-restore" element={<V2AdminOwnerRestore />} />
          <Route path="admin/owner-debug" element={<V2AdminOwnerDebug />} />

          {/* Arena V3 Boot foi consolidada na aba Funcionalidades do painel admin. */}
          <Route path="admin/v3-bootstrap" element={<Navigate to="/admin/painel?tab=flags" replace />} />

          <Route path="*" element={<NotFoundRoute />} />
        </Routes>
      </Suspense>
    </V2Layout>
  );
}

/**
 * Rota catch-all: com a flag not_found_page ligada, mostra a página 404 interna;
 * desligada, mantém o comportamento atual (redirect silencioso para /).
 */
function NotFoundRoute() {
  return <V2NotFound />;
}
