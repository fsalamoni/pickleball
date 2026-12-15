import React, { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Check } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { V2NumberInput } from '@/v2/ui/V2NumberInput';
import { Label } from '@/components/ui/label';
import { cn } from '@/core/lib/utils';
import { PlatformNotice } from '@/components/ui/platform-page';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { BOOKING_KIND, BOOKING_STATUS, WEEKDAY_LABELS } from '../domain/constants.js';
import { resolveArenaPrice, formatPrice, totalBookingPrice, priceWithDurationText } from '../domain/pricing.js';
import { memberBookingPrice } from '../domain/memberBenefit.js';
import { validateCouponCode } from '../services/marketingService.js';
import {
  normalizeReferralCode, publicPromos, referralCodeProblem, referralFriendReward, referralProgram, shouldOfferReferral,
} from '../domain/marketing.js';
import BookingReferralField from './BookingReferralField.jsx';
import { useArenaMember, useArenaWallet, useArenaCoupons } from '../hooks/useArenaV3.js';
import { useArenaModules } from '../hooks/useArenaModules.js';
import { ARENA_MODULE_ID } from '../domain/modules.js';
import { bookingSlots, expandRecurring, isValidSlot, sortSlots, weekdayOf } from '../domain/booking.js';
import { formatSlotLabel } from '../domain/calendar.js';
import { pickAvailableCourtForSlots, unavailableCourtsForSlots, availableCourtsForSlots } from '../domain/court_assignment.js';
import { useArenaBookings, useCreateBooking, useMyBookings } from '../hooks/useBookings.js';
import { useArenaCourts, useArenaCourtSchedules } from '../hooks/useArenas.js';
import { validateBookingRequest, getCourtAvailabilityForDate, checkBookingConflict, BLOCKING_STATUSES } from '../domain/booking_conflict.js';
import { normalizeTime } from '../domain/court_schedule.js';
import { canBeInstantBooking, arenaSupportsInstant, INSTANT_BOOKING_LABELS } from '../domain/instant_booking.js';
import { PAYMENT_METHOD } from '../domain/pdv.js';
import AthleteMultiPicker from '@/modules/athletes/components/AthleteMultiPicker';
import {
  RECURRENCE_MAX_WEEKS, expandSelectionWeeks, groupSelectionByCourt,
  summarizeSelection, describableRecurrence, sortSelection,
} from '../domain/bookingSelection.js';
import { useCreateBookingsForSelection } from '../hooks/useBookings.js';
import { arenaSportsFromCourts } from '../domain/court.js';
import { courtsForSport } from '../domain/bookingSport.js';
import { playsOnTable } from '@/core/domain/sports';
import { useSportChoice } from '@/core/lib/useSports';
import { SportPicker, SportBadges } from '@/v2/components/sports/SportChips';
import { t, tn } from '@/core/i18n';

function slotLabel(slot) {
  return formatSlotLabel(slot);
}

/**
 * Diálogo de reserva. Tem DOIS modos, e a diferença importa:
 *
 *  · **formulário** (sem `selection`) — o caminho do botão "Solicitar reserva"
 *    na página da arena: pergunta tudo, porque nada foi escolhido ainda;
 *  · **confirmação** (com `selection`) — o caminho do CALENDÁRIO. A pessoa já
 *    escolheu dia, quadra(s) e horário(s) na grade; aqui ela CONFERE o que
 *    escolheu e responde só o que falta: repete toda semana?, observações,
 *    convidados, pagamento.
 *
 * O modo de confirmação existe porque o fluxo antigo re-perguntava tudo — data,
 * horário, "qualquer/específicas/todas", "avulso/recorrente" — depois de a
 * pessoa já ter respondido no calendário, num vocabulário diferente. Era o
 * ponto em que a reserva ficava confusa e difícil.
 *
 * @param {Array<{court_id,date,start,end}>} [selection] células escolhidas no
 *   calendário. `court_id: null` = "tanto faz a quadra".
 * @param {string} [sport] o esporte já escolhido no calendário (docs/62). Sem
 *   ele, e só na arena de vários esportes, o formulário pergunta.
 */
