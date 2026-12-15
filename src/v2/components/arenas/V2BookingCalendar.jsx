/**
 * V2BookingCalendar — Calendário público MENSAL interativo (Sprint 5 + sw-v73.5).
 *
 * Mostra uma grade 7×6 do mês. Cada célula representa um dia e mostra:
 *  - Número do dia
 *  - Badge de status agregado (livre / ocupado / fechado)
 *
 * Comportamento:
 *  - Navegação ←/→ entre meses
 *  - Filtro por quadra (se houver mais de 1)
 *  - Legenda no topo
 *  - Clicar num dia ABRE o <V2DaySlotsDialog> com os slots horários daquele dia
 *  - Dentro do dialog, user pode selecionar 1+ slots e clicar "Solicitar reserva"
 *  - O BookingRequestDialog é aberto com `preselectedSlots` já preenchidos
 *    (data + horário + court_id se filtrou uma quadra)
 *
 * Status agregado por dia (1 cor por dia na grade):
 *  - "Fechado" cinza: arena sem schedule aberto naquele dia OU todos os
 *    slots são CLOSED. NÃO clicável.
 *  - "Disponível" verde: tem pelo menos 1 slot AVAILABLE
 *  - "Ocupado" amber/vermelho: tem slots mas todos PENDING/CONFIRMED.
 *    Clicável para ver detalhe (sem seleção).
 *
 * OCUPAÇÃO (o que a bolinha não dizia):
 *  - a bolinha responde "tem vaga?" e para por aí. Um dia com UM horário
 *    livre e um dia INTEIRO livre saíam idênticos, e a pessoa tinha de abrir
 *    um por um para descobrir. Agora cada dia mostra a BARRA de ocupação
 *    (verde = livre, âmbar = pendente, vermelho = reservado, laranja =
 *    bloqueado) e quantos horários ainda têm quadra livre;
 *  - e a conta passou a ser por QUADRA (`courts` no agregador): antes uma
 *    reserva às 19h numa quadra fazia as 19h contarem como ocupadas na arena
 *    inteira — com as outras duas quadras livres. Ver `calendar_aggregate.js`.
 *
 * Regras de negócio (PRD):
 *  - "Apenas aparece como fechado os dias/horários que forem descritos
 *    como fechados pelos admins da arena, ou os dias/horários que não
 *    forem definidos como abertos por eles."
 *  - getSlotStatus já implementa: retorna CLOSED se NÃO tem schedule
 *    aberto para aquele dia/horário, ou se admin marcou indisponibilidade.
 *  - closed = sem schedule aberto (admin não definiu horário)
 *  - unavailable = admin marcou indisponibilidade explícita
 *  - available = schedule aberto + sem booking
 *
 * Não depende de nenhum backend novo — só usa getSlotStatus() e os hooks
 * cacheados (useArenaCourts, useArenaCourtSchedules, useArenaBookings,
 * useArenaUnavailabilities).
 */

import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { ChevronLeft, ChevronRight, Calendar } from 'lucide-react';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { cn } from '@/core/lib/utils';
import {
  useArena,
  useArenaCourts,
  useArenaCourtSchedules,
  useArenaUnavailabilities,
} from '@/modules/arenas/hooks/useArenas';
import { useArenaBookings } from '@/modules/arenas/hooks/useBookings';
import {
  SLOT_STATUS_COLORS,
  SLOT_STATUS_LABELS,
} from '@/modules/arenas/domain/slot_status';
import {
  aggregateDayStatus,
  buildMonthGrid,
  indexBookingsByDate,
  indexUnavailabilitiesByDate,
  findFirstFreeDate,
} from '@/modules/arenas/domain/calendar_aggregate';
import { courtsWithoutSchedule } from '@/modules/arenas/domain/court_schedule';
import { arenaSportsFromCourts } from '@/modules/arenas/domain/court';
import { courtsForSport } from '@/modules/arenas/domain/bookingSport';
import { playsOnTable } from '@/core/domain/sports';
import { useSportChoice } from '@/core/lib/useSports';
import { SportPicker } from '@/v2/components/sports/SportChips';
import { V2Button, V2Skeleton } from '@/v2/ui/primitives';
/**
 * O diálogo do dia (com a matriz de quadras e o pedido de reserva dentro) é
 * metade do peso desta tela e NÃO aparece antes de um clique. Ele passa a
 * baixar sozinho, depois que a página pintou — quando o clique vem, o código
 * já está aqui. Primeira pintura mais leve sem clique mais lento.
 */
