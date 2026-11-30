/**
 * GameDayInviteLinkCard — o LINK DE CONVITE do dia de jogo do atleta (flag
 * `event_invite_links`, docs/59 §4), montado no `GameDayModule` para quem
 * organiza o dia.
 *
 * Não aparece no dia de ARENA (vagas e inscrição pela página da arena) nem no
 * dia de um evento de CLUBE (o link é o do evento, na aba Participantes).
 * Nasce recolhido; recolhido, nada é consultado.
 */
import React, { Suspense, lazy } from 'react';
import { Link2 } from 'lucide-react';
import V2CollapsibleCard from '@/v2/ui/V2CollapsibleCard';
import { V2Skeleton } from '@/v2/ui/primitives';
import { GAME_DAY_SECTION } from '@/v2/components/games/gameDaySections';
import { useGameDayRoles } from '@/modules/games/hooks/useGameDayRoles';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { t } from '@/core/i18n';

const EventInviteLinkPanel = lazy(() => import('@/v2/components/events/EventInviteLinkPanel'));

const gameDayAcceptsInviteLink = (gd) => Boolean(gd?.id) && !gd.arena_id && !gd.open_slot_id && !gd.club_event_id && gd.archived !== true;

export default function GameDayInviteLinkCard({ gameDay }) {
  const ligada = useFeatureFlag(FEATURE_FLAG.EVENT_INVITE_LINKS);
  // Flag desligada ou dia sem link: nem os papéis são perguntados.
  if (!ligada || !gameDayAcceptsInviteLink(gameDay)) return null;
  return <CartaoDoOrganizador gameDay={gameDay} />;
}

function CartaoDoOrganizador({ gameDay }) {
  const { ehAdmin } = useGameDayRoles(gameDay);
  if (!ehAdmin) return null;
  return (
    <V2CollapsibleCard
      icon={Link2}
      title={t('Convite por link')}
      summary={t('Mande pelo WhatsApp: quem abrir entra no dia de jogo')}
      sectionId={GAME_DAY_SECTION.INVITE_LINK}
      defaultCollapsed
      dica="dia-de-jogo-convite-link"
    >
      <Suspense fallback={<V2Skeleton className="h-20 rounded-3xl" />}>
        <EventInviteLinkPanel alvo={{ kind: 'game_day', id: gameDay.id }} title={gameDay.title} />
      </Suspense>
    </V2CollapsibleCard>
  );
}
