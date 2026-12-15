/**
 * O JOGO ABERTO dentro da página do dia de jogo (Onda CA).
 *
 * *"Os usuários, dentro da página da arena, podem dizer que vão no jogo aberto
 * (dia de jogo) e devem poder visualizar as configurações do dia de jogo, os
 * participantes inscritos e tudo mais."* A página do dia de jogo já mostra o
 * formato, as regras, as quadras e quem vai — faltava, aqui, o que é do jogo
 * aberto: faixa de nível, valor, vagas e o botão de entrar (ou a fila).
 *
 * O botão é o MESMO da página da arena (`SlotAction` + `slotActionState` +
 * `useOpenSlotActions`): mensagem que diverge entre telas ensina a desconfiar
 * das duas. E entrar aqui é entrar no jogo aberto — as duas listas são
 * gravadas juntas pelo serviço.
 *
 * As vagas contam também os convidados que a arena inseriu no dia de jogo
 * (`linkedOccupancy`): eles ocupam lugar na quadra.
 */

import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Info, Trophy, Users } from 'lucide-react';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { useOpenSlot, useUserWaitlist } from '@/modules/arenas/hooks/useArenaV3';
import { useGameDayParticipants } from '@/modules/games/hooks/useGameDays';
import { useMyLevelFor } from '@/modules/rating/hooks/useMyLevelFor';
import { useArenaModules } from '@/modules/arenas/hooks/useArenaModules';
import { ARENA_MODULE_ID } from '@/modules/arenas/domain/modules';
import { formatHasScores } from '@/modules/clubs/domain/gameDayFormats';
import { slotLevelRangeLabel, slotLevelFit } from '@/modules/arenas/domain/openMatch';
import { dayLevelScale } from '@/modules/games/domain/dayLevels';
import { OPEN_SLOT_FORMAT_LABEL, slotActionState } from '@/modules/arenas/domain/openMatchView';
import { linkedOccupancy } from '@/modules/arenas/domain/openMatchGameDay';
import { formatPrice } from '@/modules/arenas/domain/pricing';
import { V2Badge, V2ErrorState, V2Skeleton, V2Surface } from '@/v2/ui/primitives';
import { SlotAction, WaitlistCallCard } from './OpenSlotCard';
import { useOpenSlotActions } from './useOpenSlotActions';
import { t, tn } from '@/core/i18n';

