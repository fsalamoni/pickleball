/**
 * Serviço de reservas (bookings) da arena.
 *
 * Fluxo: o atleta solicita (avulsa ou recorrente) → a arena negocia valor →
 * confirma/recusa → marca pagamento → conclui. Cada transição notifica a outra
 * parte. Sem gateway de pagamento no cliente: o pagamento é acompanhado por
 * status manual (a cobrança/repasse real dependerá da fundação server-side).
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  query,
  where,
  serverTimestamp,
} from 'firebase/firestore';
import { db, auth, functions } from '@/core/config/firebase';
import { httpsCallable } from 'firebase/functions';
import { logger } from '@/core/lib/logger';
import { createAuditLog } from '@/core/services/auditService';
import { notifyUsers, NOTIFICATION_TYPE } from '@/core/services/notificationService';
import { ARENA_COLLECTIONS, BOOKING_STATUS, BOOKING_KIND, PAYMENT_STATUS, BOOKING_STATUS_LABELS } from '../domain/constants.js';
import { expandRecurring, isValidSlot, canTransition, weekdayOf } from '../domain/booking.js';
import {
  validateBookingRequest, checkBookingConflict,
  checkUnavailabilityConflict, unavailabilityConflictMessage,
} from '../domain/booking_conflict.js';
import { canBeInstantBooking, getInitialBookingStatus } from '../domain/instant_booking.js';
import {
  pickAvailableCourt,
  pickAvailableCourtForSlots,
  activeCourts,
  unavailableCourtsForSlots,
} from '../domain/court_assignment.js';
import { buildParticipants, ownerIds, invitedIds } from '../domain/shared_booking.js';
import { totalBookingPrice } from '../domain/pricing.js';
import { courtsForSport, bookingSportField } from '../domain/bookingSport.js';
import { sportOf, sportsOf } from '@/core/domain/sports';
import { listArenaCourtSchedules, listArenaCourts } from './arenaService.js';
import { arenaOccupancy } from './arenaOccupancy.js';
import { memberBookingPrice, planPackageConsumption, pointsForBooking, applyPackageUse } from '../domain/memberBenefit.js';
import { getMemberContext, consumeMemberBenefit } from './membersService.js';
import { validateCouponCode, registrarUsoDeCupom } from './marketingService.js';
import { applyBookingReferral } from './bookingReferralService.js';
import { BOOKING_REFERRAL_STATUS, normalizeReferralCode, referralCodeProblem } from '../domain/marketing.js';
import { listArenaManagerIds } from './arenaService.js';
import { t, tx } from '@/core/i18n';

const COL = ARENA_COLLECTIONS;

function str(v) {
  return String(v ?? '').trim();
}
function displayName(user, profile) {
  return profile?.platform_name || profile?.full_name || user?.displayName || user?.email || 'Atleta';
}
/** O aviso do pedido de reserva à arena (avulso/recorrente, uma/várias quadras). */
function pedidoDeReservaMsg(p) {
  if (p.recorrente) {
    return p.quadras > 1
      ? tx('{nome} solicitou {n} horários (recorrente) ({quadras} quadras). Toque para responder.', p)
      : tx('{nome} solicitou {n} horários (recorrente). Toque para responder.', p);
  }
  return p.quadras > 1
    ? tx('{nome} solicitou {data} {inicio} ({quadras} quadras). Toque para responder.', p)
    : tx('{nome} solicitou {data} {inicio}. Toque para responder.', p);
}

/** O título do aviso de mudança de status da reserva (uma chave por status). */
function reservaStatusTitulo(status, arena) {
  const p = { arena };
  switch (status) {
    case BOOKING_STATUS.REQUESTED: return tx('Reserva solicitada — "{arena}"', p);
    case BOOKING_STATUS.NEGOTIATING: return tx('Reserva em negociação — "{arena}"', p);
    case BOOKING_STATUS.CONFIRMED: return tx('Reserva confirmada — "{arena}"', p);
    case BOOKING_STATUS.DECLINED: return tx('Reserva recusada — "{arena}"', p);
    case BOOKING_STATUS.CANCELLED: return tx('Reserva cancelada — "{arena}"', p);
    case BOOKING_STATUS.COMPLETED: return tx('Reserva concluída — "{arena}"', p);
    default: return tx('Reserva atualizada — "{arena}"', p);
  }
}

function num(v) {
  if (v === '' || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, n) : null;
}

/**
 * O preço a GRAVAR numa reserva: a soma de todos os horários DELA.
 *
 * Existe porque as telas mandavam `resolveArenaPrice(...).price` — que é o
 * valor **por hora**. Uma reserva de três horas chegava à arena valendo uma, e
 * o mesmo número errado reaparecia na lista de reservas do dia. O erro não era
 * de exibição: era o número gravado.
 *
 * Quem grava confere: a tela pode estimar, mas o valor do documento sai daqui,
 * com a quadra e os horários REAIS daquela reserva. O número enviado pela tela
 * só vale quando a arena não tem tabela de preço (total zero) — aí é o que
 * alguém digitou, e não cabe descartar.
 */
function precoDaReserva(arena, { courtId, slots, clientId, enviadoPelaTela }) {
  const { total } = totalBookingPrice(arena, { courtId, slots, clientId });
  if (total > 0) return Math.round(total * 100) / 100;
  return num(enviadoPelaTela);
}

/**
 * O preço com o benefício do membro — e o REGISTRO de como ele foi formado.
 *
 * O benefício existia no papel (nível dá desconto, pacote dá horas, carteira
 * tem saldo) e **não chegava à reserva**: o valor gravado saía de
 * `totalBookingPrice`, que não conhece membro. Desconto que não desconta é uma
 * promessa que a arena descobre quebrada quando o cliente reclama.
 *
 * Aqui a tela ESTIMA e o serviço CONFERE — a mesma regra que já vale para o
 * preço de tabela. E o detalhamento vai gravado junto (`member_benefit`),
 * porque um valor abaixo da tabela sem explicação vira dúvida dos dois lados
 * do balcão.
 *
 * O que este cálculo NÃO faz é CONSUMIR: horas e saldo só saem na
 * confirmação. Queimar pacote num pedido que a arena ainda pode recusar seria
 * cobrar por um jogo que não vai acontecer.
 */
function precoComBeneficio(arena, { courtId, slots, clientId, enviadoPelaTela }, ctx) {
  const tabela = precoDaReserva(arena, { courtId, slots, clientId, enviadoPelaTela });
  // Sem membro E sem cupom não há o que abater — o preço é o de tabela.
  if (!ctx?.member && !ctx?.coupon) return { price: tabela, benefit: null };

  const r = memberBookingPrice(arena, { courtId, slots, clientId }, {
    member: ctx.member, tiers: ctx.tiers, packages: ctx.packages, wallet: ctx.wallet,
    coupon: ctx.coupon,
  });
  // Sem preço de tabela (arena "sob consulta") não há o que abater.
  if (r.table <= 0) return { price: tabela, benefit: null };

  return {
    price: r.total,
    benefit: {
      table_price: r.table,
      tier_id: r.tier?.id || null,
      tier_name: r.tier?.name || null,
      discount_pct: r.discountPct,
      discount_value: r.discountValue,
      package_hours: r.packageHours,
      package_value: r.packageValue,
      package_plan: planPackageConsumption(ctx.packages, r.packageHours),
      coupon_code: r.couponCode,
      coupon_id: r.couponValue > 0 ? (ctx.coupon?.id || null) : null,
      coupon_value: r.couponValue,
      wallet_value: r.walletValue,
      applied_at: null,
    },
  };
}

