/**
 * Visão PÚBLICA de uma modalidade de EQUIPES (a página da modalidade).
 *
 * Compõe, em abas independentes: EQUIPES (o atleta inscreve e edita a SUA
 * equipe), CONFRONTOS (a estrutura sorteada — grupo único, grupos ou chave —
 * confronto por confronto, cada um ampliável para ver as etapas) e
 * CLASSIFICAÇÃO (a tabela de cada grupo e a árvore do mata-mata).
 *
 * Aqui NADA de resultado é editável — nem para o admin do torneio. Escalar as
 * partidas e lançar os placares é operação do organizador, no painel de
 * administração (aba Resultados), separada da visão do atleta por design. O
 * admin que abre esta página vê um atalho para lá.
 *
 * Substitui o conteúdo padrão da modalidade quando `modality.team_config`
 * existe; modalidades comuns seguem inalteradas.
 */

import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Users, Swords, Trophy, Plus, ListTree, ShieldCheck } from 'lucide-react';
import { cn } from '@/core/lib/utils';
import {
  V2Badge, V2Button, V2EmptyState, V2Skeleton, V2Surface,
  V2ErrorState
} from '@/v2/ui/primitives';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { useAllModalityMatches } from '@/modules/tournament/hooks/useTournament';
import { useTeamRegistrations } from '@/modules/tournament/hooks/useTeams';
import {
  TEAM_GENDER_LABELS, TEAM_WIN_RULE, buildConfrontationStructure,
  buildRosterSlots, formatEtapaScoringLabel, resolveEtapaScoring,
  registrationIncludesUid, isTeamConfrontation,
} from '@/modules/tournament/domain/teamFormat';
import { TOURNAMENT_STAGE_TYPE_LABELS, PHASE_DIVISION_MODE } from '@/modules/tournament/domain/constants';
import TeamRegistrationDialog from './TeamRegistrationDialog';
import TeamConfrontationCard from './TeamConfrontationCard';
import TeamStandingsTable from './TeamStandingsTable';
import V2BracketTree from './V2BracketTree';
import { modalityBrackets } from '@/modules/tournament/domain/modalityBrackets';
import { t } from '@/core/i18n';

function TeamCard({ team, config, canEdit, onEdit }) {
  const required = buildRosterSlots(config).length;
  const size = (team.members || []).length;
  return (
    <V2Surface className="space-y-2 p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 font-bold text-ink">{team.team_name || t('Equipe')}</div>
        {canEdit && <V2Button size="sm" variant="ghost" onClick={() => onEdit(team)}>{t('Editar')}</V2Button>}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {(team.members || []).map((m, i) => (
          <V2Badge key={i} tone={m.gender === 'female' ? 'blue' : 'neutral'}>
            {m.name}{m.gender ? ` (${m.gender === 'female' ? 'F' : 'M'})` : ''}
          </V2Badge>
        ))}
      </div>
      {size < required && (
        <p className="text-xs font-semibold text-amber-600">
          {t('Elenco incompleto: {size}/{required} atletas.', { size, required })}
        </p>
      )}
    </V2Surface>
  );
}

/** Uma seção da estrutura: um grupo, ou uma rodada da chave. */
function StructureSection({ section, modality, teamById }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <span className="text-sm font-bold text-ink">{section.name}</span>
        <V2Badge tone="neutral">{t('{n} confronto(s)', { n: section.matches.length })}</V2Badge>
      </div>
      <div className="space-y-2">
        {section.matches.map((m) => (
          <TeamConfrontationCard
            key={m.id}
            modality={modality}
            match={m}
            teamA={teamById.get(m.side_a_ids?.[0])}
            teamB={teamById.get(m.side_b_ids?.[0])}
          />
        ))}
      </div>
    </div>
  );
}

