import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ClipboardCheck, FolderCog, LayoutDashboard, ListOrdered, ListTree, Settings2, Swords, Users, Wallet } from 'lucide-react';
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

// Financeiro do torneio (docs/64): o mesmo do evento, só baixa ao abrir a aba.
const EventFinancePanel = lazy(() => import('@/v2/components/events/finance/EventFinancePanel'));
// A aba Listas (flag `tournament_lists`, docs/26 §22.4) só baixa quando abre.
const V2TournamentListsTab = lazy(() => import('@/v2/components/tournament/V2TournamentListsTab'));

// Padrões de formato (docs/26 §21): só baixa quando a aba abre.
const TournamentFormatPatternsTab = lazy(() => import('@/v2/components/tournament/formatPatterns/TournamentFormatPatternsTab'));

/**
 * Encerra o torneio automaticamente quando o último resultado é lançado
 * (todas as modalidades e fases decididas). Roda apenas para o admin, atrás da
 * flag do ciclo de vida. É idempotente: dispara uma única vez ao concluir.
 */
function useAutoCloseTournament(tournament) {
  const lifecycleOn = true;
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
];
// A aba Financeiro (sacola, docs/64) entra com a flag `tournament_bag`.
const TAB_FINANCEIRO = { value: 'financeiro', label: tk('Financeiro'), icon: Wallet, dica: 'torneio-aba-financeiro' };
const PATTERNS_TAB = ADMIN_TABS.find((a) => a.value === 'padroes');
const TAB_IDS = ['resumo', ...ADMIN_TABS.map((a) => a.value), TAB_FINANCEIRO.value];

/**
 * `embedded`: dentro da gestão de um EVENTO de clube (docs/59 §12) — o mesmo
 * painel, com o texto do evento. `novaModalidade`: um número que muda a cada
 * "Novo jogo → Modalidade de torneio"; abre a aba e o formulário de criar.
 */
export default function V2TournamentAdminPanel({ tournament, initialTab = 'resumo', embedded = false, novaModalidade = 0 }) {
  // Fora do evento a aba mora no endereço (`?secao=`, como na gestão da liga):
  // recarregar ou mandar o link não volta para a primeira aba. Dentro do
  // evento o `?aba=` já é da página do evento, então ela fica só na memória.
  const [params, setParams] = useSearchParams();
  const [abaLocal, setAbaLocal] = useState(initialTab);
  const padroesOn = useFeatureFlag(FEATURE_FLAG.TOURNAMENT_FORMAT_PATTERNS);
  const daUrl = params.get('secao');
  const listasOn = useFeatureFlag(FEATURE_FLAG.TOURNAMENT_LISTS);
  const flagLigada = (aba) => (aba === 'listas' ? listasOn : aba === PATTERNS_TAB.value ? padroesOn : true);
  const pedida = embedded ? abaLocal : (TAB_IDS.includes(daUrl) ? daUrl : initialTab);
  // Link para uma aba com a flag desligada cai na primeira aba.
  const activeTab = flagLigada(pedida) ? pedida : 'geral';
  const setActiveTab = (id) => {
    if (embedded) setAbaLocal(id);
    else setParams((p) => { p.set('secao', id); return p; }, { replace: true });
  };
  useEffect(() => {
    if (novaModalidade) setActiveTab('modalidades');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [novaModalidade]);
  const opsOn = true;
  useAutoCloseTournament(tournament);
  // O dinheiro do torneio é a sacola dele (valor por modalidade ou por número
  // de inscrições, docs/64) em qualquer lugar onde a gestão abre. Só o torneio
  // de um evento de CLUBE (aba Jogos, docs/59 §12) cobra pelo financeiro do
  // evento: lá a organização inscreve quem já pagou a participação.
  const bagOn = useFeatureFlag(FEATURE_FLAG.TOURNAMENT_BAG) && tournament?.origin !== 'club_event';

  const abas = [...ADMIN_TABS.filter((a) => !a.flag || flagLigada(a.value)), ...(bagOn ? [TAB_FINANCEIRO] : [])].map((a) => ({ ...a, label: t(a.label) }));
  const tabs = opsOn
    ? [{ value: 'resumo', label: t('Painel'), icon: LayoutDashboard, dica: 'torneio-aba-painel' }, ...abas]
    : abas;

  return (
    <div className="space-y-6">
      {embedded ? (
        <CompetitionAdminHub
          title={t('Torneio do evento')}
          description={t('Modalidades, inscrições dos participantes, sorteio, chaves e resultados. Só a organização mexe aqui; quem participa acompanha na página do evento.')}
        />
      ) : (
        <CompetitionAdminHub
          title={t('Controle a operação do torneio.')}
          description={t('Status, modalidades, inscrições, sorteio e resultados — separados da visão do atleta.')}
        />
      )}

      {/* Quebra em linhas no celular em vez de rolar para o lado: aba que não
          cabe na tela não é vista. */}
      <V2SectionNav
        ariaLabel={t('Abas da gestão do torneio')}
        dica="torneio-gestao-secoes"
        sections={tabs.map(({ value, label, icon, dica }) => ({ id: value, label, icon, dica }))}
        activeId={activeTab}
        onSelect={(section) => setActiveTab(section.id)}
      />

      <div className="mt-6">
        {activeTab === 'resumo' && opsOn && <V2TournamentOpsTab tournament={tournament} onNavigate={setActiveTab} embedded={embedded} />}
        {activeTab === 'geral' && <TournamentAdminTab tournament={tournament} />}
        {activeTab === 'listas' && listasOn && (
          <Suspense fallback={<V2Skeleton className="h-40 rounded-3xl" />}><V2TournamentListsTab tournament={tournament} /></Suspense>
        )}
        {activeTab === 'modalidades' && <V2TournamentModalitiesTab tournament={tournament} isAdmin abrirNova={novaModalidade} />}
        {activeTab === 'padroes' && padroesOn && (
          <Suspense fallback={<V2Skeleton className="h-40 rounded-3xl" />}><TournamentFormatPatternsTab tournament={tournament} /></Suspense>
        )}
        {activeTab === 'inscricoes' && <V2TournamentRegistrationsTab tournament={tournament} isAdmin />}
        {activeTab === 'sorteio' && <V2TournamentDrawTab tournament={tournament} isAdmin />}
        {activeTab === 'resultados' && <V2TournamentMatches tournament={tournament} isAdmin />}
        {activeTab === 'financeiro' && bagOn && (
          <Suspense fallback={<V2Skeleton className="h-64 w-full rounded-3xl" />}>
            <EventFinancePanel alvo={{ kind: 'tournament', id: tournament.id }} title={tournament.name} view="staff" />
          </Suspense>
        )}
      </div>
    </div>
  );
}
