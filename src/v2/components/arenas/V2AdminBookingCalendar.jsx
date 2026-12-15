/**
 * V2AdminBookingCalendar — Calendário ADMIN (Sprint 5).
 *
 * Funcionalidades:
 *  - Mostra slots de 1 dia com status (igual público)
 *  - Clique em slot com reserva: abre painel de ações:
 *    - Ver dados do responsável (nome, telefone)
 *    - Iniciar chat com o responsável
 *    - Alterar responsável (transferir reserva)
 *    - Alterar data/horário
 *    - Cancelar reserva
 *  - Clique em slot vazio: admin pode:
 *    - Marcar indisponibilidade (com ou sem observação)
 *    - Criar reserva manualmente em nome de alguém
 *  - Mesma navegação ←/→ e filtro por quadra
 */

import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import {
  ChevronLeft, ChevronRight, Calendar, MessageCircle, UserCog, X, Edit3, Ban, Plus, Trash2, CheckCircle,
  LayoutGrid, List, UserX,
} from 'lucide-react';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { cn } from '@/core/lib/utils';
import { useArena, useArenaCourts, useArenaCourtSchedules,  useArenaUnavailabilities, useAddArenaUnavailability, useDeleteArenaUnavailability } from '@/modules/arenas/hooks/useArenas';
import { useUpdateBookingStatus, useArenaBookings, useCreateManualBooking, useTransferBooking, useSetBookingNoShow } from '@/modules/arenas/hooks/useBookings';
import { evaluateCancellation, lateCancellationMessage, normalizeCancellationPolicy } from '@/modules/arenas/domain/cancellation_policy';
import { useArenaWaitlist, useLeaveWaitlist } from '@/modules/arenas/hooks/useBookingWaitlist';
import { groupWaitlistBySlot } from '@/modules/arenas/domain/booking_waitlist';
import { useAddBookingResponsibles, useRemoveBookingResponsible } from '@/modules/arenas/hooks/useSharedBookings';
import { participantStatusLabel } from '@/modules/arenas/domain/shared_booking';
import AthleteMultiPicker from '@/modules/athletes/components/AthleteMultiPicker';
import { getSlotStatus, generateTimeSlots, isSlotClickable, slotEndTime, SLOT_STATUS_COLORS, SLOT_STATUS_LABELS, SLOT_STATUS } from '@/modules/arenas/domain/slot_status';
import { weekdayOf } from '@/modules/arenas/domain/booking';
import { useArenaGameDays } from '@/modules/games/hooks/useArenaGameDays';
import { mergeArenaBlocks } from '@/modules/arenas/domain/arenaBlocks';
import { useArenaOpenSlots, useArenaClasses, useArenaInternalTournaments } from '@/modules/arenas/hooks/useArenaV3';
import { formatDateISO, formatDateShortBR, todayISO } from '@/modules/arenas/domain/calendar';
import { BOOKING_STATUS, BOOKING_STATUS_LABELS } from '@/modules/arenas/domain/constants';
import { bookingPriceInfo } from '@/modules/arenas/domain/pricing';
import {
  V2Badge, V2Button, V2EmptyState, V2Field, V2Input, V2Surface, V2Skeleton, V2Textarea,
} from '@/v2/ui/primitives';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import BookingEditDialog from '@/modules/arenas/components/BookingEditDialog';
import CourtDayGrid from '@/v2/components/arenas/CourtDayGrid';
import { arenaSportsFromCourts } from '@/modules/arenas/domain/court';
import { courtsForSport } from '@/modules/arenas/domain/bookingSport';
import { sportOf, sportsOf } from '@/core/domain/sports';
import { useSportChoice } from '@/core/lib/useSports';
import { SportPicker, SportBadges } from '@/v2/components/sports/SportChips';
import { t, fmtData } from '@/core/i18n';

function addDays(dateStr, days) {
  const d = new Date(dateStr + 'T12:00:00');
  d.setDate(d.getDate() + days);
  return formatDateISO(d);
}

function formatDateBR(dateStr) {
  const d = new Date(dateStr + 'T12:00:00');
  return fmtData(d, { weekday: 'long', day: '2-digit', month: 'short' });
}

const STEP = 60;

