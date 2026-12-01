/**
 * GameDayWallCard — o MURAL do dia de jogo (flag `event_wall`, docs/59 §3),
 * montado no `GameDayModule`: vale igual no dia do atleta e no da arena.
 *
 * O dia de jogo de CLUBE (com `club_event_id`) não mostra o cartão: o mural
 * dele é o do evento, na aba Mural da página do evento.
 *
 * Nasce recolhido; recolhido, o corpo é desmontado e nada é consultado.
 */
import React, { Suspense, lazy } from 'react';
import { Images } from 'lucide-react';
import V2CollapsibleCard from '@/v2/ui/V2CollapsibleCard';
import { V2Skeleton } from '@/v2/ui/primitives';
import { GAME_DAY_SECTION } from '@/v2/components/games/gameDaySections';
import { useGameDayRoles } from '@/modules/games/hooks/useGameDayRoles';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { t } from '@/core/i18n';

const EventWall = lazy(() => import('@/v2/components/events/EventWall'));

export default function GameDayWallCard({ gameDay }) {
  const ligada = useFeatureFlag(FEATURE_FLAG.EVENT_WALL);
  // Flag desligada ou dia de clube: nem os papéis são perguntados.
  if (!ligada || !gameDay?.id || gameDay.club_event_id) return null;
  return <Cartao gameDay={gameDay} />;
}

// O mural é escolha de quem organiza o dia: quem participa só o vê depois que
// ele é ligado (`wall_on`, gravado pelo servidor); quem organiza vê para ligar.
function Cartao({ gameDay }) {
  const { ehAdmin } = useGameDayRoles(gameDay);
  if (!gameDay.wall_on && !ehAdmin) return null;
  return (
    <V2CollapsibleCard
      icon={Images}
      title={t('Mural')}
      summary={gameDay.wall_on ? t('Fotos, recados e comentários de quem joga') : t('Desligado: ligue se quiser fotos e recados de quem joga')}
      sectionId={GAME_DAY_SECTION.WALL}
      defaultCollapsed
      dica="dia-de-jogo-mural"
    >
      <Suspense fallback={<V2Skeleton className="h-32 rounded-4xl" />}>
        <EventWall alvo={{ kind: 'game_day', id: gameDay.id }} />
      </Suspense>
    </V2CollapsibleCard>
  );
}
