import React, { useMemo } from 'react';
import { Trophy } from 'lucide-react';
import { UserAvatar } from '@/components/ui/user-avatar';
import { EmptyState } from '@/components/ui/empty-state';
import { computeGameDayLeaderboards } from '@/modules/clubs/domain/gameDayLeaderboard';
import { useDayScoring } from '@/modules/games/hooks/useDayScoring';
import { SCORE_UNIT } from '@/core/domain/sportScoring';
import { t } from '@/core/i18n';

/**
 * Ranking do dia (classificação interna do dia de jogo). Presentacional e
 * compartilhado entre o organizador do dia de jogo do ATLETA e o do CLUBE.
 * Não traz "surface" própria — quem usa envolve no Card/V2Surface adequado.
 *
 * Mostra, por participante: jogos, vitórias, derrotas, saldo de pontos e
 * pontos sofridos. Ordenação: mais vitórias → menos derrotas → melhor saldo →
 * menos pontos sofridos (ver domain/gameDayLeaderboard).
 *
 * Onda CF: com jogos SIMPLES e em DUPLAS no mesmo dia, são DOIS rankings,
 * independentes — uma tabela por tipo. Com um tipo só, a tela é a de sempre.
 */
export default function GameDayLeaderboard({ participants = [], games = [] }) {
  const secoes = useMemo(
    () => computeGameDayLeaderboards(participants, games),
    [participants, games],
  );
  const rows = secoes[0]?.rows || [];
  const separado = secoes.length > 1;
  const anyDecided = useMemo(
    () => secoes.some((sec) => sec.rows.some((r) => r.games > 0)),
    [secoes],
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Trophy className="h-5 w-5 text-green-600" />
        <h3 className="text-base font-semibold text-ink">{t('Ranking do dia')}</h3>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon={Trophy}
          title={t('Sem participantes')}
          description={t('Insira participantes para ver a classificação do dia.')}
        />
      ) : (
        <>
          {!anyDecided && (
            <p className="text-xs text-gray-500">
              {t('Lance os resultados dos jogos para a classificação começar a contar.')}
            </p>
          )}
          {separado && (
            <p className="text-xs leading-5 text-gray-500">
              {t('Hoje teve jogo simples e em duplas: cada tipo tem o seu ranking, e um não soma no outro. Na publicação, o simples vai para o rating de simples e as duplas para o de duplas.')}
            </p>
          )}
          {secoes.map((sec) => (
            <div key={sec.kind} className="space-y-1.5">
              {separado && (
                <h4 className="text-xs font-bold uppercase tracking-wide text-gray-500">
                  {sec.label}
                </h4>
              )}
              <LeaderboardTable rows={sec.rows} />
            </div>
          ))}
        </>
      )}
    </div>
  );
}

/** A tabela de UM ranking do dia (um tipo de jogo). */
function LeaderboardTable({ rows }) {
  // O saldo é em GAMES nos esportes de games e sets (docs/62 §5F).
  const emGames = useDayScoring().unit === SCORE_UNIT.GAMES;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[420px] border-collapse text-sm">
        <thead>
          <tr className="border-b border-gray-200 text-xs uppercase tracking-wide text-gray-500">
            <th className="w-8 py-2 pr-2 text-left font-semibold">#</th>
            <th className="py-2 pr-2 text-left font-semibold">{t('Atleta')}</th>
            <th className="py-2 px-2 text-center font-semibold" title={t('Jogos')}>J</th>
            <th className="py-2 px-2 text-center font-semibold" title={t('Vitórias')}>V</th>
            <th className="py-2 px-2 text-center font-semibold" title={t('Derrotas')}>D</th>
            <th className="py-2 px-2 text-center font-semibold" title={emGames ? t('Saldo de games') : t('Saldo de pontos')}>{t('Saldo')}</th>
            <th className="py-2 pl-2 text-center font-semibold" title={emGames ? t('Games sofridos') : t('Pontos sofridos')}>{t('Sofr.')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-b border-gray-100 last:border-0">
              <td className="py-2 pr-2 text-left">
                {/* `position` do domínio: empatados dividem; quem não jogou fica com "–". */}
                <span className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                  r.position === 1 ? 'bg-acid text-ink' : 'text-gray-500'
                }`}>
                  {r.position ?? '–'}
                </span>
              </td>
              <td className="py-2 pr-2">
                <div className="flex min-w-0 items-center gap-2">
                  <UserAvatar name={r.name} size="xs" />
                  <span className="truncate font-medium text-ink">{r.name}</span>
                </div>
              </td>
              <td className="py-2 px-2 text-center tabular-nums text-gray-600">{r.games}</td>
              <td className="py-2 px-2 text-center tabular-nums font-semibold text-green-700">{r.wins}</td>
              <td className="py-2 px-2 text-center tabular-nums text-gray-600">{r.losses}</td>
              <td className={`py-2 px-2 text-center tabular-nums font-medium ${
                r.diff > 0 ? 'text-green-700' : r.diff < 0 ? 'text-red-600' : 'text-gray-500'
              }`}>
                {r.diff > 0 ? `+${r.diff}` : r.diff}
              </td>
              <td className="py-2 pl-2 text-center tabular-nums text-gray-600">{r.pointsAgainst}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