/**
 * O contexto de membro desta pessoa nesta arena. Nunca derruba a reserva:
 * qualquer falha devolve o neutro e o preço sai o de tabela.
 */
async function contextoDeMembro(arenaId, uid, couponCode) {
  if (!arenaId || !uid) return null;
  const [ctx, cupom] = await Promise.all([
    getMemberContext(arenaId, uid).catch(() => null),
    // O cupom é RECONFERIDO aqui, contra o banco: o que veio da tela é um
    // palpite. Conferir só no navegador deixaria qualquer pessoa gravar um
    // desconto que a arena não criou.
    couponCode
      // O valor mínimo do cupom é conferido depois, contra o preço de tabela de
      // cada reserva (`memberBookingPrice`): aqui ainda não há valor.
      ? validateCouponCode(arenaId, couponCode, { userId: uid, amount: Number.MAX_SAFE_INTEGER }).then((r) => r.coupon && !r.error ? r.coupon : null).catch(() => null)
      : Promise.resolve(null),
  ]);
  return { ...(ctx || { member: null, tiers: undefined, packages: [], wallet: null }), coupon: cupom };
}

/**
 * O que sobra do contexto depois de uma reserva do pedido. Um pedido de várias
 * quadras grava vários documentos: sem descontar, cada um abateria as MESMAS
 * horas de pacote, o MESMO saldo e o MESMO cupom (que vale uma vez).
 */
export function contextoDepoisDe(ctx, benefit) {
  if (!ctx || !benefit) return ctx;
  const horas = Number(benefit.package_hours) || 0;
  const usado = Number(benefit.wallet_value) || 0;
  return {
    ...ctx,
    packages: horas > 0 ? applyPackageUse(ctx.packages, horas).packages : ctx.packages,
    wallet: ctx.wallet && usado > 0
      ? { ...ctx.wallet, balance: Math.max(0, (Number(ctx.wallet.balance) || 0) - usado) }
      : ctx.wallet,
    coupon: benefit.coupon_value > 0 ? null : ctx.coupon,
  };
}

/**
 * O código de indicação que o atleta digitou, pronto para ir na reserva — ou
 * `null`. Só a forma é conferida aqui (e o óbvio: não é o próprio código); o
 * código em si a ARENA confere na confirmação, porque o atleta não lê os
 * códigos dos outros. Vai numa reserva só do pedido: uma pessoa, uma
 * indicação.
 */
export function indicacaoDoPedido(input, uid) {
  const code = normalizeReferralCode(input?.referral_code);
  if (!code || referralCodeProblem(code, { userId: uid })) return null;
  return { code, status: BOOKING_REFERRAL_STATUS.PENDING, created_at_ms: Date.now() };
}

/**
 * O cupom é contabilizado quando a arena CONFIRMA — nunca no pedido.
 * Só o gestor pode escrever em `arena_coupons`, e é ele quem confirma.
 */
async function contabilizarCupom(booking, actor) {
  const id = booking?.member_benefit?.coupon_id;
  if (!id || !booking?.athlete_id) return;
  await registrarUsoDeCupom(id, booking.athlete_id);
  await createAuditLog({
    action: 'arena_coupon_used',
    actor,
    details: {
      arena_id: booking.arena_id,
      coupon_id: id,
      code: booking.member_benefit?.coupon_code || null,
      booking_id: booking.id,
    },
  });
}

/**
 * Os horários que a arena FECHOU — e que nenhuma reserva pode ocupar.
 *
 * QUATRO fontes, de propósito: os bloqueios gravados (`arena_unavailabilities`,
 * onde entram os que a arena marcou à mão, a cópia que o dia de jogo grava e a
 * que a ordem de manutenção grava) e três derivadas — os dias de jogo em si,
 * as VAGAS ABERTAS e as AULAS. A cópia é conveniência; a fonte é a entidade. Se
 * a cópia falhou por qualquer motivo, quem confere aqui ainda acerta — e é aqui
 * que a conferência importa, porque o formulário completo de reserva não passa
 * pelo calendário.
 *
 * A vaga aberta e a aula entraram pelo mesmo motivo: uma vaga publicada às 19h
 * na Quadra 1, ou uma aula marcada às 19h na Quadra 1, é a Quadra 1
 * comprometida às 19h. Sem isto, a arena vende o mesmo horário duas vezes e o
 * atleta chega para encontrar outra coisa na quadra dele.
 *
 * Nenhuma das leituras pode derrubar a reserva por si: falha de leitura volta
 * lista vazia, e o pedido segue o caminho antigo.
 */
async function bloqueiosDaArena(arenaId) {
  return arenaOccupancy(arenaId);
}

/** Recusa o pedido quando ele cai em cima de um bloqueio, dizendo qual. */
function recusarSeBloqueado(candidateSlots, bloqueios) {
  const { hasConflict, conflicts } = checkUnavailabilityConflict(candidateSlots, bloqueios);
  if (hasConflict) throw new Error(unavailabilityConflictMessage(conflicts));
}

/**
 * Cria uma solicitação de reserva.
 * @param input { kind, date, start, end, recurring:{weekday,start,end,weeks,fromDate}, notes, proposed_price }
 */
