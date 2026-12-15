import React, { useState } from 'react';
import { toast } from 'sonner';
import { CalendarClock, Repeat, CheckCircle2, XCircle, DollarSign, Handshake, Pencil } from 'lucide-react';
import {
  BOOKING_STATUS,
  BOOKING_STATUS_LABELS,
  BOOKING_KIND,
  PAYMENT_STATUS,
  PAYMENT_STATUS_LABELS,
  WEEKDAY_LABELS,
} from '@/modules/arenas/domain/constants';
import { bookingSlots } from '@/modules/arenas/domain/booking';
import { formatSlotLabel } from '@/modules/arenas/domain/calendar';
import { bookingPriceInfo } from '@/modules/arenas/domain/pricing';
import { bookingReferralLine } from '@/modules/arenas/domain/marketing';
import { brtDateTime } from '@/modules/tournament/domain/ics';
import AddToCalendarButton from '@/modules/tournament/components/AddToCalendarButton';
import {
  useUpdateBookingStatus,
  useProposeBookingPrice,
  useSetBookingPayment,
} from '@/modules/arenas/hooks/useBookings';
import { useArena } from '@/modules/arenas/hooks/useArenas';
import BookingEditDialog from '@/modules/arenas/components/BookingEditDialog';
import { V2Badge, V2Button, V2Surface } from '@/v2/ui/primitives';
import { t } from '@/core/i18n';
import { NumberInput } from '@/components/ui/input';
import { sportOf } from '@/core/domain/sports';
import { SportBadges } from '@/v2/components/sports/SportChips';

const STATUS_TONE = {
  [BOOKING_STATUS.REQUESTED]: 'amber',
  [BOOKING_STATUS.NEGOTIATING]: 'blue',
  [BOOKING_STATUS.CONFIRMED]: 'green',
  [BOOKING_STATUS.DECLINED]: 'red',
  [BOOKING_STATUS.CANCELLED]: 'neutral',
  [BOOKING_STATUS.COMPLETED]: 'neutral',
};

function SlotSummary({ booking }) {
  const slots = bookingSlots(booking);
  if (booking.kind === BOOKING_KIND.RECURRING && booking.recurrence) {
    return (
      <span className="inline-flex items-center gap-1">
        <Repeat className="h-3.5 w-3.5" />
        {t(WEEKDAY_LABELS[booking.recurrence.weekday])} {booking.recurrence.start}–{booking.recurrence.end} · {t('{n} semanas', { n: slots.length })}
      </span>
    );
  }
  const s = slots[0];
  return (
    <span className="inline-flex items-center gap-1">
      <CalendarClock className="h-3.5 w-3.5" />
      {s ? formatSlotLabel(s) : '—'}
    </span>
  );
}

/**
 * @param {object} [arena] quando a tela JÁ tem a arena em mãos, ela evita a
 *   consulta abaixo. O valor é sempre RECALCULADO pela tabela da arena — é o
 *   que corrige as reservas antigas, gravadas com o preço de UMA hora, e o que
 *   faz a mesma reserva mostrar o mesmo número na tela do atleta e na da
 *   arena. Sem arena nenhuma (nem prop nem consulta), mostra o gravado, com a
 *   duração ao lado para o número não ser lido como "por hora".
 */
