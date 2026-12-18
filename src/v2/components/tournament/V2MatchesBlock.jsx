import React, { useMemo, useState } from 'react';
import { Trophy, Swords, Pencil, Play, X, Undo2, Minus, Plus, Monitor, Users } from 'lucide-react';
import { toast } from 'sonner';
import { UserAvatar } from '@/components/ui/user-avatar';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  useModalities,
  useAllModalityMatches,
  useRegistrations,
  useRecordMatchResult,
  useMarkMatchInProgress,
  useRevertMatchToScheduled,
  useSetLuckyLoser,
} from '@/modules/tournament/hooks/useTournament';
import { isLuckyLoserMatch } from '@/modules/tournament/domain/luckyLoser';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import {
  MATCH_STATUS,
  MATCH_STATUS_LABELS,
  TOURNAMENT_STAGE_TYPE_LABELS,
} from '@/modules/tournament/domain/constants';
import { formatScoringSummary, gameIssue, resolveStageScoringConfig } from '@/modules/tournament/domain/scoring';
import { pieceLabel } from '@/core/domain/sportScoring';
import { normalizePhases } from '@/modules/tournament/domain/phases';
import ExceptionBadge from '@/modules/tournament/components/ExceptionBadge';
import { V2Badge, V2Button, V2Surface, V2ErrorState, V2Select } from '@/v2/ui/primitives';
import V2Collapsible from './V2Collapsible';
import ModalitiesBrowse from './ModalitiesBrowse';
import WoReasonSelect from '@/v2/components/rating/WoReasonSelect';
import { cn } from '@/core/lib/utils';
import V2BracketTree from '@/v2/components/tournament/V2BracketTree';
import { isKnockoutStage } from '@/modules/tournament/domain/bracketLayout';
import { modalityBrackets } from '@/modules/tournament/domain/modalityBrackets';
import { confrontationSnapshot, buildEtapaDrafts, computeEtapaResult } from '@/modules/tournament/domain/teamFormat';
import { useTeamRegistrations } from '@/modules/tournament/hooks/useTeams';
import { TeamLineupDialog, TeamResultDialog } from './TeamConfrontationDialogs';
import PodiumBlock from '@/v2/components/trophies/PodiumBlock';
import FederationResultButton from '@/v2/components/federations/FederationResultButton';
import { t, fmtData } from '@/core/i18n';