export async function createBooking(arena, user, profile, input) {
  if (!user?.uid) throw new Error(t('Usuário não autenticado.'));
  const kind = input.kind === BOOKING_KIND.RECURRING ? BOOKING_KIND.RECURRING : BOOKING_KIND.SINGLE;
  // 'multi' = vários horários avulsos selecionados no calendário (uma reserva
  // cobrindo múltiplos slots). Persistida como SINGLE com `slots` múltiplos.
  const isMultiSlot = input.kind === 'multi' && Array.isArray(input.slots) && input.slots.length > 0;

  let slots = [];
  let recurrence = null;
  if (kind === BOOKING_KIND.RECURRING) {
    recurrence = {
      weekday: Math.trunc(Number(input.recurring?.weekday)),
      start: str(input.recurring?.start),
      end: str(input.recurring?.end),
      weeks: Math.max(1, Math.min(52, Math.trunc(Number(input.recurring?.weeks) || 0))),
      fromDate: str(input.recurring?.fromDate),
    };
    slots = expandRecurring(recurrence);
    if (slots.length === 0) throw new Error(t('Preencha o dia da semana, os horários e o número de semanas.'));
  } else if (isMultiSlot) {
    slots = input.slots
      .map((s) => ({ date: str(s.date), start: str(s.start), end: str(s.end) }))
      .filter((s) => isValidSlot(s));
    if (slots.length === 0) throw new Error(t('Selecione ao menos um horário válido.'));
  } else {
    const slot = { date: str(input.date), start: str(input.start), end: str(input.end) };
    if (!isValidSlot(slot)) throw new Error(t('Preencha a data e um horário válido (fim depois do início).'));
    slots = [slot];
  }

  const bloqueios = await bloqueiosDaArena(arena.id);
  const existingBookings = await listArenaBookings(arena.id);
  const courts = await listArenaCourts(arena.id).catch(() => []);
  const allSchedules = await listArenaCourtSchedules(arena.id).catch(() => []);

  // ── Quadras-alvo ─────────────────────────────────────────────────────────
  // O solicitante pode reservar UMA quadra específica, VÁRIAS específicas ou
  // TODAS as quadras — e nesse caso CADA quadra vira uma reserva independente.
  // Sem escolha ("qualquer disponível"), o sistema atribui automaticamente uma
  // quadra livre para todos os slots. Resolver a(s) quadra(s) ANTES de validar
  // corrige o bug em que court_id nulo bloqueava o horário em TODAS as quadras.
  const actives = activeCourts(courts);
  const activeIdSet = new Set(actives.map((c) => c.id));

  // `court_ids` (array) tem prioridade; senão cai no `court_id` único
  // (retrocompat) ou no modo automático. Mantém só quadras ativas existentes,
  // deduplicadas e na ordem canônica.
  let explicitCourtIds = [];
  if (Array.isArray(input.court_ids)) {
    explicitCourtIds = input.court_ids.map((c) => str(c)).filter((c) => activeIdSet.has(c));
  } else if (str(input.court_id)) {
    explicitCourtIds = [str(input.court_id)].filter((c) => activeIdSet.has(c));
  }
  explicitCourtIds = actives.map((c) => c.id).filter((id) => explicitCourtIds.includes(id));

  let targetCourtIds;
  if (explicitCourtIds.length > 0) {
    // Específicas / todas: cada quadra precisa estar livre em TODOS os slots.
    const busy = unavailableCourtsForSlots(explicitCourtIds, slots, existingBookings, allSchedules);
    if (busy.length > 0) {
      const names = busy.map((id) => actives.find((c) => c.id === id)?.name || 'quadra').join(', ');
      throw new Error(
        explicitCourtIds.length > 1
          ? t('Estas quadras não estão livres no período escolhido: {names}. Ajuste o horário ou remova-as da seleção.', { names })
          : t('A quadra escolhida não está livre no período. Escolha outro horário ou quadra.'),
      );
    }
    targetCourtIds = explicitCourtIds;
  } else if (actives.length > 0) {
    // "Qualquer disponível": atribui uma quadra livre para todos os slots.
    // Com esporte escolhido, só entre as quadras que o recebem (docs/62).
    const auto = pickAvailableCourtForSlots(courtsForSport(courts, str(input.sport)), slots, existingBookings, allSchedules);
    if (!auto) throw new Error(t('Nenhuma quadra livre nesse horário. Escolha outro período ou uma quadra específica.'));
    targetCourtIds = [auto];
  } else {
    // Arena sem quadras cadastradas: reserva sem court_id (comportamento legado).
    targetCourtIds = [null];
  }
  // O esporte de cada reserva, conferido ANTES de escrever: a quadra tem de
  // receber o esporte pedido, e a de vários esportes exige a escolha.
  const esporteDe = new Map(targetCourtIds.map((cid) => [
    cid, bookingSportField(actives.find((c) => c.id === cid) || null, str(input.sport)),
  ]));

  // Reserva instantânea só faz sentido para UMA quadra.
  const isInstant = input.is_instant === true && targetCourtIds.length <= 1;

  // ── Validação por-quadra ANTES de escrever (all-or-nothing) ──────────────
  for (const cid of targetCourtIds) {
    const courtSchedules = cid
      ? allSchedules.filter((s) => !s.court_id || s.court_id === cid)
      : allSchedules;
    if (kind === BOOKING_KIND.SINGLE && slots.length === 1) {
      const v = validateBookingRequest({
        date: slots[0].date, start_time: slots[0].start, end_time: slots[0].end,
        court_id: cid, existingBookings, court_schedules: courtSchedules,
      });
      if (!v.ok) throw new Error(v.message);
      recusarSeBloqueado(slots.map((sl) => ({ ...sl, court_id: cid })), bloqueios);
      if (isInstant) {
        const instant = canBeInstantBooking(
          { date: slots[0].date, start_time: slots[0].start, end_time: slots[0].end, court_id: cid, proposed_price: input.proposed_price, payment_method: input.payment_method },
          arena, existingBookings, courtSchedules,
        );
        if (!instant.ok) throw new Error(instant.message);
      }
    } else {
      const candidateSlots = slots.map((s) => ({ ...s, court_id: cid }));
      const conflict = checkBookingConflict(candidateSlots, existingBookings);
      if (conflict.hasConflict) {
        throw new Error(t('Já existe uma reserva ativa em um dos horários para esta quadra. Escolha outro período.'));
      }
      recusarSeBloqueado(candidateSlots, bloqueios);
    }
  }

  // Convite de participantes: só numa reserva de UMA quadra (dividir uma quadra
  // entre atletas). Ignorado ao reservar várias quadras de uma vez.
  const rawInvitees = Array.isArray(input.invitees) ? input.invitees.filter((i) => i && i.athlete_id) : [];
  const attachInvites = rawInvitees.length > 0 && targetCourtIds.length === 1;
  const athleteName = displayName(user, profile);
  const participants = attachInvites
    ? buildParticipants(
        { athlete_id: user.uid, name: athleteName, photo: profile?.photo_url || user.photoURL || '' },
        rawInvitees,
      )
    : null;

  // ── Escrita: uma reserva por quadra-alvo (lote atômico) ──────────────────
  const initialStatus = getInitialBookingStatus(isInstant);
  // Reservas de várias quadras compartilham um booking_group_id (aditivo),
  // para exibir/gerenciar em conjunto sem quebrar reservas antigas.
  const groupId = targetCourtIds.length > 1 ? doc(collection(db, COL.bookings)).id : null;
  const batch = writeBatch(db);
  const createdIds = [];
  const nowMs = Date.now();
  // Uma leitura só do contexto de membro, para todas as quadras do pedido.
  let ctxMembro = await contextoDeMembro(arena.id, user.uid, input.coupon_code);
  // A indicação vai na PRIMEIRA reserva do pedido, e só nela.
  let indicacao = indicacaoDoPedido(input, user.uid);
  for (const cid of targetCourtIds) {
    const id = doc(collection(db, COL.bookings)).id;
    const { price: precoTotal, benefit } = precoComBeneficio(arena, {
      courtId: cid, slots, clientId: user.uid, enviadoPelaTela: input.proposed_price,
    }, ctxMembro);
    batch.set(doc(db, COL.bookings, id), {
      id,
      arena_id: arena.id,
      arena_name: str(arena.name),
      court_id: cid,
      ...esporteDe.get(cid),
      booking_group_id: groupId,
      athlete_id: user.uid,
      athlete_name: athleteName,
      athlete_photo: profile?.photo_url || user.photoURL || '',
      kind,
      slots,
      recurrence,
      notes: str(input.notes).slice(0, 600),
      status: initialStatus,
      is_instant: isInstant,
      // Participantes convidados (reserva compartilhada) — só quando 1 quadra.
      shared: attachInvites,
      participants: participants || [],
      participant_ids: participants ? ownerIds(participants) : [],
      invited_ids: participants ? invitedIds(participants) : [],
      payment_method: str(input.payment_method) || null,
      proposed_price: precoTotal,
      // Como o preço foi formado para ESTE membro. Ausente (null) quando não
      // há benefício — reserva antiga e não-membro seguem idênticas.
      member_benefit: benefit,
      ...(indicacao ? { referral: indicacao } : {}),
      agreed_price: null,
      payment_status: PAYMENT_STATUS.NONE,
      created_by: user.uid,
      created_at: serverTimestamp(),
      created_at_ms: nowMs,
      updated_at: serverTimestamp(),
    });
    createdIds.push(id);
    indicacao = null;
    ctxMembro = contextoDepoisDe(ctxMembro, benefit);
  }
  await batch.commit();

  const managerIds = await listArenaManagerIds(arena.id).catch(() => []);
  notifyUsers(managerIds, {
    title: tx('Nova solicitação de reserva em "{arena}"', { arena: str(arena.name).slice(0, 50) }),
    message: pedidoDeReservaMsg({
      nome: athleteName, recorrente: kind === BOOKING_KIND.RECURRING, n: slots.length,
      data: slots[0].date, inicio: slots[0].start, quadras: targetCourtIds.length,
    }),
    type: NOTIFICATION_TYPE.GENERIC,
    link: `/arenas/${arena.id}/gerir`,
    actor: { uid: user.uid, displayName: athleteName },
  });
  if (attachInvites) {
    const inviteeIds = invitedIds(participants);
    if (inviteeIds.length > 0) {
      notifyUsers(inviteeIds, {
        title: tx('Convite para dividir uma quadra'),
        message: tx('{nome} convidou você para {data} {inicio}–{fim} em {arena}.', { nome: athleteName, data: slots[0].date, inicio: slots[0].start, fim: slots[0].end, arena: str(arena.name).slice(0, 40) }),
        type: NOTIFICATION_TYPE.GENERIC,
        link: '/minhas-reservas',
        actor: { uid: user.uid, displayName: athleteName },
      });
    }
  }
  await createAuditLog({ action: 'arena_booking_requested', actor: user, details: { arena_id: arena.id, booking_ids: createdIds, group_id: groupId, kind, courts: targetCourtIds.length } });
  return createdIds.length === 1 ? createdIds[0] : createdIds;
}

