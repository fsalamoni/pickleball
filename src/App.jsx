import { IdiomaBridge } from '@/core/i18n/useLanguage';
import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from '@/core/lib/FirebaseAuthContext';
import { FeatureFlagsProvider } from '@/core/lib/FeatureFlagsContext';
import { AparenciaClara, ThemeProvider } from '@/core/lib/ThemeContext';
import { Toaster } from '@/components/ui/sonner';
import { recordPageView } from '@/core/services/observabilityService';
import { reportWebVitals } from '@/core/services/webVitals';
import V2RouteBoundary from '@/v2/components/V2RouteBoundary';
import { loginComVolta } from '@/core/domain/internalLink';

// Páginas públicas (sem autenticação) — precisam funcionar fora do app autenticado.
// V2 é a camada de apresentação oficial e integral; a landing e o login moram
// nela desde a consolidação da V2 como base única.
const Landing = lazy(() => import('@/v2/pages/V2Landing'));
const Login = lazy(() => import('@/v2/pages/V2Login'));
const ReferralLanding = lazy(() => import('@/v2/pages/V2ReferralLanding'));
const CareerInvite = lazy(() => import('@/v2/pages/V2CareerInvite'));
const EventInvite = lazy(() => import('@/v2/pages/V2EventInvite'));
const LineGuestCamera = lazy(() => import('@/v2/pages/V2LineGuestCamera'));
const PublicTournament = lazy(() => import('@/pages/PublicTournament'));
const PrintTournament = lazy(() => import('@/pages/PrintTournament'));
const Telao = lazy(() => import('@/pages/Telao'));
const GameDayTelao = lazy(() => import('@/v2/pages/V2GameDayTelao'));
const EventTelao = lazy(() => import('@/v2/pages/V2EventTelao'));
const ArenaKiosk = lazy(() => import('@/v2/pages/V2ArenaKiosk'));
const PublicClub = lazy(() => import('@/pages/PublicClub'));
const PublicClubVerify = lazy(() => import('@/pages/PublicClubVerify'));
const PublicFederation = lazy(() => import('@/pages/PublicFederation'));
const PublicFederationVerify = lazy(() => import('@/pages/PublicFederationVerify'));
const PublicFederationAcervo = lazy(() => import('@/pages/PublicFederationAcervo'));
const PublicFederationAgenda = lazy(() => import('@/pages/PublicFederationAgenda'));

// App principal (V2 / "Athleisure Premium"). Chunk isolado.
const V2App = lazy(() => import('@/v2/V2App'));

const LOCAL_PREVIEW_PROTECTED_PATHS = new Set([
  '/torneios/criar',
  '/torneios/ingressar',
  '/torneios/publicos',
  '/atletas',
  '/clubes',
  '/clubes/criar',
]);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Navegação ágil: reusa o cache por 2 min (menos refetch ao trocar de
      // página) e mantém o cache por 10 min mesmo sem observadores, então
      // voltar a uma página é instantâneo. Mutations invalidam o que muda.
      staleTime: 2 * 60_000,
      gcTime: 10 * 60_000,
      refetchOnWindowFocus: false,
      // Falha rápido em erro (evita 3 tentativas com backoff ~7s antes de
      // mostrar o estado de erro).
      retry: 1,
    },
  },
});

function ProtectedRoute({ children }) {
  const location = useLocation();
  const { isAuthenticated, isLoadingAuth, isAuthAvailable } = useAuth();
  const isLocalPreviewRoute = import.meta.env.DEV
    && !isAuthAvailable
    && LOCAL_PREVIEW_PROTECTED_PATHS.has(location.pathname);

  if (isLoadingAuth) return <FullScreenSpinner />;
  if (!isAuthenticated && !isLocalPreviewRoute) return <ParaOLogin />;
  return children;
}

/** Vai ao login levando o link de onde veio (`?next=`): depois de entrar, volta a ele. */
function ParaOLogin() {
  const location = useLocation();
  return <Navigate to={loginComVolta(location)} replace />;
}

