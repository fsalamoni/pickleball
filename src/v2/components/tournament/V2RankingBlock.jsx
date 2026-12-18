import React, { useMemo } from 'react';
import { Info, Medal, Trophy } from 'lucide-react';
import { AvatarGroup } from '@/components/ui/user-avatar';
import {
  useAllModalityMatches, useModalities, useModalityRankingStructured, useRegistrations,
} from '@/modules/tournament/hooks/useTournament';
import { normalizePhases } from '@/modules/tournament/domain/phases';
import { standingsWords } from '@/modules/tournament/domain/scoring';
import { describeTiebreakOrder } from '@/core/domain/tiebreak';
import { tournamentTiebreakSummary } from '@/modules/tournament/domain/tournamentTiebreak';
import V2BracketTree from './V2BracketTree';
import { isKnockoutStage } from '@/modules/tournament/domain/bracketLayout';
import { modalityBrackets } from '@/modules/tournament/domain/modalityBrackets';
import { KNOCKOUT_ROUND, isStageBuilt } from '@/modules/tournament/domain/stageBuilderConfig';
import { V2Badge, V2Surface } from '@/v2/ui/primitives';
import V2Collapsible from './V2Collapsible';
import ModalitiesBrowse from './ModalitiesBrowse';
import TiebreakNotes from '@/v2/components/competition/TiebreakNotes';
import { PhaseExceptionNotes } from '@/modules/tournament/components/ExceptionBadge';
import { cn } from '@/core/lib/utils';
import { t } from '@/core/i18n';

const MEDAL_COLOR = { 1: 'text-amber-500', 2: 'text-gray-400', 3: 'text-amber-700' };
const ROW_TONE = { 1: 'bg-amber-50/70', 2: 'bg-gray-100/70', 3: 'bg-amber-50/60' };

function Position({ position }) {
  const color = MEDAL_COLOR[position];
  return (
    <span className="inline-flex items-center gap-1 font-bold tabular-nums text-ink">
      {color && <Medal className={cn('h-4 w-4', color)} />}
      {position}
    </span>
  );
}

function RankStat({ label, value, strong, tone }) {
  return (
    <div className="rounded-xl bg-white/80 px-1 py-1.5">
      <div className="text-2xs font-medium uppercase tracking-wide text-gray-500">{label}</div>
      <div className={cn('text-sm tabular-nums', strong ? 'font-bold text-ink' : cn('font-medium', tone || 'text-gray-600'))}>{value}</div>
    </div>
  );
}

