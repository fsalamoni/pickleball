import React, { useMemo } from 'react';
import { isDefaultSport, sportLabel, sportOf } from '@/core/domain/sports';
import { useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { AvatarGroup } from '@/components/ui/user-avatar';
import { Trophy, MapPin, Calendar, Hash, Eye, Printer, Share2, Copy, Check } from 'lucide-react';
import { getTournament } from '@/modules/tournament/services/tournamentService';
import { effectiveTournamentStatus } from '@/modules/tournament/domain/registrationWindow';
import { tournamentPeriodLabel } from '@/modules/tournament/domain/tournamentPeriod';
import { listModalities } from '@/modules/tournament/services/modalityService';
import { listAllMatchesForModality } from '@/modules/tournament/services/matchService';
import { listRegistrations } from '@/modules/tournament/services/registrationService';
import { computeModalityRankingStructured } from '@/modules/tournament/services/rankingService';
import {
  TOURNAMENT_STATUS_LABELS,
  MATCH_STATUS_LABELS,
  MODALITY_FORMAT_LABELS,
} from '@/modules/tournament/domain/constants';
import { useClipboard } from '@/core/lib/useClipboard';
import { useDocumentMeta } from '@/core/seo/useDocumentMeta';
import ShareCardButton from '@/modules/sharing/components/ShareCardButton';
import PodiumBlock from '@/v2/components/trophies/PodiumBlock';
import TournamentGallery from '@/modules/tournament/components/TournamentGallery';
import ExceptionBadge, { PhaseExceptionNotes } from '@/modules/tournament/components/ExceptionBadge';
import { V2ErrorState } from '@/v2/ui/primitives';
import BrandMark from '@/v2/ui/BrandMark';
import V2BracketTree from '@/v2/components/tournament/V2BracketTree';
import ModalitiesBrowse from '@/v2/components/tournament/ModalitiesBrowse';
import TournamentFormatRules from '@/v2/components/tournament/formatPatterns/TournamentFormatRules';
import TiebreakCaption from '@/v2/components/tournament/TiebreakCaption';
import TiebreakNotes from '@/v2/components/competition/TiebreakNotes';
import { isKnockoutStage } from '@/modules/tournament/domain/bracketLayout';
import { normalizePhases } from '@/modules/tournament/domain/phases';
import { standingsWords } from '@/modules/tournament/domain/scoring';
import { t, fmtData } from '@/core/i18n';
import { TournamentSanctionBadge } from '@/v2/components/federations/FedTags';
import ClubTournamentBadge from '@/v2/components/clubs/ClubTournamentBadge';
import { ExpandableCompetitionText } from '@/v2/components/competition/CompetitionText';
import SponsorsStrip from '@/v2/components/sponsors/SponsorsStrip';
import TournamentAwardsShowcase from '@/v2/components/tournament/awards/TournamentAwardsShowcase';
import VenueInfo from '@/v2/components/events/venue/VenueInfo';
import { placeOf } from '@/core/domain/maps';
import { placeLine, resolvedPlace } from '@/core/domain/venuePlace';
import { registrationFactText } from '@/v2/components/tournament/RegistrationSchedule';
import { REG_WINDOW, registrationWindow } from '@/modules/tournament/domain/registrationWindow';
import { plainTextExcerpt } from '@/core/domain/richText';
import TournamentIntegrityNotice from '@/v2/components/federations/integrity/TournamentIntegrityNotice';
import ModalityRegistrants from '@/v2/components/tournament/ModalityRegistrants';
import { REGISTRANTS_VISIBILITY, registrantsVisibilityOf } from '@/modules/tournament/domain/registrantsView';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { useAuth } from '@/core/lib/FirebaseAuthContext';

function formatPublicMatchTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return fmtData(d, { hour: '2-digit', minute: '2-digit' });
}

