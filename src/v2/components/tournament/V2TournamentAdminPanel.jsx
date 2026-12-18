import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ClipboardCheck, FileText, FolderCog, Handshake, LayoutDashboard, ListChecks, ListOrdered, ListTree, MapPin, Megaphone, Settings2, Swords, Trophy, Users, UsersRound, Wallet } from 'lucide-react';
import { CompetitionAdminHub } from '@/v2/components/competition/CompetitionHero';
import V2TournamentOpsTab from '@/v2/components/tournament/V2TournamentOpsTab';
import V2TournamentModalitiesTab from '@/v2/components/tournament/V2TournamentModalitiesTab';
import V2TournamentRegistrationsTab from '@/v2/components/tournament/V2TournamentRegistrationsTab';
import V2TournamentDrawTab from '@/v2/components/tournament/V2TournamentDrawTab';
import { V2TournamentMatches } from '@/v2/components/tournament/V2MatchesBlock';
import TournamentAdminTab from '@/modules/tournament/components/TournamentAdminTab';
import { V2SectionNav } from '@/v2/ui/V2SectionNav';
import { useModalities, useMatchesByTournament, useMaybeAutoCloseTournament } from '@/modules/tournament/hooks/useTournament';
import { isTournamentComplete } from '@/modules/tournament/domain/tournamentCompletion';
import { TOURNAMENT_STATUS } from '@/modules/tournament/domain/constants';
import { t, tk } from '@/core/i18n';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { V2Skeleton } from '@/v2/ui/primitives';
import { ToolKindContext } from '@/v2/components/events/toolKind';
import { rolarAte } from '@/v2/ui/rolarAte';

// Financeiro do torneio (docs/64): o mesmo do evento, só baixa ao abrir a aba.
const EventFinancePanel = lazy(() => import('@/v2/components/events/finance/EventFinancePanel'));
// A aba Listas (flag `tournament_lists`, docs/26 §22.4) só baixa quando abre.
const V2TournamentListsTab = lazy(() => import('@/v2/components/tournament/V2TournamentListsTab'));

// Ferramentas de organização do torneio (flag `tournament_org_tools`, docs/65
// §10): as mesmas do evento, com o alvo "torneio"; cada uma só baixa ao abrir.
const EventTeamPanel = lazy(() => import('@/v2/components/events/team/EventTeamPanel'));
const EventTasksBoard = lazy(() => import('@/v2/components/events/team/EventTasksBoard'));
const EventNoticesPanel = lazy(() => import('@/v2/components/events/ops/EventNoticesPanel'));
const EventPartnersPanel = lazy(() => import('@/v2/components/events/partners/EventPartnersPanel'));
const EventVenuePanel = lazy(() => import('@/v2/components/events/venue/EventVenuePanel'));
const TournamentOrgToolsCard = lazy(() => import('@/v2/components/tournament/TournamentOrgToolsCard'));
const TournamentAwardsPanel = lazy(() => import('@/v2/components/tournament/awards/TournamentAwardsPanel'));
const EventToolSummary = lazy(() => import('@/v2/components/events/panel/EventPanel').then((m) => ({ default: m.EventToolSummary })));

// Regulamento (flag `tournament_regulation`, docs/26 §28): só baixa quando a aba abre.
const TournamentRegulationTab = lazy(() => import('@/v2/components/tournament/regulation/TournamentRegulationTab'));

// Padrões de formato (docs/26 §21): só baixa quando a aba abre.
const TournamentFormatPatternsTab = lazy(() => import('@/v2/components/tournament/formatPatterns/TournamentFormatPatternsTab'));

/**
 * Encerra o torneio automaticamente quando o último resultado é lançado
 * (todas as modalidades e fases decididas). Roda apenas para o admin, atrás da
 * flag do ciclo de vida. É idempotente: dispara uma única vez ao concluir.
 */
