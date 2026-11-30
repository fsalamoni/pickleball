/**
 * GameDayFinanceCard — o FINANCEIRO do dia de jogo do atleta (flag
 * `event_finance`, docs/59 §6), montado no `GameDayModule`. O mesmo painel do
 * evento de clube.
 *
 * Não aparece no dia de ARENA nem no de jogo aberto (a arena cobra pela
 * reserva) nem no dia de um evento de CLUBE (o financeiro é o do evento, na
 * aba Financeiro). Quem participa só o vê depois que a organização o liga
 * (`finance_on`, gravado pelo servidor). Nasce recolhido; recolhido, nada é
 * consultado.
 */
import React, { Suspense, lazy } from 'react';
import { Wallet } from 'lucide-react';
import V2CollapsibleCard from '@/v2/ui/V2CollapsibleCard';
import { V2Skeleton } from '@/v2/ui/primitives';
import { GAME_DAY_SECTION } from '@/v2/components/games/gameDaySections';
import { useGameDayRoles } from '@/modules/games/hooks/useGameDayRoles';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { t } from '@/core/i18n';

const EventFinancePanel = lazy(() => import('@/v2/components/events/finance/EventFinancePanel'));

const gameDayAcceptsFinance = (gd) => Boolean(gd?.id) && !gd.arena_id && !gd.open_slot_id && !gd.club_event_id && !gd.club_id;

export default function GameDayFinanceCard({ gameDay }) {
  const ligada = useFeatureFlag(FEATURE_FLAG.EVENT_FINANCE);
  // Flag desligada ou dia sem financeiro próprio: nem os papéis são perguntados.
  if (!ligada || !gameDayAcceptsFinance(gameDay)) return null;
  return <Cartao gameDay={gameDay} />;
}

function Cartao({ gameDay }) {
  const { ehAdmin } = useGameDayRoles(gameDay);
  if (!gameDay.finance_on && !ehAdmin) return null;
  return (
    <V2CollapsibleCard
      icon={Wallet}
      title={t('Financeiro')}
      summary={ehAdmin ? t('Valores por categoria, Pix e quem já pagou') : t('Quanto é, o Pix e o seu pagamento')}
      sectionId={GAME_DAY_SECTION.FINANCE}
      defaultCollapsed
      dica="dia-de-jogo-financeiro"
    >
      <Suspense fallback={<V2Skeleton className="h-20 rounded-3xl" />}>
        <EventFinancePanel alvo={{ kind: 'game_day', id: gameDay.id }} title={gameDay.title} />
      </Suspense>
    </V2CollapsibleCard>
  );
}