function formatMatchTime(iso) {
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

function statusTone(status) {
  if (status === MATCH_STATUS.FINISHED || status === MATCH_STATUS.WALKOVER) return 'green';
  if (status === MATCH_STATUS.IN_PROGRESS) return 'amber';
  return 'neutral';
}

function MatchSide({ people = [], fallback, win }) {
  const list = (people || []).filter(Boolean);
  if (list.length === 0) return <span className="text-gray-400">{fallback || '—'}</span>;
  return (
    <div className={cn('space-y-1', win ? 'font-bold text-green-700' : 'font-medium text-ink')}>
      {list.map((person, index) => (
        <div key={`${person.name || 'p'}-${index}`} className="flex items-center gap-1.5">
          {win && index === 0 && <Trophy className="h-3.5 w-3.5 shrink-0 text-green-600" aria-label={t('Vencedor')} />}
          <UserAvatar name={person.name} photoUrl={person.photoUrl} size="xs" />
          <span className="leading-tight">{person.name}</span>
        </div>
      ))}
    </div>
  );
}

/** Os games de um lado, um quadradinho por game; o game vencido em tinta. */
function ScoreBoxes({ games, side }) {
  return (
    <span className="flex shrink-0 gap-1 tabular-nums">
      {games.map((g, i) => {
        const meu = side === 'a' ? g.a : g.b;
        const outro = side === 'a' ? g.b : g.a;
        return (
          <span key={i} className={cn('flex h-7 min-w-[1.75rem] items-center justify-center rounded-lg px-1 text-sm font-bold',
            Number(meu) > Number(outro) ? 'bg-ink text-white' : 'bg-paper text-gray-500')}>
            {meu}
          </span>
        );
      })}
    </span>
  );
}

/** Placar exibido de um jogo: games — ou ETAPAS, num confronto de equipes. */
function scoreCell(m) {
  if (m.team_confrontation) {
    const total = (Array.isArray(m.etapas) ? m.etapas : []).length;
    if (!total) return '—';
    return t('{v1}–{v2} etapas', { v1: Number(m.etapa_wins_a) || 0, v2: Number(m.etapa_wins_b) || 0 });
  }
  if ((m.games || []).length === 0) return '—';
  return m.games.map((g, i) => <span key={i} className="mr-2">{g.a}-{g.b}</span>);
}

/**
 * Placar COMPLETO de um confronto de equipes para o público: uma linha por
 * ETAPA (dupla masculina, feminina, mista, simples…) com os pontos de cada game
 * e, ao final, o agregado "X–Y etapas". Segue o pedido de exibir o resultado
 * completo, etapa a etapa — não só o total de etapas vencidas.
 *
 * Sem a config da modalidade (`config`), cai no resumo agregado (`scoreCell`).
 *
 * Exportado para teste de runtime (recebe só `match` + `config`, sem hooks).
 */
export function TeamConfrontationScore({ match, config }) {
  const rows = useMemo(() => {
    if (!config) return [];
    return buildEtapaDrafts(config, match).map((etapa) => ({
      etapa,
      res: computeEtapaResult(etapa, config),
    }));
  }, [config, match]);

  if (!config || rows.length === 0) return scoreCell(match);

  const anyPlayed = rows.some(({ res }) => res.games.length > 0);
  if (!anyPlayed) return <span className="text-gray-400">—</span>;

  const winsA = rows.reduce((n, { res }) => n + (res.winner === 'a' ? 1 : 0), 0);
  const winsB = rows.reduce((n, { res }) => n + (res.winner === 'b' ? 1 : 0), 0);

  return (
    <div className="space-y-1">
      <div className="space-y-0.5">
        {rows.map(({ etapa, res }) => (
          <div key={etapa.id} className="flex items-baseline gap-2">
            <span className="w-28 shrink-0 truncate text-2xs font-medium uppercase tracking-wide text-gray-500" title={etapa.label}>
              {etapa.label}
            </span>
            {res.games.length > 0 ? (
              <span className="tabular-nums">
                {res.games.map((g, i) => (
                  <span key={i} className="mr-1.5">
                    <span className={cn(g.a > g.b ? 'font-bold text-ink' : 'text-gray-500')}>{g.a}</span>
                    <span className="text-gray-300">-</span>
                    <span className={cn(g.b > g.a ? 'font-bold text-ink' : 'text-gray-500')}>{g.b}</span>
                  </span>
                ))}
              </span>
            ) : (
              <span className="text-gray-300">—</span>
            )}
          </div>
        ))}
      </div>
      <div className="text-2xs font-bold text-ink">{t('{winsA}–{winsB} etapas', { winsA, winsB })}</div>
    </div>
  );
}

function MatchesTable({
  matches, labelById, peopleById, canEdit = false, modalityId, scoringConfig, team = null, phase = null,
  // Modalidade montada por etapas: a chave inteira já desenhada (`modalityBrackets`).
  diagram = null,
}) {
  // Na chave montada as rodadas podem ter placar diferente: o do jogo tocado.
  const placarDe = (m) => (typeof scoringConfig === 'function' ? scoringConfig(m) : scoringConfig);
  const hasGroups = matches.some((m) => m.group);
  const hasSchedule = matches.some((m) => m.court || m.scheduled_at);
  // Config da modalidade de equipes (quando for o caso): habilita o placar
  // completo por etapa no público.
  const teamConfig = team?.modality?.team_config || null;
  const [editMatch, setEditMatch] = useState(null);
  const [courtsideMatch, setCourtsideMatch] = useState(null);
  // Confrontos de equipe: dois momentos distintos — escalar (iniciar a partida)
  // e lançar o placar das etapas.
  const [lineupMatch, setLineupMatch] = useState(null);
  const [resultMatch, setResultMatch] = useState(null);
  // Na chave desenhada, tocar no jogo abre as MESMAS ações da lista.
  const [acoesMatch, setAcoesMatch] = useState(null);
  const chave = Boolean(diagram) || isKnockoutStage(phase, matches);
  const markInProgress = useMarkMatchInProgress(modalityId);
  const revertInProgress = useRevertMatchToScheduled(modalityId);
  const courtsideOn = true;
  // Lucky loser (exceção à regra, docs/61): só no mata-mata simples, com a flag.
  const excecoesOn = useFeatureFlag(FEATURE_FLAG.FORMAT_EXCEPTIONS);
  const luckyLoser = useSetLuckyLoser(modalityId);
  const luckyLoserOn = excecoesOn && phase?.type === 'knockout' && !team;

  function aplicarLuckyLoser(m, undo) {
    luckyLoser.mutate(
      { tournamentId: m.tournament_id, stageIndex: m.stage_index ?? 0, matchId: m.id, undo },
      {
        onSuccess: () => {
          toast.success(undo ? t('Lucky loser desfeito: a chave voltou ao vencedor do jogo.') : t('Lucky loser chamado: quem perdeu segue na chave.'));
          setAcoesMatch(null);
        },
        onError: (err) => toast.error(err?.message || t('Não foi possível mudar a chave.')),
      },
    );
  }

  function undoStart(id) {
    revertInProgress.mutate(id, {
      onSuccess: () => toast.success(t('Início desfeito — jogo voltou para “Agendado”.')),
      onError: (err) => toast.error(err?.message || t('Não foi possível desfazer o início.')),
    });
  }

  return (
    <>
      {chave ? (
        <V2BracketTree
          matches={matches}
          labelById={labelById}
          diagram={diagram}
          nota={diagram ? t('Cada jogo do mata-mata nasce sozinho quando os dois lados estão definidos.') : undefined}
          thirdPlace={Boolean(phase?.third_place)}
          double={phase?.type === 'double_knockout'}
          onMatchClick={canEdit ? setAcoesMatch : undefined}
        />
      ) : (
      <>
      {/* Desktop — a tabela é ferramenta de quem LANÇA (docs/26 §31). O público
          vê os cartões abaixo em grade, em qualquer largura. */}
      {canEdit && (
      <div className="hidden overflow-x-auto sm:block">
        <table className="w-full text-sm">
          <thead className="bg-paper text-gray-500">
            <tr className="text-left">
              {hasGroups && <th className="px-3 py-2 font-semibold">{t('Grupo')}</th>}
              <th className="px-3 py-2 font-semibold">{t('Rod.')}</th>
              {hasSchedule && <th className="px-3 py-2 font-semibold">{t('Quadra')}</th>}
              {hasSchedule && <th className="px-3 py-2 font-semibold">{t('Horário')}</th>}
              <th className="px-3 py-2 font-semibold">{t('Lado A')}</th>
              <th className="px-3 py-2 text-center font-semibold">{t('vs')}</th>
              <th className="px-3 py-2 font-semibold">{t('Lado B')}</th>
              <th className="px-3 py-2 font-semibold">{t('Placar')}</th>
              <th className="px-3 py-2 font-semibold">{t('Status')}</th>
              {canEdit && <th className="px-3 py-2 text-right font-semibold">{t('Resultado')}</th>}
            </tr>
          </thead>
          <tbody>
            {matches.map((m) => {
              const sideA = m.side_a_ids?.map((id) => labelById.get(id) || id).join(' + ') || m.side_a;
              const sideB = m.side_b_ids?.map((id) => labelById.get(id) || id).join(' + ') || m.side_b;
              const sideAPeople = (m.side_a_ids || []).flatMap((id) => peopleById.get(id) || []);
              const sideBPeople = (m.side_b_ids || []).flatMap((id) => peopleById.get(id) || []);
              const finished = m.status === MATCH_STATUS.FINISHED || m.status === MATCH_STATUS.WALKOVER;
              const inProgress = m.status === MATCH_STATUS.IN_PROGRESS;
              const winA = finished && m.winner_side === 'a';
              const winB = finished && m.winner_side === 'b';
              const isBye = m.bye || (m.status === MATCH_STATUS.WALKOVER && !m.games?.length && (!m.side_a_ids?.length || !m.side_b_ids?.length));
              return (
                <tr key={m.id} className={cn('border-t border-gray-100', inProgress && 'bg-amber-50/60')}>
                  {hasGroups && <td className="px-3 py-2">{m.group || '—'}</td>}
                  <td className="px-3 py-2">{roundLabel(m)} <ExceptionBadge match={m} /></td>
                  {hasSchedule && <td className="px-3 py-2">{m.court || '—'}</td>}
                  {hasSchedule && <td className="px-3 py-2 tabular-nums">{formatMatchTime(m.scheduled_at)}</td>}
                  <td className="px-3 py-2 align-middle"><MatchSide people={sideAPeople} fallback={sideA} win={winA} /></td>
                  <td className="px-3 py-2 text-center align-middle text-xs font-medium text-gray-500">{t('vs')}</td>
                  <td className="px-3 py-2 align-middle"><MatchSide people={sideBPeople} fallback={sideB} win={winB} /></td>
                  <td className="px-3 py-2 tabular-nums text-ink">
                    {m.team_confrontation && teamConfig
                      ? <TeamConfrontationScore match={m} config={teamConfig} />
                      : scoreCell(m)}
                  </td>
                  <td className="px-3 py-2"><V2Badge tone={statusTone(m.status)}>{MATCH_STATUS_LABELS[m.status] || m.status}</V2Badge></td>
                  {canEdit && (
                    <td className="px-3 py-2 text-right">
                      {isBye ? (
                        <span className="text-xs text-gray-500">—</span>
                      ) : team ? (
                        <TeamMatchActions
                          match={m}
                          team={team}
                          onLineup={() => setLineupMatch(m)}
                          onResult={() => setResultMatch(m)}
                        />
                      ) : (
                        <div className="inline-flex items-center gap-1">
                          {m.status === MATCH_STATUS.SCHEDULED && (
                            <V2Button size="sm" variant="ghost" onClick={() => markInProgress.mutate(m.id)} disabled={markInProgress.isPending}>
                              <Play className="h-3.5 w-3.5 mr-1" /> {t('Iniciar')}
                            </V2Button>
                          )}
                          {inProgress && (
                            <V2Button size="sm" variant="ghost" onClick={() => undoStart(m.id)} disabled={revertInProgress.isPending} title={t('Voltar o jogo para “Agendado”')}>
                              <Undo2 className="h-3.5 w-3.5 mr-1" /> {t('Desfazer início')}
                            </V2Button>
                          )}
                          {courtsideOn && (
                            <V2Button size="sm" variant="ghost" onClick={() => setCourtsideMatch(m)} title={t('Abrir placar ao vivo em tela cheia')}>
                              <Monitor className="h-3.5 w-3.5 mr-1" /> {t('Placar ao vivo')}
                            </V2Button>
                          )}
                          <V2Button size="sm" variant="ghost" onClick={() => setEditMatch(m)}>
                            <Pencil className="h-3.5 w-3.5 mr-1" /> {finished ? t('Editar') : t('Lançar')}
                          </V2Button>
                        </div>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      )}

      {/* Cartões: no celular para todos; no computador, a grade do público. */}
      <div className={canEdit ? 'space-y-2.5 sm:hidden' : 'grid gap-3 sm:grid-cols-2 xl:grid-cols-3'}>
        {matches.map((m) => {
          const sideA = m.side_a_ids?.map((id) => labelById.get(id) || id).join(' + ') || m.side_a;
          const sideB = m.side_b_ids?.map((id) => labelById.get(id) || id).join(' + ') || m.side_b;
          const sideAPeople = (m.side_a_ids || []).flatMap((id) => peopleById.get(id) || []);
          const sideBPeople = (m.side_b_ids || []).flatMap((id) => peopleById.get(id) || []);
          const finished = m.status === MATCH_STATUS.FINISHED || m.status === MATCH_STATUS.WALKOVER;
          const inProgress = m.status === MATCH_STATUS.IN_PROGRESS;
          const winA = finished && m.winner_side === 'a';
          const winB = finished && m.winner_side === 'b';
          const hasScore = (m.games || []).length > 0;
          const isBye = m.bye || (m.status === MATCH_STATUS.WALKOVER && !hasScore && (!m.side_a_ids?.length || !m.side_b_ids?.length));
          return (
            <div key={m.id} className={cn('rounded-[1.25rem] p-3.5 ring-1 sm:p-4', inProgress ? 'bg-amber-50/70 ring-amber-200' : 'bg-paper-pure ring-gray-100')}>
              <div className="mb-2 flex flex-wrap items-center gap-1.5">
                {hasGroups && m.group && <span className="rounded-full bg-paper px-2 py-0.5 text-2xs font-medium text-gray-600">{m.group}</span>}
                <span className="rounded-full bg-paper px-2 py-0.5 text-2xs font-medium text-gray-600">{t('Rod. {m}', { m: roundLabel(m) })}</span>
                <ExceptionBadge match={m} />
                {hasSchedule && m.court && <span className="rounded-full bg-paper px-2 py-0.5 text-2xs font-medium text-gray-600">{m.court}</span>}
                {hasSchedule && m.scheduled_at && <span className="rounded-full bg-paper px-2 py-0.5 text-2xs font-medium tabular-nums text-gray-600">{formatMatchTime(m.scheduled_at)}</span>}
                <V2Badge tone={statusTone(m.status)} className="ml-auto">{MATCH_STATUS_LABELS[m.status] || m.status}</V2Badge>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-3">
                  <MatchSide people={sideAPeople} fallback={sideA} win={winA} />
                  {m.team_confrontation ? (
                    <span className="shrink-0 tabular-nums text-sm font-semibold text-ink">{Number(m.etapa_wins_a) || 0}</span>
                  ) : hasScore && <ScoreBoxes games={m.games} side="a" />}
                </div>
                <div className="flex items-center gap-2 text-2xs font-semibold uppercase tracking-wider text-gray-300">
                  <span className="h-px flex-1 bg-gray-100" />{t('vs')}<span className="h-px flex-1 bg-gray-100" />
                </div>
                <div className="flex items-center justify-between gap-3">
                  <MatchSide people={sideBPeople} fallback={sideB} win={winB} />
                  {m.team_confrontation ? (
                    <span className="shrink-0 tabular-nums text-sm font-semibold text-ink">{Number(m.etapa_wins_b) || 0}</span>
                  ) : hasScore && <ScoreBoxes games={m.games} side="b" />}
                </div>
              </div>
              {m.team_confrontation && teamConfig && (
                <div className="mt-2 rounded-xl border border-gray-100 bg-paper/60 px-3 py-2 text-xs">
                  <TeamConfrontationScore match={m} config={teamConfig} />
                </div>
              )}
              {canEdit && !isBye && team && (
                <div className="mt-2 flex flex-wrap justify-end gap-1">
                  <TeamMatchActions
                    match={m}
                    team={team}
                    onLineup={() => setLineupMatch(m)}
                    onResult={() => setResultMatch(m)}
                  />
                </div>
              )}
              {canEdit && !isBye && !team && (
                <div className="mt-2 flex flex-wrap justify-end gap-1">
                  {m.status === MATCH_STATUS.SCHEDULED && (
                    <V2Button size="sm" variant="ghost" onClick={() => markInProgress.mutate(m.id)} disabled={markInProgress.isPending}>
                      <Play className="h-3.5 w-3.5 mr-1" /> {t('Iniciar')}
                    </V2Button>
                  )}
                  {inProgress && (
                    <V2Button size="sm" variant="ghost" onClick={() => undoStart(m.id)} disabled={revertInProgress.isPending}>
                      <Undo2 className="h-3.5 w-3.5 mr-1" /> {t('Desfazer início')}
                    </V2Button>
                  )}
                  {courtsideOn && (
                    <V2Button size="sm" variant="ghost" onClick={() => setCourtsideMatch(m)}>
                      <Monitor className="h-3.5 w-3.5 mr-1" /> {t('Placar ao vivo')}
                    </V2Button>
                  )}
                  <V2Button size="sm" variant="ghost" onClick={() => setEditMatch(m)}>
                    <Pencil className="h-3.5 w-3.5 mr-1" /> {finished ? t('Editar resultado') : t('Lançar resultado')}
                  </V2Button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      </>
      )}

      {acoesMatch && (
        <MatchActionsDialog
          match={acoesMatch}
          labelById={labelById}
          team={team}
          onClose={() => setAcoesMatch(null)}
          onStart={() => { markInProgress.mutate(acoesMatch.id); setAcoesMatch(null); }}
          onUndoStart={() => { undoStart(acoesMatch.id); setAcoesMatch(null); }}
          onCourtside={() => { setCourtsideMatch(acoesMatch); setAcoesMatch(null); }}
          onEdit={() => { setEditMatch(acoesMatch); setAcoesMatch(null); }}
          onLineup={() => { setLineupMatch(acoesMatch); setAcoesMatch(null); }}
          onResult={() => { setResultMatch(acoesMatch); setAcoesMatch(null); }}
          luckyLoser={luckyLoserOn ? {
            busy: luckyLoser.isPending,
            onApply: (undo) => aplicarLuckyLoser(acoesMatch, undo),
          } : null}
        />
      )}

      {/* Lançamento/edição padrão: modal objetivo (digitar ou +/− por set).
          O placar ao vivo (courtside, tela cheia) é uma ação separada e
          opcional — não substitui mais o modal de lançamento. */}
      {editMatch && (
        <V2ScoreEntryDialog
          match={editMatch}
          modalityId={modalityId}
          scoringConfig={placarDe(editMatch)}
          labelById={labelById}
          onClose={() => setEditMatch(null)}
        />
      )}
      {courtsideMatch && (
        <CourtsideScoreDialog
          match={courtsideMatch}
          modalityId={modalityId}
          scoringConfig={placarDe(courtsideMatch)}
          labelById={labelById}
          onClose={() => setCourtsideMatch(null)}
        />
      )}

      {/* Confrontos de equipe: escalação e resultado, cada um no seu momento. */}
      {team && lineupMatch && (
        <TeamLineupDialog
          open
          modality={team.modality}
          match={lineupMatch}
          teamA={team.teamById.get(lineupMatch.side_a_ids?.[0])}
          teamB={team.teamById.get(lineupMatch.side_b_ids?.[0])}
          onClose={() => setLineupMatch(null)}
        />
      )}
      {team && resultMatch && (
        <TeamResultDialog
          open
          modality={team.modality}
          match={resultMatch}
          teamA={team.teamById.get(resultMatch.side_a_ids?.[0])}
          teamB={team.teamById.get(resultMatch.side_b_ids?.[0])}
          onClose={() => setResultMatch(null)}
          onEditLineup={() => { setResultMatch(null); setLineupMatch(resultMatch); }}
        />
      )}
    </>
  );
}

/** As ações de um jogo tocado na chave: as mesmas da lista, num diálogo. */
function MatchActionsDialog({
  match, labelById, team, onClose, onStart, onUndoStart, onCourtside, onEdit, onLineup, onResult, luckyLoser = null,
}) {
  const nome = (ids, raw) => (ids || []).map((id) => labelById.get(id) || id).join(' + ') || raw || t('A definir');
  const finished = match.status === MATCH_STATUS.FINISHED || match.status === MATCH_STATUS.WALKOVER;
  const [confirmandoLL, setConfirmandoLL] = useState(false);
  const temLL = isLuckyLoserMatch(match);
  // Só num jogo DISPUTADO, fora da disputa de 3º; o serviço confere o resto
  // (a final, o jogo seguinte já começado).
  const podeLL = luckyLoser && !match.third_place && match.bracket !== 'cons'
    && match.status === MATCH_STATUS.FINISHED && match.winner_side
    && (match.side_a_ids || []).length > 0 && (match.side_b_ids || []).length > 0;
  const perdedor = match.winner_side === 'a' ? match.side_b_ids : match.side_a_ids;
  const vencedor = match.winner_side === 'a' ? match.side_a_ids : match.side_b_ids;
  const ladoVazio = !match.side_a_ids?.length || !match.side_b_ids?.length;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{match.third_place ? t('Disputa de 3º lugar') : `Jogo ${match.number || ''}`.trim()}</DialogTitle>
        </DialogHeader>
        <div className="space-y-1 rounded-2xl border border-gray-100 bg-paper p-3 text-sm">
          <div className="font-semibold text-ink">{nome(match.side_a_ids, match.side_a)}</div>
          <div className="text-2xs font-semibold uppercase tracking-wider text-gray-500">{t('contra')}</div>
          <div className="font-semibold text-ink">{nome(match.side_b_ids, match.side_b)}</div>
          <div className="pt-1"><V2Badge tone={statusTone(match.status)}>{MATCH_STATUS_LABELS[match.status] || match.status}</V2Badge></div>
        </div>
        {ladoVazio && !finished ? (
          <p className="text-sm text-gray-500">{t('O jogo ainda espera os dois lados. Ele fica pronto assim que os jogos anteriores terminarem.')}</p>
        ) : team ? (
          <TeamMatchActions match={match} team={team} onLineup={onLineup} onResult={onResult} />
        ) : (
          <div className="flex flex-col gap-2">
            <V2Button onClick={onEdit}>
              <Pencil className="mr-1 h-4 w-4" /> {finished ? t('Editar resultado') : t('Lançar resultado')}
            </V2Button>
            {match.status === MATCH_STATUS.SCHEDULED && (
              <V2Button variant="secondary" onClick={onStart}><Play className="mr-1 h-4 w-4" /> {t('Iniciar jogo')}</V2Button>
            )}
            {match.status === MATCH_STATUS.IN_PROGRESS && (
              <V2Button variant="secondary" onClick={onUndoStart}><Undo2 className="mr-1 h-4 w-4" /> {t('Desfazer início')}</V2Button>
            )}
            <V2Button variant="ghost" onClick={onCourtside}><Monitor className="mr-1 h-4 w-4" /> {t('Placar ao vivo')}</V2Button>
          </div>
        )}
        {luckyLoser && temLL && (
          <div className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm">
            <ExceptionBadge match={match} />
            <p className="text-gray-700">
              {t('{nome} desistiu depois de vencer e {outro} (quem perdeu) segue na chave.', { nome: nome(vencedor), outro: nome(perdedor) })}
            </p>
            <V2Button type="button" size="sm" variant="secondary" disabled={luckyLoser.busy} onClick={() => luckyLoser.onApply(true)}>
              <Undo2 className="mr-1 h-4 w-4" /> {t('Desfazer o lucky loser')}
            </V2Button>
          </div>
        )}
        {podeLL && !temLL && (
          confirmandoLL ? (
            <div className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm">
              <p className="font-semibold text-ink">{t('Exceção à regra: lucky loser')}</p>
              <p className="text-gray-700">
                {t('{nome} venceu e desistiu antes do próximo jogo. {outro}, que perdeu, entra no lugar e segue na chave. O placar fica como foi jogado; quem desistiu não recebe colocação.', { nome: nome(vencedor), outro: nome(perdedor) })}
              </p>
              <div className="flex flex-wrap gap-2">
                <V2Button type="button" size="sm" disabled={luckyLoser.busy} onClick={() => luckyLoser.onApply(false)}>
                  {t('Chamar o lucky loser')}
                </V2Button>
                <V2Button type="button" size="sm" variant="ghost" onClick={() => setConfirmandoLL(false)}>{t('Cancelar')}</V2Button>
              </div>
            </div>
          ) : (
            <V2Button type="button" variant="ghost" onClick={() => setConfirmandoLL(true)}>
              {t('O vencedor desistiu: chamar o lucky loser')}
            </V2Button>
          )
        )}
      </DialogContent>
    </Dialog>
  );
}

/**
 * Ações do organizador num confronto de equipes, na ordem do jogo:
 * **Iniciar partida** (escalar quem joga cada etapa) e, depois,
 * **Lançar resultado** (os games de cada etapa).
 */
function TeamMatchActions({ match, team, onLineup, onResult }) {
  const teamA = team.teamById.get(match.side_a_ids?.[0]);
  const teamB = team.teamById.get(match.side_b_ids?.[0]);
  if (!teamA || !teamB) {
    return <span className="text-xs text-gray-500">{t('Aguarda definição das equipes')}</span>;
  }
  const snap = confrontationSnapshot(match, team.modality.team_config, {
    rosterASize: (teamA.members || []).length,
    rosterBSize: (teamB.members || []).length,
  });
  return (
    <div className="inline-flex flex-wrap items-center justify-end gap-1">
      <V2Button size="sm" variant="ghost" onClick={onLineup}>
        <Users className="mr-1 h-3.5 w-3.5" />
        {snap.lineup.iniciada ? t('Editar escalação') : t('Iniciar partida')}
      </V2Button>
      <V2Button size="sm" variant="ghost" onClick={onResult}>
        <Pencil className="mr-1 h-3.5 w-3.5" />
        {snap.result.etapasDecided > 0 ? t('Editar resultado') : t('Lançar resultado')}
      </V2Button>
    </div>
  );
}

/**
 * Lançamento/edição de resultado de um jogo (admin). Reaproveita a mesma lógica
 * validada do fluxo legado: placares por set + WO opcional, gravados via
 * `useRecordMatchResult` (que define status/vencedor conforme a configuração de
 * pontuação da fase).
 */
/** O nome da parcial `i` no placar da fase: "Set 2", "Game 1", "Match tie-break". */
const nomeDaParcial = (scoringConfig, i) => pieceLabel(scoringConfig?.sport_scoring, i);

/**
 * Campo de placar com digitação direta + botões −/+ (um a um). Aceita número
 * escrito à mão ou ajuste fino pelos botões. Nunca fica negativo.
 */
function ScoreStepper({ value, onChange, label }) {
  const current = Number(value) || 0;
  return (
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        aria-label={t('Diminuir {label}', { label })}
        disabled={current <= 0}
        onClick={() => onChange(String(Math.max(0, current - 1)))}
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-gray-200 text-gray-600 transition hover:bg-paper disabled:opacity-40"
      >
        <Minus className="h-4 w-4" />
      </button>
      <Input
        type="number"
        min={0}
        inputMode="numeric"
        value={value}
        aria-label={label}
        onChange={(e) => onChange(e.target.value)}
        className="h-10 w-16 text-center text-lg font-bold tabular-nums"
      />
      <button
        type="button"
        aria-label={t('Aumentar {label}', { label })}
        onClick={() => onChange(String(current + 1))}
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-gray-200 text-gray-600 transition hover:bg-paper"
      >
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
}

function V2ScoreEntryDialog({ match, modalityId, scoringConfig, labelById, onClose }) {
  const setsCount = scoringConfig?.sets_per_match || 1;
  const [games, setGames] = useState(() => {
    const initial = match.games?.length ? [...match.games] : [];
    while (initial.length < setsCount) initial.push({ a: '', b: '' });
    return initial.slice(0, setsCount).map((g) => ({ a: g.a ?? '', b: g.b ?? '' }));
  });
  const [walkover, setWalkover] = useState(match.walkover || '');
  const [woReason, setWoReason] = useState(match.wo_reason || 'no_show');
  const recordMutation = useRecordMatchResult(modalityId, scoringConfig);

  const sideA = match.side_a_ids?.map((id) => labelById.get(id) || id).join(' + ') || match.side_a;
  const sideB = match.side_b_ids?.map((id) => labelById.get(id) || id).join(' + ') || match.side_b;

  async function handleSave() {
    try {
      const payload = walkover
        ? { walkover, wo_reason: woReason, games: [] }
        : {
            walkover: null,
            games: games
              .map((g) => ({ a: Number(g.a), b: Number(g.b) }))
              .filter((g) => Number.isFinite(g.a) && Number.isFinite(g.b)),
          };
      await recordMutation.mutateAsync({ matchId: match.id, payload });
      toast.success(t('Resultado lançado.'));
      onClose();
    } catch (err) {
      toast.error(err?.message || t('Falha ao salvar.'));
    }
  }

  // Placar de sets já preenchidos (tally objetivo de quem venceu cada set).
  const setsWon = games.reduce((acc, g) => {
    if (g.a === '' || g.b === '') return acc;
    const a = Number(g.a);
    const b = Number(g.b);
    if (!Number.isFinite(a) || !Number.isFinite(b) || a === b) return acc;
    if (a > b) acc.a += 1; else acc.b += 1;
    return acc;
  }, { a: 0, b: 0 });

  const updateSet = (i, side, val) =>
    setGames((arr) => arr.map((x, j) => (j === i ? { ...x, [side]: val } : x)));

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('Lançar resultado')}</DialogTitle>
        </DialogHeader>

        {/* Cabeçalho objetivo: lados + sets vencidos (quando há mais de 1 set) */}
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-paper px-4 py-3">
          <div className="min-w-0 flex-1 truncate text-sm font-semibold text-ink" title={sideA}>{sideA}</div>
          {setsCount > 1 && !walkover && (
            <div className="shrink-0 font-display text-lg font-bold tabular-nums text-ink">
              {setsWon.a} <span className="text-gray-400">×</span> {setsWon.b}
            </div>
          )}
          <div className="min-w-0 flex-1 truncate text-right text-sm font-semibold text-ink" title={sideB}>{sideB}</div>
        </div>

        <div className="space-y-3">
          {!walkover && (
            <div className="space-y-2">
              {games.map((g, i) => {
                const a = Number(g.a);
                const b = Number(g.b);
                const decided = g.a !== '' && g.b !== '' && Number.isFinite(a) && Number.isFinite(b) && a !== b;
                const aWins = decided && a > b;
                const bWins = decided && b > a;
                return (
                  <div key={i} className="rounded-2xl border border-gray-100 p-3">
                    {setsCount > 1 && (
                      <div className="mb-2 text-2xs font-bold uppercase tracking-widest text-gray-500">{nomeDaParcial(scoringConfig, i)}</div>
                    )}
                    <div className="flex items-center justify-between gap-2">
                      <div className={cn('rounded-lg px-1', aWins && 'bg-green-50')}>
                        <ScoreStepper value={g.a} onChange={(v) => updateSet(i, 'a', v)} label={`${sideA} — ${nomeDaParcial(scoringConfig, i)}`} />
                      </div>
                      <span className="shrink-0 text-sm font-medium text-gray-400">×</span>
                      <div className={cn('rounded-lg px-1', bWins && 'bg-green-50')}>
                        <ScoreStepper value={g.b} onChange={(v) => updateSet(i, 'b', v)} label={`${sideB} — ${nomeDaParcial(scoringConfig, i)}`} />
                      </div>
                    </div>
                    {/* Outro esporte: o que foge do formato é avisado, nunca barrado. */}
                    {gameIssue(scoringConfig, g, i) && (
                      <p role="status" className="mt-2 text-xs text-amber-700">{gameIssue(scoringConfig, g, i)}</p>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <div>
            <Label>{t('Walkover (WO) — opcional')}</Label>
            <V2Select
              className="h-10 px-3"
              value={walkover}
              onChange={(e) => setWalkover(e.target.value)}
            >
              <option value="">{t('— sem WO —')}</option>
              <option value="a">{t('WO para {sideA}', { sideA })}</option>
              <option value="b">{t('WO para {sideB}', { sideB })}</option>
            </V2Select>
          </div>
          {walkover && <WoReasonSelect id={`wo-reason-${match.id}`} value={woReason} onChange={setWoReason} />}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{t('Cancelar')}</Button>
          <Button onClick={handleSave} disabled={recordMutation.isPending}>
            {recordMutation.isPending ? t('Salvando…') : t('Salvar')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * CourtsideScoreDialog — placar em tela cheia para o mesário (flag
 * courtside_scoring). Botões grandes +1/−1 por lado e set; WO; reaproveita a
 * mesma gravação (useRecordMatchResult) e o mesmo payload do diálogo padrão.
 */
function CourtsideScoreDialog({ match, modalityId, scoringConfig, labelById, onClose }) {
  const setsCount = scoringConfig?.sets_per_match || 1;
  const [games, setGames] = useState(() => {
    const initial = match.games?.length ? [...match.games] : [];
    while (initial.length < setsCount) initial.push({ a: 0, b: 0 });
    return initial.slice(0, setsCount).map((g) => ({ a: Number(g.a) || 0, b: Number(g.b) || 0 }));
  });
  const [walkover, setWalkover] = useState(match.walkover || '');
  const [woReason, setWoReason] = useState(match.wo_reason || 'no_show');
  const recordMutation = useRecordMatchResult(modalityId, scoringConfig);

  const sideA = match.side_a_ids?.map((id) => labelById.get(id) || id).join(' + ') || match.side_a || t('Lado A');
  const sideB = match.side_b_ids?.map((id) => labelById.get(id) || id).join(' + ') || match.side_b || t('Lado B');

  const bump = (setIdx, side, delta) => setGames((arr) => arr.map((g, i) => (
    i === setIdx ? { ...g, [side]: Math.max(0, (Number(g[side]) || 0) + delta) } : g
  )));

  async function handleSave() {
    try {
      const payload = walkover
        ? { walkover, wo_reason: woReason, games: [] }
        : { walkover: null, games: games.map((g) => ({ a: Number(g.a) || 0, b: Number(g.b) || 0 })) };
      await recordMutation.mutateAsync({ matchId: match.id, payload });
      toast.success(t('Resultado lançado.'));
      onClose();
    } catch (err) {
      toast.error(err?.message || t('Falha ao salvar.'));
    }
  }

  const ScoreCol = ({ name, side }) => (
    <div className="flex flex-1 flex-col items-center gap-4">
      <div className="text-center text-lg font-bold text-white sm:text-2xl">{name}</div>
      {games.map((g, i) => (
        <div key={i} className="flex flex-col items-center gap-2">
          {setsCount > 1 && <span className="text-xs uppercase tracking-widest text-white/50">{nomeDaParcial(scoringConfig, i)}</span>}
          <div className="font-display text-6xl font-bold text-acid tabular-nums sm:text-7xl">{g[side]}</div>
          <div className="flex gap-2">
            <button type="button" onClick={() => bump(i, side, -1)}
              className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 text-2xl font-bold text-white hover:bg-white/20">−</button>
            <button type="button" onClick={() => bump(i, side, 1)}
              className="flex h-12 w-12 items-center justify-center rounded-2xl bg-acid text-2xl font-bold text-ink hover:brightness-95">+</button>
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-ink p-4 sm:p-8">
      <div className="flex items-center justify-between">
        <span className="text-sm font-bold uppercase tracking-widest text-acid">{t('Placar courtside')}</span>
        <button onClick={onClose} className="rounded-full p-2 text-white/70 hover:bg-white/10 hover:text-white" aria-label={t('Fechar')}>
          <X className="h-6 w-6" />
        </button>
      </div>

      {!walkover ? (
        <div className="flex flex-1 items-center justify-center gap-4 sm:gap-12">
          <ScoreCol name={sideA} side="a" />
          <span className="text-3xl font-bold text-white/30">×</span>
          <ScoreCol name={sideB} side="b" />
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-4">
          <p className="text-2xl font-bold text-white">
            {t('WO — vitória de')} {walkover === 'a' ? sideA : sideB}
          </p>
          <div className="w-full max-w-xs">
            <WoReasonSelect dark id={`wo-reason-quadra-${match.id}`} value={woReason} onChange={setWoReason} />
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-center gap-2">
        <button type="button" onClick={() => setWalkover(walkover === 'a' ? '' : 'a')}
          className={cn('rounded-full px-4 py-2 text-sm font-bold', walkover === 'a' ? 'bg-acid text-ink' : 'bg-white/10 text-white')}>{t('WO Lado A')}</button>
        <button type="button" onClick={() => setWalkover(walkover === 'b' ? '' : 'b')}
          className={cn('rounded-full px-4 py-2 text-sm font-bold', walkover === 'b' ? 'bg-acid text-ink' : 'bg-white/10 text-white')}>{t('WO Lado B')}</button>
        <button type="button" onClick={handleSave} disabled={recordMutation.isPending}
          className="rounded-full bg-acid px-8 py-2 text-sm font-bold text-ink disabled:opacity-60">
          {recordMutation.isPending ? t('Salvando…') : t('Salvar resultado')}
        </button>
      </div>
    </div>
  );
}

export function V2ModalityMatches({ tournament, modality, isAdmin = false, picked = false }) {
  // ⚠️ Falha devolve lista vazia, e aqui vazio afirma "não foi sorteado ainda"
  // — na ABA DE RESULTADOS, com os jogos acontecendo. Ver docs/27.
  const {
    data: matches = [], isError: falhouJogos, refetch: recarregarJogos,
  } = useAllModalityMatches(modality.id);
  const { data: registrations = [] } = useRegistrations(modality.id);
  const { data: teamRegistrations = [] } = useTeamRegistrations(
    modality.team_config ? modality.id : null,
  );
  const lifecycleOn = true;
  const locked = lifecycleOn && Boolean(tournament.results_locked);
  const canEdit = Boolean(isAdmin) && !locked;

  const labelById = useMemo(() => {
    const map = new Map();
    registrations.forEach((r) => map.set(r.id, r.label || r.player_a_name));
    return map;
  }, [registrations]);
  const peopleById = useMemo(() => {
    const map = new Map();
    registrations.forEach((r) => map.set(r.id, r.kind === 'team'
      ? (r.members || []).map((m) => ({ name: m.name, photoUrl: m.photo_url || null }))
      : [
        { name: r.player_a_name, photoUrl: r.player_a_photo },
        ...(r.player_b_name ? [{ name: r.player_b_name, photoUrl: r.player_b_photo }] : []),
      ]));
    return map;
  }, [registrations]);

  // Modalidade de EQUIPES: o resultado é lançado etapa a etapa, no confronto —
  // a tabela abre os diálogos de escalação e de placar (nunca o modal de games,
  // que não se aplica a um confronto).
  const team = modality.team_config
    ? { modality, teamById: new Map(teamRegistrations.map((tt) => [tt.id, tt])) }
    : null;

  const phases = useMemo(() => normalizePhases(modality.stages), [modality.stages]);
  const byStage = useMemo(() => {
    const map = new Map();
    matches.forEach((m) => {
      const s = m.stage_index ?? 0;
      if (!map.has(s)) map.set(s, []);
      map.get(s).push(m);
    });
    return [...map.entries()].sort((a, b) => a[0] - b[0]);
  }, [matches]);
  // Montada por etapas (docs/26 §32): as rodadas de mata-mata viram UMA chave
  // ligada, desenhada de ponta a ponta — o resto segue fase a fase.
  const secoes = useMemo(() => {
    const montada = modalityBrackets(modality.stages, matches).find((b) => b.diagram);
    if (!montada) return byStage.map(([stageIndex, jogos]) => ({ key: String(stageIndex), stageIndex, jogos }));
    const ko = new Set(montada.stageIndexes);
    const lista = byStage
      .filter(([stageIndex]) => !ko.has(stageIndex))
      .map(([stageIndex, jogos]) => ({ key: String(stageIndex), stageIndex, jogos }));
    lista.push({ key: 'montado', stageIndex: montada.stageIndexes[0] ?? 0, jogos: montada.matches, diagram: montada.diagram });
    return lista;
  }, [byStage, modality.stages, matches]);
  const showPhaseHeaders = phases.length > 1;

  const doneCount = matches.filter((m) => m.status === MATCH_STATUS.FINISHED || m.status === MATCH_STATUS.WALKOVER).length;
  const subtitle = falhouJogos
    ? t('Não foi possível carregar os jogos')
    : (matches.length === 0 ? t('Nenhum jogo gerado ainda') : t('{doneCount}/{n} jogos concluídos', { doneCount, n: matches.length }));

  return (
    <V2Collapsible defaultOpen={picked} persistId={picked ? undefined : `result:${modality.id}`} title={<span className="inline-flex items-center gap-2"><Swords className="h-4 w-4 text-ink" /> {modality.name}</span>} subtitle={subtitle}>
      {/* O pódio (só com a categoria encerrada): cartões e parabéns. */}
      <PodiumBlock tournament={tournament} modality={modality} className="mb-4" />
      {isAdmin && <FederationResultButton tournament={tournament} modality={modality} className="mb-4" />}
      {matches.length === 0 ? (
        falhouJogos ? (
          <V2ErrorState
            inline
            title={t('Não foi possível carregar os jogos')}
            description={t('Eles continuam lá — a conexão é que falhou.')}
            onRetry={recarregarJogos}
          />
        ) : <p className="text-sm text-gray-500">{t('Nenhum jogo gerado ainda.')}</p>
      ) : (
        <div className="space-y-3">
          {secoes.map(({ key, stageIndex, jogos: stageMatches, diagram }) => {
            const phaseScoring = resolveStageScoringConfig(modality, tournament, stageIndex);
            // Na chave montada cada rodada pode ter o seu placar: vale o da fase do jogo.
            const placar = diagram
              ? (m) => resolveStageScoringConfig(modality, tournament, m?.stage_index ?? stageIndex)
              : phaseScoring;
            const done = stageMatches.filter((m) => m.status === MATCH_STATUS.FINISHED || m.status === MATCH_STATUS.WALKOVER).length;
            if (!showPhaseHeaders) {
              return (
                <MatchesTable
                  key={key}
                  matches={stageMatches}
                  labelById={labelById}
                  peopleById={peopleById}
                  canEdit={canEdit}
                  modalityId={modality.id}
                  scoringConfig={placar}
                  team={team}
                  phase={phases[stageIndex]}
                  diagram={diagram}
                />
              );
            }
            return (
              <V2Collapsible
                key={key}
                tone="nested"
                defaultOpen={false}
                persistId={`result:${modality.id}:fase:${diagram ? 'chave' : stageIndex}`}
                title={diagram
                  ? t('Mata-mata')
                  : t('Fase {v1} · {v2}', { v1: stageIndex + 1, v2: TOURNAMENT_STAGE_TYPE_LABELS[phases[stageIndex]?.type] || '' })}
                badges={(
                  <>
                    {!diagram && <V2Badge tone="neutral">{formatScoringSummary(phaseScoring)}</V2Badge>}
                    <V2Badge tone="neutral">{done}/{stageMatches.length}</V2Badge>
                  </>
                )}
              >
                <MatchesTable
                  matches={stageMatches}
                  labelById={labelById}
                  peopleById={peopleById}
                  canEdit={canEdit}
                  modalityId={modality.id}
                  scoringConfig={placar}
                  team={team}
                  phase={phases[stageIndex]}
                  diagram={diagram}
                />
              </V2Collapsible>
            );
          })}
        </div>
      )}
    </V2Collapsible>
  );
}

export function V2TournamentMatches({ tournament, isAdmin = false }) {
  const { data: modalities = [] } = useModalities(tournament.id);
  if (modalities.length === 0) {
    return <V2Surface className="text-center"><p className="py-6 text-sm text-gray-500">{t('Sem modalidades.')}</p></V2Surface>;
  }
  return (
    <ModalitiesBrowse
      tournament={tournament}
      modalities={modalities}
      renderModality={(m, picked) => <V2ModalityMatches tournament={tournament} modality={m} isAdmin={isAdmin} picked={picked} />}
    />
  );
}