function GroupRanking({ group, showName, isTeam = false, order = null, scoring = null }) {
  const palavras = standingsWords(scoring);
  return (
    <div>
      {showName && group.name && <div className="mb-1 text-xs font-bold text-ink">{group.name}</div>}

      {/* Desktop — table-fixed + colgroup: todas as tabelas de grupo têm as
          mesmas larguras de coluna (padrão consistente entre os grupos). */}
      <div className="hidden overflow-x-auto sm:block">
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
          <thead className="bg-paper text-gray-500">
            <tr className="text-left">
              <th className="px-3 py-2 font-semibold">{t('Pos.')}</th>
              <th className="px-3 py-2 font-semibold">{isTeam ? t('Equipe') : t('Participante')}</th>
              <th className="px-3 py-2 text-center font-semibold">{t('PJ')}</th>
              <th className="px-3 py-2 text-center font-semibold" title={t('Vitórias')}>V</th>
              <th className="px-3 py-2 text-center font-semibold">D</th>
              <th className="px-3 py-2 text-center font-semibold">{isTeam ? t('Etapas') : palavras.pieces}</th>
              <th className="px-3 py-2 text-center font-semibold">{palavras.pf}</th>
              <th className="px-3 py-2 text-center font-semibold">{palavras.pc}</th>
              <th className="px-3 py-2 text-center font-semibold">{t('Saldo')}</th>
            </tr>
          </thead>
          <tbody>
            {group.rows.map((r) => {
              const balance = (r.points_for || 0) - (r.points_against || 0);
              return (
                <tr key={r.key} className={cn('border-t border-gray-100', ROW_TONE[r.position])}>
                  <td className="px-3 py-2"><Position position={r.position} /></td>
                  <td className="px-3 py-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <AvatarGroup size="sm" people={r.players || []} />
                      <span className="truncate text-ink" title={r.label}>{r.label}</span>
                    </div>
                  </td>
                  <td className="px-3 py-2 text-center tabular-nums">{r.played}</td>
                  <td className="px-3 py-2 text-center font-semibold tabular-nums text-ink">{r.wins}</td>
                  <td className="px-3 py-2 text-center tabular-nums">{r.losses}</td>
                  <td className="px-3 py-2 text-center tabular-nums whitespace-nowrap">{r.sets_won}–{r.sets_lost}</td>
                  <td className="px-3 py-2 text-center tabular-nums">{r.points_for}</td>
                  <td className="px-3 py-2 text-center tabular-nums">{r.points_against}</td>
                  <td className={cn('px-3 py-2 text-center font-medium tabular-nums', balance > 0 ? 'text-green-600' : balance < 0 ? 'text-red-500' : 'text-gray-600')}>
                    {balance > 0 ? `+${balance}` : balance}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile */}
      <div className="space-y-2 sm:hidden">
        {group.rows.map((r) => {
          const balance = (r.points_for || 0) - (r.points_against || 0);
          return (
            <div key={r.key} className={cn('rounded-2xl border border-gray-100 p-3', ROW_TONE[r.position] || 'bg-white')}>
              <div className="flex items-center gap-2">
                <Position position={r.position} />
                <AvatarGroup size="sm" people={r.players || []} />
                <span className="min-w-0 flex-1 truncate font-medium text-ink">{r.label}</span>
              </div>
              <div className="mt-2.5 grid grid-cols-4 gap-1.5 text-center">
                <RankStat label={t('PJ')} value={r.played} />
                <RankStat label="V" value={r.wins} strong />
                <RankStat label="D" value={r.losses} />
                <RankStat label={isTeam ? t('Etapas') : palavras.pieces} value={`${r.sets_won}–${r.sets_lost}`} />
                <RankStat label={palavras.pf} value={r.points_for} />
                <RankStat label={palavras.pc} value={r.points_against} />
                <RankStat label={t('Saldo')} value={balance > 0 ? `+${balance}` : balance} tone={balance > 0 ? 'text-green-600' : balance < 0 ? 'text-red-500' : 'text-gray-700'} />
              </div>
            </div>
          );
        })}
      </div>

      {!isTeam && <TiebreakNotes rows={group.rows} order={order} />}
      {palavras.note && <p className="mt-1 text-xs text-gray-500">{palavras.note}</p>}
    </div>
  );
}

export function V2ModalityRanking({ modality, picked = false }) {
  const { data, isLoading } = useModalityRankingStructured(modality.id);
  // Modalidade de EQUIPES: quem classifica é a equipe e o "set" é a ETAPA
  // vencida dentro do confronto.
  const isTeam = Boolean(modality.team_config);
  // Mata-mata não tem "classificação em tabela": é a chave, desenhada.
  const configPhases = useMemo(() => normalizePhases(modality.stages), [modality.stages]);
  // Montada por etapas (docs/26 §32): as rodadas de mata-mata são UMA chave.
  const montada = isStageBuilt(modality.stages);
  const phases = (data?.phases || []).filter((p) => p.played && p.groups.length > 0
    && !(montada && configPhases[p.stageIndex]?.type === KNOCKOUT_ROUND));
  const temChave = montada || phases.some((p) => p.type === 'knockout' || p.type === 'double_knockout');
  const { data: matches = [], isLoading: carregandoChave } = useAllModalityMatches(temChave ? modality.id : null);
  const { data: registrations = [] } = useRegistrations(temChave ? modality.id : null);
  const labelById = useMemo(
    () => new Map(registrations.map((r) => [r.id, r.label || r.player_a_name])),
    [registrations],
  );
  const chaveMontada = useMemo(
    () => (montada && matches.length > 0 ? modalityBrackets(modality.stages, matches).find((b) => b.diagram) || null : null),
    [montada, modality.stages, matches],
  );
  const showPhaseHeaders = phases.length + (chaveMontada ? 1 : 0) > 1;
  const subtitle = isLoading ? t('Carregando…') : phases.length === 0 ? t('Aguardando resultados') : showPhaseHeaders ? t('{n} fases com resultados', { n: phases.length }) : t('Classificação');

  return (
    <V2Collapsible defaultOpen={picked} persistId={picked ? undefined : `rank:${modality.id}`} title={<span className="inline-flex items-center gap-2"><Trophy className="h-4 w-4 text-ink" /> {modality.name}</span>} subtitle={subtitle}>
      {isLoading ? (
        <p className="text-sm text-gray-500">{t('Carregando…')}</p>
      ) : phases.length === 0 && !chaveMontada ? (
        <p className="text-sm text-gray-500">{t('Aguardando resultados.')}</p>
      ) : (
        <div className="space-y-3">
          {phases.map((phase) => {
            const stageMatches = matches.filter((m) => Number(m.stage_index ?? 0) === phase.stageIndex);
            const fase = configPhases[phase.stageIndex] || { type: phase.type };
            const faseChave = fase.type === 'knockout' || fase.type === 'double_knockout';
            const chave = faseChave && stageMatches.length > 0 && isKnockoutStage(fase, stageMatches);
            const body = faseChave && carregandoChave ? (
              <p className="text-sm text-gray-500">{t('Carregando a chave…')}</p>
            ) : chave ? (
              <V2BracketTree
                matches={stageMatches}
                labelById={labelById}
                thirdPlace={Boolean(fase.third_place)}
                double={fase.type === 'double_knockout'}
              />
            ) : (
              <div className="space-y-2">
                <PhaseExceptionNotes info={phase.exceptionInfo} />
                {phase.groups.map((group, gi) => (
                  <GroupRanking
                    key={group.name || gi}
                    group={group}
                    showName={phase.groups.length > 1 || Boolean(group.name)}
                    isTeam={isTeam}
                    order={phase.tiebreakOrder}
                    scoring={phase.scoring}
                  />
                ))}
              </div>
            );
            if (!showPhaseHeaders) return <div key={phase.stageIndex}>{body}</div>;
            return (
              <V2Collapsible key={phase.stageIndex} tone="nested" defaultOpen={false} persistId={`rank:${modality.id}:fase:${phase.stageIndex}`} title={t('Fase {v1}', { v1: phase.stageIndex + 1 })} badges={<V2Badge tone="neutral">{phase.typeLabel}</V2Badge>}>
                {body}
              </V2Collapsible>
            );
          })}
          {chaveMontada && (() => {
            const body = (
              <V2BracketTree
                matches={chaveMontada.matches}
                labelById={labelById}
                diagram={chaveMontada.diagram}
                nota={t('Cada jogo do mata-mata nasce sozinho quando os dois lados estão definidos.')}
              />
            );
            if (!showPhaseHeaders) return <div key="chave">{body}</div>;
            return (
              <V2Collapsible key="chave" tone="nested" defaultOpen={false} persistId={`rank:${modality.id}:fase:chave`} title={t('Mata-mata')}>
                {body}
              </V2Collapsible>
            );
          })()}
        </div>
      )}
    </V2Collapsible>
  );
}

export function V2TournamentRanking({ tournament }) {
  const { data: modalities = [] } = useModalities(tournament.id);
  const desempate = tournamentTiebreakSummary(tournament, modalities);
  if (modalities.length === 0) {
    return <V2Surface className="text-center"><p className="py-6 text-sm text-gray-500">{t('Sem modalidades.')}</p></V2Surface>;
  }
  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2 rounded-3xl border border-acid/30 bg-acid/10 p-4 text-sm text-ink">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-ink" />
        <div>
          <strong>{t('Como funciona a classificação:')}</strong>{' '}
          {/* A ordem que VALE (`tournamentTiebreak.js`), a mesma das tabelas abaixo. */}
          {desempate.uniform
            ? t('a ordem de desempate do torneio é {ordem}.', { ordem: describeTiebreakOrder(desempate.order).map((c) => c.label).join(' → ') })
            : t('cada modalidade segue a ordem de desempate escolhida para ela (veja nas informações da modalidade).')}
          {' '}{t('Em torneios com fases e grupos, a classificação é mostrada por fase e por grupo; no mata-mata, pela chave.')}
        </div>
      </div>
      <ModalitiesBrowse
        tournament={tournament}
        modalities={modalities}
        renderModality={(m, picked) => <V2ModalityRanking modality={m} picked={picked} />}
      />
    </div>
  );
}