/**
 * Cria as reservas de uma SELEÇÃO de calendário — quantas quadras e horários a
 * pessoa quiser, num pedido só.
 *
 * ## Por que não dava para usar `createBooking`
 *
 * `createBooking` grava uma reserva por quadra, e **todas compartilham a mesma
 * lista de horários**. Então "Quadra 1 às 19h e Quadra 2 às 20h" não cabia numa
 * chamada: ou virava duas chamadas (com o risco de a segunda falhar depois de a
 * primeira já ter sido criada), ou obrigava a pessoa a pedir o mesmo horário em
 * todas as quadras. Não era limitação de banco — era uma conta que faltava.
 *
 * Aqui os grupos vêm prontos do domínio (`groupSelectionByCourt`), e esta
 * função faz o que `createBooking` faz, para todos eles de uma vez:
 *
 *  1. carrega reservas, quadras e janelas UMA vez;
 *  2. valida **todos** os pares (quadra × horários) antes de escrever nada —
 *     tudo ou nada, para nunca sobrar meia reserva;
 *  3. grava num único lote, com um `booking_group_id` comum quando há mais de
 *     um documento.
 *
 * O documento gravado tem exatamente a mesma forma de sempre: nenhum campo
 * novo, nenhuma coleção nova.
 *
 * @param {object} arena
 * @param {object} user
 * @param {object} profile
 * @param {{
 *   groups: Array<{ courtIds: Array<string|null>, slots: Array }>,
 *   kind?: string, recurrence?: object|null, notes?: string,
 *   proposed_price?: number|null, invitees?: Array,
 *   is_instant?: boolean, payment_method?: string|null,
 * }} input
 * @returns {Promise<Array<string>>} ids criados
 */