export default function V2AdminBookingCalendar({ arenaId, embedded = false }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { data: arena } = useArena(arenaId);
  const { data: courts = [] } = useArenaCourts(arenaId);
  const { data: schedules = [] } = useArenaCourtSchedules(arenaId);
  const { data: bookings = [] } = useArenaBookings(arenaId);
  const { data: unavailabilitiesRaw = [] } = useArenaUnavailabilities(arenaId);
  // Os dias de jogo da própria arena ocupam quadra. A cópia deles em
  // `arena_unavailabilities` é conveniência — a FONTE é o dia de jogo, e é por
  // ela que a arena enxerga o próprio calendário, mesmo que a cópia falte.
  // (Só para calcular STATUS: a lista de bloqueios que a arena GERENCIA, mais
  // abaixo, segue mostrando apenas documentos reais, com botão de apagar que
  // aponta para algo que existe.)
  const { data: diasDeJogoDaArena = [] } = useArenaGameDays(arenaId);
  // E as vagas abertas (open match), pelo mesmo motivo: a vaga publicada
  // OCUPA a quadra. Aqui nem cópia existe — o bloqueio é sempre derivado.
  const { data: vagasAbertas = [] } = useArenaOpenSlots(arenaId);
  // E as AULAS: uma aula marcada às 19h na Quadra 1 é a Quadra 1 comprometida
  // às 19h. `mergeArenaBlocks` compõe as quatro fontes num lugar só — fonte
  // nova entra lá e chega a todos os calendários de uma vez.
  const { data: aulas = [] } = useArenaClasses(arenaId);
  const { data: torneios = [] } = useArenaInternalTournaments(arenaId);
  const unavailabilities = useMemo(
    () => mergeArenaBlocks({
      gravados: unavailabilitiesRaw,
      diasDeJogo: diasDeJogoDaArena,
      vagasAbertas,
      aulas,
      torneios,
    }),
    [unavailabilitiesRaw, diasDeJogoDaArena, vagasAbertas, aulas, torneios],
  );
  const addUnav = useAddArenaUnavailability(arenaId);
  const removeUnav = useDeleteArenaUnavailability(arenaId);
  const updateStatus = useUpdateBookingStatus();
  const createManual = useCreateManualBooking();
  const setNoShow = useSetBookingNoShow();
  const noShowOn = true;
  const cancellationPolicyOn = true;

  const [date, setDate] = useState(() => todayISO());
  const [courtId, setCourtId] = useState('all');
  const [viewMode, setViewMode] = useState('grid'); // 'grid' = grade por quadra, 'list' = lista de horários
  const [selectedSlot, setSelectedSlot] = useState(null); // { time, status, booking, unavailability }
  const [unavForm, setUnavForm] = useState({ notes: '' });
  // Formulário de reserva manual (admin cria em nome de um cliente).
  const [manualOpen, setManualOpen] = useState(false);
  const [manualForm, setManualForm] = useState({ client_name: '', price: '', paid: false });
  const [transferOpen, setTransferOpen] = useState(false);
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [cancelConfirm, setCancelConfirm] = useState(false);

  // Filtro por esporte (docs/62): só aparece na arena de vários esportes, e
  // vazio quer dizer todos. A reserva manual numa quadra de vários esportes
  // diz em qual deles é.
  const esportesDaArena = useMemo(() => arenaSportsFromCourts(courts), [courts]);
  const [esporteFiltro, setEsporteFiltro] = useState('');
  const quadrasDoFiltro = useMemo(() => courtsForSport(courts, esporteFiltro), [courts, esporteFiltro]);
  const esportesDaQuadra = sportsOf(courts.find((c) => c.id === courtId));
  const [esporteManual, setEsporteManual] = useSportChoice(esportesDaQuadra);

  const filtered = useMemo(() => {
    const idsDoFiltro = new Set(quadrasDoFiltro.map((c) => c.id));
    const filterByCourt = (list) => list.filter((it) => {
      if (!it.court_id) return true;
      if (courtId === 'all') return idsDoFiltro.has(it.court_id);
      return it.court_id === courtId;
    });
    return {
      schedules: filterByCourt(schedules),
      bookings: filterByCourt(bookings.filter((b) =>
        b.status === BOOKING_STATUS.REQUESTED ||
        b.status === BOOKING_STATUS.NEGOTIATING ||
        b.status === BOOKING_STATUS.CONFIRMED
      )),
      completed: filterByCourt(bookings.filter((b) => b.status === BOOKING_STATUS.COMPLETED)),
      unavailabilities: filterByCourt(unavailabilities.filter((u) => u.date === date)),
    };
  }, [courtId, quadrasDoFiltro, schedules, bookings, unavailabilities, date]);

  const daySlots = useMemo(() => {
    if (!date) return [];
    const weekday = weekdayOf(date);
    const ranges = filtered.schedules.filter((s) => Array.isArray(s.weekdays) && s.weekdays.includes(weekday))
      .map((s) => ({ start: s.start_time, end: s.end_time }));
    const minStart = ranges.length > 0 ? Math.min(...ranges.map((r) => parseInt(r.start.split(':')[0]))) : 6;
    const maxEnd = ranges.length > 0 ? Math.max(...ranges.map((r) => parseInt(r.end.split(':')[0]))) : 23;
    const extended = [];
    for (let h = 0; h < 24; h += STEP / 60) {
      const hora = `${String(h).padStart(2, '0')}:00`;
      const isForced = h < minStart || h >= maxEnd;
      extended.push({ time: hora, forcedClosed: isForced });
    }
    return extended;
  }, [date, filtered.schedules]);

  const slotsWithStatus = useMemo(() => {
    return daySlots.map(({ time, forcedClosed }) => {
      if (forcedClosed) {
        return { time, status: SLOT_STATUS.CLOSED, booking: null, schedule: null, unavailability: null };
      }
      const cid = courtId === 'all' ? null : courtId;
      return { time, ...getSlotStatus({
        date, time, courtId: cid,
        schedules: filtered.schedules,
        bookings: filtered.bookings,
        unavailabilities: filtered.unavailabilities,
        bookings_completed: filtered.completed,
      }) };
    });
  }, [daySlots, date, courtId, filtered]);

  function onSlotClick(time) {
    const slot = slotsWithStatus.find((s) => s.time === time);
    if (!slot || !isSlotClickable(slot.status)) return;
    setSelectedSlot(slot);
    setUnavForm({ notes: '' });
    setManualOpen(false);
    setManualForm({ client_name: '', price: '', paid: false });
  }

  // O fim de um slot é conta do domínio: `hora + 1` cego passava do
  // fechamento numa janela que acaba na meia hora (21:30) e virava o dia
  // numa que acaba às 23:00.
  const fimDoSlot = (time) => slotEndTime(time, { date, schedules: filtered.schedules })
    || `${String(parseInt(time.split(':')[0], 10) + 1).padStart(2, '0')}:00`;

  async function handleCreateManual() {
    if (!selectedSlot || !arena) return;
    if (courtId === 'all') {
      toast.error(t('Escolha uma quadra específica no filtro acima para criar a reserva.'));
      return;
    }
    try {
      await createManual.mutateAsync({
        arena,
        input: {
          court_id: courtId,
          sport: esporteManual,
          date,
          start: selectedSlot.time,
          end: fimDoSlot(selectedSlot.time),
          client_name: manualForm.client_name,
          agreed_price: manualForm.price,
          paid: manualForm.paid,
        },
      });
      toast.success(t('Reserva criada e confirmada.'));
      setSelectedSlot(null);
      setManualOpen(false);
      setManualForm({ client_name: '', price: '', paid: false });
    } catch (err) {
      toast.error(err.message);
    }
  }

  async function handleMarkUnavailable() {
    if (!selectedSlot) return;
    try {
      const cid = courtId === 'all' ? null : courtId;
      await addUnav.mutateAsync({
        date, court_id: cid,
        start_time: selectedSlot.time,
        end_time: `${String(parseInt(selectedSlot.time.split(':')[0]) + 1).padStart(2, '0')}:00`,
        notes: unavForm.notes,
      });
      toast.success(t('Horário marcado como indisponível.'));
      setSelectedSlot(null);
    } catch (err) {
      toast.error(err.message);
    }
  }

  async function handleRemoveUnavailability() {
    if (!selectedSlot?.unavailability) return;
    // Bloqueio de dia de jogo não se apaga por aqui: o derivado nem documento
    // tem, e apagar a cópia gravada abriria a quadra com o dia de jogo ainda
    // marcado nela. A saída é o próprio dia de jogo.
    if (selectedSlot.unavailability.game_day_id) {
      toast.error(t('Este horário está tomado por um dia de jogo. Edite ou arquive o dia de jogo para liberar a quadra.'));
      return;
    }
    try {
      await removeUnav.mutateAsync(selectedSlot.unavailability.id);
      toast.success(t('Indisponibilidade removida.'));
      setSelectedSlot(null);
    } catch (err) {
      toast.error(err.message);
    }
  }

  async function handleCancelBooking() {
    if (!selectedSlot?.booking) return;
    try {
      await updateStatus.mutateAsync({ booking: selectedSlot.booking, status: BOOKING_STATUS.CANCELLED, options: { byManager: true } });
      toast.success(t('Reserva cancelada.'));
      setCancelConfirm(false);
      setSelectedSlot(null);
    } catch (err) {
      toast.error(err.message);
    }
  }

  async function handleToggleNoShow() {
    if (!selectedSlot?.booking) return;
    try {
      await setNoShow.mutateAsync({ booking: selectedSlot.booking, isNoShow: !selectedSlot.booking.no_show });
      toast.success(selectedSlot.booking.no_show ? t('No-show removido.') : t('Marcado como não compareceu.'));
      setSelectedSlot(null);
    } catch (err) {
      toast.error(err.message);
    }
  }

  // Aviso de cancelamento tardio conforme a política da arena (sem taxa).
  const cancelInfo = (cancellationPolicyOn && selectedSlot?.booking)
    ? evaluateCancellation(
      (selectedSlot.booking.slots || [])[0],
      normalizeCancellationPolicy(arena),
    )
    : { applies: false, late: false };

  // O valor da reserva do slot aberto: TOTAL (recalculado pela tabela da
  // arena) e com a duração ao lado. O `proposed_price` cru das reservas
  // antigas é o preço de UMA hora — mostrá-lo sozinho é desinformar.
  const precoDoSlot = selectedSlot?.booking
    ? bookingPriceInfo(selectedSlot.booking, { arena })
    : null;

  async function handleConfirmBooking() {
    if (!selectedSlot?.booking) return;
    try {
      await updateStatus.mutateAsync({ booking: selectedSlot.booking, status: BOOKING_STATUS.CONFIRMED });
      toast.success(t('Reserva confirmada.'));
      setSelectedSlot(null);
    } catch (err) {
      toast.error(err.message);
    }
  }

  if (!arena) return <V2Skeleton lines={4} />;

  return (
    <div className="space-y-3">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-2">
        <V2Button size="sm" variant="ghost" onClick={() => setDate(addDays(date, -1))}>
          <ChevronLeft className="h-4 w-4" /> {t('Anterior')}
        </V2Button>
        <div className="flex items-center gap-1.5 rounded-2xl border border-gray-200 bg-paper px-3 py-1.5 text-sm font-bold text-ink">
          <Calendar className="h-4 w-4 text-green-700" />
          {formatDateBR(date)}
        </div>
        <V2Button size="sm" variant="ghost" onClick={() => setDate(addDays(date, 1))}>
          {t('Próximo')} <ChevronRight className="h-4 w-4" />
        </V2Button>
        <select value={courtId} onChange={(e) => setCourtId(e.target.value)}
          className="rounded-2xl border border-gray-200 bg-paper px-3 py-2 text-sm">
          <option value="all">{t('Todas as quadras')}</option>
          {quadrasDoFiltro.filter((c) => c.is_active).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <SportPicker
          multiple={false}
          allLabel={t('Todos os esportes')}
          options={esportesDaArena}
          value={esporteFiltro}
          // A reserva manual numa quadra de vários esportes já abre no esporte do filtro.
          onChange={(id) => { setEsporteFiltro(id); setEsporteManual(id); setCourtId('all'); setSelectedSlot(null); }}
          label={t('Filtrar por esporte')}
        />
        <div className="ml-auto flex items-center gap-1 rounded-2xl border border-gray-200 bg-paper p-1">
          <button
            type="button"
            onClick={() => setViewMode('grid')}
            className={cn('flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-bold transition-all',
              viewMode === 'grid' ? 'bg-ink text-acid' : 'text-gray-500 hover:text-ink')}
            title={t('Grade por quadra')}
          >
            <LayoutGrid className="h-3.5 w-3.5" /> {t('Quadras')}
          </button>
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={cn('flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-bold transition-all',
              viewMode === 'list' ? 'bg-ink text-acid' : 'text-gray-500 hover:text-ink')}
            title={t('Lista de horários')}
          >
            <List className="h-3.5 w-3.5" /> {t('Lista')}
          </button>
        </div>
      </div>

      {/* Grade por quadra: linhas = horários, colunas = quadras (mostra o que está livre/ocupado por quadra) */}
      {viewMode === 'grid' ? (
        <CourtDayGrid
          courts={courtId === 'all' ? quadrasDoFiltro : courts.filter((c) => c.id === courtId)}
          activeBookings={bookings.filter((b) =>
            b.status === BOOKING_STATUS.REQUESTED ||
            b.status === BOOKING_STATUS.NEGOTIATING ||
            b.status === BOOKING_STATUS.CONFIRMED
          )}
          completedBookings={bookings.filter((b) => b.status === BOOKING_STATUS.COMPLETED)}
          schedules={schedules}
          unavailabilities={unavailabilities.filter((u) => u.date === date)}
          date={date}
          selected={selectedSlot ? { time: selectedSlot.time, courtId } : null}
          onSelectCell={(court, slot) => {
            setCourtId(court.id);
            setSelectedSlot(slot);
            setUnavForm({ notes: '' });
            setManualOpen(false);
            setManualForm({ client_name: '', price: '', paid: false });
          }}
        />
      ) : (
        <>
          {/* Legenda */}
          <div className="flex flex-wrap gap-2 text-xs">
            {Object.entries(SLOT_STATUS_LABELS).map(([k, v]) => {
              const c = SLOT_STATUS_COLORS[k];
              return (
                <div key={k} className="flex items-center gap-1">
                  <span className={cn('h-3 w-3 rounded-full', c.dot)} />
                  <span className="text-gray-600">{t(v)}</span>
                </div>
              );
            })}
          </div>

          {/* Grid de slots */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {slotsWithStatus.map(({ time, status, booking, unavailability }) => {
              const c = SLOT_STATUS_COLORS[status];
              const clickable = isSlotClickable(status);
              return (
                <button
                  key={time}
                  type="button"
                  disabled={!clickable}
                  onClick={() => onSlotClick(time)}
                  title={
                    status === SLOT_STATUS.UNAVAILABLE ? unavailability?.notes :
                    (booking?.athlete_name ? `${booking.athlete_name}${booking.notes ? ' · ' + booking.notes : ''}` : undefined)
                  }
                  className={cn(
                    'flex flex-col items-center justify-center rounded-2xl border-2 p-3 transition-all',
                    c.bg, c.border,
                    clickable ? 'hover:scale-[1.03] cursor-pointer' : 'cursor-not-allowed opacity-60',
                  )}
                >
                  <div className={cn('font-display text-base font-bold', c.text)}>{time}</div>
                  <div className={cn('text-2xs uppercase tracking-widest', c.text)}>
                    {t(SLOT_STATUS_LABELS[status] || '')}
                  </div>
                  {booking?.athlete_name && (
                    <div className="mt-0.5 truncate text-2xs text-gray-600 max-w-full">
                      {booking.athlete_name.split(' ')[0]}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* Painel de ações do slot selecionado */}
      {selectedSlot && (
        <V2Surface className="mt-4 border-2 border-green-300">
          <div className="flex items-start justify-between">
            <div>
              <h3 className="font-display text-base font-bold text-ink">
                {selectedSlot.time} · {t(SLOT_STATUS_LABELS[selectedSlot.status] || '')}
              </h3>
              <p className="text-xs text-gray-500">{formatDateBR(date)}</p>
            </div>
            <button type="button" onClick={() => setSelectedSlot(null)} aria-label={t('Fechar')} className="text-gray-500 hover:text-ink">
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Reserva existente */}
          {selectedSlot.booking && (
            <div className="mt-3 space-y-2">
              <div className="rounded-2xl border border-gray-100 bg-paper p-3">
                <div className="flex items-center gap-2">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-ink text-sm font-bold text-acid">
                    {selectedSlot.booking.athlete_name?.[0] || '?'}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-bold text-ink">{selectedSlot.booking.athlete_name || t('Atleta')}</div>
                    <div className="text-xs text-gray-500">
                      {t('Status:')} {t(BOOKING_STATUS_LABELS[selectedSlot.booking.status] || selectedSlot.booking.status)}
                      {precoDoSlot?.value != null && ` · ${precoDoSlot.text}`}
                    </div>
                    <SportBadges sports={[sportOf(selectedSlot.booking)]} className="mt-1" />
                  </div>
                </div>
                {selectedSlot.booking.notes && (
                  <p className="mt-2 text-xs text-gray-600">&quot;{selectedSlot.booking.notes}&quot;</p>
                )}
                {Array.isArray(selectedSlot.booking.participants) && selectedSlot.booking.participants.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {selectedSlot.booking.participants.map((p, i) => (
                      <span key={p.athlete_id || `m-${i}`}
                        className="inline-flex items-center gap-1 rounded-full border border-gray-200 bg-paper-pure px-2 py-0.5 text-2xs text-ink">
                        {p.name || t('Responsável')}
                        <span className="text-gray-400">· {t(participantStatusLabel(p.status))}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {selectedSlot.booking.athlete_id && (
                  <V2Button size="sm" variant="secondary" onClick={() => navigate(`/chat?with=${selectedSlot.booking.athlete_id}`)}>
                    <MessageCircle className="h-3.5 w-3.5" /> {t('Chat')}
                  </V2Button>
                )}
                <V2Button size="sm" variant="secondary" onClick={() => setTransferOpen(true)}>
                  <UserCog className="h-3.5 w-3.5" /> {t('Responsáveis')}
                </V2Button>
                <V2Button size="sm" variant="secondary" onClick={() => setRescheduleOpen(true)}>
                  <Edit3 className="h-3.5 w-3.5" /> {t('Remarcar')}
                </V2Button>
                {selectedSlot.booking.status !== BOOKING_STATUS.CONFIRMED && (
                  <V2Button size="sm" onClick={handleConfirmBooking} disabled={updateStatus.isPending}>
                    <CheckCircle className="h-3.5 w-3.5" /> {t('Confirmar')}
                  </V2Button>
                )}
                {noShowOn && (
                  <V2Button size="sm" variant={selectedSlot.booking.no_show ? 'secondary' : 'ghost'} onClick={handleToggleNoShow} disabled={setNoShow.isPending}>
                    <UserX className="h-3.5 w-3.5" /> {selectedSlot.booking.no_show ? t('Desfazer no-show') : t('No-show')}
                  </V2Button>
                )}
                <V2Button size="sm" variant="ghost" className="text-red-500 hover:bg-red-50 hover:text-red-600" onClick={() => setCancelConfirm(true)}>
                  <X className="h-3.5 w-3.5" /> {t('Cancelar')}
                </V2Button>
              </div>
              {noShowOn && selectedSlot.booking.no_show && (
                <V2Badge tone="amber"><UserX className="mr-1 inline h-3 w-3" /> {t('Não compareceu')}</V2Badge>
              )}
              <ConfirmDialog
                open={cancelConfirm}
                onOpenChange={setCancelConfirm}
                title={t('Cancelar reserva?')}
                description={cancelInfo.late
                  ? `${lateCancellationMessage(normalizeCancellationPolicy(arena))} ${t('A reserva será cancelada e o horário ficará disponível.')}`
                  : t('A reserva será marcada como cancelada e o horário ficará disponível.')}
                confirmLabel={t('Cancelar reserva')}
                onConfirm={handleCancelBooking}
                loading={updateStatus.isPending}
              />
            </div>
          )}

          {/* Bloqueio existente. ⚠️ Dois tipos, com saídas DIFERENTES: o que a
              arena marcou à mão (apaga aqui) e o que vem de um DIA DE JOGO
              (some quando o dia de jogo é editado ou arquivado). Apagar o
              bloqueio de um dia de jogo abriria a quadra para reserva com o
              dia de jogo ainda marcado nela — e um dos bloqueios nem documento
              tem, porque é derivado do próprio dia de jogo. */}
          {selectedSlot.unavailability && (
            <div className="mt-3 space-y-2">
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3">
                <p className="text-xs font-bold uppercase text-amber-700">
                  {selectedSlot.unavailability.game_day_id ? t('Dia de jogo da arena') : t('Indisponibilidade')}
                </p>
                {selectedSlot.unavailability.notes && <p className="mt-1 text-sm text-amber-900">{selectedSlot.unavailability.notes}</p>}
                {selectedSlot.unavailability.game_day_id && (
                  <p className="mt-1 text-xs text-amber-800">
                    {t('A quadra está tomada por um dia de jogo. Para liberar este horário, edite ou arquive o dia de jogo.')}
                  </p>
                )}
              </div>
              {selectedSlot.unavailability.game_day_id ? (
                <V2Button asChild size="sm" variant="secondary">
                  <Link to={`/arenas/${arenaId}/gerir/dia-de-jogo/${selectedSlot.unavailability.game_day_id}`}>
                    {t('Ver o dia de jogo')}
                  </Link>
                </V2Button>
              ) : (
                <V2Button size="sm" variant="ghost" onClick={handleRemoveUnavailability}>
                  <Trash2 className="h-3.5 w-3.5 text-red-500" /> {t('Remover indisponibilidade')}
                </V2Button>
              )}
            </div>
          )}

          {/* Slot vazio (disponível): admin pode marcar indisponibilidade */}
          {selectedSlot.status === SLOT_STATUS.AVAILABLE && !selectedSlot.booking && !selectedSlot.unavailability && (
            <div className="mt-3 space-y-2">
              <p className="text-sm text-gray-500">{t('Horário livre. O que deseja fazer?')}</p>
              <V2Field label={t('Observação (opcional)')}>
                <V2Textarea
                  value={unavForm.notes}
                  onChange={(e) => setUnavForm({ notes: e.target.value })}
                  rows={2}
                  maxLength={500}
                  placeholder={t('Ex: Manutenção, evento privado...')}
                />
              </V2Field>
              <div className="flex flex-wrap gap-2">
                <V2Button size="sm" onClick={handleMarkUnavailable} disabled={addUnav.isPending}>
                  <Ban className="h-3.5 w-3.5" /> {t('Marcar indisponível')}
                </V2Button>
                <V2Button size="sm" variant="secondary" onClick={() => setManualOpen((v) => !v)}>
                  <Plus className="h-3.5 w-3.5" /> {t('Criar reserva')}
                </V2Button>
              </div>

              {manualOpen && (
                <div className="mt-2 space-y-2 rounded-2xl border border-gray-100 bg-paper p-3">
                  {courtId === 'all' ? (
                    <p className="text-sm text-amber-700">
                      {t('Escolha uma quadra específica no filtro acima para criar a reserva neste horário.')}
                    </p>
                  ) : (
                    <>
                      <SportPicker multiple={false} options={esportesDaQuadra} value={esporteManual} onChange={setEsporteManual} label={t('Esporte da reserva')} />
                      <V2Field label={t('Nome do cliente')} required>
                        <V2Input
                          value={manualForm.client_name}
                          onChange={(e) => setManualForm((f) => ({ ...f, client_name: e.target.value }))}
                          maxLength={80}
                          placeholder={t('Ex: João (telefone)')}
                        />
                      </V2Field>
                      <V2Field label={t('Valor (R$, opcional)')}>
                        <V2Input
                          type="number"
                          min="0"
                          step="0.01"
                          value={manualForm.price}
                          onChange={(e) => setManualForm((f) => ({ ...f, price: e.target.value }))}
                          placeholder="0,00"
                        />
                      </V2Field>
                      <label className="flex items-center gap-2 text-sm text-gray-600">
                        <input
                          type="checkbox"
                          checked={manualForm.paid}
                          onChange={(e) => setManualForm((f) => ({ ...f, paid: e.target.checked }))}
                          className="h-4 w-4 rounded border-gray-300"
                        />
                        {t('Já está pago')}
                      </label>
                      <p className="text-xs text-gray-500">
                        {formatDateShortBR(date)} · {selectedSlot.time}–{fimDoSlot(selectedSlot.time)} · {t('a reserva já entra como confirmada.')}
                      </p>
                      <V2Button size="sm" onClick={handleCreateManual} disabled={createManual.isPending || !manualForm.client_name.trim()}>
                        <CheckCircle className="h-3.5 w-3.5" />
                        {createManual.isPending ? t('Criando…') : t('Confirmar reserva')}
                      </V2Button>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </V2Surface>
      )}

      {/* Remarcar: altera quadra/data/horário da reserva (a arena mantém o status) */}
      {rescheduleOpen && selectedSlot?.booking && (
        <BookingEditDialog
          booking={selectedSlot.booking}
          open={rescheduleOpen}
          onOpenChange={(v) => { setRescheduleOpen(v); if (!v) setSelectedSlot(null); }}
          byManager
        />
      )}

      {/* Lista de espera da arena (flag booking_waitlist) */}
      <ArenaWaitlistPanel arenaId={arenaId} />

      {/* Responsáveis: vários atletas por reserva + transferir titularidade */}
      {transferOpen && selectedSlot?.booking && (
        <ManageResponsiblesDialog
          booking={selectedSlot.booking}
          onClose={() => setTransferOpen(false)}
          onDone={() => { setTransferOpen(false); setSelectedSlot(null); }}
        />
      )}
    </div>
  );
}

/**
 * Gerencia os responsáveis de uma reserva: adiciona vários atletas da plataforma
 * (como convite, que eles aceitam) e/ou responsáveis avulsos por nome (já
 * confirmados); remove responsáveis; e transfere a titularidade principal.
 * Todos os responsáveis têm os mesmos poderes sobre a reserva.
 */
function ManageResponsiblesDialog({ booking, onClose, onDone }) {
  const addResp = useAddBookingResponsibles();
  const removeResp = useRemoveBookingResponsible();
  const transfer = useTransferBooking();
  const [picked, setPicked] = useState([]);
  const [freeName, setFreeName] = useState('');

  const participants = Array.isArray(booking.participants) ? booking.participants : [];
  // Lista exibida: se ainda não é compartilhada, mostra o titular como 1º responsável.
  const currentList = participants.length > 0
    ? participants
    : (booking.athlete_name || booking.athlete_id
      ? [{ athlete_id: booking.athlete_id || null, name: booking.athlete_name || 'Titular', status: 'accepted', is_initiator: true }]
      : []);

  async function addResponsibles() {
    const invites = picked.map((a) => ({ athlete_id: a.athlete_id, name: a.name, photo: a.photo }));
    const names = freeName.trim() ? [freeName.trim()] : [];
    if (invites.length === 0 && names.length === 0) {
      toast.error(t('Escolha atletas ou informe um nome.'));
      return;
    }
    try {
      await addResp.mutateAsync({ booking, invites, names, byManager: true });
      toast.success(invites.length > 0
        ? t('Responsáveis convidados. Eles confirmam a participação.')
        : t('Responsável adicionado.'));
      onDone();
    } catch (err) {
      toast.error(err?.message || t('Não foi possível adicionar responsáveis.'));
    }
  }

  async function removeOne(p, index) {
    try {
      await removeResp.mutateAsync({ booking, athlete_id: p.athlete_id || null, index, byManager: true });
      toast.success(t('Responsável removido.'));
      onDone();
    } catch (err) {
      toast.error(err?.message || t('Não foi possível remover.'));
    }
  }

  async function makePrimary(p) {
    if (!p.athlete_id && !p.name) return;
    try {
      await transfer.mutateAsync({ booking, target: { athlete_id: p.athlete_id || null, athlete_name: p.name, athlete_photo: p.photo || '' } });
      toast.success(t('Titular atualizado.'));
      onDone();
    } catch (err) {
      toast.error(err?.message || t('Não foi possível atualizar o titular.'));
    }
  }

  const busy = addResp.isPending || removeResp.isPending || transfer.isPending;

  return (
    <Dialog open onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><UserCog className="h-5 w-5" /> {t('Responsáveis da reserva')}</DialogTitle>
          <DialogDescription>
            {t('Uma reserva pode ter vários responsáveis, todos com os mesmos poderes. Atletas da plataforma recebem um convite e confirmam a vinculação; avulsos entram já confirmados.')}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Responsáveis atuais */}
          {currentList.length > 0 && (
            <div>
              <p className="mb-1.5 text-xs font-bold uppercase tracking-wide text-gray-500">{t('Atuais')}</p>
              <div className="space-y-1.5">
                {currentList.map((p, i) => {
                  const isTitular = (p.athlete_id && p.athlete_id === booking.athlete_id)
                    || (!p.athlete_id && p.name === booking.athlete_name);
                  return (
                    <div key={p.athlete_id || `m-${i}`} className="flex items-center gap-2 rounded-2xl border border-gray-100 bg-paper px-3 py-2">
                      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-ink text-xs font-bold text-acid">
                        {p.name?.[0] || '?'}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-bold text-ink">{p.name || t('Responsável')}</div>
                        <div className="text-2xs text-gray-500">
                          {t(participantStatusLabel(p.status))}{isTitular ? ` · ${t('titular')}` : ''}{p.athlete_id ? '' : ` · ${t('avulso')}`}
                        </div>
                      </div>
                      {!isTitular && (p.athlete_id || p.name) && (
                        <button type="button" onClick={() => makePrimary(p)} disabled={busy}
                          className="rounded-lg px-2 py-1 text-2xs font-semibold text-gray-500 hover:bg-gray-100 hover:text-ink">
                          {t('Tornar titular')}
                        </button>
                      )}
                      {(currentList.length > 1) && (
                        <button type="button" onClick={() => removeOne(p, i)} disabled={busy}
                          title={t('Remover responsável')}
                          className="rounded-lg p-1 text-gray-400 hover:bg-red-50 hover:text-red-600">
                          <X className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Adicionar novos */}
          <div className="space-y-2 rounded-2xl border border-gray-100 bg-paper-pure p-3">
            <p className="text-xs font-bold uppercase tracking-wide text-gray-500">{t('Adicionar responsáveis')}</p>
            <V2Field label={t('Atletas da plataforma (convite)')}>
              <AthleteMultiPicker value={picked} onChange={setPicked} />
            </V2Field>
            <V2Field label={t('Ou responsável avulso (nome)')}>
              <V2Input value={freeName} onChange={(e) => setFreeName(e.target.value)} maxLength={80} placeholder={t('Ex.: João (telefone)')} />
            </V2Field>
            <V2Button size="sm" onClick={addResponsibles} disabled={busy}>
              {addResp.isPending ? t('Adicionando…') : t('Adicionar')}
            </V2Button>
          </div>
        </div>

        <div className="mt-4 flex justify-end gap-2">
          <V2Button variant="ghost" size="sm" onClick={onClose}>{t('Fechar')}</V2Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}


/**
 * ArenaWaitlistPanel — lista de espera de reservas da arena (flag
 * booking_waitlist). Agrupa por horário; o gestor pode remover uma entrada
 * (ao promover/atender). Desligada a flag, não aparece.
 */
function ArenaWaitlistPanel({ arenaId }) {
  const waitlistOn = true;
  const { data: entries = [] } = useArenaWaitlist(arenaId, waitlistOn);
  const remove = useLeaveWaitlist();
  if (!waitlistOn || entries.length === 0) return null;
  const groups = groupWaitlistBySlot(entries);
  return (
    <V2Surface className="mt-4">
      <h3 className="font-display text-base font-bold text-ink">{t('Lista de espera ({n})', { n: entries.length })}</h3>
      <p className="text-xs text-gray-500">{t('Atletas que pediram para ser avisados se um horário vagar.')}</p>
      <div className="mt-3 space-y-3">
        {groups.map((g) => (
          <div key={g.key} className="rounded-2xl border border-gray-100 bg-paper p-3">
            <div className="text-sm font-bold text-ink">{formatDateShortBR(g.date)} · {g.start}–{g.end}</div>
            <div className="mt-2 flex flex-wrap gap-2">
              {g.entries.map((e) => (
                <span key={e.id} className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 bg-paper-pure px-2.5 py-1 text-xs text-ink">
                  {e.user_name}
                  <button type="button" title={t('Remover da lista')} aria-label={t('Remover da lista')}
                    onClick={async () => {
                      try { await remove.mutateAsync({ entryId: e.id }); toast.success(t('Removido da lista de espera.')); }
                      catch (err) { toast.error(err?.message || t('Não foi possível remover.')); }
                    }}
                    className="text-gray-400 hover:text-red-600">
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </V2Surface>
  );
}