function useAutoCloseTournament(tournament, lifecycleOn = true) {
  const { data: modalities = [] } = useModalities(tournament.id);
  const { data: matches = [] } = useMatchesByTournament(tournament.id);
  const autoClose = useMaybeAutoCloseTournament();
  const triggeredRef = useRef(false);

  useEffect(() => {
    if (!lifecycleOn) return;
    if (tournament.status === TOURNAMENT_STATUS.FINISHED || tournament.results_locked) return;
    if (!isTournamentComplete(modalities, matches)) {
      triggeredRef.current = false;
      return;
    }
    if (triggeredRef.current) return;
    triggeredRef.current = true;
    // O ranking não é recalculado daqui: encerrar muda o torneio, e o gatilho
    // do servidor (`recomputeRankingOnTournamentChange`) recalcula sozinho.
    autoClose.mutateAsync(tournament.id).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lifecycleOn, tournament.status, tournament.results_locked, tournament.id, modalities, matches]);
}

// `dica`: âncora das dicas guiadas — é para onde a seta do guia do torneio aponta.
const ADMIN_TABS = [
  { value: 'geral', label: tk('Geral'), icon: Settings2, dica: 'torneio-aba-geral' },
  { value: 'listas', label: tk('Listas'), icon: ListOrdered, dica: 'torneio-aba-listas', flag: FEATURE_FLAG.TOURNAMENT_LISTS },
  { value: 'modalidades', label: tk('Modalidades'), icon: FolderCog, dica: 'torneio-aba-modalidades' },
  // Padrões de formato (docs/26 §21): logo depois de Modalidades, é a base delas.
  { value: 'padroes', label: tk('Padrões'), icon: ListTree, dica: 'torneio-aba-padroes', flag: FEATURE_FLAG.TOURNAMENT_FORMAT_PATTERNS },
  { value: 'inscricoes', label: tk('Inscrições'), icon: Users, dica: 'torneio-aba-inscricoes' },
  { value: 'sorteio', label: tk('Sorteio'), icon: ClipboardCheck, dica: 'torneio-aba-sorteio' },
  { value: 'resultados', label: tk('Resultados'), icon: Swords, dica: 'torneio-aba-resultados' },
  { value: 'regulamento', label: tk('Regulamento'), icon: FileText, dica: 'torneio-aba-regulamento', flag: FEATURE_FLAG.TOURNAMENT_REGULATION },
];
// A aba Financeiro (sacola, docs/64) entra com a flag `tournament_bag`.
const TAB_FINANCEIRO = { value: 'financeiro', label: tk('Financeiro'), icon: Wallet, dica: 'torneio-aba-financeiro' };
// As ferramentas de organização (docs/65 §10): só no torneio "com ferramentas
// de organização" (`tournaments.org_tools`) e com a flag `tournament_org_tools`.
const ORG_TABS = [
  { value: 'equipe', label: tk('Equipe'), icon: UsersRound, dica: 'torneio-aba-equipe' },
  { value: 'tarefas', label: tk('Tarefas'), icon: ListChecks, dica: 'torneio-aba-tarefas' },
  { value: 'avisos', label: tk('Avisos aos inscritos'), icon: Megaphone, dica: 'torneio-aba-avisos' },
  { value: 'parceiros', label: tk('Patrocínio e fornecedores'), icon: Handshake, dica: 'torneio-aba-parceiros' },
  { value: 'local', label: tk('Local'), icon: MapPin, dica: 'torneio-aba-local' },
  { value: 'premiacao', label: tk('Premiação e brindes'), icon: Trophy, dica: 'torneio-aba-premiacao' },
];
const ORG_IDS = ORG_TABS.map((a) => a.value);
// Quem é só da EQUIPE (não administra o torneio) vê sempre as tarefas e a
// equipe, e cada outra aba pela ATRIBUIÇÃO que tem (docs/65 §10.2). A regra do
// banco e o servidor conferem a mesma atribuição (`tournament_staff`).
const STAFF_IDS = ['tarefas', 'equipe'];
const TAB_GRANT = Object.freeze({
  geral: 'general', listas: 'lists', modalidades: 'modalities', padroes: 'patterns', inscricoes: 'registrations',
  sorteio: 'draw', resultados: 'results', regulamento: 'regulation', financeiro: 'finance', avisos: 'notices', parceiros: 'partners',
  local: 'venue', premiacao: 'awards',
});
/** A equipe abre a aba? (`areas`: as atribuições dela; `null` = administra) */
const staffSees = (areas, aba) => !areas || STAFF_IDS.includes(aba) || areas.includes(TAB_GRANT[aba]);
const PATTERNS_TAB = ADMIN_TABS.find((a) => a.value === 'padroes');
const TAB_IDS = ['resumo', ...ADMIN_TABS.map((a) => a.value), TAB_FINANCEIRO.value, ...ORG_IDS];