export async function createBookingsForSelection(arena, user, profile, input) {
  if (!user?.uid) throw new Error(t('Usuário não autenticado.'));
  const grupos = Array.isArray(input.groups) ? input.groups : [];
  if (grupos.length === 0) throw new Error(t('Selecione ao menos um horário.'));

  const existingBookings = await listArenaBookings(arena.id);
  const courts = await listArenaCourts(arena.id).catch(() => []);
  const allSchedules = await listArenaCourtSchedules(arena.id).catch(() => []);
  const bloqueios = await bloqueiosDaArena(arena.id);
  const actives = activeCourts(courts);
  const activeIdSet = new Set(actives.map((c) => c.id));
  const nomeDe = (id) => actives.find((c) => c.id === id)?.name || 'quadra';

  // ── 1. Resolver as quadras de cada grupo ────────────────────────────────
  // "Qualquer quadra" (courtIds: [null]) vira uma quadra concreta aqui, e as
  // já escolhidas nos grupos anteriores saem da disputa: duas linhas de
  // "tanto faz" não podem cair na mesma quadra no mesmo horário.
  const resolvidos = [];
  const ocupadasNesteLote = [];
  for (const grupo of grupos) {
    const slots = (grupo.slots || [])
      .map((sl) => ({ date: str(sl.date), start: str(sl.start), end: str(sl.end) }))
      .filter((sl) => isValidSlot(sl));
    if (slots.length === 0) throw new Error(t('Selecione ao menos um horário válido.'));

    const explicitas = (grupo.courtIds || [])
      .map((c) => (c == null ? null : str(c)))
      .filter((c) => c === null || activeIdSet.has(c));

    if (explicitas.length === 0) throw new Error(t('Quadra inválida na seleção.'));

    if (explicitas[0] === null) {
      if (actives.length === 0) {
        resolvidos.push({ courtIds: [null], slots });
      } else {
        // Reservas que este mesmo lote já vai criar entram na conta do que
        // está ocupado — senão a atribuição automática escolheria a mesma
        // quadra duas vezes.
        const jaNoLote = ocupadasNesteLote.map((r, i) => ({
          id: `__lote_${i}`, status: BOOKING_STATUS.CONFIRMED,
          court_id: r.court_id, slots: r.slots,
        }));
        // Com esporte escolhido, só entre as quadras que o recebem (docs/62).
        const auto = pickAvailableCourtForSlots(
          courtsForSport(courts, str(input.sport)), slots, [...existingBookings, ...jaNoLote], allSchedules,
        );
        if (!auto) {
          throw new Error(t('Nenhuma quadra livre em {date} {start}. Escolha outro horário ou uma quadra específica.', { date: slots[0].date, start: slots[0].start }));
        }
        resolvidos.push({ courtIds: [auto], slots });
        ocupadasNesteLote.push({ court_id: auto, slots });
      }
    } else {
      const busy = unavailableCourtsForSlots(explicitas, slots, existingBookings, allSchedules);
      if (busy.length > 0) {
        const nomes = busy.map(nomeDe).join(', ');
        throw new Error(t('Não está livre no horário escolhido: {nomes}. Ajuste o horário ou tire da seleção.', { nomes }));
      }
      resolvidos.push({ courtIds: explicitas, slots });
      explicitas.forEach((cid) => ocupadasNesteLote.push({ court_id: cid, slots }));
    }
  }

  // ── 2. Validar TUDO antes de escrever (tudo ou nada) ────────────────────
  // O esporte de cada quadra do pedido: ela tem de receber o esporte
  // escolhido, e a de vários esportes exige a escolha (docs/62).
  const esporteDe = new Map();
  for (const { courtIds, slots } of resolvidos) {
    for (const cid of courtIds) {
      esporteDe.set(cid, bookingSportField(actives.find((c) => c.id === cid) || null, str(input.sport)));
      const courtSchedules = cid
        ? allSchedules.filter((sc) => !sc.court_id || sc.court_id === cid)
        : allSchedules;
      const candidatos = slots.map((sl) => ({ ...sl, court_id: cid }));
      const conflito = checkBookingConflict(candidatos, existingBookings);
      if (conflito.hasConflict) {
        throw new Error(t('Já existe reserva ativa em {date} {start} na {cid}. Escolha outro horário.', { date: conflito.conflicts[0].candidate.date, start: conflito.conflicts[0].candidate.start, cid: nomeDe(cid) }));
      }
      // Horário que a arena fechou (bloqueio à mão ou dia de jogo) não vira
      // pedido: recusar aqui poupa a pessoa de esperar por uma recusa.
      recusarSeBloqueado(candidatos, bloqueios);
      for (const sl of slots) {
        const v = validateBookingRequest({
          date: sl.date, start_time: sl.start, end_time: sl.end,
          court_id: cid, existingBookings, court_schedules: courtSchedules,
        });
        if (!v.ok) throw new Error(v.message);
      }
    }
  }

  // ── 3. Escrever tudo num lote só ────────────────────────────────────────
  const totalDocs = resolvidos.reduce((a, g) => a + g.courtIds.length, 0);
  const kind = input.kind === BOOKING_KIND.RECURRING ? BOOKING_KIND.RECURRING : BOOKING_KIND.SINGLE;
  const athleteName = displayName(user, profile);

  // Convite de participantes: só faz sentido ao reservar UMA quadra.
  const rawInvitees = Array.isArray(input.invitees) ? input.invitees.filter((i) => i && i.athlete_id) : [];
  const attachInvites = rawInvitees.length > 0 && totalDocs === 1;
  const participants = attachInvites
    ? buildParticipants(
      { athlete_id: user.uid, name: athleteName, photo: profile?.photo_url || user.photoURL || '' },
      rawInvitees,
    )
    : null;

  const isInstant = input.is_instant === true && totalDocs === 1;
  if (isInstant) {
    const { courtIds, slots } = resolvidos[0];
    const cid = courtIds[0];
    const courtSchedules = cid
      ? allSchedules.filter((sc) => !sc.court_id || sc.court_id === cid)
      : allSchedules;
    const instant = canBeInstantBooking(
      {
        date: slots[0].date, start_time: slots[0].start, end_time: slots[0].end,
        court_id: cid, proposed_price: input.proposed_price, payment_method: input.payment_method,
      },
      arena, existingBookings, courtSchedules,
    );
    if (!instant.ok) throw new Error(instant.message);
  }

  const initialStatus = getInitialBookingStatus(isInstant);
  const groupId = totalDocs > 1 ? doc(collection(db, COL.bookings)).id : null;
  const batch = writeBatch(db);
  const createdIds = [];
  const nowMs = Date.now();
  let ctxMembro = await contextoDeMembro(arena.id, user.uid, input.coupon_code);
  // A indicação vai na PRIMEIRA reserva do pedido, e só nela.
  let indicacao = indicacaoDoPedido(input, user.uid);

  resolvidos.forEach(({ courtIds, slots }) => {
    courtIds.forEach((cid) => {
      const id = doc(collection(db, COL.bookings)).id;
      // Cada documento tem os SEUS horários e a SUA quadra — e a tabela pode
      // variar entre quadras. O preço sai daí, não de um número único.
      const { price: precoTotal, benefit } = precoComBeneficio(arena, {
        courtId: cid, slots, clientId: user.uid, enviadoPelaTela: input.proposed_price,
      }, ctxMembro);
      batch.set(doc(db, COL.bookings, id), {
        id,
        arena_id: arena.id,
        arena_name: str(arena.name),
        court_id: cid,
        ...esporteDe.get(cid),
        booking_group_id: groupId,
        athlete_id: user.uid,
        athlete_name: athleteName,
        athlete_photo: profile?.photo_url || user.photoURL || '',
        kind,
        slots,
        recurrence: kind === BOOKING_KIND.RECURRING && input.recurrence ? input.recurrence : null,
        notes: str(input.notes).slice(0, 600),
        status: initialStatus,
        is_instant: isInstant,
        shared: attachInvites,
        participants: participants || [],
        participant_ids: participants ? ownerIds(participants) : [],
        invited_ids: participants ? invitedIds(participants) : [],
        payment_method: str(input.payment_method) || null,
        proposed_price: precoTotal,
        member_benefit: benefit,
        ...(indicacao ? { referral: indicacao } : {}),
        agreed_price: null,
        payment_status: PAYMENT_STATUS.NONE,
        created_by: user.uid,
        created_at: serverTimestamp(),
        created_at_ms: nowMs,
        updated_at: serverTimestamp(),
      });
      createdIds.push(id);
      indicacao = null;
      ctxMembro = contextoDepoisDe(ctxMembro, benefit);
    });
  });
  await batch.commit();

  const primeiro = resolvidos[0].slots[0];
  const managerIds = await listArenaManagerIds(arena.id).catch(() => []);
  notifyUsers(managerIds, {
    title: tx('Nova solicitação de reserva em "{arena}"', { arena: str(arena.name).slice(0, 50) }),
    message: totalDocs > 1
      ? tx('{nome} solicitou {data} {inicio} e mais {n} reserva(s). Toque para responder.', { nome: athleteName, data: primeiro.date, inicio: primeiro.start, n: totalDocs - 1 })
      : tx('{nome} solicitou {data} {inicio}. Toque para responder.', { nome: athleteName, data: primeiro.date, inicio: primeiro.start }),
    type: NOTIFICATION_TYPE.GENERIC,
    link: `/arenas/${arena.id}/gerir`,
    actor: { uid: user.uid, displayName: athleteName },
  });
  if (attachInvites) {
    const inviteeIds = invitedIds(participants);
    if (inviteeIds.length > 0) {
      notifyUsers(inviteeIds, {
        title: tx('Convite para dividir uma quadra'),
        message: tx('{nome} convidou você para {data} {inicio}–{fim} em {arena}.', { nome: athleteName, data: primeiro.date, inicio: primeiro.start, fim: primeiro.end, arena: str(arena.name).slice(0, 40) }),
        type: NOTIFICATION_TYPE.GENERIC,
        link: '/minhas-reservas',
        actor: { uid: user.uid, displayName: athleteName },
      });
    }
  }
  await createAuditLog({
    action: 'arena_booking_requested',
    actor: user,
    details: {
      arena_id: arena.id, booking_ids: createdIds, group_id: groupId,
      kind, groups: resolvidos.length, docs: totalDocs,
    },
  });
  return createdIds;
}