export default function V2BookingRow({ booking, perspective, arena = null }) {
  const isArena = perspective === 'arena';
  const updateStatus = useUpdateBookingStatus();
  const proposePrice = useProposeBookingPrice();
  const setPayment = useSetBookingPayment();
  // A tela do atleta lista reservas de VÁRIAS arenas e não carrega nenhuma.
  // A consulta é por id, cacheada pelo React Query e compartilhada entre as
  // linhas da mesma arena — e só acontece quando a prop não veio.
  const { data: arenaBuscada } = useArena(arena ? null : booking.arena_id);
  const precoInfo = bookingPriceInfo(booking, { arena: arena || arenaBuscada || null });
  // `null` = o admin não mexeu no campo; aí vale o valor calculado (que pode
  // chegar depois, com a arena). Inicializar o estado com ele congelaria o
  // número da primeira renderização.
  const [precoDigitado, setPrecoDigitado] = useState(null);
  const price = precoDigitado ?? (precoInfo.value ?? '');
  const [editing, setEditing] = useState(false);
  const options = { byManager: isArena };
  // A indicação que veio com o pedido (Onda BY): pendente até a arena
  // confirmar; depois, aplicada (com o que deu) ou recusada (com o motivo).
  const linhaIndicacao = bookingReferralLine(booking.referral, { perspective: isArena ? 'arena' : 'athlete' });

  const firstSlot = bookingSlots(booking)[0];
  const calendarEvent = firstSlot && brtDateTime(firstSlot.date, firstSlot.start) ? {
    uid: `booking-${booking.id}@picklerush`,
    start: brtDateTime(firstSlot.date, firstSlot.start),
    end: brtDateTime(firstSlot.date, firstSlot.end),
    title: t('Reserva — {arena}', { arena: booking.arena_name || t('Arena') }),
    description: booking.notes || t('Reserva de quadra'),
    location: booking.arena_name || '',
  } : null;

  const active = [BOOKING_STATUS.REQUESTED, BOOKING_STATUS.NEGOTIATING].includes(booking.status);
  // Reserva avulsa e ainda alterável → pode editar quadra/horário.
  const editable = booking.kind !== BOOKING_KIND.RECURRING
    && [BOOKING_STATUS.REQUESTED, BOOKING_STATUS.NEGOTIATING, BOOKING_STATUS.CONFIRMED].includes(booking.status);

  async function act(fn, okMsg) {
    try {
      await fn();
      if (okMsg) toast.success(okMsg);
    } catch (err) {
      toast.error(err?.message || t('Não foi possível concluir a ação.'));
    }
  }

  const handlePropose = () => {
    act(() => proposePrice.mutateAsync({ booking, price, options }), t('Proposta enviada.'));
  };

  // O atleta confirma ACEITANDO a proposta da arena — pelo valor proposto,
  // não pelo que digitou (a regra confere). Pedido sem proposta da arena
  // espera a arena.
  const atletaPodeConfirmar = booking.status === BOOKING_STATUS.NEGOTIATING
    && (booking.proposed_by || 'arena') === 'arena';
  const handleConfirm = () => {
    const agreedPrice = isArena ? (price || precoInfo.value || booking.proposed_price) : booking.proposed_price;
    act(() => updateStatus.mutateAsync({ booking, status: BOOKING_STATUS.CONFIRMED, options: { ...options, agreedPrice } }), t('Reserva confirmada.'));
  };

  const handleDecline = () => {
    act(() => updateStatus.mutateAsync({ booking, status: isArena ? BOOKING_STATUS.DECLINED : BOOKING_STATUS.CANCELLED, options }), isArena ? t('Reserva recusada.') : t('Reserva cancelada.'));
  };

  const handlePayment = () => {
    const paymentStatus = booking.payment_status === PAYMENT_STATUS.PAID ? PAYMENT_STATUS.PENDING : PAYMENT_STATUS.PAID;
    act(() => setPayment.mutateAsync({ booking, paymentStatus }), t('Pagamento atualizado.'));
  };

  const handleComplete = () => {
    act(() => updateStatus.mutateAsync({ booking, status: BOOKING_STATUS.COMPLETED, options }), t('Reserva concluída.'));
  };

  const handleCancelConfirmed = () => {
    act(() => updateStatus.mutateAsync({ booking, status: BOOKING_STATUS.CANCELLED, options }), t('Reserva cancelada.'));
  };

  return (
    <V2Surface className="p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-display text-base font-bold text-ink">
            {isArena ? booking.athlete_name : booking.arena_name}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-500">
            <SlotSummary booking={booking} />
            <SportBadges sports={[sportOf(booking)]} />
          </div>
          {booking.notes && <div className="mt-1.5 text-sm text-gray-500">“{booking.notes}”</div>}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <V2Badge tone={STATUS_TONE[booking.status] || 'neutral'}>
            {t(BOOKING_STATUS_LABELS[booking.status])}
          </V2Badge>
          {booking.payment_status && booking.payment_status !== PAYMENT_STATUS.NONE && (
            <V2Badge tone="neutral" className="text-2xs">
              {t(PAYMENT_STATUS_LABELS[booking.payment_status])}
            </V2Badge>
          )}
        </div>
      </div>

      {linhaIndicacao && (
        <div className="mt-3">
          <V2Badge tone={linhaIndicacao.tone} className="max-w-full whitespace-normal text-left">
            <Handshake className="h-3.5 w-3.5 shrink-0" /> {t(linhaIndicacao.text)}
          </V2Badge>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-gray-600">
        {precoInfo.value != null && (
          precoInfo.agreed ? (
            <span className="text-green-700">{t('Acordado:')} <strong>{precoInfo.text}</strong></span>
          ) : (
            <span>{t('Valor estimado:')} <strong className="text-ink">{precoInfo.text}</strong></span>
          )
        )}
      </div>

      {active && (
        <div className="mt-4 flex flex-wrap items-end gap-2 border-t border-gray-100 pt-4">
          <div>
            <label className="mb-1 block text-2xs font-bold uppercase tracking-widest text-gray-500">{t('Valor (R$)')}</label>
            <NumberInput
              type="number"
              min="0"
              step="0.01"
              value={price}
              onChange={(e) => setPrecoDigitado(e.target.value)}
              className="h-10 w-28 rounded-2xl border border-gray-200 bg-paper px-3 text-sm text-ink outline-none placeholder:text-gray-400 focus-visible:ring-4 focus-visible:ring-acid/30"
            />
          </div>
          <V2Button size="sm" variant="ghost" onClick={handlePropose}>
            <DollarSign className="h-4 w-4" /> {t('Propor')}
          </V2Button>
          {(isArena || atletaPodeConfirmar) && (
            <V2Button size="sm" onClick={handleConfirm} data-dica="reserva-confirmar-pedido">
              <CheckCircle2 className="h-4 w-4" /> {isArena ? t('Confirmar') : t('Aceitar proposta')}
            </V2Button>
          )}
          {editable && (
            <V2Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
              <Pencil className="h-4 w-4" /> {t('Alterar')}
            </V2Button>
          )}
          <V2Button size="sm" variant="ghost" className="text-red-500 hover:bg-red-50 hover:text-red-600" onClick={handleDecline}>
            <XCircle className="h-4 w-4" /> {isArena ? t('Recusar') : t('Cancelar')}
          </V2Button>
        </div>
      )}

      {booking.status === BOOKING_STATUS.CONFIRMED && (
        <div className="mt-4 flex flex-wrap gap-2 border-t border-gray-100 pt-4">
          {isArena && (
            <>
              <V2Button size="sm" variant="ghost" onClick={handlePayment}>
                {booking.payment_status === PAYMENT_STATUS.PAID ? t('Marcar pendente') : t('Marcar pago')}
              </V2Button>
              <V2Button size="sm" variant="ghost" onClick={handleComplete}>
                {t('Concluir')}
              </V2Button>
            </>
          )}
          {editable && (
            <V2Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
              <Pencil className="h-4 w-4" /> {t('Alterar')}
            </V2Button>
          )}
          {calendarEvent && (
            <AddToCalendarButton event={calendarEvent} variant="ghost" />
          )}
          <V2Button size="sm" variant="ghost" className="text-red-500 hover:bg-red-50 hover:text-red-600" onClick={handleCancelConfirmed}>
            {t('Cancelar')}
          </V2Button>
        </div>
      )}

      {editing && (
        <BookingEditDialog booking={booking} open={editing} onOpenChange={setEditing} byManager={isArena} />
      )}
    </V2Surface>
  );
}