export default function TeamModalityView({ tournament, modality, isAdmin }) {
  const config = modality.team_config;
  const { user } = useAuth();
  const [tab, setTab] = useState('equipes');
  const [showForm, setShowForm] = useState(false);
  const [editingTeam, setEditingTeam] = useState(null);

  const {
    data: teams = [], isLoading: loadingTeams, isError: falhouEquipes, refetch: recarregarEquipes,
  } = useTeamRegistrations(modality.id);
  const {
    data: matches = [], isLoading: loadingMatches, isError: falhouConfrontos, refetch: recarregarConfrontos,
  } = useAllModalityMatches(modality.id);

  const teamById = useMemo(() => new Map(teams.map((tt) => [tt.id, tt])), [teams]);
  const teamNameById = useMemo(
    () => new Map(teams.map((tt) => [tt.id, tt.team_name || t('Equipe')])),
    [teams],
  );
  const myTeam = useMemo(
    () => teams.find((tt) => tt.created_by === user?.uid || registrationIncludesUid(tt, user?.uid)),
    [teams, user?.uid],
  );

  // Estrutura sorteada: uma seção por fase e, dentro dela, por grupo ou rodada.
  const structure = useMemo(
    () => buildConfrontationStructure(matches, modality.stages),
    [matches, modality.stages],
  );
  // Montada por etapas (docs/26 §32): as rodadas de mata-mata são UMA chave
  // ligada na classificação, desenhada de ponta a ponta.
  const chaveMontada = useMemo(
    () => (matches.length > 0 ? modalityBrackets(modality.stages, matches).find((b) => b.diagram) || null : null),
    [matches, modality.stages],
  );
  const estruturaTabela = useMemo(
    () => (chaveMontada ? structure.filter((st) => !chaveMontada.stageIndexes.includes(st.stageIndex)) : structure),
    [structure, chaveMontada],
  );
  const confrontationCount = useMemo(() => matches.filter(isTeamConfrontation).length, [matches]);

  const stageLabel = (stage) => TOURNAMENT_STAGE_TYPE_LABELS[stage.stageType] || t('Fase');

  const tabs = [
    { value: 'equipes', label: t('Equipes ({n})', { n: teams.length }), icon: Users },
    { value: 'confrontos', label: t('Confrontos ({confrontationCount})', { confrontationCount }), icon: Swords },
    { value: 'classificacao', label: t('Classificação'), icon: Trophy },
  ];

  function closeForm() {
    setShowForm(false);
    setEditingTeam(null);
  }

  return (
    <div className="space-y-4">
      {/* O que a modalidade define — a regra que vale para tudo abaixo. */}
      <V2Surface className="space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <V2Badge tone="acid">{t('Equipes')}</V2Badge>
          <V2Badge tone="neutral">{TEAM_GENDER_LABELS[config.gender]}</V2Badge>
          <V2Badge tone="neutral">{t('{team_size} atletas/equipe', { team_size: config.team_size })}</V2Badge>
          <V2Badge tone="neutral">{t('{n} etapas/confronto', { n: (config.etapas || []).length })}</V2Badge>
          <V2Badge tone="neutral">
            {config.win_rule === TEAM_WIN_RULE.BEST_OF ? t('Melhor de {win_target}', { win_target: config.win_target }) : t('Todas as etapas')}
          </V2Badge>
        </div>
        <div className="flex flex-wrap gap-1.5 text-2xs text-gray-500">
          {(config.etapas || []).map((e, i) => (
            <span key={e.id || i} className="rounded-full border border-gray-100 bg-paper px-2.5 py-1">
              {i + 1}. {e.label} · {formatEtapaScoringLabel(resolveEtapaScoring(config, e))}
            </span>
          ))}
        </div>
      </V2Surface>

      {isAdmin && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-3xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            {t('Esta é a visão do atleta: os confrontos aqui são só para consulta. Escalar as partidas e lançar os resultados é no painel do organizador.')}
          </span>
          <V2Button size="sm" variant="secondary" asChild>
            <Link to={`/torneios/${tournament?.id}/gerenciar`}>{t('Abrir painel do organizador')}</Link>
          </V2Button>
        </div>
      )}

      <div className="inline-flex flex-wrap gap-1.5 rounded-full border border-gray-100 bg-paper-pure p-1.5">
        {tabs.map((tt) => {
          const Icon = tt.icon;
          return (
            <button
              key={tt.value}
              type="button"
              onClick={() => setTab(tt.value)}
              className={cn('inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold transition-colors',
                tab === tt.value ? 'bg-ink text-white' : 'text-gray-500 hover:text-ink')}
            >
              <Icon className="h-4 w-4" /> {tt.label}
            </button>
          );
        })}
      </div>

      {/* EQUIPES */}
      {tab === 'equipes' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-gray-500">
              {isAdmin
                ? t('Equipes inscritas nesta modalidade. Para incluir ou editar equipes, use a aba Inscrições do painel.')
                : t('Inscreva sua equipe e veja as demais.')}
            </p>
            {/* Só o atleta age aqui: inscreve a sua equipe ou edita o elenco dela. */}
            {!isAdmin && !myTeam && (
              <V2Button size="sm" onClick={() => { setEditingTeam(null); setShowForm(true); }}>
                <Plus className="h-4 w-4" /> {t('Inscrever equipe')}
              </V2Button>
            )}
            {!isAdmin && myTeam && (
              <V2Button size="sm" variant="ghost" onClick={() => { setEditingTeam(myTeam); setShowForm(true); }}>
                {t('Editar minha equipe')}
              </V2Button>
            )}
          </div>

          {loadingTeams ? (
            <V2Skeleton className="h-24 rounded-4xl" />
          ) : falhouEquipes ? (
            /* ⚠️ "Nenhuma equipe inscrita" numa falha faz uma equipe JÁ
               inscrita se inscrever de novo. */
            <V2Surface>
              <V2ErrorState
                title={t('As equipes não carregaram')}
                description={t('Nenhuma inscrição foi perdida — o que falhou foi a consulta.')}
                onRetry={() => recarregarEquipes()}
              />
            </V2Surface>
          ) : teams.length === 0 ? (
            <V2Surface>
              <V2EmptyState icon={Users} title={t('Nenhuma equipe inscrita')} description={t('As equipes inscritas aparecem aqui.')} />
            </V2Surface>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {teams.map((tt) => (
                <TeamCard
                  key={tt.id}
                  team={tt}
                  config={config}
                  canEdit={!isAdmin && tt.id === myTeam?.id}
                  onEdit={(team) => { setEditingTeam(team); setShowForm(true); }}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* CONFRONTOS — na estrutura sorteada (grupo único, grupos ou chave) */}
      {tab === 'confrontos' && (
        loadingMatches ? (
          <V2Skeleton className="h-40 rounded-4xl" />
        ) : falhouConfrontos ? (
          /* ⚠️ "Confrontos ainda não sorteados" numa falha manda o organizador
             sortear de novo — e o sorteio apaga os confrontos da fase. */
          <V2Surface>
            <V2ErrorState
              title={t('Os confrontos não carregaram')}
              description={t('Não dá para saber o que já foi sorteado. Nada foi apagado.')}
              onRetry={() => recarregarConfrontos()}
            />
          </V2Surface>
        ) : structure.length === 0 ? (
          <V2Surface>
            <V2EmptyState
              icon={Swords}
              title={t('Confrontos ainda não sorteados')}
              description={isAdmin
                ? t('Faça o sorteio na aba Sorteio do painel do organizador: as equipes entram no formato definido nesta modalidade (grupo único, grupos ou chave).')
                : t('Aguarde o organizador sortear os confrontos.')}
            />
          </V2Surface>
        ) : (
          <div className="space-y-6">
            {structure.map((stage) => (
              <div key={stage.stageIndex} className="space-y-3">
                <div className="flex items-center gap-2 border-b border-gray-100 pb-2">
                  <ListTree className="h-4 w-4 text-gray-400" />
                  <span className="font-display text-base font-bold text-ink">
                    {structure.length > 1 ? t('Fase {v1} — ', { v1: stage.stageIndex + 1 }) : ''}{stageLabel(stage)}
                  </span>
                </div>
                {stage.sections.map((section) => (
                  <StructureSection
                    key={section.key}
                    section={section}
                    modality={modality}
                    teamById={teamById}
                  />
                ))}
              </div>
            ))}
          </div>
        )
      )}

      {/* CLASSIFICAÇÃO — tabela por grupo + árvore da chave */}
      {tab === 'classificacao' && (
        loadingMatches ? (
          <V2Skeleton className="h-40 rounded-4xl" />
        ) : structure.length === 0 ? (
          <V2Surface>
            <V2EmptyState
              icon={Trophy}
              title={t('Sem classificação ainda')}
              description={t('A tabela aparece quando o sorteio for feito e os confrontos começarem.')}
            />
          </V2Surface>
        ) : (
          <div className="space-y-6">
            {estruturaTabela.map((stage) => {
              const stageMatches = matches.filter((m) => Number(m.stage_index ?? 0) === stage.stageIndex);
              return (
                <div key={stage.stageIndex} className="space-y-3">
                  <div className="flex items-center gap-2 border-b border-gray-100 pb-2">
                    <Trophy className="h-4 w-4 text-gray-400" />
                    <span className="font-display text-base font-bold text-ink">
                      {structure.length > 1 ? t('Fase {v1} — ', { v1: stage.stageIndex + 1 }) : ''}{stageLabel(stage)}
                    </span>
                  </div>
                  {stage.isBracket ? (
                    <V2Surface className="p-4">
                      <V2BracketTree matches={stageMatches} labelById={teamNameById} />
                    </V2Surface>
                  ) : (
                    <TeamStandingsTable
                      matches={stageMatches}
                      teamRegistrations={teams}
                      config={config}
                      singleGroup={
                        modality.stages?.[stage.stageIndex]?.division_mode
                          === PHASE_DIVISION_MODE.SINGLE
                      }
                    />
                  )}
                </div>
              );
            })}
            {chaveMontada && (
              <div className="space-y-3">
                <div className="flex items-center gap-2 border-b border-gray-100 pb-2">
                  <Trophy className="h-4 w-4 text-gray-400" />
                  <span className="font-display text-base font-bold text-ink">{t('Mata-mata')}</span>
                </div>
                <V2Surface className="p-4">
                  <V2BracketTree
                    matches={chaveMontada.matches}
                    labelById={teamNameById}
                    diagram={chaveMontada.diagram}
                    nota={t('Cada jogo do mata-mata nasce sozinho quando os dois lados estão definidos.')}
                  />
                </V2Surface>
              </div>
            )}
          </div>
        )
      )}

      <TeamRegistrationDialog
        open={showForm}
        tournament={tournament}
        modality={modality}
        editingTeam={editingTeam}
        onClose={closeForm}
      />
    </div>
  );
}
