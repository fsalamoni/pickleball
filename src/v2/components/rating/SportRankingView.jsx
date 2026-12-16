import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, TrendingUp } from 'lucide-react';
import { useSportRanking } from '@/modules/rating/hooks/useRating';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { sportLabel } from '@/core/domain/sports';
import { sportLevelLabel, sportLevelTerm } from '@/core/domain/sportLevels';
import {
  V2Avatar, V2EmptyState, V2ErrorState, V2PageIntro, V2SearchInput, V2Skeleton, V2Surface,
} from '@/v2/ui/primitives';
import { cn } from '@/core/lib/utils';
import { t } from '@/core/i18n';

const saldo = (n) => {
  if (n == null || Number.isNaN(Number(n))) return '—';
  return Number(n) > 0 ? `+${Number(n)}` : String(Number(n));
};

function Stat({ label, value }) {
  return (
    <div className="text-right">
      <p className="text-2xs uppercase tracking-wide text-gray-500">{label}</p>
      <p className="font-semibold text-ink tabular-nums">{value}</p>
    </div>
  );
}

/**
 * Ranking de UM esporte que não é pickleball (docs/62 §5M): o servidor calcula
 * com os jogos daquele esporte (torneio, dia de jogo publicado e liga) e esta
 * tela só lê. Os esportes nunca se misturam, e o nível mostrado é o declarado
 * NESTE esporte.
 */
export default function SportRankingView({ sport }) {
  const { data: players = [], isLoading, isError, refetch } = useSportRanking(sport);
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const nome = sportLabel(sport);

  const filtered = useMemo(() => {
    const termo = search.trim().toLowerCase();
    if (!termo) return players;
    return players.filter((p) => [p.platform_name, p.city, p.state].filter(Boolean).join(' ').toLowerCase().includes(termo));
  }, [players, search]);

  return (
    <>
      <V2PageIntro
        title={t('Ranking de {esporte}', { esporte: nome })}
        subtitle={t('Rating calculado só com os jogos de {esporte}: torneios, ligas e dias de jogo publicados.', { esporte: nome })}
      />

      <V2Surface className="mb-8">
        <details className="group">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2">
            <span className="font-semibold text-ink">{t('Como funciona este ranking?')}</span>
            <span className="text-xs text-gray-500 group-open:hidden">{t('ver explicação')}</span>
            <span className="hidden text-xs text-gray-500 group-open:inline">{t('ocultar')}</span>
          </summary>
          <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm leading-6 text-gray-600">
            <li>{t('É a mesma conta do ranking nacional (estilo Elo), feita só com os jogos deste esporte: nada do pickleball nem de outro esporte entra aqui.')}</li>
            <li>{t('Todo mundo começa com a mesma pontuação; a cada jogo, quem vence ganha pontos e quem perde cede, conforme a força do adversário.')}</li>
            <li>{t('Entram os jogos com placar de torneios públicos, de ligas e de dias de jogo publicados, em que todos os atletas têm conta.')}</li>
            <li>{t('O saldo conta games nos esportes de games e sets, e pontos nos outros.')}</li>
            <li>{t('É um rating próprio da plataforma, não um ranking oficial de federação.')}</li>
          </ul>
        </details>
      </V2Surface>

      <V2Surface className="mb-8">
        <V2SearchInput icon={Search} value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('Buscar por nome, cidade ou estado')} />
      </V2Surface>

      {isLoading ? (
        <V2Skeleton className="h-96 rounded-4xl" />
      ) : isError ? (
        <V2Surface>
          <V2ErrorState
            title={t('Não foi possível carregar o ranking')}
            description={t('O ranking continua calculado — só não conseguimos buscá-lo agora.')}
            onRetry={() => refetch()}
          />
        </V2Surface>
      ) : filtered.length === 0 ? (
        <V2Surface>
          <V2EmptyState
            icon={TrendingUp}
            title={players.length === 0 ? t('Ainda não há jogos de {esporte} no ranking', { esporte: nome }) : t('Nenhum atleta para a busca')}
            description={players.length === 0
              ? t('Assim que houver jogos com placar deste esporte, os atletas aparecem aqui.')
              : t('Ajuste a busca para ampliar a leitura do ranking.')}
          />
        </V2Surface>
      ) : (
        <div className="space-y-3">
          {filtered.map((p) => {
            const eu = p.uid === user?.uid;
            const nivel = p.sport_level ? sportLevelLabel(sport, p.sport_level) : '';
            return (
              <Link key={p.id} to={`/atleta/${p.uid}`} className="block">
                <div className={cn(
                  'flex items-center gap-4 rounded-3xl border p-4 shadow-organic-sm transition-all',
                  eu ? 'border-acid/40 bg-acid/10' : 'border-gray-100 bg-paper-pure hover:shadow-organic',
                )}
                >
                  <div className={cn('w-8 text-center font-display text-xl font-black', p.position <= 3 ? 'text-ink' : 'text-gray-500')}>
                    {p.position}
                  </div>
                  <V2Avatar name={p.platform_name} photoUrl={p.photo_url} size="md" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold text-ink">{p.platform_name}{eu && <span className="ml-2 text-xs font-bold text-ink-lighter">{t('(você)')}</span>}</p>
                    <p className="text-xs text-gray-500">
                      {[[p.city, p.state].filter(Boolean).join(' / '), nivel && `${sportLevelTerm(sport)}: ${nivel}`].filter(Boolean).join(' · ') || t('Local não informado')}
                    </p>
                  </div>
                  <div className="hidden items-center gap-4 sm:flex">
                    <Stat label={t('Jogos')} value={p.games ?? '—'} />
                    <Stat label={t('V–D')} value={`${p.wins ?? 0}–${p.losses ?? 0}`} />
                    <Stat label={t('Saldo')} value={saldo(p.points_balance)} />
                  </div>
                  <div className="text-right">
                    <p className="text-xs uppercase tracking-wide text-gray-500">{t('Rating')}</p>
                    <p className="font-display text-xl font-bold text-ink tabular-nums">{p.rating}</p>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