/** O torneio usa as ferramentas de organização? (a flag e a escolha do torneio) */
export const orgToolsOn = (flag, tournament) => Boolean(flag && tournament?.org_tools === true && tournament?.origin !== 'club_event');

/**
 * `embedded`: dentro da gestão de um EVENTO de clube (docs/59 §12) — o mesmo
 * painel, com o texto do evento. `novaModalidade`: um número que muda a cada
 * "Novo jogo → Modalidade de torneio"; abre a aba e o formulário de criar.
 */
/**
 * `areas`: quem é só da EQUIPE (não administra) manda as atribuições que tem;
 * ausente, é quem administra e vê tudo.
 */
export default function V2TournamentAdminPanel({ tournament, initialTab = 'resumo', embedded = false, novaModalidade = 0, areas = null }) {
  const staffOnly = Array.isArray(areas);
  // Fora do evento a aba mora no endereço (`?secao=`, como na gestão da liga):
  // recarregar ou mandar o link não volta para a primeira aba. Dentro do
  // evento o `?aba=` já é da página do evento, então ela fica só na memória.
  const [params, setParams] = useSearchParams();
  const [abaLocal, setAbaLocal] = useState(initialTab);
  const padroesOn = useFeatureFlag(FEATURE_FLAG.TOURNAMENT_FORMAT_PATTERNS);
  const daUrl = params.get('secao');
  const listasOn = useFeatureFlag(FEATURE_FLAG.TOURNAMENT_LISTS);
  const regulamentoOn = useFeatureFlag(FEATURE_FLAG.TOURNAMENT_REGULATION);
  const orgFlag = useFeatureFlag(FEATURE_FLAG.TOURNAMENT_ORG_TOOLS);
  const orgOn = orgToolsOn(orgFlag, tournament) && !embedded;
  // 🐞 Com as ferramentas desligadas no torneio, não havia aba de patrocínio
  // e quem procurava onde pôr o banner do patrocinador não achava (Flavio,
  // 2026-12-17). A aba aparece sempre com a flag e, desligadas, ensina a ligar.
  const parceirosAba = orgOn || (Boolean(orgFlag) && !embedded && tournament?.origin !== 'club_event');
  // O dinheiro do torneio é a sacola dele (valor por modalidade ou por número
  // de inscrições, docs/64) em qualquer lugar onde a gestão abre. Só o torneio
  // de um evento de CLUBE (aba Jogos, docs/59 §12) cobra pelo financeiro do
  // evento: lá a organização inscreve quem já pagou a participação.
  const bagOn = useFeatureFlag(FEATURE_FLAG.TOURNAMENT_BAG) && tournament?.origin !== 'club_event';
  // 🐞 `?secao=financeiro` com a sacola desligada abria uma aba em branco.
  const flagLigada = (aba) => (aba === 'resumo' ? !staffOnly : staffSees(areas, aba)) && (
    aba === 'listas' ? listasOn : aba === 'regulamento' ? regulamentoOn : aba === PATTERNS_TAB.value ? padroesOn : aba === TAB_FINANCEIRO.value ? bagOn
      : aba === 'parceiros' ? parceirosAba : ORG_IDS.includes(aba) ? orgOn : true);
  const pedida = embedded ? abaLocal : (TAB_IDS.includes(daUrl) ? daUrl : (staffOnly ? 'tarefas' : initialTab));
  // Link para uma aba com a flag desligada cai na primeira aba.
  const activeTab = flagLigada(pedida) ? pedida : (staffOnly ? 'tarefas' : 'geral');
  // `foco` (`?foco=`): a aba abre filtrada no que pede ação — é o "Resolver"
  // do Painel. Trocar de aba à mão tira o filtro.
  const [focoLocal, setFocoLocal] = useState(null);
  const foco = embedded ? focoLocal : params.get('foco');
  const conteudoRef = useRef(null);
  const setActiveTab = (id, novoFoco = null) => {
    if (embedded) { setAbaLocal(id); setFocoLocal(novoFoco); } else {
      setParams((p) => {
        p.set('secao', id);
        if (novoFoco) p.set('foco', novoFoco); else p.delete('foco');
        return p;
      }, { replace: true });
    }
  };
  // Vindo do Painel, a aba nova começa no topo da tela (o "Precisa de você"
  // pode estar rolado para baixo).
  const irDoPainel = (id, novoFoco) => {
    setActiveTab(id, novoFoco);
    requestAnimationFrame(() => rolarAte(conteudoRef.current));
  };
  useEffect(() => {
    if (novaModalidade) setActiveTab('modalidades');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [novaModalidade]);
  const opsOn = true;
  useAutoCloseTournament(tournament, !staffOnly);
  const { data: modalidades = [] } = useModalities(tournament.id);
  const alvo = { kind: 'tournament', id: tournament.id };

  const abas = [...ADMIN_TABS, TAB_FINANCEIRO, ...ORG_TABS].filter((a) => flagLigada(a.value)).map((a) => ({ ...a, label: t(a.label) }));
  const tabs = opsOn && !staffOnly
    ? [{ value: 'resumo', label: t('Painel'), icon: LayoutDashboard, dica: 'torneio-aba-painel' }, ...abas]
    : abas;
  const carregando = <V2Skeleton className="h-48 w-full rounded-3xl" />;

  return (
    <div className="space-y-6">
      {embedded ? (
        <CompetitionAdminHub
          title={t('Torneio do evento')}
          description={t('Modalidades, inscrições dos participantes, sorteio, chaves e resultados. Só a organização mexe aqui; quem participa acompanha na página do evento.')}
        />
      ) : staffOnly ? (
        <CompetitionAdminHub
          title={t('Você está na equipe do torneio.')}
          description={areas.length
            ? t('Aqui ficam as tarefas, a equipe e as partes da gestão que a organização deu a você.')
            : t('Aqui ficam as tarefas e a equipe. O resto da gestão é de quem organiza.')}
        />
      ) : null /* Quem organiza: o cabeçalho "Gestão do torneio" já diz onde está — a faixa só repetia. */}

      {/* Quebra em linhas no celular em vez de rolar para o lado: aba que não
          cabe na tela não é vista. */}
      <V2SectionNav
        ariaLabel={t('Abas da gestão do torneio')}
        dica="torneio-gestao-secoes"
        sections={tabs.map(({ value, label, icon, dica }) => ({ id: value, label, icon, dica }))}
        activeId={activeTab}
        onSelect={(section) => setActiveTab(section.id)}
      />

      <div className="mt-6 scroll-mt-4" ref={conteudoRef}>
        {activeTab === 'resumo' && opsOn && !staffOnly && <V2TournamentOpsTab tournament={tournament} onNavigate={irDoPainel} embedded={embedded} areas={abas} />}
        {activeTab === 'resumo' && orgOn && !staffOnly && (
          <section className="mt-6 space-y-3" aria-labelledby="torneio-org-resumo">
            <h2 id="torneio-org-resumo" className="text-lg font-black text-ink">{t('Organização do torneio')}</h2>
            <Suspense fallback={carregando}><EventToolSummary alvo={alvo} onGo={setActiveTab} /></Suspense>
          </section>
        )}
        {activeTab === 'geral' && <TournamentAdminTab tournament={tournament} fullAdmin={!staffOnly} onGo={orgOn ? setActiveTab : undefined} onGoParceiros={parceirosAba ? setActiveTab : undefined} />}
        {activeTab === 'listas' && listasOn && (
          <Suspense fallback={<V2Skeleton className="h-40 rounded-3xl" />}><V2TournamentListsTab tournament={tournament} /></Suspense>
        )}
        {activeTab === 'modalidades' && <V2TournamentModalitiesTab tournament={tournament} isAdmin abrirNova={novaModalidade} />}
        {activeTab === 'padroes' && padroesOn && (
          <Suspense fallback={<V2Skeleton className="h-40 rounded-3xl" />}><TournamentFormatPatternsTab tournament={tournament} /></Suspense>
        )}
        {activeTab === 'inscricoes' && (
          <V2TournamentRegistrationsTab
            tournament={tournament}
            isAdmin
            foco={foco}
            onFoco={(f) => setActiveTab('inscricoes', f)}
            onFinanceiro={bagOn ? () => irDoPainel('financeiro') : undefined}
          />
        )}
        {activeTab === 'sorteio' && <V2TournamentDrawTab tournament={tournament} isAdmin />}
        {activeTab === 'resultados' && <V2TournamentMatches tournament={tournament} isAdmin />}
        {activeTab === 'regulamento' && regulamentoOn && (
          <Suspense fallback={<V2Skeleton className="h-64 rounded-3xl" />}><TournamentRegulationTab tournament={tournament} /></Suspense>
        )}
        {activeTab === 'financeiro' && bagOn && (
          <Suspense fallback={<V2Skeleton className="h-64 w-full rounded-3xl" />}>
            <EventFinancePanel alvo={alvo} title={tournament.name} view="staff" />
          </Suspense>
        )}
        {ORG_IDS.includes(activeTab) && flagLigada(activeTab) && (
          <ToolKindContext.Provider value="tournament">
            <Suspense fallback={carregando}>
              {activeTab === 'equipe' && <EventTeamPanel alvo={alvo} />}
              {activeTab === 'tarefas' && <EventTasksBoard alvo={alvo} />}
              {activeTab === 'avisos' && (
                <EventNoticesPanel event={{ id: tournament.id }} kind="tournament" financeOn={bagOn} modalities={modalidades.map((m) => ({ id: m.id, name: m.name }))} />
              )}
              {activeTab === 'parceiros' && (orgOn
                ? <EventPartnersPanel alvo={alvo} title={tournament.name} financeOn={bagOn} onGo={setActiveTab} />
                : (
                  <div className="space-y-3">
                    <p className="rounded-2xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
                      {t('Patrocinadores com logo, banner e imagem do telão, fornecedores e locações fazem parte das ferramentas de organização. Ligue abaixo e esta aba passa a cadastrá-los.')}
                    </p>
                    <TournamentOrgToolsCard tournament={tournament} />
                  </div>
                ))}
              {activeTab === 'local' && <EventVenuePanel alvo={alvo} partnersOn={orgOn} onGo={setActiveTab} />}
              {activeTab === 'premiacao' && (
                <TournamentAwardsPanel tournament={tournament} modalities={modalidades} onGo={bagOn ? setActiveTab : undefined} />
              )}
            </Suspense>
          </ToolKindContext.Provider>
        )}
      </div>
    </div>
  );
}
