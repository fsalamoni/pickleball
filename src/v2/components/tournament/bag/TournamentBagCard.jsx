/**
 * A SACOLA do atleta na página do torneio (docs/63): as inscrições dele com o
 * valor de cada uma, o total, o que falta e como pagar (Pix ou link). Aparece
 * só com a flag `tournament_bag` e a sacola ligada no torneio (`tournament.bag`,
 * espelho que o servidor grava). `?sacola=1` rola até ela (avisos e o botão
 * "Ver sacola" das modalidades levam para cá).
 */
import React, { Suspense, lazy, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ShoppingBag } from 'lucide-react';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { bagOf, tiersText, PRICING_MODE_LABELS } from '@/modules/tournament/domain/bag';
import { formatBrlCents } from '@/modules/tournament/domain/payment.js';
import { V2Skeleton } from '@/v2/ui/primitives';
import { rolarAte } from '@/v2/ui/rolarAte';
import { t } from '@/core/i18n';

// O financeiro inteiro (caixa, contas) só baixa quando a sacola está ligada.
const EventFinancePanel = lazy(() => import('@/v2/components/events/finance/EventFinancePanel'));

export default function TournamentBagCard({ tournament }) {
  const on = useFeatureFlag(FEATURE_FLAG.TOURNAMENT_BAG);
  const { user } = useAuth();
  const [params] = useSearchParams();
  const ref = useRef(null);
  const regra = on ? bagOf(tournament) : null;
  const pedir = params.get('sacola') === '1';
  useEffect(() => {
    if (!pedir || !regra || !ref.current) return undefined;
    // Um quadro depois: o layout volta o conteúdo ao topo antes (docs: rolarAte).
    const id = requestAnimationFrame(() => rolarAte(ref.current));
    return () => cancelAnimationFrame(id);
  }, [pedir, regra]);
  if (!regra || !user) return null;
  return (
    <section ref={ref} id="torneio-sacola" data-dica="torneio-sacola" className="mb-6 scroll-mt-4 space-y-3" aria-labelledby="torneio-sacola-titulo">
      <div className="flex flex-wrap items-center gap-2">
        <ShoppingBag className="h-5 w-5 text-ink" aria-hidden="true" />
        <h2 id="torneio-sacola-titulo" className="font-display text-lg font-bold text-ink">{t('Sacola de inscrições')}</h2>
        <span className="text-sm text-gray-500">
          {t(PRICING_MODE_LABELS[regra.mode])}{regra.mode === 'count' && regra.tiers.length ? ` · ${tiersText(regra.tiers, formatBrlCents)}` : ''}
        </span>
      </div>
      <Suspense fallback={<V2Skeleton className="h-40 w-full rounded-3xl" />}>
          <EventFinancePanel alvo={{ kind: 'tournament', id: tournament.id }} title={tournament.name} view="participant" />
      </Suspense>
    </section>
  );
}