/**
 * Cria uma reserva MANUAL feita pelo admin/gestor da arena (ex.: cliente que
 * ligou ou apareceu no balcão). Diferente de `createBooking`:
 *  - nasce já CONFIRMED (o admin está confirmando na hora);
 *  - o "cliente" é um nome livre (`client_name`), sem conta vinculada;
 *  - exige `court_id` (a reserva ocupa o slot de uma quadra específica no
 *    calendário) e valida conflito com o mesmo validador testado (ARE-07).
 *
 * @param {object} arena
 * @param {object} actor - admin autenticado (precisa de `.uid`)
 * @param {{ court_id, date, start, end, client_name, agreed_price, paid, notes }} input
 * @returns {Promise<string>} id da reserva criada
 */
export async function createManualBooking(arena, actor, input) {
  if (!actor?.uid) throw new Error(t('Usuário não autenticado.'));
  const clientName = str(input.client_name);
  if (!clientName) throw new Error(t('Informe o nome do cliente da reserva.'));

  const slot = { date: str(input.date), start: str(input.start), end: str(input.end) };
  if (!isValidSlot(slot)) throw new Error(t('Preencha a data e um horário válido (fim depois do início).'));

  const existingBookings = await listArenaBookings(arena.id);
  // Quadra escolhida OU atribuição automática de uma quadra livre.
  const courts = await listArenaCourts(arena.id).catch(() => []);
  let courtId = str(input.court_id);
  if (!courtId) {
    const allSchedules = await listArenaCourtSchedules(arena.id).catch(() => []);
    // Com esporte escolhido, só entre as quadras que o recebem (docs/62).
    courtId = pickAvailableCourt(courtsForSport(courts, str(input.sport)), slot, existingBookings, allSchedules);
    if (!courtId) throw new Error(t('Nenhuma quadra livre neste horário. Escolha outro horário.'));
  }
  const esporte = bookingSportField(courts.find((c) => c.id === courtId) || null, str(input.sport));
  // Mescla schedules da quadra + da arena (sem court_id), igual ao filtro do
  // calendário admin, para a validação de janela refletir o que o admin vê.
  let courtSchedules = [];
  try {
    const all = await listArenaCourtSchedules(arena.id);
    courtSchedules = all.filter((s) => !s.court_id || s.court_id === courtId);
  } catch (err) {
    courtSchedules = [];
  }
  const v = validateBookingRequest({
    date: slot.date,
    start_time: slot.start,
    end_time: slot.end,
    court_id: courtId,
    existingBookings,
    court_schedules: courtSchedules,
  });
  if (!v.ok) throw new Error(v.message);
  // A arena também não se atropela: escrever uma reserva em cima do próprio
  // bloqueio (ou do próprio dia de jogo) vira bagunça no dia. A mensagem diz
  // o motivo, e desfazer está a dois cliques — é dela o bloqueio.
  recusarSeBloqueado(
    [{ ...slot, court_id: courtId }],
    await bloqueiosDaArena(arena.id),
  );

  const agreedPrice = num(input.agreed_price);
  const id = doc(collection(db, COL.bookings)).id;
  const payload = {
    id,
    arena_id: arena.id,
    arena_name: str(arena.name),
    court_id: courtId,
    ...esporte,
    athlete_id: null,
    athlete_name: clientName,
    athlete_photo: '',
    kind: BOOKING_KIND.SINGLE,
    slots: [slot],
    recurrence: null,
    notes: str(input.notes).slice(0, 600),
    status: BOOKING_STATUS.CONFIRMED,
    is_instant: false,
    is_manual: true,
    payment_method: null,
    proposed_price: agreedPrice,
    agreed_price: agreedPrice,
    payment_status: input.paid ? PAYMENT_STATUS.PAID : PAYMENT_STATUS.NONE,
    created_by: actor.uid,
    created_at: serverTimestamp(),
    created_at_ms: Date.now(),
    updated_at: serverTimestamp(),
  };
  await setDoc(doc(db, COL.bookings, id), payload);
  await createAuditLog({
    action: 'arena_booking_manual_created',
    actor,
    details: { arena_id: arena.id, booking_id: id, court_id: courtId },
  });
  return id;
}