export default function BookingRequestDialog({ arena, open, onOpenChange, court: initialCourt, preselectedSlots = [], initialMode, initialCourtIds = [], selection = null, sport: sportDoCalendario = '', onClose }) {
  const modoSelecao = Array.isArray(selection) && selection.length > 0;
  // Compat: se open prop não for passado, usar onClose como fallback
  const _open = open !== undefined ? open : true;
  const _onOpenChange = onOpenChange || onClose || (() => {});
  const { user } = useAuth();
  const createBooking = useCreateBooking();
  const createFromSelection = useCreateBookingsForSelection();
  const { data: existingBookings = [], isError: reservasFalharam, refetch: recarregarReservas } = useArenaBookings(arena.id);
  const { data: courts = [], isError: quadrasFalharam, refetch: recarregarQuadras } = useArenaCourts(arena.id);
  const { data: allSchedules = [], isError: janelasFalharam, refetch: recarregarJanelas } = useArenaCourtSchedules(arena.id);
  // Sem reservas, quadras ou janelas na mão, o diálogo mostraria como livre o
  // que talvez esteja ocupado. O servidor recusa o conflito ao gravar — mas
  // quem pede merece saber ANTES que a disponibilidade não foi conferida.
  const disponibilidadeIncerta = reservasFalharam || quadrasFalharam || janelasFalharam;
  const reconferirDisponibilidade = () => {
    if (reservasFalharam) recarregarReservas();
    if (quadrasFalharam) recarregarQuadras();
    if (janelasFalharam) recarregarJanelas();
  };
  const quadrasAtivas = useMemo(() => courts.filter((c) => c.is_active !== false), [courts]);
  // O esporte da reserva (docs/62). Só existe na arena de vários esportes: o
  // calendário já o traz escolhido; o formulário pergunta. Daqui em diante
  // `activeCourts` são só as quadras que recebem esse esporte — "qualquer",
  // "específicas" e "todas" passam a valer dentro dele.
  const esportesDaArena = useMemo(() => arenaSportsFromCourts(quadrasAtivas), [quadrasAtivas]);
  const [esporteEscolhido, setEsporte] = useSportChoice(esportesDaArena);
  const sport = sportDoCalendario || esporteEscolhido;
  const activeCourts = useMemo(() => courtsForSport(quadrasAtivas, sport), [quadrasAtivas, sport]);
  // Seleção de quadra: 'any' (a arena atribui uma livre), 'specific' (uma ou
  // mais escolhidas) ou 'all' (todas as disponíveis — cada quadra vira uma reserva).
  const defaultMode = initialMode || (initialCourtIds.length > 0 ? 'specific' : (initialCourt?.id ? 'specific' : 'any'));
  const defaultSelected = initialCourtIds.length > 0 ? initialCourtIds : (initialCourt?.id ? [initialCourt.id] : []);
  const [courtMode, setCourtMode] = useState(defaultMode);
  const [selectedCourtIds, setSelectedCourtIds] = useState(defaultSelected);
  const [kind, setKind] = useState(preselectedSlots.length > 1 ? 'multi' : BOOKING_KIND.SINGLE);
  // Se veio do calendário, pode ter múltiplos slots
  const initialMultiSlots = preselectedSlots.length > 0 ? preselectedSlots : [];
  const firstSlot = preselectedSlots[0] || { date: '', start: '18:00', end: '19:00' };
  const [single, setSingle] = useState({ date: firstSlot.date, start: firstSlot.start, end: firstSlot.end });
  const [multiSlots, setMultiSlots] = useState(initialMultiSlots);
  const [recurring, setRecurring] = useState({ weekday: 1, start: '18:00', end: '19:00', weeks: 8, fromDate: '' });
  const [notes, setNotes] = useState('');
  const [isInstant, setIsInstant] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState(PAYMENT_METHOD.PIX);
  const [invitees, setInvitees] = useState([]);
  // Modo confirmação: "só neste dia" (1) ou "toda semana" (N).
  const [semanas, setSemanas] = useState(1);

  // Arena permite instant?
  const supportsInstant = arenaSupportsInstant(arena);

  // Reset da seleção quando o dialog reabre.
  const initialCourtKey = initialCourtIds.join(',');
  React.useEffect(() => {
    if (open) {
      setCourtMode(defaultMode);
      setSelectedCourtIds(defaultSelected);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialCourt?.id, initialMode, initialCourtKey]);

  // Schedules relevantes a uma quadra (inclui janelas gerais da arena sem court_id).
  const schedulesForCourt = React.useCallback(
    (cid) => allSchedules.filter((s) => !s.court_id || s.court_id === cid),
    [allSchedules],
  );

  /* ---- modo CONFIRMAÇÃO: tudo sai da seleção ---------------------------- */
  const celulasEscolhidas = useMemo(
    () => (modoSelecao ? expandSelectionWeeks(sortSelection(selection), semanas) : []),
    [modoSelecao, selection, semanas],
  );
  const gruposDaSelecao = useMemo(
    () => groupSelectionByCourt(celulasEscolhidas),
    [celulasEscolhidas],
  );
  const totalReservas = useMemo(
    () => gruposDaSelecao.reduce((a, g) => a + g.courtIds.length, 0),
    [gruposDaSelecao],
  );
  const nomePorQuadra = useMemo(() => new Map(courts.map((c) => [c.id, c.name])), [courts]);

  /**
   * O TOTAL — somando quadra a quadra, cada uma com a sua tabela.
   *
   * A tela mostrava a estimativa de UMA hora ("Estimativa: R$ 100 · por
   * horário") mesmo com cinco horários escolhidos. Quem lia entendia que ia
   * pagar R$ 100. O valor gravado tinha o mesmo defeito, e ele reaparecia na
   * lista de reservas da arena.
   */
  const totalDaSelecao = useMemo(() => {
    if (!modoSelecao) return null;
    let total = 0;
    let minutos = 0;
    const taxas = new Set();
    gruposDaSelecao.forEach(({ courtIds, slots }) => {
      courtIds.forEach((cid) => {
        const r = totalBookingPrice(arena, { courtId: cid, slots, clientId: user?.uid });
        total += r.total;
        minutos += r.minutes;
        r.hourlyRates.forEach((t) => taxas.add(t));
      });
    });
    return {
      total: Math.round(total * 100) / 100,
      horas: Math.round((minutos / 60) * 100) / 100,
      taxas: Array.from(taxas),
    };
  }, [modoSelecao, gruposDaSelecao, arena, user?.uid]);
  /**
   * O preço PARA ESTE MEMBRO — o número que ele vai pagar de verdade.
   *
   * Mostrar só a tabela e cobrar outro valor (ou o contrário) é a forma mais
   * rápida de o benefício virar reclamação. Aqui a tela ESTIMA com a mesma
   * conta que o serviço vai refazer antes de gravar.
   *
   * Só aparece quando há algo a mostrar: sem membro, sem pacote e sem saldo,
   * o bloco não existe e a tela é exatamente a de antes.
   */
  const { isOn } = useArenaModules(arena?.id);
  const { data: membro } = useArenaMember(arena?.id, user?.uid);
  const { data: carteira } = useArenaWallet(arena?.id, user?.uid);
  /**
   * O cupom digitado pela pessoa.
   *
   * Conferido contra o banco, com o valor da conta em mãos — porque um cupom
   * pode ter mínimo. A recusa vem com o MOTIVO ("venceu", "vale a partir de
   * R$ 100"): "cupom inválido" não ensina o que fazer a seguir.
   */
  const [cupomDigitado, setCupomDigitado] = useState('');
  const [cupom, setCupom] = useState(null);
  const [cupomErro, setCupomErro] = useState('');
  const [conferindoCupom, setConferindoCupom] = useState(false);

  // As PROMOÇÕES que a arena divulga — oferecidas aqui com um toque, para a
  // pessoa não precisar saber o código de cor (nem ter visto a página).
  const cuponsLigados = isOn(ARENA_MODULE_ID.MARKETING_COUPONS);
  // A indicação (Onda BY): as regras moram num cupom do tipo indicação, então
  // a lista de cupons é lida também quando só as indicações estão ligadas.
  const indicacoesLigadas = isOn(ARENA_MODULE_ID.MARKETING) && isOn(ARENA_MODULE_ID.MARKETING_REFERRAL);
  const { data: cuponsDaArena } = useArenaCoupons(cuponsLigados || indicacoesLigadas ? arena?.id : null);
  // Só o que entra no PREÇO: um vale (bebida, brinde) divulgado também é
  // promoção, mas é usado na recepção — oferecê-lo aqui daria "não vale".
  const promocoes = useMemo(() => publicPromos(cuponsDaArena || []).filter((p) => p.bookable), [cuponsDaArena]);

  const programaIndicacao = useMemo(
    () => (indicacoesLigadas ? referralProgram(cuponsDaArena || []) : null),
    [indicacoesLigadas, cuponsDaArena],
  );
  const { data: minhasReservas } = useMyBookings();
  const ofereceIndicacao = shouldOfferReferral({
    program: programaIndicacao, myBookings: minhasReservas, arenaId: arena?.id,
  });
  const [indicacaoDigitada, setIndicacaoDigitada] = useState('');
  const problemaIndicacao = referralCodeProblem(indicacaoDigitada, { userId: user?.uid });
  const codigoIndicacao = ofereceIndicacao && !problemaIndicacao ? normalizeReferralCode(indicacaoDigitada) || null : null;

  const conferirCupom = async (codigo = cupomDigitado) => {
    const base = totalDaSelecao?.total || 0;
    setConferindoCupom(true);
    setCupomErro('');
    try {
      const r = await validateCouponCode(arena?.id, codigo, {
        userId: user?.uid, amount: base,
      });
      if (r.error) { setCupom(null); setCupomErro(r.error); }
      else setCupom(r.coupon);
    } finally {
      setConferindoCupom(false);
    }
  };

  const beneficioDeMembro = useMemo(() => {
    const temCupom = Boolean(cupom);
    if (!modoSelecao) return null;
    if (!temCupom && (!isOn(ARENA_MODULE_ID.MEMBERS) || !membro)) return null;
    let base = 0;
    const linhas = new Map();
    let totalComBeneficio = 0;
    gruposDaSelecao.forEach(({ courtIds, slots }) => {
      courtIds.forEach((cid) => {
        const r = memberBookingPrice(arena, { courtId: cid, slots, clientId: user?.uid }, {
          member: membro,
          tiers: arena?.member_tiers,
          packages: Array.isArray(carteira?.packages) ? carteira.packages : [],
          wallet: carteira,
          coupon: cupom,
          usePackage: isOn(ARENA_MODULE_ID.MEMBERS_PACKAGES),
          useWallet: isOn(ARENA_MODULE_ID.MEMBERS_WALLET),
        });
        base += r.table;
        totalComBeneficio += r.total;
        r.lines.slice(1).forEach((l) => {
          linhas.set(l.label, (linhas.get(l.label) || 0) + l.value);
        });
      });
    });
    const desconto = Math.round((base - totalComBeneficio) * 100) / 100;
    if (desconto <= 0) return null;
    return {
      base: Math.round(base * 100) / 100,
      total: Math.round(totalComBeneficio * 100) / 100,
      linhas: [...linhas.entries()].map(([label, value]) => ({ label, value })),
    };
  }, [isOn, membro, carteira, cupom, modoSelecao, gruposDaSelecao, arena, user?.uid]);

  const resumoSelecao = useMemo(
    () => summarizeSelection(celulasEscolhidas, nomePorQuadra),
    [celulasEscolhidas, nomePorQuadra],
  );

  const candidateSlots = useMemo(() => {
    if (modoSelecao) {
      const vistos = new Set();
      return sortSlots(celulasEscolhidas.filter((c) => {
        const k = `${c.date}|${c.start}|${c.end}`;
        if (vistos.has(k)) return false;
        vistos.add(k);
        return true;
      }).map((c) => ({ date: c.date, start: c.start, end: c.end })));
    }
    if (kind === 'multi' || (multiSlots && multiSlots.length > 0)) {
      return sortSlots(multiSlots);
    }
    if (kind === BOOKING_KIND.SINGLE) {
      const slot = { date: single.date, start: single.start, end: single.end };
      return isValidSlot(slot) ? [slot] : [];
    }
    return sortSlots(expandRecurring({
      weekday: Number(recurring.weekday),
      start: recurring.start,
      end: recurring.end,
      weeks: recurring.weeks,
      fromDate: recurring.fromDate,
    }));
  }, [modoSelecao, celulasEscolhidas, kind, single, recurring, multiSlots]);

  // Quadras-alvo efetivas conforme o modo escolhido:
  //  - 'all'      → todas as quadras LIVRES nos horários (reserva as disponíveis);
  //  - 'specific' → as escolhidas que existem/estão ativas;
  //  - 'any'      → [] (a arena atribui automaticamente uma quadra livre).
  const effectiveCourtIds = useMemo(() => {
    if (modoSelecao) {
      return Array.from(new Set(celulasEscolhidas.map((c) => c.court_id).filter(Boolean)));
    }
    if (activeCourts.length === 0) return [];
    if (courtMode === 'all') return availableCourtsForSlots(activeCourts, candidateSlots, existingBookings, allSchedules);
    if (courtMode === 'specific') return selectedCourtIds.filter((id) => activeCourts.some((c) => c.id === id));
    return [];
  }, [modoSelecao, celulasEscolhidas, courtMode, selectedCourtIds, activeCourts, candidateSlots, existingBookings, allSchedules]);
  const isMultiCourt = effectiveCourtIds.length > 1;
  // Quantas quadras existem e quantas estão livres (para o resumo do modo 'all').
  const allFreeCount = useMemo(() => {
    if (candidateSlots.length === 0) return activeCourts.length;
    return availableCourtsForSlots(activeCourts, candidateSlots, existingBookings, allSchedules).length;
  }, [activeCourts, candidateSlots, existingBookings, allSchedules]);
  // Quadras ocupadas nos horários escolhidos (para marcar disponível/reservada
  // no modo "Específicas").
  const busyCourtIds = useMemo(() => new Set(
    unavailableCourtsForSlots(activeCourts.map((c) => c.id), candidateSlots, existingBookings, allSchedules),
  ), [activeCourts, candidateSlots, existingBookings, allSchedules]);

  // Validação em tempo real do slot (apenas SINGLE). Em 'any', o conflito é
  // tratado por hasConflict (atribuição automática). Com quadras escolhidas,
  // valida CADA uma (todas precisam estar dentro da janela e livres).
  const singleValidation = useMemo(() => {
    // No modo confirmação a escolha veio da grade, que já só oferece horário
    // livre — e o serviço revalida tudo antes de gravar.
    if (modoSelecao) return { ok: true };
    if (kind !== BOOKING_KIND.SINGLE) return { ok: true };
    if (!single.date || !normalizeTime(single.start) || !normalizeTime(single.end)) {
      return { ok: false, reason: 'incomplete', message: t('Preencha data e horários.') };
    }
    if (effectiveCourtIds.length === 0) return { ok: true };
    for (const cid of effectiveCourtIds) {
      const v = validateBookingRequest({
        date: single.date, start_time: single.start, end_time: single.end,
        court_id: cid, existingBookings, court_schedules: schedulesForCourt(cid),
      });
      if (!v.ok) {
        const name = activeCourts.find((c) => c.id === cid)?.name;
        return { ok: false, message: effectiveCourtIds.length > 1 && name ? `${name}: ${v.message}` : v.message };
      }
    }
    return { ok: true };
  }, [modoSelecao, kind, single, effectiveCourtIds, schedulesForCourt, existingBookings, activeCourts]);

  // Disponibilidade do dia (apenas SINGLE com data e UMA quadra escolhida)
  const dayAvailability = useMemo(() => {
    if (kind !== BOOKING_KIND.SINGLE || !single.date || effectiveCourtIds.length !== 1) return null;
    return getCourtAvailabilityForDate({
      date: single.date,
      court_schedules: schedulesForCourt(effectiveCourtIds[0]),
      existingBookings,
      duration: 60,
    });
  }, [kind, single.date, effectiveCourtIds, schedulesForCourt, existingBookings]);

  const estimate = useMemo(() => {
    if (modoSelecao) {
      const primeira = celulasEscolhidas[0];
      if (!primeira) return null;
      return resolveArenaPrice(arena, {
        date: primeira.date, weekday: weekdayOf(primeira.date),
        time: primeira.start, clientId: user?.uid,
      });
    }
    if (kind === BOOKING_KIND.SINGLE) {
      if (!single.date) return null;
      return resolveArenaPrice(arena, { date: single.date, weekday: weekdayOf(single.date), time: single.start, clientId: user?.uid });
    }
    return resolveArenaPrice(arena, { weekday: Number(recurring.weekday), time: recurring.start, clientId: user?.uid });
  }, [modoSelecao, celulasEscolhidas, kind, single, recurring, arena, user?.uid]);

  const confirmedBookings = useMemo(
    () => existingBookings.filter((booking) => booking.status === BOOKING_STATUS.CONFIRMED),
    [existingBookings],
  );

  const upcomingConfirmedSlots = useMemo(
    () => sortSlots(confirmedBookings.flatMap((booking) => bookingSlots(booking))).slice(0, 8),
    [confirmedBookings],
  );

  // Conflito POR-QUADRA:
  //  - quadras escolhidas (específicas/todas): conflito se QUALQUER uma delas
  //    não estiver livre para todos os slots (todas precisam ser reserváveis);
  //  - "qualquer disponível": só há conflito se NENHUMA quadra estiver livre;
  //  - sem quadras cadastradas: cai no conflito por horário.
  const hasConflict = useMemo(() => {
    if (candidateSlots.length === 0) return false;
    if (effectiveCourtIds.length > 0) {
      return unavailableCourtsForSlots(effectiveCourtIds, candidateSlots, existingBookings, allSchedules).length > 0;
    }
    if (activeCourts.length === 0) {
      const cand = candidateSlots.map((s) => ({ ...s, court_id: null }));
      return checkBookingConflict(cand, existingBookings).hasConflict;
    }
    return !pickAvailableCourtForSlots(activeCourts, candidateSlots, existingBookings, allSchedules);
  }, [candidateSlots, effectiveCourtIds, existingBookings, activeCourts, allSchedules]);

  /** Modo confirmação: um pedido só, com tudo o que foi escolhido. */
  async function enviarSelecao() {
    const podeConvidar = totalReservas === 1;
    const instantaneaOk = isInstant && totalReservas === 1 && semanas === 1;
    try {
      await createFromSelection.mutateAsync({
        arena,
        input: {
          groups: gruposDaSelecao,
          sport,
          kind: semanas > 1 ? BOOKING_KIND.RECURRING : BOOKING_KIND.SINGLE,
          recurrence: describableRecurrence(sortSelection(selection), semanas),
          notes,
          // O serviço recalcula por reserva; isto é o fallback para arena sem
          // tabela de preço — e, mesmo assim, já vai como TOTAL. Zero não é
          // preço: arena sem tabela grava `null`, que a tela lê como
          // "Sob consulta".
          proposed_price: totalDaSelecao?.total > 0 ? totalDaSelecao.total : null,
          invitees: podeConvidar ? invitees : [],
          is_instant: instantaneaOk,
          payment_method: instantaneaOk ? paymentMethod : null,
          // 🐞 (2026-09-25) O cupom era conferido e mostrado como "aplicado",
          // mas nunca ENVIADO: a reserva era gravada com o preço cheio e o uso
          // nunca era contado. O serviço reconfere contra o banco — daqui vai
          // só o código.
          coupon_code: cupom?.code || null,
          // O código de quem indicou: vai pendente, a arena confere ao confirmar.
          referral_code: codigoIndicacao,
        },
      });
      toast.success(
        instantaneaOk
          ? t('Reserva confirmada! Compareça no horário marcado.')
          : totalReservas > 1
            ? t('Solicitação enviada — {totalReservas} reservas. A arena vai responder em breve.', { totalReservas })
            : t('Solicitação enviada! A arena vai responder em breve.'),
      );
      _onOpenChange(false);
    } catch (err) {
      toast.error(err?.message || t('Não foi possível solicitar a reserva.'));
    }
  }

  async function handleSubmit() {
    if (modoSelecao) return enviarSelecao();
    try {
      if (kind === BOOKING_KIND.SINGLE && !singleValidation.ok) {
        toast.error(singleValidation.message);
        return;
      }
      if (courtMode === 'specific' && activeCourts.length > 0 && effectiveCourtIds.length === 0) {
        toast.error(t('Marque ao menos uma quadra disponível.'));
        return;
      }
      if (courtMode === 'all' && activeCourts.length > 0 && effectiveCourtIds.length === 0) {
        toast.error(t('Nenhuma quadra livre nos horários escolhidos.'));
        return;
      }
      const instantEligible = isInstant && !isMultiCourt;
      if (instantEligible && kind === BOOKING_KIND.SINGLE) {
        const instantCourtId = effectiveCourtIds[0] || null;
        const instant = canBeInstantBooking(
          {
            date: single.date,
            start_time: single.start,
            end_time: single.end,
            court_id: instantCourtId,
            proposed_price: estimate?.price ?? null,
            payment_method: paymentMethod,
          },
          arena,
          existingBookings,
          schedulesForCourt(instantCourtId),
        );
        if (!instant.ok) {
          toast.error(instant.message);
          return;
        }
      }
      if (hasConflict) {
        toast.error(t('Há conflito com uma reserva já confirmada. Escolha outro horário.'));
        return;
      }
      // Convites só quando a reserva é de UMA quadra (dividir a quadra).
      const canInvite = !isMultiCourt && kind === BOOKING_KIND.SINGLE;
      const inviteesToSend = canInvite ? invitees : [];
      let input;
      if (kind === BOOKING_KIND.RECURRING) {
        input = { kind, recurring, court_ids: effectiveCourtIds, notes, proposed_price: estimate?.price ?? null };
      } else if (kind === 'multi') {
        input = { kind: 'multi', slots: candidateSlots, court_ids: effectiveCourtIds, notes, proposed_price: estimate?.price ?? null };
      } else {
        input = {
          kind, ...single, court_ids: effectiveCourtIds, notes,
          is_instant: instantEligible,
          payment_method: instantEligible ? paymentMethod : null,
          proposed_price: estimate?.price ?? null,
          invitees: inviteesToSend,
        };
      }
      await createBooking.mutateAsync({ arena, input: { ...input, sport } });
      toast.success(
        isMultiCourt
          ? t('Solicitação enviada para {length} quadras! A arena vai responder em breve.', { length: effectiveCourtIds.length })
          : instantEligible
            ? t('Reserva instantânea confirmada! Compareça no horário marcado.')
            : t('Solicitação enviada! A arena vai responder em breve.'),
      );
      _onOpenChange(false);
    } catch (err) {
      toast.error(err?.message || t('Não foi possível solicitar a reserva.'));
    }
  }

  return (
    <Dialog open={_open} onOpenChange={_onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{modoSelecao ? t('Confirmar reserva') : t('Reservar em {name}', { name: arena.name })}</DialogTitle>
          <DialogDescription>
            {modoSelecao
              ? t('Confira o que você escolheu e diga se repete toda semana. A arena confirma o valor.')
              : t('Escolha um horário avulso ou recorrente. A arena confirma o valor.')}
          </DialogDescription>
        </DialogHeader>

        {disponibilidadeIncerta && (
          <p role="alert" className="rounded-2xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            {t('Não deu para conferir a disponibilidade agora — um horário pode aparecer livre sem estar. Ao enviar, a arena confere de novo. ')}
            <button type="button" className="font-bold underline" onClick={reconferirDisponibilidade}>
              {t('Conferir de novo')}
            </button>
          </p>
        )}

        <div className="space-y-4">
          {/* CONFIRMAÇÃO: o que foi escolhido, sem re-perguntar nada. */}
          {modoSelecao && (
            <div className="rounded-2xl border border-gray-200 bg-paper p-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[10px] font-bold uppercase tracking-widest text-gray-500">{t('Sua escolha')}</p>
                {sport && <SportBadges sports={[sport]} />}
              </div>
              <ul className="mt-2 space-y-1.5">
                {resumoSelecao.porQuadra.map((q) => (
                  <li key={q.court_id || 'qualquer'} className="text-sm text-ink">
                    <strong>{q.nome}</strong>
                    <span className="text-gray-600">
                      {' · '}
                      {Array.from(new Set(q.slots.map((sl) => `${sl.start}–${sl.end}`))).join(', ')}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-gray-500">
                {resumoSelecao.datas.length === 1
                  ? resumoSelecao.datas[0]
                  : t('{length} datas: {valor} até {valor2}', { length: resumoSelecao.datas.length, valor: resumoSelecao.datas[0], valor2: resumoSelecao.datas[resumoSelecao.datas.length - 1] })}
                {' · '}
                {Math.round((resumoSelecao.minutos / 60) * 10) / 10}{t('h no total')}
                {totalReservas > 1 && t(' · {n} reservas', { n: totalReservas })}
              </p>
            </div>
          )}

          {/* CONFIRMAÇÃO: a única pergunta que sobra sobre "quando". */}
          {modoSelecao && (
            <div className="space-y-2">
              <Label className="text-xs">{t('Repete?')}</Label>
              <div className="flex gap-2">
                {[
                  { v: 1, label: t('Só neste dia') },
                  { v: 4, label: t('Toda semana') },
                ].map(({ v, label }) => {
                  const ativo = v === 1 ? semanas === 1 : semanas > 1;
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => setSemanas(v)}
                      className={cn(
                        'flex-1 rounded-md border px-3 py-2 text-sm font-medium transition-colors',
                        ativo ? 'border-ink bg-ink text-white' : 'border-gray-200 text-gray-500 hover:bg-paper',
                      )}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              {semanas > 1 && (
                <div className="flex flex-wrap items-end gap-2">
                  <div>
                    <Label htmlFor="brd-semanas" className="text-xs">{t('Por quantas semanas')}</Label>
                    <V2NumberInput
                      compacto
                      id="brd-semanas"
                      min={2} max={RECURRENCE_MAX_WEEKS}
                      value={semanas}
                      onChange={(e) => setSemanas(Math.max(2, Math.min(RECURRENCE_MAX_WEEKS, Number(e.target.value) || 2)))}
                      rotulo={t('Por quantas semanas')}
                      className="mt-1 w-44"
                    />
                  </div>
                  <p className="pb-2 text-[11px] text-gray-500">
                    {t('O mesmo horário, toda semana, a partir deste dia.')}
                  </p>
                </div>
              )}
            </div>
          )}

          {!modoSelecao && (
          <div className="flex gap-2">
            {[
              { k: BOOKING_KIND.SINGLE, label: t('Avulso') },
              { k: BOOKING_KIND.RECURRING, label: t('Recorrente (semanal)') },
            ].map(({ k, label }) => (
              <button
                key={k}
                type="button"
                onClick={() => setKind(k)}
                className={cn(
                  'flex-1 rounded-md border px-3 py-2 text-sm font-medium transition-colors',
                  kind === k ? 'border-ink bg-ink text-white' : 'border-gray-200 text-gray-500 hover:bg-paper',
                )}
              >
                {label}
              </button>
            ))}
          </div>
          )}

          {(modoSelecao
            ? supportsInstant && totalReservas === 1 && semanas === 1
            : kind === BOOKING_KIND.SINGLE && supportsInstant && !isMultiCourt) && (
            <div className="space-y-2">
              <Label className="text-xs">{t(INSTANT_BOOKING_LABELS.TITLE)}</Label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setIsInstant(false)}
                  className={cn(
                    'rounded-2xl border p-3 text-left transition-colors',
                    !isInstant ? 'border-ink bg-ink text-white' : 'border-gray-200 bg-paper hover:border-gray-300',
                  )}
                >
                  <div className="text-sm font-bold">{t(INSTANT_BOOKING_LABELS.REQUEST.title)}</div>
                  <div className={cn('mt-1 text-xs', !isInstant ? 'text-white/80' : 'text-gray-500')}>
                    {t(INSTANT_BOOKING_LABELS.REQUEST.description)}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setIsInstant(true)}
                  className={cn(
                    'rounded-2xl border p-3 text-left transition-colors',
                    isInstant ? 'border-green-500 bg-green-500 text-white' : 'border-gray-200 bg-paper hover:border-green-300',
                  )}
                >
                  <div className="text-sm font-bold">⚡ {t(INSTANT_BOOKING_LABELS.INSTANT.title)}</div>
                  <div className={cn('mt-1 text-xs', isInstant ? 'text-white/90' : 'text-gray-500')}>
                    {t(INSTANT_BOOKING_LABELS.INSTANT.description)}
                  </div>
                </button>
              </div>
              {isInstant && (
                <div className="space-y-1">
                  <Label className="text-xs">{t('Forma de pagamento')}</Label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    {Object.entries({
                      pix: t('PIX (QR/código)'),
                      credit_card: t('Cartão de crédito'),
                      debit_card: t('Cartão de débito'),
                      cash: 'Dinheiro (na arena)',
                    }).map(([v, l]) => (
                      <option key={v} value={v}>{l}</option>
                    ))}
                  </select>
                  <p className="text-[10px] text-gray-400">
                    {t('Pagamento é registrado mas a confirmação na arena é manual (PIX por QR/código ou dinheiro na hora).')}
                  </p>
                </div>
              )}
            </div>
          )}

          {!modoSelecao && esportesDaArena.length > 1 && (
            <div className="space-y-2">
              <Label className="text-xs">{t('Esporte')}</Label>
              <SportPicker multiple={false} options={esportesDaArena} value={sport} onChange={(id) => { setEsporte(id); setSelectedCourtIds([]); }} label={t('Esporte da reserva')} />
            </div>
          )}

          {!modoSelecao && activeCourts.length > 0 && (
            <div className="space-y-2">
              <Label className="text-xs">{playsOnTable(sport) ? t('Mesas') : t('Quadras')}</Label>
              <div className="flex flex-wrap gap-2">
                {[
                  { m: 'any', label: t('Qualquer disponível') },
                  { m: 'specific', label: t('Específicas') },
                  { m: 'all', label: t('Todas ({allFreeCount}/{length})', { allFreeCount, length: activeCourts.length }) },
                ].map(({ m, label }) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => { setCourtMode(m); if (m !== 'specific') setSelectedCourtIds([]); }}
                    className={cn(
                      'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
                      courtMode === m ? 'border-ink bg-ink text-white' : 'border-gray-200 text-gray-500 hover:bg-paper',
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {courtMode === 'specific' && (
                <div className="grid grid-cols-2 gap-1.5">
                  {activeCourts.map((c) => {
                    const checked = selectedCourtIds.includes(c.id);
                    const busy = candidateSlots.length > 0 && busyCourtIds.has(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        disabled={busy}
                        onClick={() => setSelectedCourtIds((prev) => (checked ? prev.filter((id) => id !== c.id) : [...prev, c.id]))}
                        className={cn(
                          'flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm transition-colors',
                          busy ? 'cursor-not-allowed border-gray-100 bg-gray-50 text-gray-400'
                            : checked ? 'border-ink bg-ink/5 text-ink' : 'border-gray-200 text-gray-600 hover:bg-paper',
                        )}
                      >
                        <span className={cn('flex h-4 w-4 shrink-0 items-center justify-center rounded border', checked && !busy ? 'border-ink bg-ink text-white' : 'border-gray-300')}>
                          {checked && !busy && <Check className="h-3 w-3" />}
                        </span>
                        <span className="min-w-0 flex-1 truncate">{c.name}</span>
                        {busy && <span className="shrink-0 text-[9px] font-bold uppercase text-red-500">{t('Reservada')}</span>}
                      </button>
                    );
                  })}
                </div>
              )}
              <p className="text-[11px] text-gray-400">
                {courtMode === 'all'
                  ? (allFreeCount > 0
                      ? tn(allFreeCount, '{n} de {total} quadra(s) livre(s) será reservada — uma reserva por quadra.', '{n} de {total} quadra(s) livre(s) serão reservadas — uma reserva por quadra.', { total: activeCourts.length })
                      : t('Nenhuma quadra livre nos horários escolhidos.'))
                  : courtMode === 'specific'
                    ? (selectedCourtIds.length > 0
                        ? t('{length} quadra(s) selecionada(s) — uma reserva por quadra.', { length: selectedCourtIds.length })
                        : t('Marque uma ou mais quadras (as reservadas ficam desabilitadas).'))
                    : t('A arena atribui automaticamente uma quadra livre.')}
              </p>
            </div>
          )}

          {modoSelecao ? null : kind === BOOKING_KIND.SINGLE ? (
            <div className="space-y-2">
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-3 sm:col-span-1">
                  <Label className="text-xs">{t('Data')}</Label>
                  <Input type="date" value={single.date} onChange={(e) => setSingle((s) => ({ ...s, date: e.target.value }))} />
                </div>
                <div>
                  <Label className="text-xs">{t('Início')}</Label>
                  <Input type="time" value={single.start} onChange={(e) => setSingle((s) => ({ ...s, start: e.target.value }))} />
                </div>
                <div>
                  <Label className="text-xs">{t('Fim')}</Label>
                  <Input type="time" value={single.end} onChange={(e) => setSingle((s) => ({ ...s, end: e.target.value }))} />
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs">{t('Dia da semana')}</Label>
                <select
                  value={recurring.weekday}
                  onChange={(e) => setRecurring((s) => ({ ...s, weekday: Number(e.target.value) }))}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  {WEEKDAY_LABELS.map((label, i) => <option key={i} value={i}>{t(label)}</option>)}
                </select>
              </div>
              <div>
                <Label className="text-xs">{t('A partir de')}</Label>
                <Input type="date" value={recurring.fromDate} onChange={(e) => setRecurring((s) => ({ ...s, fromDate: e.target.value }))} />
              </div>
              <div>
                <Label className="text-xs">{t('Início')}</Label>
                <Input type="time" value={recurring.start} onChange={(e) => setRecurring((s) => ({ ...s, start: e.target.value }))} />
              </div>
              <div>
                <Label className="text-xs">{t('Fim')}</Label>
                <Input type="time" value={recurring.end} onChange={(e) => setRecurring((s) => ({ ...s, end: e.target.value }))} />
              </div>
              <div>
                <Label className="text-xs">{t('Nº de semanas')}</Label>
                <Input type="number" min="1" max="52" value={recurring.weeks} onChange={(e) => setRecurring((s) => ({ ...s, weeks: e.target.value }))} />
              </div>
            </div>
          )}

          {(modoSelecao
            ? totalReservas === 1
            : !isMultiCourt && kind === BOOKING_KIND.SINGLE) && (
            <div>
              <Label className="text-xs">{t('Convidar participantes (opcional)')}</Label>
              <div className="mt-1">
                <AthleteMultiPicker value={invitees} onChange={setInvitees} exclude={[user?.uid]} placeholder={t('Buscar atleta para dividir a quadra…')} />
              </div>
              <p className="mt-1 text-[11px] text-gray-400">
                {t('Os convidados recebem um convite para dividir a quadra e o valor. Convites valem para reservas de uma quadra.')}
              </p>
            </div>
          )}

          <div>
            <Label className="text-xs">{t('Observações')}</Label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              maxLength={600}
              placeholder={t('Alguma preferência de quadra, forma de pagamento, etc.')}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>

          {candidateSlots.length > 0 && (
            <div className="rounded-[1rem] border border-gray-100 bg-white/75 p-3">
              <div className="text-xs font-semibold uppercase tracking-[0.16em] text-gray-400">{t('Prévia da agenda solicitada')}</div>
              <div className="mt-2 flex flex-wrap gap-2">
                {candidateSlots.slice(0, 8).map((slot) => (
                  <span key={`${slot.date}_${slot.start}`} className="rounded-full border border-gray-100 bg-paper px-3 py-1 text-xs text-gray-600">
                    {slotLabel(slot)}
                  </span>
                ))}
                {candidateSlots.length > 8 && (
                  <span className="rounded-full border border-gray-100 bg-paper px-3 py-1 text-xs text-gray-600">
                    {t('+{n} horário(s)', { n: candidateSlots.length - 8 })}
                  </span>
                )}
              </div>
            </div>
          )}

          {hasConflict && (
            <PlatformNotice className="border-amber-300 bg-amber-50/85 text-amber-950">
              {t('Já existe reserva confirmada em conflito com parte dessa solicitação. Ajuste data ou horário antes de continuar.')}
            </PlatformNotice>
          )}

          {kind === BOOKING_KIND.SINGLE && !singleValidation.ok && singleValidation.message && (
            <PlatformNotice className="border-rose-300 bg-rose-50/85 text-rose-950">
              {singleValidation.message}
            </PlatformNotice>
          )}

          {kind === BOOKING_KIND.SINGLE && dayAvailability && dayAvailability.free.length > 0 && (
            <div className="rounded-[1rem] border border-green-100 bg-green-50/60 p-3">
              <div className="text-xs font-semibold uppercase tracking-[0.16em] text-green-700">
                {t('Horários livres na data ({length} janela(s) com 60+ min)', { length: dayAvailability.free.length })}
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {dayAvailability.free.slice(0, 8).map((slot, i) => (
                  <button
                    type="button"
                    key={`free_${i}`}
                    onClick={() => {
                      // Sugere 1h dentro da primeira janela livre
                      const start = slot.start;
                      const startMin = Number(start.split(':')[0]) * 60 + Number(start.split(':')[1]);
                      const endMin = Math.min(startMin + 60, Number(slot.end.split(':')[0]) * 60 + Number(slot.end.split(':')[1]));
                      const endH = String(Math.floor(endMin / 60)).padStart(2, '0');
                      const endM = String(endMin % 60).padStart(2, '0');
                      setSingle((s) => ({ ...s, start, end: `${endH}:${endM}` }));
                    }}
                    className="rounded-full border border-green-200 bg-white px-3 py-1 text-xs font-semibold text-green-800 hover:bg-green-100"
                  >
                    {slot.start}–{slot.end}
                  </button>
                ))}
              </div>
            </div>
          )}

          {upcomingConfirmedSlots.length > 0 && (
            <div className="rounded-[1rem] border border-gray-100 bg-paper p-3">
              <div className="text-xs font-semibold uppercase tracking-[0.16em] text-gray-400">{t('Próximos horários já confirmados')}</div>
              <div className="mt-2 flex flex-wrap gap-2">
                {upcomingConfirmedSlots.map((slot) => (
                  <span key={`confirmed_${slot.date}_${slot.start}`} className="rounded-full border border-gray-100 bg-white/75 px-3 py-1 text-xs text-gray-600">
                    {slotLabel(slot)}
                  </span>
                ))}
              </div>
            </div>
          )}

          {modoSelecao ? (
            totalDaSelecao && totalDaSelecao.total > 0 && (
              <div className="rounded-lg bg-acid/10 p-3 text-sm text-ink">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-bold">{t('Total estimado')}</span>
                  <strong className="font-display text-lg">{formatPrice(totalDaSelecao.total)}</strong>
                </div>
                <p className="mt-0.5 text-xs text-ink/70">
                  {priceWithDurationText(totalDaSelecao.total, totalDaSelecao.horas, totalDaSelecao.taxas)}
                  {totalReservas > 1 && t(' · {n} reservas', { n: totalReservas })}
                  {t(' · a arena confirma o valor final')}
                </p>

                {isOn(ARENA_MODULE_ID.MARKETING_COUPONS) && (
                  <div className="mt-3 border-t border-ink/10 pt-2.5">
                    <label htmlFor="cupom" className="text-xs font-bold uppercase tracking-wider text-ink/60">
                      {t('Tem um cupom?')}
                    </label>
                    <div className="mt-1 flex gap-2">
                      <input
                        id="cupom"
                        value={cupomDigitado}
                        onChange={(e) => { setCupomDigitado(e.target.value); setCupom(null); setCupomErro(''); }}
                        placeholder={t('CÓDIGO')}
                        maxLength={30}
                        className="h-9 min-w-0 flex-1 rounded-xl border border-ink/15 bg-paper-pure px-3 text-sm uppercase"
                      />
                      <Button
                        type="button" size="sm" variant="outline"
                        disabled={conferindoCupom || !cupomDigitado.trim()}
                        onClick={() => conferirCupom()}
                      >
                        {conferindoCupom ? t('Conferindo…') : t('Aplicar')}
                      </Button>
                    </div>
                    {promocoes.length > 0 && !cupom && (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-ink/50">{t('Promoções:')}</span>
                        {promocoes.slice(0, 3).map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            disabled={conferindoCupom}
                            onClick={() => { setCupomDigitado(p.code); conferirCupom(p.code); }}
                            className="rounded-full border border-dashed border-ink/30 bg-paper-pure px-2.5 py-1 text-xs font-bold text-ink hover:border-ink disabled:opacity-50"
                            title={p.description || p.label}
                          >
                            {p.label}
                          </button>
                        ))}
                      </div>
                    )}
                    {cupomErro && <p className="mt-1 text-xs text-red-700">{cupomErro}</p>}
                    {cupom && !cupomErro && (
                      <p className="mt-1 text-xs font-bold text-green-700">{t('Cupom aplicado.')}</p>
                    )}
                  </div>
                )}

                {beneficioDeMembro && (
                  <div className="mt-3 border-t border-ink/10 pt-2.5">
                    <p className="text-xs font-bold uppercase tracking-wider text-ink/60">
                      {t('O seu preço')}
                    </p>
                    <ul className="mt-1 space-y-0.5">
                      {beneficioDeMembro.linhas.map((l) => (
                        <li key={l.label} className="flex justify-between gap-3 text-xs text-ink/80">
                          <span>{l.label}</span>
                          <span>{formatPrice(l.value)}</span>
                        </li>
                      ))}
                    </ul>
                    <div className="mt-1.5 flex items-baseline justify-between gap-2">
                      <span className="text-sm font-bold">{t('Você paga')}</span>
                      <strong className="font-display text-lg">
                        {formatPrice(beneficioDeMembro.total)}
                      </strong>
                    </div>
                    <p className="mt-0.5 text-[11px] leading-4 text-ink/60">
                      {t('Horas de pacote e saldo só são descontados quando a arena confirmar.')}
                    </p>
                  </div>
                )}
              </div>
            )
          ) : estimate && (
            <div className="rounded-lg bg-acid/10 p-3 text-sm text-ink">
              {t('Estimativa:')} <strong>{formatPrice(estimate.price)}</strong>
              <span className="text-ink/70"> · {t('{label} (por horário; a arena confirma o valor final)', { label: estimate.label })}</span>
            </div>
          )}

          {modoSelecao && ofereceIndicacao && (
            <BookingReferralField
              value={indicacaoDigitada}
              onChange={setIndicacaoDigitada}
              problem={problemaIndicacao}
              friendReward={referralFriendReward(programaIndicacao)}
            />
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => _onOpenChange(false)}>{t('Cancelar')}</Button>
          {modoSelecao ? (
            <Button onClick={handleSubmit} data-dica="reserva-confirmar" disabled={createFromSelection.isPending || celulasEscolhidas.length === 0 || (ofereceIndicacao && Boolean(problemaIndicacao))}>
              {createFromSelection.isPending
                ? t('Enviando…')
                : totalReservas > 1 ? t('Solicitar {totalReservas} reservas', { totalReservas }) : t('Solicitar reserva')}
            </Button>
          ) : (
            <Button onClick={handleSubmit} data-dica="reserva-confirmar" disabled={createBooking.isPending || hasConflict || candidateSlots.length === 0 || (kind === BOOKING_KIND.SINGLE && !singleValidation.ok) || (courtMode !== 'any' && activeCourts.length > 0 && effectiveCourtIds.length === 0)}>
              {createBooking.isPending ? t('Enviando…') : (isMultiCourt ? t('Solicitar {length} reservas', { length: effectiveCourtIds.length }) : t('Solicitar reserva'))}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