export default function OpenMatchGameDayPanel({ gameDay, className = '' }) {
  const slotId = gameDay?.open_slot_id || null;
  const { user, isAuthenticated } = useAuth();
  const slotQ = useOpenSlot(slotId);
  const { data: participants } = useGameDayParticipants(slotId ? gameDay.id : null);
  const { data: minhaFila = [] } = useUserWaitlist();
  const { levelFor } = useMyLevelFor();
  const acoes = useOpenSlotActions();
  // O ranking da casa (Onda CB): o jogo aberto com placar soma pontos nele.
  const { isOn: moduloLigado } = useArenaModules(slotId ? gameDay.arena_id : null);
  const comRanking = moduloLigado(ARENA_MODULE_ID.LEAGUES);

  const slot = slotQ.data || null;
  const occ = useMemo(() => linkedOccupancy(slot, participants), [slot, participants]);

  if (!slotId) return null;
  if (slotQ.isLoading) return <V2Skeleton className={`h-28 rounded-4xl ${className}`} />;
  if (slotQ.isError) {
    return (
      <V2Surface className={className}>
        <V2ErrorState inline title={t('Não foi possível carregar o jogo aberto')}
          description={t('As vagas continuam lá — tente de novo.')} onRetry={() => slotQ.refetch()} />
      </V2Surface>
    );
  }
  if (!slot) return null;

  const uid = user?.uid || null;
  const jaEstou = Boolean(uid) && (
    (slot.participants || []).includes(uid)
    || (participants || []).some((p) => p.user_id === uid)
  );
  const naFila = minhaFila.some((f) => f.slot_id === slotId && f.status === 'waiting');
  const chamada = minhaFila.find((f) => f.slot_id === slotId && f.status === 'notified') || null;
  const cancelado = slot.status === 'cancelled';
  // Os convidados da arena ocupam lugar: a conta do botão usa a ocupação real.
  const slotEfetivo = { ...slot, participants: undefined, filled_spots: occ.usados };
  // O nível é o do ESPORTE da vaga, dito com os nomes dele (docs/62 §5E).
  const fmt = dayLevelScale(slot).label;
  const level = levelFor(slot);
  const { estado, motivo } = slotActionState(slotEfetivo, { jaEstou, naFila, level, fmt });
  const faixa = slotLevelRangeLabel(slot, fmt);
  const encaixe = slotLevelFit(slot, level, fmt);

  return (
    <V2Surface className={className}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="flex items-center gap-1.5 font-display text-base font-bold text-ink">
            <Users className="h-4 w-4" aria-hidden="true" /> {t('Jogo aberto')}
          </h2>
          <p className="mt-0.5 text-xs text-gray-500">
            {[
              slot.format ? t(OPEN_SLOT_FORMAT_LABEL[slot.format] || slot.format) : null,
              Number(slot.price) > 0 ? t('{valor} por atleta', { valor: formatPrice(Number(slot.price)) }) : t('valor a combinar na arena'),
            ].filter(Boolean).join(' · ')}
          </p>
        </div>
        {!cancelado && (
          <V2Badge tone={occ.cheio ? 'amber' : 'green'}>
            {occ.cheio ? t('Lotado') : tn(occ.livres, '{n} vaga de {total}', '{n} vagas de {total}', { total: occ.total })}
          </V2Badge>
        )}
      </div>

      {cancelado ? (
        <p className="mt-3 text-sm text-gray-600">
          {t('Este jogo aberto foi cancelado pela arena.')}
          {gameDay.arena_id && (
            <> {t('Veja outros jogos na')} <Link to={`/arenas/${gameDay.arena_id}#arena-jogos-abertos`} className="font-bold text-ink underline">{t('página da arena')}</Link>.</>
          )}
        </p>
      ) : (
        <>
          {faixa && (
            <p className={`mt-3 flex gap-1.5 rounded-2xl p-2.5 text-xs leading-5 ${
              encaixe.ok ? 'bg-paper text-gray-600' : 'bg-amber-50 text-amber-800'
            }`}
            >
              <Info className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                {t('Nível')} <strong>{faixa}</strong>
                {Number.isFinite(level)
                  ? ` · ${t('o seu é {nivel}', { nivel: fmt(level) })}`
                  : ` · ${t('ainda não temos o seu nível, então você pode entrar')}`}
                {!encaixe.ok && ` — ${t('fora da faixa deste jogo.')}`}
              </span>
            </p>
          )}

          {chamada && (
            <div className="mt-3">
              <WaitlistCallCard entrada={chamada} slot={slot} ocupado={acoes.ocupado}
                onAceitar={acoes.onAceitar} onRecusar={acoes.onRecusar} />
            </div>
          )}

          {!chamada && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <SlotAction estado={estado} semConta={!isAuthenticated} ocupado={acoes.ocupado}
                onEntrar={() => acoes.onEntrar(slot)} onSair={() => acoes.onSair(slot)}
                onFila={() => acoes.onFila(slot)} />
              {motivo && <span className="text-xs text-amber-700">{t(motivo)}</span>}
              {jaEstou && <span className="text-xs text-gray-500">{t('Você está na lista abaixo.')}</span>}
            </div>
          )}

          {comRanking && gameDay.arena_id && (
            <p className="mt-3 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-gray-500">
              <Trophy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {formatHasScores(gameDay.format) ? (
                <>
                  <span>{t('Este jogo conta no ranking da casa: cada colocação vale pontos.')}</span>
                  <Link to={`/arenas/${gameDay.arena_id}/torneios`} className="inline-flex items-center gap-0.5 font-bold text-ink hover:underline">
                    {t('Ver o ranking')} <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </Link>
                </>
              ) : (
                <span>{t('Play não tem placar, então este jogo não pontua no ranking da casa.')}</span>
              )}
            </p>
          )}
        </>
      )}
    </V2Surface>
  );
}