const V2DaySlotsDialog = lazy(() => import('./V2DaySlotsDialog'));

import { useArenaGameDays } from '@/modules/games/hooks/useArenaGameDays';
import { arenaGameDayTimeRange } from '@/modules/games/domain/arenaGameDay';
import { mergeArenaBlocks } from '@/modules/arenas/domain/arenaBlocks';
import { useArenaOpenSlots, useArenaClasses, useArenaInternalTournaments } from '@/modules/arenas/hooks/useArenaV3';
import { todayISO } from '@/modules/arenas/domain/calendar';
import { t, tn, tk, fmtData } from '@/core/i18n';

const WEEKDAY_LABELS_PT = [tk('Dom'), tk('Seg'), tk('Ter'), tk('Qua'), tk('Qui'), tk('Sex'), tk('Sáb')];

function addMonths(yearMonth, delta) {
  const d = new Date(yearMonth + '-01T12:00:00');
  d.setMonth(d.getMonth() + delta);
  return d.toISOString().slice(0, 7);
}

function isSameMonth(dateStr, yearMonth) {
  return dateStr.startsWith(yearMonth + '-');
}

/** A legenda possível, na ordem em que faz sentido ler. */
const LEGENDA = [
  { status: 'available', cor: 'bg-green-500', texto: tk('Tem horário livre') },
  { status: 'pending', cor: 'bg-amber-500', texto: tk('Reservas pendentes') },
  { status: 'confirmed', cor: 'bg-red-500', texto: tk('Reservado') },
  { status: 'completed', cor: 'bg-green-400', texto: tk('Concluído') },
  { status: 'unavailable', cor: 'bg-amber-500', texto: tk('Indisponível (admin)') },
  { status: 'closed', cor: 'bg-gray-300', texto: tk('Fechado (sem horário)') },
];

/** 'sex., 3 de out.' — sem o ano, que já está no cabeçalho do mês. */
function labelDoDia(dateStr) {
  const [y, m, d] = String(dateStr).split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  return fmtData(new Date(y, m - 1, d, 12), {
    weekday: 'short', day: 'numeric', month: 'short',
  });
}

/** As faixas da barra de ocupação, na ordem em que se lê o dia. */
function faixasDeOcupacao(count = {}) {
  return [
    { key: 'available', cls: 'bg-green-500', n: count.available || 0 },
    { key: 'pending', cls: 'bg-amber-400', n: count.pending || 0 },
    { key: 'confirmed', cls: 'bg-red-400', n: count.confirmed || 0 },
    { key: 'unavailable', cls: 'bg-amber-400', n: count.unavailable || 0 },
  ].filter((f) => f.n > 0);
}

function isPast(dateStr) {
  const today = todayISO();
  return dateStr < today;
}