function roundLabel(m) {
  if (m.third_place) return t('3º lugar');
  if (m.bracket === 'cons') return t('Consol. R{round}', { round: m.round });
  if (m.bracket === 'gf') return m.round === 2 ? t('Final (reset)') : t('Grande final');
  if (m.bracket === 'wb') return t('Venc. R{round}', { round: m.round });
  if (m.bracket === 'lb') return t('Repesc. R{round}', { round: m.round });
  return m.round;
}

/**
 * Página pública (sem autenticação) de visualização ao vivo de um torneio.
 * Inspirado em evroon/bracket e CourtHive/TMX — permite que espectadores,
 * familiares e jogadores acompanhem o andamento sem precisar criar conta.
 */
export default function PublicTournament() {
  const { tournamentId } = useParams();
  const { copy, copied } = useClipboard();
  const shareCardsOn = true;
  const publicUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/p/${tournamentId}` : '';

  async function handleShare() {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title: t('Torneio PickleRush'), url: publicUrl });
        return;
      } catch {
        // usuário cancelou ou share não disponível → cai no copy
      }
    }
    copy(publicUrl, t('Link público copiado!'));
  }

  const {
    data: tournament, isLoading: loadingT, isError: falhouTorneio, error: erroTorneio, refetch: recarregarTorneio,
  } = useQuery({
    queryKey: ['public', 'tournament', tournamentId],
    queryFn: () => getTournament(tournamentId),
    // Recusa da regra (rascunho ou arquivado) não melhora tentando de novo.
    retry: (n, err) => err?.code !== 'permission-denied' && n < 3,
    refetchInterval: 30_000,
  });

  // O local que vale é o da aba Local, quando publicado (docs/66 §5).
  const lugar = resolvedPlace(tournament);
  useDocumentMeta({
    title: tournament?.name,
    description: plainTextExcerpt(tournament?.description, 200)
      || (tournament ? t('Torneio de pickleball{v1}. Acompanhe modalidades, jogos e classificação.', { v1: lugar.city ? t(' em {city}', { city: lugar.city }) : '' }) : ''),
    url: publicUrl,
  }, !!tournament);
  const {
    data: modalities = [], isError: falhouModalidades, refetch: recarregarModalidades,
  } = useQuery({
    queryKey: ['public', 'modalities', tournamentId],
    queryFn: () => listModalities(tournamentId),
    enabled: !!tournament,
    refetchInterval: 60_000,
  });

  if (loadingT) {
    return (
      <div className="max-w-5xl mx-auto p-4 space-y-4">
        <Skeleton className="h-24" />
        <Skeleton className="h-72" />
      </div>
    );
  }

  // ⚠️ Esta página chega por link compartilhado, a quem muitas vezes não tem
  // conta: espectador, familiar, jogador a caminho. Dizer "Verifique o link
  // recebido" quando o que falhou foi a REDE manda essa pessoa cobrar do
  // organizador um link que está certo — e ela não tem como descobrir sozinha.
  // Rascunho (ou arquivado): a regra recusa a leitura. Não é a rede, e o link
  // está certo — ele passa a abrir quando a organização publicar.
  if (falhouTorneio && !tournament && erroTorneio?.code === 'permission-denied') {
    return (
      <div className="v2-root min-h-screen bg-paper font-inter text-ink">
        <div className="mx-auto max-w-md p-6 text-center">
          <Trophy className="mx-auto h-10 w-10 text-gray-300" aria-hidden="true" />
          <h2 className="mt-3 font-semibold">{t('Este torneio ainda não está disponível')}</h2>
          <p className="mt-1 text-sm text-gray-500">
            {t('A organização ainda não o publicou, ou ele foi arquivado. Quando for publicado, este mesmo link passa a abrir.')}
          </p>
        </div>
      </div>
    );
  }

  if (falhouTorneio && !tournament) {
    return (
      <div className="v2-root min-h-screen bg-paper font-inter text-ink">
        <V2ErrorState
          title={t('Não foi possível carregar o torneio')}
          description={t('A conexão falhou no meio do caminho. O link continua valendo.')}
          onRetry={() => recarregarTorneio()}
        />
      </div>
    );
  }

  if (!tournament) {
    return (
      <div className="max-w-md mx-auto p-6 text-center">
        <Trophy className="w-10 h-10 mx-auto text-gray-300" />
        <h2 className="mt-3 font-semibold">{t('Torneio não encontrado')}</h2>
        <p className="text-sm text-gray-500 mt-1">
          {t('Verifique o link recebido.')} <Link to="/" className="text-green-700 underline">{t('Voltar')}</Link>.
        </p>
      </div>
    );
  }

  return (
    <div className="v2-root min-h-screen bg-paper font-inter text-ink">
      <header className="sticky top-0 z-10 border-b border-gray-100 bg-paper/80 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-4 py-3">
          <Link to="/" className="flex items-center gap-3">
            <BrandMark className="h-7 w-auto" />
            <span className="font-display text-xl font-bold tracking-tight text-ink">{t('PickleRush')}</span>
          </Link>
          <div className="flex items-center gap-2 flex-wrap">
            {shareCardsOn ? (
              <ShareCardButton tournament={tournament} />
            ) : (
              <Button size="sm" variant="outline" onClick={handleShare}>
                {copied ? <Check className="w-4 h-4 text-green-600" /> : <Share2 className="w-4 h-4" />}
                <span className="ml-1 hidden sm:inline">{t('Compartilhar')}</span>
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => copy(publicUrl, t('Link copiado!'))}>
              <Copy className="w-4 h-4" />
              <span className="ml-1 hidden sm:inline">{t('Copiar link')}</span>
            </Button>
            <Badge variant="success" className="text-xs">
              <Eye className="w-3 h-3 mr-1" /> {t('Visão pública')}
            </Badge>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto p-4 space-y-4">
        <Card>
          <CardContent className="p-5">
            <h1 className="font-display text-2xl font-bold text-ink flex items-center gap-2">
              <Trophy className="w-6 h-6 text-acid-dark" /> {tournament.name}
            </h1>
            <ExpandableCompetitionText text={tournament.description} className="mt-1" />
            <div className="mt-3 flex items-center gap-3 text-xs text-gray-500 flex-wrap">
              <TournamentSanctionBadge tournament={tournament} link={false} />
              <ClubTournamentBadge tournament={tournament} link={false} />
              {placeLine(lugar) && (
                <a href={lugar.name || lugar.address ? "#torneio-local" : undefined} className="inline-flex items-center gap-1 hover:underline">
                  <MapPin className="w-3 h-3" /> {placeLine(lugar)}
                </a>
              )}
              {tournament.invite_code && (
                <span className="inline-flex items-center gap-1">
                  <Hash className="w-3 h-3" /> {t('Código:')} <strong className="text-ink">{tournament.invite_code}</strong>
                </span>
              )}
              {tournamentPeriodLabel(tournament) && (
                <span className="inline-flex items-center gap-1">
                  <Calendar className="w-3 h-3" /> {tournamentPeriodLabel(tournament)}
                </span>
              )}
              <span className="inline-flex items-center gap-1">
                <Trophy className="w-3 h-3" />{' '}
                {TOURNAMENT_STATUS_LABELS[effectiveTournamentStatus(tournament)] || tournament.status}
              </span>
              {[REG_WINDOW.SOON, REG_WINDOW.OPEN].includes(registrationWindow(tournament)) && (
                <span className="inline-flex items-center gap-1">
                  <Hash className="w-3 h-3" /> {t('Inscrições:')} {registrationFactText(tournament)}
                </span>
              )}
              <Link
                to={`/torneios/${tournament.id}/imprimir`}
                className="inline-flex items-center gap-1 font-bold text-ink hover:underline"
              >
                <Printer className="w-3 h-3" /> {t('Versão para impressão')}
              </Link>
            </div>
            {/* Quem chega pelo link compartilhado (muitas vezes sem conta) precisa
                de um caminho para se inscrever: /torneios/:id leva ao login com
                a volta (`?next=`) e lá está a inscrição. */}
            {effectiveTournamentStatus(tournament) === 'registrations_open' && (
              <Link
                to={`/torneios/${tournament.id}`}
                className="mt-4 inline-flex min-h-11 items-center justify-center rounded-full bg-ink px-5 text-sm font-bold text-white hover:opacity-90"
              >
                {t('Inscrever-se no torneio')}
              </Link>
            )}
          </CardContent>
        </Card>

        <TournamentIntegrityNotice tournament={tournament} />

        <SponsorsStrip doc={tournament} />
        <VenueInfo id="torneio-local" doc={tournament} fallback={placeOf(tournament.venue, tournament.city, tournament.state)} />
        <TournamentAwardsShowcase tournament={tournament} modalities={modalities} />

        {falhouModalidades && (
          <V2ErrorState
            inline
            title={t('As modalidades não carregaram')}
            description={t('O torneio existe; o que falhou foi a lista.')}
            onRetry={() => recarregarModalidades()}
          />
        )}

        {!falhouModalidades && modalities.length === 0 && (
          <Card>
            <CardContent className="p-6 text-sm text-gray-500 text-center">
              {t('Nenhuma modalidade publicada ainda.')}
            </CardContent>
          </Card>
        )}

        {/* Muitas modalidades (com a flag do explorador): escolhe-se UMA e só
            ela faz as três consultas — eram três por modalidade ao abrir o link. */}
        <ModalitiesBrowse
          tournament={tournament}
          modalities={modalities}
          renderModality={(m) => <PublicModalityBlock tournament={tournament} modality={m} />}
        />

        {!falhouModalidades && <TournamentFormatRules tournament={tournament} modalities={modalities} />}

        <TournamentGallery tournamentId={tournament.id} canManage={false} />
      </main>

      <footer className="text-center text-xs text-gray-400 py-6">
        {t('Plataforma PickleRush · Atualização automática a cada 30s')}
      </footer>
    </div>
  );
}

/**
 * Tabela de classificação (uma por grupo) para a visão pública. Recebe as linhas
 * já ranqueadas de um grupo/fase (formato do ranking estruturado).
 */
function PublicRankingTable({ rows, scoring = null }) {
  const palavras = standingsWords(scoring);
  return (
    <>
      <div className="hidden sm:block overflow-x-auto rounded-3xl border border-gray-100">
        <table className="w-full table-fixed text-sm">
          <colgroup>
            <col className="w-[9%]" />
            <col className="w-[31%]" />
            <col className="w-[8%]" />
            <col className="w-[7%]" />
            <col className="w-[7%]" />
            <col className="w-[13%]" />
            <col className="w-[8%]" />
            <col className="w-[8%]" />
            <col className="w-[9%]" />
          </colgroup>
          <thead className="bg-paper">
            <tr className="text-left">
              <th className="px-3 py-2">#</th>
              <th className="px-3 py-2">{t('Participante')}</th>
              <th className="px-3 py-2 text-center" title={t('Partidas jogadas')}>{t('PJ')}</th>
              <th className="px-3 py-2 text-center" title={t('Vitórias')}>V</th>
              <th className="px-3 py-2 text-center" title={t('Derrotas')}>D</th>
              <th className="px-3 py-2 text-center">{palavras.pieces}</th>
              <th className="px-3 py-2 text-center" title={palavras.note ? undefined : t('Pontos a favor')}>{palavras.pf}</th>
              <th className="px-3 py-2 text-center" title={palavras.note ? undefined : t('Pontos contra')}>{palavras.pc}</th>
              <th className="px-3 py-2 text-right" title={t('Saldo de pontos (PF − PC)')}>{t('Saldo')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const balance = (r.points_for || 0) - (r.points_against || 0);
              return (
                <tr key={r.key} className="border-t">
                  <td className="px-3 py-2 font-semibold tabular-nums">{r.position}</td>
                  <td className="px-3 py-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <AvatarGroup size="sm" people={r.players || []} />
                      <span className="truncate" title={r.label}>{r.label}</span>
                    </div>
                  </td>
                  <td className="px-3 py-2 text-center tabular-nums">{r.played}</td>
                  <td className="px-3 py-2 text-center font-semibold tabular-nums">{r.wins}</td>
                  <td className="px-3 py-2 text-center tabular-nums">{r.losses}</td>
                  <td className="px-3 py-2 text-center tabular-nums whitespace-nowrap">{r.sets_won}–{r.sets_lost}</td>
                  <td className="px-3 py-2 text-center tabular-nums">{r.points_for}</td>
                  <td className="px-3 py-2 text-center tabular-nums">{r.points_against}</td>
                  <td className={`px-3 py-2 text-right font-medium tabular-nums ${balance > 0 ? 'text-green-700' : balance < 0 ? 'text-red-600' : 'text-gray-500'}`}>
                    {balance > 0 ? `+${balance}` : balance}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="mt-3 space-y-2 sm:hidden">
        {rows.map((r) => {
          const balance = (r.points_for || 0) - (r.points_against || 0);
          return (
            <div key={r.key} className="rounded-2xl border border-gray-200 bg-white p-3">
              <div className="flex items-center gap-2">
                <span className="font-bold tabular-nums">{r.position}</span>
                <AvatarGroup size="sm" people={r.players || []} />
                <span className="min-w-0 flex-1 truncate font-medium">{r.label}</span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
                <span>{t('PJ')} <strong className="tabular-nums text-ink">{r.played}</strong></span>
                <span>V <strong className="tabular-nums text-ink">{r.wins}</strong></span>
                <span>D <strong className="tabular-nums text-ink">{r.losses}</strong></span>
                <span>{palavras.pieces} <strong className="tabular-nums text-ink">{r.sets_won}–{r.sets_lost}</strong></span>
                <span>{palavras.pf} <strong className="tabular-nums text-ink">{r.points_for}</strong></span>
                <span>{palavras.pc} <strong className="tabular-nums text-ink">{r.points_against}</strong></span>
                <span className={`font-semibold tabular-nums ${balance > 0 ? 'text-green-700' : balance < 0 ? 'text-red-600' : 'text-gray-500'}`}>
                  {t('Saldo')} {balance > 0 ? `+${balance}` : balance}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

function PublicModalityBlock({ tournament, modality }) {
  const { user } = useAuth();
  // Na página pública os NOMES seguem a escolha do torneio só com a flag
  // ligada; desligada, ficam só os números (era o que esta página mostrava).
  const registrantsOn = useFeatureFlag(FEATURE_FLAG.TOURNAMENT_REGISTRANTS_VIEW);
  const visibility = registrantsOn ? registrantsVisibilityOf(tournament) : REGISTRANTS_VISIBILITY.COUNT;
  const {
    data: matches = [], isError: falhouJogos, refetch: recarregarJogos,
  } = useQuery({
    queryKey: ['public', 'matches', modality.id, 'all'],
    queryFn: () => listAllMatchesForModality(modality.id),
    refetchInterval: 20_000,
  });
  const multiPhase = matches.some((m) => (m.stage_index ?? 0) > 0);
  // Mata-mata é CHAVE desenhada, nunca tabela: cada fase de mata-mata vira o
  // seu diagrama e sai do ranking e da lista de jogos.
  const fasesConfig = useMemo(() => normalizePhases(modality.stages), [modality.stages]);
  const chavesPorFase = useMemo(() => {
    const porFase = new Map();
    matches.forEach((m) => {
      const k = m.stage_index ?? 0;
      if (!porFase.has(k)) porFase.set(k, []);
      porFase.get(k).push(m);
    });
    return [...porFase.entries()]
      .sort((a, b) => a[0] - b[0])
      .filter(([k, lista]) => isKnockoutStage(fasesConfig[k] || { type: lista[0]?.stage_type }, lista));
  }, [matches, fasesConfig]);
  const fasesChave = useMemo(() => new Set(chavesPorFase.map(([k]) => Number(k))), [chavesPorFase]);
  const jogosEmLista = useMemo(
    () => matches.filter((m) => !fasesChave.has(Number(m.stage_index ?? 0))),
    [matches, fasesChave],
  );
  const {
    data: rankingData, isError: falhouRanking, refetch: recarregarRanking,
  } = useQuery({
    queryKey: ['public', 'ranking-structured', modality.id],
    queryFn: () => computeModalityRankingStructured(modality.id),
    refetchInterval: 30_000,
  });
  const rankingPhases = useMemo(
    () => (rankingData?.phases || []).filter((p) => p.played && !fasesChave.has(Number(p.stageIndex))
      && p.groups.some((g) => (g.rows || []).length > 0)),
    [rankingData, fasesChave],
  );
  const showRankingPhaseHeaders = rankingPhases.length > 1;
  const {
    data: registrations = [], isError: falhouInscritos, refetch: recarregarInscritos,
    isLoading: carregandoInscritos,
  } = useQuery({
    queryKey: ['public', 'registrations', modality.id],
    queryFn: () => listRegistrations(modality.id),
    refetchInterval: 60_000,
  });
  const labelById = useMemo(() => {
    const map = new Map();
    registrations.forEach((r) =>
      map.set(r.id, r.label || `${r.player_a_name || ''}${r.player_b_name ? ' / ' + r.player_b_name : ''}`),
    );
    return map;
  }, [registrations]);
  const peopleById = useMemo(() => {
    const map = new Map();
    registrations.forEach((r) => map.set(r.id, [
      { name: r.player_a_name, photoUrl: r.player_a_photo },
      ...(r.player_b_name ? [{ name: r.player_b_name, photoUrl: r.player_b_photo }] : []),
    ]));
    return map;
  }, [registrations]);

  function sidePeople(match, key) {
    const ids = match[`${key}_ids`];
    return Array.isArray(ids) ? ids.flatMap((id) => peopleById.get(id) || []) : [];
  }

  function renderSide(match, key) {
    const ids = match[`${key}_ids`];
    if (Array.isArray(ids) && ids.length > 0) {
      return ids.map((id) => labelById.get(id) || id).join(' + ');
    }
    const raw = match[key];
    if (!raw) return '—';
    return String(raw)
      .split('+')
      .map((id) => labelById.get(id.trim()) || id.trim())
      .join(' + ');
  }

  // ⚠️ Três consultas alimentam esta modalidade, e a falha de cada uma tem um
  // sintoma DIFERENTE e silencioso: sem os jogos, a tela diz "ainda não
  // publicados"; sem a classificação, a tabela simplesmente some; sem os
  // inscritos, `renderSide` cai no `id` e o público lê identificadores do
  // banco no lugar dos nomes. Um aviso só, dizendo o que faltou.
  const partesQueFalharam = [
    falhouJogos && t('os jogos'),
    falhouRanking && t('a classificação'),
    falhouInscritos && t('os nomes dos inscritos'),
  ].filter(Boolean);

  function recarregarOqueFalhou() {
    if (falhouJogos) recarregarJogos();
    if (falhouRanking) recarregarRanking();
    if (falhouInscritos) recarregarInscritos();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center justify-between">
          <span>{modality.name}</span>
          <Badge variant="secondary" className="text-xs">
            {isDefaultSport(modality) ? '' : `${sportLabel(sportOf(modality))} · `}{MODALITY_FORMAT_LABELS[modality.format] || modality.format}
          </Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* O pódio da categoria encerrada: cartões para a torcida e a arena. */}
        <PodiumBlock tournament={tournament} modality={modality} />
        {partesQueFalharam.length > 0 && (
          <V2ErrorState
            inline
            title={t('Não carregou {v1}', { v1: partesQueFalharam.join(' nem ') })}
            description={t('O resto desta modalidade continua na tela.')}
            onRetry={recarregarOqueFalhou}
          />
        )}
        {rankingPhases.length > 0 && (
          <div className="space-y-3">
            <h4 className="text-sm font-semibold">{t('Classificação')}</h4>
            {rankingPhases.map((phase) => (
              <div key={phase.stageIndex} className="space-y-3">
                {showRankingPhaseHeaders && (
                  <div className="text-xs font-bold uppercase tracking-wide text-gray-500">
                    {t('Fase')} {phase.stageIndex + 1}{phase.typeLabel ? ` · ${phase.typeLabel}` : ''}
                  </div>
                )}
                <PhaseExceptionNotes info={phase.exceptionInfo} />
                {phase.groups.filter((g) => (g.rows || []).length > 0).map((group, gi) => (
                  <div key={group.name || gi} className="space-y-2">
                    {group.name && (
                      <div className="text-xs font-semibold text-ink">{group.name}</div>
                    )}
                    <PublicRankingTable rows={group.rows} scoring={phase.scoring} />
                    {standingsWords(phase.scoring).note && (
                      <p className="text-xs text-gray-500">{standingsWords(phase.scoring).note}</p>
                    )}
                    {!modality.team_config && <TiebreakNotes rows={group.rows} order={phase.tiebreakOrder} />}
                  </div>
                ))}
              </div>
            ))}
            <TiebreakCaption
              tournament={tournament}
              modality={modality}
              stageIndexes={rankingPhases.map((p) => p.stageIndex)}
              className="space-y-1 text-xs leading-5 text-gray-500"
            />
          </div>
        )}

        {chavesPorFase.length > 0 && (
          <div className="space-y-4">
            <h4 className="text-sm font-semibold">{t('Chave')}</h4>
            {chavesPorFase.map(([stageIndex, stageMatches]) => (
              <V2BracketTree
                key={stageIndex}
                matches={stageMatches}
                labelById={labelById}
                thirdPlace={Boolean(fasesConfig[stageIndex]?.third_place)}
                double={fasesConfig[stageIndex]?.type === 'double_knockout'}
                title={multiPhase ? t('Fase {v1}', { v1: Number(stageIndex) + 1 }) : undefined}
              />
            ))}
          </div>
        )}

        {jogosEmLista.length > 0 ? (
          <div>
            <h4 className="text-sm font-semibold mb-2">{t('Jogos')}</h4>
            <div className="hidden sm:block overflow-x-auto rounded-3xl border border-gray-100">
              <table className="w-full text-sm">
                <thead className="bg-paper">
                  <tr className="text-left">
                    {multiPhase && <th className="px-3 py-2">{t('Fase')}</th>}
                    <th className="px-3 py-2">{t('Rod.')}</th>
                    {jogosEmLista.some((m) => m.group) && <th className="px-3 py-2">{t('Grupo')}</th>}
                    {jogosEmLista.some((m) => m.court || m.scheduled_at) && (
                      <>
                        <th className="px-3 py-2">{t('Quadra')}</th>
                        <th className="px-3 py-2">{t('Horário')}</th>
                      </>
                    )}
                    <th className="px-3 py-2">{t('Lado A')}</th>
                    <th className="px-3 py-2">{t('Lado B')}</th>
                    <th className="px-3 py-2 text-right">{t('Placar')}</th>
                    <th className="px-3 py-2">{t('Status')}</th>
                  </tr>
                </thead>
                <tbody>
                  {jogosEmLista.map((m) => (
                    <tr key={m.id} className="border-t">
                      {multiPhase && <td className="px-3 py-2 tabular-nums">{(m.stage_index ?? 0) + 1}</td>}
                      <td className="px-3 py-2">{roundLabel(m)} <ExceptionBadge match={m} /></td>
                      {jogosEmLista.some((mm) => mm.group) && (
                        <td className="px-3 py-2">{m.group || '—'}</td>
                      )}
                      {jogosEmLista.some((mm) => mm.court || mm.scheduled_at) && (
                        <>
                          <td className="px-3 py-2">{m.court || '—'}</td>
                          <td className="px-3 py-2 tabular-nums">{formatPublicMatchTime(m.scheduled_at)}</td>
                        </>
                      )}
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-1.5">
                          <AvatarGroup size="xs" people={sidePeople(m, 'side_a')} />
                          <span>{renderSide(m, 'side_a')}</span>
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-1.5">
                          <AvatarGroup size="xs" people={sidePeople(m, 'side_b')} />
                          <span>{renderSide(m, 'side_b')}</span>
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {(m.games || []).map((g, i) => (
                          <span key={i} className="ml-1">
                            {g.a}-{g.b}
                          </span>
                        ))}
                      </td>
                      <td className="px-3 py-2">
                        <Badge variant="secondary" className="text-xs">
                          {MATCH_STATUS_LABELS[m.status] || m.status}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-3 space-y-2.5 sm:hidden">
              {jogosEmLista.map((m) => {
                const hasGroup = Boolean(m.group);
                const hasSched = Boolean(m.court || m.scheduled_at);
                const hasScore = (m.games || []).length > 0;
                return (
                  <div key={m.id} className="rounded-2xl border border-gray-200 bg-white p-3">
                    <div className="mb-2 flex flex-wrap items-center gap-1.5">
                      {multiPhase && (
                        <span className="rounded-full bg-green-100 px-2 py-0.5 text-[11px] font-medium text-green-700">{t('Fase')} {(m.stage_index ?? 0) + 1}</span>
                      )}
                      <span className="rounded-full bg-paper px-2 py-0.5 text-[11px] font-medium text-gray-500">{t('Rod. {m}', { m: roundLabel(m) })}</span>
                      <ExceptionBadge match={m} />
                      {hasGroup && (
                        <span className="rounded-full bg-paper px-2 py-0.5 text-[11px] font-medium text-gray-500">{m.group}</span>
                      )}
                      {hasSched && m.court && (
                        <span className="rounded-full bg-paper px-2 py-0.5 text-[11px] font-medium text-gray-500">{m.court}</span>
                      )}
                      {hasSched && m.scheduled_at && (
                        <span className="rounded-full bg-paper px-2 py-0.5 text-[11px] font-medium tabular-nums text-gray-500">{formatPublicMatchTime(m.scheduled_at)}</span>
                      )}
                      <Badge variant="secondary" className="ml-auto text-xs">
                        {MATCH_STATUS_LABELS[m.status] || m.status}
                      </Badge>
                    </div>
                    <div className="space-y-1.5 text-sm">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <AvatarGroup size="xs" people={sidePeople(m, 'side_a')} />
                          <span className="truncate">{renderSide(m, 'side_a')}</span>
                        </div>
                        {hasScore && (
                          <span className="shrink-0 tabular-nums font-semibold text-gray-600">{m.games.map((g) => g.a).join('  ')}</span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wider text-gray-300">
                        <span className="h-px flex-1 bg-paper" />{t('vs')}<span className="h-px flex-1 bg-paper" />
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <AvatarGroup size="xs" people={sidePeople(m, 'side_b')} />
                          <span className="truncate">{renderSide(m, 'side_b')}</span>
                        </div>
                        {hasScore && (
                          <span className="shrink-0 tabular-nums font-semibold text-gray-600">{m.games.map((g) => g.b).join('  ')}</span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          matches.length === 0 && !falhouJogos && <p className="text-sm text-gray-500">{t('Jogos ainda não publicados.')}</p>
        )}

        {/* Vagas sempre; os nomes conforme o torneio (docs/26 §23). A falha
            já é dita no aviso de cima — aqui não se afirma "sem inscritos". */}
        {!falhouInscritos && (
          <div>
            <h4 className="text-sm font-semibold mb-2">{t('Inscritos')}</h4>
            <ModalityRegistrants
              tournament={tournament}
              modality={modality}
              query={{ data: registrations, isLoading: carregandoInscritos }}
              visibility={visibility}
              organizer={false}
              uid={user?.uid || null}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
