/**
 * Os números de uma pessoa nos OUTROS esportes (docs/62 §5M): uma linha por
 * esporte em que ela jogou, lida do ranking daquele esporte
 * (`sport_rankings`, gravado pelo servidor). Os números de pickleball da tela
 * seguem como sempre, só de pickleball — os esportes nunca se misturam.
 *
 * Só consulta quando a plataforma tem outro esporte liberado ou a pessoa
 * marcou outro esporte no perfil: com as flags desligadas e a pessoa só no
 * pickleball, nada muda. Sem linha nenhuma, o bloco não aparece; consulta que
 * falhou é dita, nunca vira "não jogou".
 */
import React from 'react';
import { Link } from 'react-router-dom';
import { Medal } from 'lucide-react';
import { useSportRankingsOf } from '@/modules/rating/hooks/useRating';
import { DEFAULT_SPORT, sportLabel, normalizeSports } from '@/core/domain/sports';
import { sportLevelLabel } from '@/core/domain/sportLevels';
import { useSports } from '@/core/lib/useSports';
import { V2ErrorState, V2Surface } from '@/v2/ui/primitives';
import { t } from '@/core/i18n';

export default function SportStatsCard({ uid, sports, className = 'mt-8' }) {
  const { multi } = useSports();
  const outro = normalizeSports(sports).some((s) => s !== DEFAULT_SPORT);
  const { data: linhas = [], isError, refetch } = useSportRankingsOf(uid, { enabled: multi || outro });

  if (isError) {
    return (
      <V2ErrorState
        inline
        className={className}
        title={t('Os números dos outros esportes não carregaram')}
        onRetry={() => refetch()}
      />
    );
  }
  if (!linhas.length) return null;
  const ordenadas = [...linhas].sort((a, b) => sportLabel(a.sport).localeCompare(sportLabel(b.sport)));

  return (
    <V2Surface className={className}>
      <h2 className="mb-1 inline-flex items-center gap-2 font-display text-lg font-bold text-ink">
        <Medal className="h-5 w-5" aria-hidden="true" /> {t('Outros esportes')}
      </h2>
      <p className="mb-4 text-sm text-gray-500">
        {t('Cada esporte tem o próprio ranking, feito só com os jogos dele. Os números acima são os de pickleball.')}
      </p>
      <ul className="space-y-2">
        {ordenadas.map((l) => (
          <li key={l.sport} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gray-100 bg-paper p-4">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-ink">{sportLabel(l.sport)}</p>
              {l.sport_level && <p className="text-xs text-gray-500">{sportLevelLabel(l.sport, l.sport_level)}</p>}
            </div>
            <p className="text-xs text-gray-500 tabular-nums">
              {t('{p}º no ranking', { p: l.position })} · {t('Rating {n}', { n: l.rating })} · {t('{n} jogo(s) · {v}V – {d}D', { n: l.games || 0, v: l.wins || 0, d: l.losses || 0 })}
            </p>
          </li>
        ))}
      </ul>
      <Link to="/ranking" className="mt-3 inline-block text-sm font-semibold text-ink underline">{t('Ver os rankings')}</Link>
    </V2Surface>
  );
}
