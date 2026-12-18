/**
 * Console de GESTÃO do torneio — página dedicada, independente e minimalista
 * (flag tournament_admin_console). Separa a administração do torneio da visão
 * pública: reúne todas as ferramentas de organização (visão geral, geral,
 * modalidades, inscrições, sorteio, resultados) num ambiente objetivo, sem os
 * elementos "vitrine" da página pública.
 *
 * Reaproveita 100% o painel existente `V2TournamentAdminPanel` — não duplica
 * lógica nem toca no banco. Acesso restrito ao criador/admin do torneio; com a
 * flag desligada, a rota redireciona para a página pública.
 */

import React from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { Camera, Eye } from 'lucide-react';
import { CompetitionAdminHeader } from '@/v2/components/competition/CompetitionHero';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { useTournament, useIsTournamentAdmin } from '@/modules/tournament/hooks/useTournament';
import { TOURNAMENT_STATUS_LABELS } from '@/modules/tournament/domain/constants';
import { eventTournamentLinks } from '@/modules/events/domain/eventGames';
import V2TournamentAdminPanel, { orgToolsOn } from '@/v2/components/tournament/V2TournamentAdminPanel';
import { useEventTeam } from '@/modules/events/hooks/useEventTeam';
import V2TutorialLauncher from '@/v2/components/tutorial/V2TutorialLauncher';
import { TUTORIAL_ID } from '@/modules/help/domain/tutorials';
import { V2Button, V2Skeleton, V2BackLink, V2Page } from '@/v2/ui/primitives';
import { t } from '@/core/i18n';

export default function V2TournamentAdmin() {
  const { tournamentId } = useParams();
  const consoleOn = true;
  const linhasOn = useFeatureFlag(FEATURE_FLAG.LINE_CONTROL);
  const { data: tournament, isLoading } = useTournament(tournamentId);
  const { data: isAdmin, isLoading: loadingAdmin } = useIsTournamentAdmin(tournamentId);
  // Quem é só da EQUIPE do torneio (docs/65 §10) entra para ver as tarefas e a
  // equipe: o servidor responde a equipe só a quem está nela (ou a convidado).
  const orgOn = orgToolsOn(useFeatureFlag(FEATURE_FLAG.TOURNAMENT_ORG_TOOLS), tournament);
  const equipe = useEventTeam({ kind: 'tournament', id: tournamentId }, { enabled: orgOn && !loadingAdmin && !isAdmin });
  const daEquipe = !isAdmin && orgOn && Boolean(equipe.data);

  // Flag desligada: a gestão continua embutida na página pública (aba Admin).
  if (!consoleOn) return <Navigate to={`/torneios/${tournamentId}`} replace />;

  if (isLoading || loadingAdmin || (orgOn && !isAdmin && equipe.isLoading)) {
    return (
      <V2Page className="space-y-4">
        <V2Skeleton className="h-16 rounded-2xl" />
        <V2Skeleton className="h-96 rounded-2xl" />
      </V2Page>
    );
  }

  // Não é criador/admin: volta para a visão pública (sem vazar a gestão).
  if (!tournament || (!isAdmin && !daEquipe)) return <Navigate to={`/torneios/${tournamentId}`} replace />;

  // Torneio de um evento de CLUBE (docs/59 §12): as modalidades se gerem em
  // "Gerir evento" → Jogos. O de evento de pessoa se gere aqui (docs/65 §10).
  const doEvento = eventTournamentLinks(tournament);
  if (doEvento?.manage) return <Navigate to={doEvento.manage} replace />;

  return (
    <V2Page>
      {/* Cabeçalho compacto e objetivo — sem hero/vitrine. */}
      <V2BackLink to="/perfil/torneios" className="mb-4">{t('Meus torneios')}</V2BackLink>

      <CompetitionAdminHeader
        kicker={t('Gestão do torneio')}
        title={tournament.name}
        status={tournament.status ? (TOURNAMENT_STATUS_LABELS[tournament.status] || tournament.status) : null}
      >
        {/* O tutorial abre sozinho na primeira vez que alguém entra na gestão
            de um torneio, e fica aqui para rever quando quiser. */}
        {isAdmin && <V2TutorialLauncher tutorialId={TUTORIAL_ID.TOURNAMENT} dica="torneio-como-funciona" />}
        {linhasOn && isAdmin && (
          <V2Button asChild size="sm" variant="ghost">
            <Link to={`/torneios/${tournamentId}/linhas`}><Camera className="h-4 w-4" /> {t('Controle de linhas')}</Link>
          </V2Button>
        )}
        <V2Button asChild size="sm" variant="ghost">
          <Link to={`/torneios/${tournamentId}`} data-dica="torneio-pagina-publica"><Eye className="h-4 w-4" /> {t('Ver página pública')}</Link>
        </V2Button>
      </CompetitionAdminHeader>

      <V2TournamentAdminPanel tournament={tournament} areas={isAdmin ? null : (equipe.data?.my_grants || [])} />
    </V2Page>
  );
}