function AdminRoute({ children }) {
  const { isAuthenticated, isLoadingAuth, isPlatformAdmin } = useAuth();
  if (isLoadingAuth) return <FullScreenSpinner />;
  if (!isAuthenticated) return <ParaOLogin />;
  if (!isPlatformAdmin) return <Navigate to="/" replace />;
  return children;
}

function FullScreenSpinner() {
  return (
    <div className="fixed inset-0 flex items-center justify-center bg-background">
      <div className="h-10 w-10 animate-spin rounded-full border-2 border-ink border-t-transparent" />
    </div>
  );
}

/**
 * Entrada principal da plataforma. Usuários autenticados entram no V2App;
 * visitantes veem a landing na raiz e são levados ao login nas demais rotas.
 */
export function MainEntry() {
  const { isAuthenticated, isLoadingAuth, isAuthAvailable } = useAuth();
  const allowLocalPreview = import.meta.env.DEV && !isAuthAvailable;

  if (isLoadingAuth) return <FullScreenSpinner />;
  if (!isAuthenticated && !allowLocalPreview) {
    // 🐞 Rotas DE VERDADE (com `:token`): antes eram `startsWith` sobre o
    // caminho, e a página do convite chamava `useParams()` sob o `/*` — o
    // token vinha vazio e quem abria o link sem conta via um "carregando"
    // eterno. Todo o resto vai ao login levando o link (`?next=`).
    return (
      <Routes>
        <Route index element={<Landing />} />
        {/* O convite da dupla sem conta (Carreira): explica e leva ao login voltando ao link. */}
        <Route path="carreira/convite/:token" element={<CareerInvite />} />
        {/* O convite do evento (docs/59 §4): mostra o evento e leva ao login voltando ao link. */}
        <Route path="convite/evento/:token" element={<EventInvite />} />
        <Route path="*" element={<ParaOLogin />} />
      </Routes>
    );
  }
  return <V2App />;
}