export async function getBooking(id) {
  if (!db || !id) return null;
  const snap = await getDoc(doc(db, COL.bookings, id));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

export async function listMyBookings(userId) {
  if (!db || !userId) return [];
  const snap = await getDocs(query(collection(db, COL.bookings), where('athlete_id', '==', userId)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// Quem já teve a leitura direta recusada nesta sessão (`uid:arena`): vai direto
// ao servidor, sem pagar outra consulta recusada.
const semLeituraDireta = new Set();

/**
 * As reservas da arena.
 *
 * Quem gere a arena (e o admin) lê a coleção: reservas inteiras. Para todo o
 * resto a regra recusa a consulta — a reserva guarda nome, contato e valor —
 * e o que volta é a OCUPAÇÃO, do servidor (`arenaBookedSlots`): quadra,
 * horário e situação de hoje em diante, sem quem reservou.
 *
 * 🐞 Antes só existia a consulta direta: o atleta nunca via a ocupação no
 * calendário e o pedido de reserva dele falhava com "permissão negada" na
 * conferência de conflito (docs/23 §16).
 */
export async function listArenaBookings(arenaId) {
  if (!db || !arenaId) return [];
  const chave = `${auth?.currentUser?.uid || ''}:${arenaId}`;
  if (!semLeituraDireta.has(chave)) {
    try {
      const snap = await getDocs(query(collection(db, COL.bookings), where('arena_id', '==', arenaId)));
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } catch (err) {
      if (err?.code !== 'permission-denied') throw err;
      semLeituraDireta.add(chave);
    }
  }
  // As reservas de quem pergunta voltam INTEIRAS (ele pode lê-las): a tela
  // cancela e convida a partir delas, e convidar sobre uma reserva sem
  // `participants` regravaria a lista só com os convidados novos.
  const [{ data }, minhas] = await Promise.all([
    httpsCallable(functions, 'arenaBookedSlots', { timeout: 30_000 })({ arenaId }),
    listMyBookings(auth?.currentUser?.uid),
  ]);
  const inteiras = new Map(minhas.map((b) => [b.id, b]));
  return (data?.bookings || []).map((b) => inteiras.get(b.id) || b);
}

/**
 * Atualiza o status de uma reserva (com guarda de transição) e, opcionalmente,
 * o valor acordado. `byManager` define quem é notificado.
 */
export async function updateBookingStatus(booking, nextStatus, actor, { agreedPrice, byManager = true } = {}) {
  if (!canTransition(booking.status, nextStatus)) {
    throw new Error(t('Transição inválida ({valor} → {valor2}).', { valor: BOOKING_STATUS_LABELS[booking.status], valor2: BOOKING_STATUS_LABELS[nextStatus] || nextStatus }));
  }
  if (nextStatus === BOOKING_STATUS.CONFIRMED) {
    const existingBookings = await listArenaBookings(booking.arena_id);
    const others = existingBookings.filter((item) => item.id !== booking.id);
    // Conflito POR-QUADRA: só bloqueia se outra reserva ativa ocupa a MESMA
    // quadra no mesmo horário (não o calendário inteiro).
    const candidateSlots = (booking.slots || []).map((s) => ({ ...s, court_id: booking.court_id || null }));
    const conflict = checkBookingConflict(candidateSlots, others);
    if (conflict.hasConflict) {
      throw new Error(t('Não é possível confirmar: já existe outra reserva ativa em conflito nesta quadra e horário.'));
    }
  }
  const patch = { status: nextStatus, updated_at: serverTimestamp() };
  if (agreedPrice !== undefined) patch.agreed_price = num(agreedPrice);
  if (nextStatus === BOOKING_STATUS.CONFIRMED && num(agreedPrice ?? booking.agreed_price ?? booking.proposed_price) != null) {
    patch.payment_status = booking.payment_status === PAYMENT_STATUS.PAID ? PAYMENT_STATUS.PAID : PAYMENT_STATUS.PENDING;
  }
  await updateDoc(doc(db, COL.bookings, booking.id), patch);

  // Só AGORA o benefício é consumido: horas de pacote, saldo da carteira e os
  // pontos ganhos. No pedido não podia — queimar pacote num pedido que a arena
  // ainda pode recusar é cobrar por um jogo que não vai acontecer.
  //
  // Nunca derruba a confirmação: a reserva já está confirmada, e um erro aqui
  // é um lançamento a acertar, não um jogo a desmarcar.
  if (nextStatus === BOOKING_STATUS.CONFIRMED) {
    await aplicarBeneficioNaConfirmacao(booking, agreedPrice, actor).catch((err) => {
      logger.warn('Falha ao aplicar benefício de membro na confirmação', {
        booking_id: booking.id, err: err?.code || err?.message,
      });
    });
  }

  // A indicação que chegou com o pedido: a arena confere o código, credita
  // cada lado e aplica o desconto de quem chegou. Também nunca derruba a
  // confirmação — recusada, fica gravada com o motivo.
  if (nextStatus === BOOKING_STATUS.CONFIRMED && booking?.referral?.status === BOOKING_REFERRAL_STATUS.PENDING) {
    await applyBookingReferral(booking, { agreedPrice }, actor).catch((err) => {
      logger.warn('Falha ao aplicar a indicação na confirmação', {
        booking_id: booking.id, err: err?.code || err?.message,
      });
    });
  }

  const recipient = byManager ? [booking.athlete_id] : (await listArenaManagerIds(booking.arena_id).catch(() => []));
  notifyUsers(recipient, {
    title: reservaStatusTitulo(nextStatus, str(booking.arena_name).slice(0, 40)),
    message: byManager
      ? tx('A arena atualizou sua solicitação de reserva. Toque para ver.')
      : tx('{nome} atualizou a reserva.', { nome: booking.athlete_name }),
    type: NOTIFICATION_TYPE.GENERIC,
    link: byManager ? '/minhas-reservas' : `/arenas/${booking.arena_id}/gerir`,
    actor,
  });
  await createAuditLog({ action: 'arena_booking_status', actor, details: { booking_id: booking.id, status: nextStatus } });
}

/**
 * O que a confirmação faz com o benefício do membro.
 *
 * Duas coisas, e nesta ordem:
 *
 * 1. **consome** o que a reserva prometeu abater (horas de pacote e saldo),
 *    seguindo o plano gravado em `member_benefit` — o mesmo que o atleta viu.
 *    Não recalcula: recalcular na confirmação poderia consumir de um pacote
 *    diferente do que foi mostrado, e o extrato ficaria inexplicável.
 * 2. **credita os pontos** da visita. Conta o valor pago E as horas — quem
 *    usou pacote pagou antes e continua vindo; não pontuar puniria o cliente
 *    mais fiel.
 *
 * Marca `member_benefit.applied_at` para deixar rastro do que já foi baixado.
 */
async function aplicarBeneficioNaConfirmacao(booking, agreedPrice, actor) {
  const beneficio = booking?.member_benefit || null;
  const uid = booking?.athlete_id;
  const arenaId = booking?.arena_id;
  if (!uid || !arenaId) return;
  // Já baixado: confirmar duas vezes não cobra duas vezes.
  if (beneficio?.applied_at) return;

  const valorPago = num(agreedPrice ?? booking.agreed_price ?? booking.proposed_price) || 0;
  const horas = (booking.slots || []).reduce((acc, sl) => {
    const a = String(sl?.start || '').match(/^(\d{1,2}):(\d{2})$/);
    const b = String(sl?.end || '').match(/^(\d{1,2}):(\d{2})$/);
    if (!a || !b) return acc;
    const ini = Number(a[1]) * 60 + Number(a[2]);
    const fim = Number(b[1]) * 60 + Number(b[2]);
    return acc + (fim > ini ? (fim - ini) / 60 : 0);
  }, 0);

  await contabilizarCupom(booking, actor).catch(() => {});

  await consumeMemberBenefit(arenaId, uid, {
    // As horas que a reserva ABATEU no preço; a baixa é refeita sobre a
    // carteira atual (`applyPackageUse`), pacote a pacote.
    packageHours: num(beneficio?.package_hours) || 0,
    walletAmount: beneficio?.wallet_value || 0,
    points: pointsForBooking({ amount: valorPago, hours: horas }),
    reference: `reserva ${booking.id}`,
  }, actor);

  if (beneficio) {
    await updateDoc(doc(db, COL.bookings, booking.id), {
      'member_benefit.applied_at': serverTimestamp(),
      updated_at: serverTimestamp(),
    }).catch(() => {});
  }
}

/** Proposta/contraproposta de valor (mantém a reserva em negociação). */
export async function proposeBookingPrice(booking, price, actor, { byManager = true } = {}) {
  const value = num(price);
  const patch = {
    proposed_price: value,
    // Quem propôs: o atleta só confirma a reserva aceitando a proposta da
    // ARENA (a regra confere) — nunca a própria.
    proposed_by: byManager ? 'arena' : 'athlete',
    updated_at: serverTimestamp(),
  };
  if (booking.status === BOOKING_STATUS.REQUESTED) patch.status = BOOKING_STATUS.NEGOTIATING;
  await updateDoc(doc(db, COL.bookings, booking.id), patch);

  const recipient = byManager ? [booking.athlete_id] : (await listArenaManagerIds(booking.arena_id).catch(() => []));
  notifyUsers(recipient, {
    title: tx('Proposta de valor — "{arena}"', { arena: str(booking.arena_name).slice(0, 40) }),
    message: tx('Há uma nova proposta de valor para a reserva. Toque para ver.'),
    type: NOTIFICATION_TYPE.GENERIC,
    link: byManager ? '/minhas-reservas' : `/arenas/${booking.arena_id}/gerir`,
    actor,
  });
  await createAuditLog({ action: 'arena_booking_price', actor, details: { booking_id: booking.id, price: value } });
}

/** Marca o status de pagamento (manual). */
export async function setBookingPayment(booking, paymentStatus, actor) {
  const status = Object.values(PAYMENT_STATUS).includes(paymentStatus) ? paymentStatus : PAYMENT_STATUS.PENDING;
  await updateDoc(doc(db, COL.bookings, booking.id), { payment_status: status, updated_at: serverTimestamp() });
  notifyUsers([booking.athlete_id], {
    title: tx('Pagamento atualizado — "{arena}"', { arena: str(booking.arena_name).slice(0, 40) }),
    message: status === PAYMENT_STATUS.PAID ? tx('A arena confirmou o pagamento da sua reserva.') : tx('O status de pagamento da sua reserva mudou.'),
    type: NOTIFICATION_TYPE.GENERIC,
    link: '/minhas-reservas',
    actor,
  });
  await createAuditLog({ action: 'arena_booking_payment', actor, details: { booking_id: booking.id, payment_status: status } });
}

export async function deleteBooking(booking, actor) {
  await deleteDoc(doc(db, COL.bookings, booking.id));
  await createAuditLog({ action: 'arena_booking_deleted', actor, details: { booking_id: booking.id } });
}

/**
 * Marca/desmarca uma reserva como "não compareceu" (no-show). Ação da arena
 * (via regras Firestore). Campo aditivo `no_show` — desligada a flag no cliente,
 * o marcador some, mas o dado persiste.
 */
export async function setBookingNoShow(booking, actor, isNoShow) {
  await updateDoc(doc(db, COL.bookings, booking.id), {
    no_show: isNoShow === true,
    updated_at: serverTimestamp(),
  });
  await createAuditLog({ action: 'arena_booking_no_show', actor, details: { booking_id: booking.id, no_show: isNoShow === true } });
}

/**
 * Altera o horário/quadra de uma reserva avulsa. Serve ao atleta/professor (na
 * própria reserva) e à arena (em qualquer). Valida conflito. Quando editada por
 * quem NÃO é gestor e a reserva já estava confirmada, volta para "solicitada"
 * (a arena reconfirma o novo horário) e limpa o valor acordado.
 *
 * @param {object} booking
 * @param {object} actor
 * @param {{ court_id?, date, start, end }} input
 * @param {{ byManager?: boolean }} opts
 */
export async function editBookingSlot(booking, actor, input, { byManager = false } = {}) {
  if (!actor?.uid) throw new Error(t('Usuário não autenticado.'));
  if (booking.kind === BOOKING_KIND.RECURRING) {
    throw new Error(t('Reservas recorrentes não podem ser editadas aqui — cancele e crie novamente.'));
  }
  if ([BOOKING_STATUS.CANCELLED, BOOKING_STATUS.DECLINED, BOOKING_STATUS.COMPLETED].includes(booking.status)) {
    throw new Error(t('Esta reserva não pode mais ser alterada.'));
  }
  let courtId = input.court_id !== undefined ? str(input.court_id) : (booking.court_id || '');
  const slot = { date: str(input.date), start: str(input.start), end: str(input.end) };
  if (!isValidSlot(slot)) throw new Error(t('Preencha a data e um horário válido (fim depois do início).'));

  const existing = await listArenaBookings(booking.arena_id);
  const others = existing.filter((b) => b.id !== booking.id);
  // Trocar de quadra não troca o esporte da reserva (docs/62): a quadra nova
  // tem de recebê-lo. Manter a quadra em que a reserva já está nunca é recusado.
  const courts = await listArenaCourts(booking.arena_id).catch(() => []);
  const esporte = sportOf(booking);
  // Sem quadra escolhida → atribui automaticamente uma livre.
  if (!courtId) {
    const allSchedules = await listArenaCourtSchedules(booking.arena_id).catch(() => []);
    courtId = pickAvailableCourt(courtsForSport(courts, esporte), slot, others, allSchedules) || '';
  }
  const quadraNova = courtId !== (booking.court_id || '') ? courts.find((c) => c.id === courtId) : null;
  if (quadraNova && !sportsOf(quadraNova).includes(esporte)) {
    throw new Error(t('Esta quadra não recebe o esporte da reserva.'));
  }
  let courtSchedules = [];
  try {
    const all = await listArenaCourtSchedules(booking.arena_id);
    courtSchedules = all.filter((s) => !s.court_id || s.court_id === courtId);
  } catch (err) {
    courtSchedules = [];
  }
  const v = validateBookingRequest({
    date: slot.date, start_time: slot.start, end_time: slot.end,
    court_id: courtId || null, existingBookings: others, court_schedules: courtSchedules,
  });
  if (!v.ok) throw new Error(v.message);

  const patch = {
    slots: [slot],
    court_id: courtId || null,
    updated_at: serverTimestamp(),
  };
  // Editada pelo cliente numa reserva já negociada/confirmada → volta a pendente.
  if (!byManager && [BOOKING_STATUS.CONFIRMED, BOOKING_STATUS.NEGOTIATING].includes(booking.status)) {
    patch.status = BOOKING_STATUS.REQUESTED;
    patch.agreed_price = null;
    patch.payment_status = PAYMENT_STATUS.NONE;
  }
  await updateDoc(doc(db, COL.bookings, booking.id), patch);

  // Notifica a contraparte.
  const recipients = byManager
    ? [booking.athlete_id, booking.coach_id].filter(Boolean)
    : (await listArenaManagerIds(booking.arena_id).catch(() => []));
  notifyUsers(recipients, {
    title: tx('Reserva alterada — "{arena}"', { arena: str(booking.arena_name).slice(0, 40) }),
    message: patch.status === BOOKING_STATUS.REQUESTED
      ? tx('Novo horário: {data} {inicio}–{fim}. Aguarda reconfirmação da arena.', { data: slot.date, inicio: slot.start, fim: slot.end })
      : tx('Novo horário: {data} {inicio}–{fim}.', { data: slot.date, inicio: slot.start, fim: slot.end }),
    type: NOTIFICATION_TYPE.GENERIC,
    link: byManager ? '/minhas-reservas' : `/arenas/${booking.arena_id}/gerir`,
    actor,
  });
  await createAuditLog({ action: 'arena_booking_edited', actor, details: { booking_id: booking.id, court_id: courtId, date: slot.date } });
}

/**
 * Transfere o responsável de uma reserva (a arena reatribui a outro atleta da
 * plataforma ou a um cliente avulso por nome). Notifica o novo e o antigo
 * responsável. Autorizado ao gestor da arena/admin (via regras Firestore).
 *
 * @param {object} booking
 * @param {object} actor
 * @param {{ athlete_id?: string|null, athlete_name: string, athlete_photo?: string }} target
 */
export async function transferBooking(booking, actor, target) {
  if (!actor?.uid) throw new Error(t('Usuário não autenticado.'));
  const name = str(target.athlete_name);
  if (!name) throw new Error(t('Informe o novo responsável pela reserva.'));
  const previousAthleteId = booking.athlete_id || null;
  await updateDoc(doc(db, COL.bookings, booking.id), {
    athlete_id: str(target.athlete_id) || null,
    athlete_name: name,
    athlete_photo: str(target.athlete_photo) || '',
    updated_at: serverTimestamp(),
  });
  const recipients = [];
  if (target.athlete_id) recipients.push(target.athlete_id);
  if (previousAthleteId && previousAthleteId !== target.athlete_id) recipients.push(previousAthleteId);
  if (recipients.length > 0) {
    notifyUsers(recipients, {
      title: tx('Responsável da reserva atualizado — "{arena}"', { arena: str(booking.arena_name).slice(0, 40) }),
      message: tx('A reserva agora está no nome de {nome}.', { nome: name }),
      type: NOTIFICATION_TYPE.GENERIC,
      link: '/minhas-reservas',
      actor,
    });
  }
  await createAuditLog({ action: 'arena_booking_transferred', actor, details: { booking_id: booking.id, to: target.athlete_id || name } });
}

export { weekdayOf };
