/**
 * Painel admin → Visão geral → "Por esporte" (docs/62 §5O): quantas pessoas,
 * arenas, clubes, professores, modalidades, dias de jogo, ligas e anúncios
 * cada OUTRO esporte já tem. Só aparece com algum esporte liberado (flags
 * `sport_*`); contagem que falhou é "—", nunca zero.
 */
import React from 'react';
import { useQueries } from '@tanstack/react-query';
import { DEFAULT_SPORT, sportLabel } from '@/core/domain/sports';
import { useSports } from '@/core/lib/useSports';
import { SPORT_METRICS, countSportMetrics } from '@/modules/admin/services/sportMetricsService';
import { V2Surface, V2Skeleton } from '@/v2/ui/primitives';
import { t, tk, fmtNumero } from '@/core/i18n';

const ROTULOS = {
  users: tk('Pessoas'),
  arenas: tk('Arenas'),
  clubs: tk('Clubes'),
  coaches: tk('Professores'),
  modalities: tk('Modalidades de torneio'),
  game_days: tk('Dias de jogo'),
  leagues: tk('Ligas'),
  listings: tk('Anúncios no Mercado'),
};

export default function AdminSportMetrics() {
  const { enabled } = useSports();
  const outros = enabled.filter((s) => s !== DEFAULT_SPORT);
  const consultas = useQueries({
    queries: outros.map((sport) => ({
      queryKey: ['admin', 'sport-metrics', sport],
      queryFn: () => countSportMetrics(sport),
      staleTime: 5 * 60 * 1000,
    })),
  });
  if (outros.length === 0) return null;

  return (
    <V2Surface className="space-y-3">
      <div>
        <h2 className="font-display text-lg font-bold text-ink">{t('Por esporte')}</h2>
        <p className="text-xs text-gray-500">
          {t('Só os esportes liberados além do pickleball. O pickleball é o padrão: quem não escolheu esporte conta como pickleball, e por isso ele não se conta aqui.')}
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[36rem] text-sm">
          <thead>
            <tr className="text-left text-xs text-gray-500">
              <th scope="col" className="py-2 pr-3 font-semibold">{t('Esporte')}</th>
              {SPORT_METRICS.map((m) => <th key={m.id} scope="col" className="py-2 pr-3 font-semibold">{t(ROTULOS[m.id])}</th>)}
            </tr>
          </thead>
          <tbody>
            {outros.map((sport, i) => {
              const q = consultas[i];
              return (
                <tr key={sport} className="border-t border-gray-100">
                  <th scope="row" className="py-2 pr-3 text-left font-bold text-ink">{sportLabel(sport)}</th>
                  {SPORT_METRICS.map((m) => (
                    <td key={m.id} className="py-2 pr-3 tabular-nums text-ink">
                      {q?.isLoading ? <V2Skeleton className="h-4 w-8" />
                        : q?.data?.[m.id] == null ? <span title={t('Não deu para contar')}>—</span>
                          : fmtNumero(q.data[m.id])}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-gray-500">{t('“—” = não deu para contar agora (não é zero).')}</p>
    </V2Surface>
  );
}