function RouteTelemetry() {
  const location = useLocation();
  useEffect(() => { reportWebVitals(); }, []);
  useEffect(() => {
    recordPageView(location.pathname);
    // Algumas navegações internas preservam a posição atual por intenção
    // explícita (ex.: navegação lateral).
    if (typeof window !== 'undefined' && !location.state?.preserveWindowScroll) {
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    }
  }, [location.pathname, location.state]);
  return null;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <FeatureFlagsProvider>
        {/* Modo escuro: decide e aplica a aparência de cada pessoa (flag
            `dark_mode`). As telas não o usam — só o seletor de aparência. */}
        <ThemeProvider>
        <IdiomaBridge />
        <BrowserRouter basename={import.meta.env.BASE_URL}>
          <RouteTelemetry />
          <Suspense fallback={<FullScreenSpinner />}>
            <Routes>
              {/* Páginas públicas (sem autenticação) */}
              <Route path="/login" element={<Login />} />
              <Route path="/p/:tournamentId" element={<PublicTournament />} />
              {/* `AparenciaClara`: telão, totem e impressão ficam no visual
                  claro mesmo com o modo escuro — o telão e o totem já são
                  escuros de propósito, e a impressão mostra o que sai no papel. */}
              <Route
                path="/torneios/:tournamentId/imprimir"
                element={<AparenciaClara><PrintTournament /></AparenciaClara>}
              />
              <Route
                path="/torneios/:tournamentId/telao"
                element={(
                  <AparenciaClara>
                    <V2RouteBoundary name="telao-torneio" unattended><Telao /></V2RouteBoundary>
                  </AparenciaClara>
                )}
              />
              {/* Telão do dia de jogo: página inteira, FORA do V2Layout (sem
                  menu nem cabeçalho — a tela toda é conteúdo). Exige login
                  porque as regras do Firestore só liberam a leitura de um dia
                  de jogo para o dono, os participantes ou um dia público. */}
              {/* ⚠️ `unattended`: o telão fica HORAS sozinho numa TV. Um
                  cartão pedindo "recarregue a página" não serve ali — não há
                  ninguém para clicar. Com o boundary próprio ele tenta de novo
                  por conta própria, com espera crescente e um limite (tentar
                  para sempre sobre um defeito real é um laço que ninguém vê).
                  Ver `core/domain/errorRecovery.js`. */}
              <Route
                path="/dia-de-jogo/:gameDayId/telao"
                element={(
                  <AparenciaClara>
                    <ProtectedRoute>
                      <V2RouteBoundary name="telao" unattended>
                        <GameDayTelao />
                      </V2RouteBoundary>
                    </ProtectedRoute>
                  </AparenciaClara>
                )}
              />
              {/* Telão do EVENTO de clube (docs/59 §12): o telão do torneio do
                  evento e o de cada dia de jogo dele, numa tela só. Exige
                  login — o evento só é legível por conta logada. */}
              <Route
                path="/clubes/:clubId/eventos/:eventId/telao"
                element={(
                  <AparenciaClara>
                    <ProtectedRoute>
                      <V2RouteBoundary name="telao-evento" unattended>
                        <EventTelao />
                      </V2RouteBoundary>
                    </ProtectedRoute>
                  </AparenciaClara>
                )}
              />
              {/* Totem de chegada da arena: página inteira, FORA do V2Layout —
                  é um tablet na recepção, ligado o dia todo, e menu de
                  plataforma ali só serve para alguém sair da tela sem querer.
                  Exige login porque o totem escreve o código no equipamento da
                  arena, e a regra só deixa o gestor escrever. */}
              <Route
                path="/arenas/:arenaId/totem"
                element={<AparenciaClara><ProtectedRoute><ArenaKiosk /></ProtectedRoute></AparenciaClara>}
              />
              <Route path="/c/verificar/:codigo?" element={<PublicClubVerify />} />
              <Route path="/c/:clubId" element={<PublicClub />} />
              {/* Federações (flag `federations`): página pública e verificação da carteirinha, sem conta. */}
              <Route path="/f/verificar/:codigo?" element={<PublicFederationVerify />} />
              <Route path="/f/:slug" element={<PublicFederation />} />
              <Route path="/f/:slug/acervo/:docId?" element={<PublicFederationAcervo />} />
              <Route path="/f/:slug/agenda/:eventId?" element={<PublicFederationAgenda />} />
              {/* Destino do link de convite (`buildReferralUrl` gera /r/CODIGO).
                  Pública: quem chega por aqui ainda não tem conta. */}
              <Route path="/r/:code" element={<ReferralLanding />} />
              {/* Câmera do controle de linhas pelo QR, SEM conta (docs/53 §5c):
                  o servidor confere o convite a cada sinal e marcação. */}
              <Route
                path="/linhas/convidado"
                element={<V2RouteBoundary name="linhas-convidado"><LineGuestCamera /></V2RouteBoundary>}
              />

              {/* Redirects de compatibilidade com URLs legadas (V1) */}
              <Route path="/inicio" element={<Navigate to="/" replace />} />
              <Route path="/dashboard" element={<Navigate to="/" replace />} />
              <Route path="/aviso-jogos" element={<Navigate to="/conduta" replace />} />
              <Route path="/boloes" element={<Navigate to="/torneios" replace />} />
              <Route path="/boloes/criar" element={<Navigate to="/torneios/criar" replace />} />
              <Route path="/boloes/ingressar" element={<Navigate to="/torneios/ingressar" replace />} />
              <Route path="/boloes/:tournamentId" element={<Navigate to="/torneios/:tournamentId" replace />} />

              {/* Plataforma principal (PickleRush / V2) */}
              <Route path="/*" element={<MainEntry />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
        <Toaster />
        </ThemeProvider>
        </FeatureFlagsProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