export default function V2BookingCalendar({ arenaId, arena: arenaProp }) {
  const { isAuthenticated } = useAuth();
  const { data: arenaData } = useArena(arenaId);
  const arena = arenaProp || arenaData;
  const { data: courts = [], isLoading: loadingCourts, isError: erroQuadras, refetch: recarregarQuadras } = useArenaCourts(arenaId);
  const {
    data: schedules = [], isLoading: loadingSchedules, isError: erroJanelas, refetch: recarregarJanelas,
  } = useArenaCourtSchedules(arenaId);
  const loadingEstrutura = loadingCourts || loadingSchedules;
  // ⚠️ Consulta que FALHA devolve lista vazia, e lista vazia aqui tem um
  // significado: "a arena não cadastrou nada". A tela dizia que a arena estava
  // fechada quando o problema era a rede. Falha é falha, e tem botão.
  const falhouEstrutura = erroQuadras || erroJanelas;
  // ⚠️ Enquanto reservas e bloqueios não chegam, o mês inteiro PARECERIA
  // livre — a tela afirmaria "4h livres" num dia lotado e a pessoa clicaria
  // para descobrir o contrário. Ocupação só é afirmada com dado na mão.
  const {
    data: bookings = [], isPending: carregandoReservas, isError: erroReservas, refetch: recarregarReservas,
  } = useArenaBookings(arenaId);
  const {
    data: unavailabilities = [], isPending: carregandoBloqueios, isError: erroBloqueios, refetch: recarregarBloqueios,
  } = useArenaUnavailabilities(arenaId);
  const carregandoOcupacao = carregandoReservas || carregandoBloqueios;
  // A ocupação falhou, mas a estrutura veio: dá para mostrar o mês e os
  // horários da arena — só não dá para AFIRMAR o que está livre.
  const falhouOcupacao = erroReservas || erroBloqueios;
  /** Carregando ou falhou dá no mesmo para a tela: não se afirma ocupação. */
  const ocupacaoDesconhecida = carregandoOcupacao || falhouOcupacao;
  // Dias de jogo da arena (flag `arena_game_day`). Eles JÁ bloqueiam os slots
  // por `arena_unavailabilities` — o que falta é DIZER que o motivo é um dia
  // de jogo, em vez de deixar a pessoa achar que a arena fechou sem razão.
  // ⚠️ A flag decide o que se MOSTRA sobre dia de jogo (o selo no dia, a
  // legenda), nunca se a quadra está ocupada. Um dia de jogo marcado ocupa a
  // quadra exista flag ou não — condicionar o BLOQUEIO a uma flag é oferecer
  // para reserva uma quadra que já tem gente marcada nela.
  const gameDayOn = true;
  const { data: arenaGameDays = [] } = useArenaGameDays(arenaId);
  const { data: vagasAbertas = [] } = useArenaOpenSlots(arenaId);
  // As AULAS entram pelo mesmo motivo das vagas: uma aula marcada às 19h na
  // Quadra 1 é a Quadra 1 comprometida às 19h. Não depende de feature flag —
  // a flag gateia o que se MOSTRA, não se a quadra está ocupada.
  const { data: aulas = [] } = useArenaClasses(arenaId);
  const { data: torneios = [] } = useArenaInternalTournaments(arenaId);

  // Aquecimento do diálogo do dia: assim que o navegador fica ocioso (ou logo
  // depois, onde não há `requestIdleCallback`), o pedaço de código dele vem.
  useEffect(() => {
    let cancelado = false;
    const puxar = () => { if (!cancelado) import('./V2DaySlotsDialog').catch(() => {}); };
    const ocioso = typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function';
    const id = ocioso ? window.requestIdleCallback(puxar) : setTimeout(puxar, 1500);
    return () => {
      cancelado = true;
      if (ocioso) window.cancelIdleCallback?.(id); else clearTimeout(id);
    };
  }, []);

  const today = todayISO();
  const [yearMonth, setYearMonth] = useState(today.slice(0, 7));
  const [courtId, setCourtId] = useState('all');
  const [selectedDate, setSelectedDate] = useState(null);

  const quadrasAtivas = useMemo(() => courts.filter((c) => c.is_active !== false), [courts]);
  // Arena de vários esportes (docs/62): a pessoa escolhe UM, e o calendário
  // inteiro — filtro de quadra, ocupação, próximo dia livre, grade do dia —
  // passa a falar só das quadras dele. Com um esporte só, nada muda.
  const esportesDaArena = useMemo(() => arenaSportsFromCourts(quadrasAtivas), [quadrasAtivas]);
  const [sport, setSport] = useSportChoice(esportesDaArena);
  const activeCourts = useMemo(() => courtsForSport(quadrasAtivas, sport), [quadrasAtivas, sport]);
  const showCourtFilter = activeCourts.length > 1;

  const grid = useMemo(() => buildMonthGrid(yearMonth), [yearMonth]);

  // Filtra schedules por quadra selecionada (se for uma)
  const filteredSchedules = useMemo(() => {
    if (courtId === 'all') return schedules;
    return schedules.filter((s) => !s.court_id || s.court_id === courtId);
  }, [courtId, schedules]);

  // Filtra bookings/unavailabilities por quadra (filtro client-side)
  const filteredBookings = useMemo(() => {
    const active = bookings.filter((b) => ['requested', 'negotiating', 'confirmed'].includes(b.status));
    if (courtId === 'all') return active;
    return active.filter((b) => !b.court_id || b.court_id === courtId);
  }, [bookings, courtId]);

  /**
   * Os bloqueios gravados MAIS os que os dias de jogo implicam.
   *
   * ⚠️ Marcar um dia de jogo grava uma cópia em `arena_unavailabilities`, e era
   * só essa cópia que o mês olhava — se ela não chegou, o calendário mostrava
   * como livre uma quadra que está com um dia de jogo em cima. O dia de jogo é
   * a FONTE; a cópia é conveniência. Ver `mergeGameDayBlocks`.
   */
  const comDiasDeJogo = useMemo(
    () => mergeArenaBlocks({ gravados: unavailabilities, diasDeJogo: arenaGameDays }),
    [unavailabilities, arenaGameDays],
  );

  /**
   * E as VAGAS ABERTAS (open match). Mesma razão dos dias de jogo: uma vaga
   * publicada às 19h na Quadra 1 é a Quadra 1 comprometida às 19h. Aqui nada é
   * gravado — o bloqueio é sempre derivado da própria vaga.
   *
   * Não depende de feature flag: a flag gateia o que se MOSTRA, não se a
   * quadra está ocupada.
   */
  const comVagasAbertas = useMemo(
    () => mergeArenaBlocks({ gravados: comDiasDeJogo, vagasAbertas, aulas, torneios }),
    [comDiasDeJogo, vagasAbertas, aulas, torneios],
  );

  const filteredUnavailabilities = useMemo(() => {
    if (courtId === 'all') return comVagasAbertas;
    return comVagasAbertas.filter((u) => !u.court_id || u.court_id === courtId);
  }, [comVagasAbertas, courtId]);

  // Reservas e bloqueios indexados por DATA. A grade faz 42 dias × quadras
  // consultas de status; sem o índice, cada uma varre a lista inteira da
  // arena. Mesmo resultado, uma fração do custo.
  const bookingsByDate = useMemo(() => indexBookingsByDate(filteredBookings), [filteredBookings]);
  const unavByDate = useMemo(
    () => indexUnavailabilitiesByDate(filteredUnavailabilities),
    [filteredUnavailabilities],
  );

  // Para cada dia do mês, calcula status agregado.
  // Sem filtro de quadra, a conta é por QUADRA (horas-quadra) — é o que
  // permite dizer "ainda há 2 de 3 quadras livres às 19h" em vez de pintar o
  // dia inteiro de vermelho por causa de uma reserva.
  const dayStatusMap = useMemo(() => {
    const map = new Map();
    for (const date of grid) {
      map.set(date, aggregateDayStatus({
        date,
        courtId: courtId === 'all' ? null : courtId,
        courts: courtId === 'all' ? activeCourts : null,
        schedules: filteredSchedules,
        bookings: bookingsByDate.get(date) || [],
        unavailabilities: unavByDate.get(date) || [],
      }));
    }
    return map;
  }, [grid, courtId, activeCourts, filteredSchedules, bookingsByDate, unavByDate]);

  // data → dias de jogo daquela data (respeitando o filtro de quadra).
  const gameDaysByDate = useMemo(() => {
    const map = new Map();
    arenaGameDays.forEach((g) => {
      if (!g.date) return;
      const slots = Array.isArray(g.arena_slots) ? g.arena_slots : [];
      if (courtId !== 'all' && !slots.some((s) => s.court_id === courtId)) return;
      map.set(g.date, [...(map.get(g.date) || []), g]);
    });
    return map;
  }, [arenaGameDays, courtId]);

  /** Os status que este mês realmente tem (só dias do mês, e não os passados). */
  const coresDoMes = useMemo(() => {
    const set = new Set();
    grid.forEach((date) => {
      if (!isSameMonth(date, yearMonth) || isPast(date)) return;
      const meta = dayStatusMap.get(date);
      if (meta?.dayStatus) set.add(meta.dayStatus);
    });
    return set;
  }, [grid, yearMonth, dayStatusMap]);

  /** Quantos dias deste mês ainda têm vaga — o resumo que evita abrir 30 dias. */
  const resumoDoMes = useMemo(() => {
    let comVaga = 0;
    let abertos = 0;
    grid.forEach((date) => {
      if (!isSameMonth(date, yearMonth) || isPast(date)) return;
      const meta = dayStatusMap.get(date);
      if (!meta || meta.isAllClosed) return;
      abertos += 1;
      if (meta.hasAvailable) comVaga += 1;
    });
    return { comVaga, abertos };
  }, [grid, yearMonth, dayStatusMap]);

  // Mês sem nenhuma vaga é um beco: a pessoa clica "próximo mês" no escuro,
  // sem saber se procura por mais um mês ou por seis. Só calculamos quando o
  // beco acontece — e a busca começa no mês que ela está vendo, não hoje.
  const proximoLivre = useMemo(() => {
    if (resumoDoMes.comVaga > 0 || schedules.length === 0 || ocupacaoDesconhecida) return null;
    const inicio = yearMonth > today.slice(0, 7) ? `${yearMonth}-01` : today;
    return findFirstFreeDate({
      from: inicio,
      days: 180,
      courtId: courtId === 'all' ? null : courtId,
      courts: courtId === 'all' ? activeCourts : null,
      schedules: filteredSchedules,
      bookings: filteredBookings,
      unavailabilities: filteredUnavailabilities,
    });
  }, [
    resumoDoMes.comVaga, schedules.length, ocupacaoDesconhecida, yearMonth, today, courtId, activeCourts,
    filteredSchedules, filteredBookings, filteredUnavailabilities,
  ]);

  function handleDayClick(date) {
    if (!isAuthenticated) {
      toast.error(t('Faça login para reservar.'));
      return;
    }
    const meta = dayStatusMap.get(date);
    if (!meta || meta.isAllClosed) return; // dia fechado
    setSelectedDate(date);
  }

  // Arena sem NENHUMA quadra com horário publicado: o calendário inteiro sai
  // cinza, e um mês de cinza sem explicação parece defeito da plataforma. Dizer
  // o que está acontecendo é mais honesto — e poupa a pessoa de navegar mês a
  // mês procurando um dia aberto que não existe.
  const semHorarioPublicado = !loadingEstrutura
    && !falhouEstrutura
    && activeCourts.length > 0
    && courtsWithoutSchedule(activeCourts, schedules).length === activeCourts.length;

  if (!arena) return <V2Skeleton lines={4} />;

  const [year, month] = yearMonth.split('-').map(Number);
  const monthLabel = fmtData(new Date(year, month - 1, 1), { month: 'long', year: 'numeric' });
  const mesLabel = fmtData(new Date(year, month - 1, 1), { month: 'long' });

  return (
    <div className="space-y-3">
      {/* O esporte vem antes de tudo: ele decide quais quadras o mês mostra.
          Trocar de esporte volta o filtro para todas as quadras dele. */}
      <SportPicker
        multiple={false}
        options={esportesDaArena}
        value={sport}
        onChange={(id) => { setSport(id); setCourtId('all'); }}
        label={t('Esporte da reserva')}
      />
      {/* Header: navegação de mês + filtro de quadra */}
      <div className="flex flex-wrap items-center gap-2">
        <V2Button size="sm" variant="ghost" onClick={() => setYearMonth(addMonths(yearMonth, -1))}>
          <ChevronLeft className="h-4 w-4" /> {t('Mês anterior')}
        </V2Button>
        <div className="flex items-center gap-1.5 rounded-2xl border border-gray-200 bg-paper px-3 py-1.5 text-sm font-bold text-ink capitalize">
          <Calendar className="h-4 w-4 text-green-700" />
          {monthLabel}
        </div>
        <V2Button size="sm" variant="ghost" onClick={() => setYearMonth(addMonths(yearMonth, 1))}>
          {t('Próximo mês')} <ChevronRight className="h-4 w-4" />
        </V2Button>
        {showCourtFilter && (
          <select
            value={courtId}
            onChange={(e) => setCourtId(e.target.value)}
            className="rounded-2xl border border-gray-200 bg-paper px-3 py-2 text-sm"
          >
            <option value="all">{playsOnTable(sport) ? t('Todas as mesas') : t('Todas as quadras')}</option>
            {activeCourts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        )}
      </div>

      {/* Legenda: só as cores que ESTE mês tem. Uma legenda que descreve
          estados inexistentes ensina a pessoa a não olhar para ela. */}
      <div className="flex flex-wrap gap-2 text-xs">
        {LEGENDA.filter(({ status }) => coresDoMes.has(status)).map(({ status, cor, texto }) => (
          <div key={status} className="flex items-center gap-1">
            <span className={cn('h-3 w-3 rounded-full', cor)} />
            <span className="text-gray-600">{t(texto)}</span>
          </div>
        ))}
        {gameDayOn && arenaGameDays.length > 0 && (
          <div className="flex items-center gap-1">
            <span className="h-3 w-3 rounded-full bg-acid" />
            <span className="text-gray-600">{t('Dia de jogo da arena')}</span>
          </div>
        )}
      </div>

      {/* Resumo do mês numa linha. Quem procura quadra quer saber "tem vaga?"
          ANTES de abrir trinta dias um por um — e, quando não tem, quer saber
          para onde ir em vez de clicar "próximo mês" no escuro. */}
      {!loadingEstrutura && activeCourts.length > 0 && !semHorarioPublicado && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-2xl border border-gray-100 bg-gray-50 px-3 py-2 text-xs">
          {carregandoOcupacao ? (
            <span className="text-gray-500">{t('Carregando a ocupação do mês…')}</span>
          ) : falhouOcupacao ? (
            <span className="text-gray-500">{t('Abra um dia para ver os horários — a ocupação do mês não pôde ser calculada.')}</span>
          ) : resumoDoMes.comVaga > 0 ? (
            <span className="text-gray-700">
              {tn(resumoDoMes.comVaga, '{n} dia com horário livre', '{n} dias com horário livre')}
              {resumoDoMes.abertos > resumoDoMes.comVaga && ` ${t('(de {n} abertos)', { n: resumoDoMes.abertos })}`}
              {' '}{t('em')} <span className="capitalize">{mesLabel}</span>.
            </span>
          ) : (
            <span className="font-bold text-ink">
              {resumoDoMes.abertos > 0
                ? <>{t('Nenhum horário livre em')} <span className="capitalize">{mesLabel}</span>.</>
                : <>{t('Nenhum dia aberto em')} <span className="capitalize">{mesLabel}</span>.</>}
            </span>
          )}
          {proximoLivre && (
            <V2Button size="sm" variant="secondary" onClick={() => setYearMonth(proximoLivre.slice(0, 7))}>
              {t('Próximo dia livre: {dia}', { dia: labelDoDia(proximoLivre) })}
            </V2Button>
          )}
          {resumoDoMes.abertos > 0 && !ocupacaoDesconhecida && (
            <span className="text-gray-500">{t('A barra de cada dia mostra a ocupação — verde é o que está livre.')}</span>
          )}
        </div>
      )}

      {activeCourts.length === 0 && !loadingEstrutura && !falhouEstrutura && (
        <div className="rounded-2xl border border-gray-200 bg-paper p-4 text-sm text-gray-600">
          <p className="font-bold text-ink">{t('Esta arena ainda não cadastrou quadras.')}</p>
          <p className="mt-0.5 text-xs">{t('Assim que ela cadastrar, os horários aparecem aqui para reserva.')}</p>
        </div>
      )}
      {falhouEstrutura && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <div className="min-w-0">
            <p className="font-bold">{t('Não foi possível carregar os horários desta arena.')}</p>
            <p className="mt-0.5 text-xs">{t('Pode ser a conexão. Os dias abaixo não refletem a agenda real.')}</p>
          </div>
          <V2Button size="sm" variant="secondary" onClick={() => { recarregarQuadras(); recarregarJanelas(); }}>
            {t('Tentar de novo')}
          </V2Button>
        </div>
      )}
      {!falhouEstrutura && falhouOcupacao && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <div className="min-w-0">
            <p className="font-bold">{t('Não foi possível carregar a ocupação dos dias.')}</p>
            <p className="mt-0.5 text-xs">
              {t('Os horários de funcionamento aparecem abaixo, mas o que já está reservado pode não estar refletido.')}
            </p>
          </div>
          <V2Button size="sm" variant="secondary" onClick={() => { recarregarReservas(); recarregarBloqueios(); }}>
            {t('Tentar de novo')}
          </V2Button>
        </div>
      )}
      {semHorarioPublicado && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          <p className="font-bold">{t('Esta arena ainda não publicou os horários de funcionamento.')}</p>
          <p className="mt-0.5 text-xs">
            {t('Enquanto isso, nenhum dia fica disponível para reserva. Fale com a arena pelo contato abaixo, ou volte depois.')}
          </p>
        </div>
      )}

      {/* Grade do mês */}
      <div data-dica="arena-calendario" className="overflow-hidden rounded-3xl border border-gray-100 bg-paper">
        {/* Header da semana */}
        <div className="grid grid-cols-7 border-b border-gray-100 bg-gray-50">
          {WEEKDAY_LABELS_PT.map((wd) => (
            <div key={wd} className="px-2 py-2 text-center text-2xs font-bold uppercase tracking-widest text-gray-500">
              {t(wd)}
            </div>
          ))}
        </div>
        {/* Dias */}
        <div className="grid grid-cols-7">
          {grid.map((date) => {
            const meta = dayStatusMap.get(date);
            const diasDeJogo = gameDaysByDate.get(date) || [];
            const inMonth = isSameMonth(date, yearMonth);
            const past = isPast(date);
            const isToday = date === today;
            const c = SLOT_STATUS_COLORS[meta.dayStatus];
            const closed = meta.isAllClosed;
            const clickable = inMonth && !past && !closed;
            // A OCUPAÇÃO do dia, em vez de dois números soltos. A barra é
            // proporcional (verde livre / âmbar pendente / vermelho reservado
            // / laranja bloqueado) e o rótulo diz em quantos horários ainda
            // existe quadra livre — a pergunta de quem está marcando.
            const faixas = faixasDeOcupacao(meta.count);
            const totalHoras = meta.total || 0;
            const livres = meta.freeTimes || 0;
            const ocupadoPct = Math.round((meta.occupancy || 0) * 100);
            const rotulo = (() => {
              if (livres > 0) return { texto: tn(livres, '{n}h livre', '{n}h livres'), cls: 'text-green-700' };
              if ((meta.count?.pending || 0) + (meta.count?.confirmed || 0) > 0) {
                return { texto: t('Lotado'), cls: 'text-red-600' };
              }
              if (meta.count?.unavailable) return { texto: t('Bloqueado'), cls: 'text-amber-600' };
              return null;
            })();
            // Tooltip (e aria-label): o mesmo que a barra diz, por extenso —
            // no celular não existe hover, mas o leitor de tela existe.
            const tooltip = (() => {
              if (!inMonth) return '';
              const dia = labelDoDia(date);
              if (past) return `${dia} · ${t('já passou')}`;
              if (closed) return `${dia} · ${t('sem horários abertos')}`;
              if (carregandoOcupacao) return `${dia} · ${t('carregando a ocupação')}`;
              if (falhouOcupacao) return `${dia} · ${t('ocupação indisponível agora')}`;
              const parts = [dia];
              parts.push(livres > 0
                ? tn(livres, '{n} horário com quadra livre', '{n} horários com quadra livre')
                : t('sem horário livre'));
              if (totalHoras > 0) parts.push(t('{n}% ocupado', { n: ocupadoPct }));
              diasDeJogo.forEach((g) => {
                const faixa = arenaGameDayTimeRange(g);
                parts.push(`${t('Dia de jogo:')} ${g.title}${faixa ? ` (${faixa.start}–${faixa.end})` : ''}`);
              });
              return parts.join(' · ');
            })();

            return (
              <button
                key={date}
                type="button"
                disabled={!clickable}
                onClick={() => handleDayClick(date)}
                title={tooltip}
                aria-label={tooltip || date}
                className={cn(
                  'flex min-h-[76px] flex-col items-stretch gap-1 border-b border-r border-gray-100 p-1.5 text-left transition-all',
                  !inMonth && 'bg-gray-50/50 text-gray-300',
                  inMonth && !past && !closed && 'hover:bg-green-50 cursor-pointer',
                  inMonth && past && 'bg-gray-50/30 text-gray-300 cursor-not-allowed',
                  inMonth && !past && closed && 'bg-gray-50/70 text-gray-400 cursor-not-allowed',
                  isToday && 'ring-2 ring-inset ring-green-500',
                )}
              >
                <div className="flex items-start justify-between">
                  <span className={cn(
                    'text-xs font-bold',
                    isToday && 'text-green-700',
                    inMonth ? 'text-ink' : 'text-gray-300',
                  )}>
                    {Number(date.slice(-2))}
                  </span>
                  {inMonth && !past && !closed && !ocupacaoDesconhecida && (
                    <span className={cn('h-2 w-2 rounded-full', c.dot)} aria-label={t(SLOT_STATUS_LABELS[meta.dayStatus] || '')} />
                  )}
                </div>
                {inMonth && !past && totalHoras > 0 && (
                  ocupacaoDesconhecida ? (
                    <div
                      className={cn('h-1.5 w-full rounded-full bg-gray-200', carregandoOcupacao && 'animate-pulse')}
                      aria-hidden="true"
                    />
                  ) : (
                    <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-gray-100" aria-hidden="true">
                      {faixas.map((f) => (
                        <span key={f.key} className={cn('h-full', f.cls)} style={{ width: `${(f.n / totalHoras) * 100}%` }} />
                      ))}
                    </div>
                  )
                )}
                {inMonth && !past && !ocupacaoDesconhecida && rotulo && (
                  <span className={cn('text-2xs font-bold leading-none', rotulo.cls)}>{rotulo.texto}</span>
                )}
                {inMonth && !past && gameDayOn && diasDeJogo.length > 0 && (
                  <span className="truncate rounded-full bg-acid px-1.5 py-0.5 text-2xs font-bold leading-none text-ink">
                    {t('Dia de jogo')}
                  </span>
                )}
                {inMonth && past && (
                  <span className="text-2xs text-gray-300">{t('passou')}</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {!isAuthenticated && (
        <p className="text-center text-xs text-gray-500">
          <Link to="/login" className="text-green-700 underline">{t('Faça login')}</Link> {t('para reservar.')}
        </p>
      )}

      {/* Dialog de slots do dia selecionado */}
      {selectedDate && (
        <Suspense fallback={null}>
        <V2DaySlotsDialog
          arena={arena}
          arenaId={arenaId}
          date={selectedDate}
          courtId={courtId === 'all' ? null : courtId}
          courts={activeCourts}
          sport={sport}
          gameDays={gameDaysByDate.get(selectedDate) || []}
          openSlots={vagasAbertas}
          classes={aulas}
          tournaments={torneios}
          onClose={() => setSelectedDate(null)}
        />
        </Suspense>
      )}
    </div>
  );
}
