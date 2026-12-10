/**
 * Jogos do evento de clube (docs/59 §12): o torneio do evento e quem pode
 * ser inscrito nas modalidades dele.
 */
import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { listEventTournaments, openEventTournament } from '@/modules/events/services/eventGamesService';
import { eventDueGuests, eventGuestCompanions, eventPlayerPool, pickEventTournament } from '@/modules/events/domain/eventGames';
import { useEventFinance } from './useEventFinance';
import { useEventInvites, useEventRsvps } from '@/modules/clubs/hooks/useClubs';
import { useAthletes } from '@/modules/athletes/hooks/useAthletes';

const chave = (eventId) => ['event-games', 'tournament', eventId];

/** O torneio do evento (ou `null`), pela leitura pública. */
export function useEventTournament(event, { enabled = true } = {}) {
  const q = useQuery({
    queryKey: chave(event?.id),
    queryFn: () => listEventTournaments(event.id),
    enabled: enabled && Boolean(event?.id),
  });
  const tournament = useMemo(() => (q.data ? pickEventTournament(q.data, event) : null), [q.data, event]);
  return { ...q, tournament };
}

/**
 * Para quem ORGANIZA: o servidor acerta a equipe do torneio com quem organiza
 * o evento agora (o admin novo do clube, o administrador nomeado depois) —
 * antes de a tela oferecer as modalidades. Uma vez por abertura.
 */
export function useEventTournamentAccess(eventId, { enabled = true } = {}) {
  return useQuery({
    queryKey: ['event-games', 'access', eventId],
    queryFn: () => openEventTournament(eventId),
    enabled: enabled && Boolean(eventId),
    staleTime: 5 * 60_000,
  });
}

/** Cria o torneio do evento (o servidor confere quem organiza e a flag). */
export function useCreateEventTournament(eventId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => openEventTournament(eventId, { create: true }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: chave(eventId) });
      qc.invalidateQueries({ queryKey: ['event-games', 'access', eventId] });
      qc.invalidateQueries({ queryKey: ['is-tournament-admin'] });
    },
  });
}

/**
 * Quem pode ser inscrito numa modalidade: os participantes do evento
 * (`eventPlayerPool`). `isError` só quando os convites falham — as respostas
 * por data e o diretório completam, e sem eles a lista ainda serve.
 */
export function useEventPlayerPool(eventId, { enabled = true, finance = false } = {}) {
  const invites = useEventInvites(enabled ? eventId : null);
  const rsvps = useEventRsvps(enabled ? eventId : null);
  const athletes = useAthletes(enabled);
  // Com o financeiro ligado, quem está numa participação paga também conta
  // (só a organização recebe a lista; sem ela, ou falhando, segue sem).
  const fin = useEventFinance({ kind: 'club_event', id: eventId }, { enabled: enabled && finance });
  const dues = fin.data?.dues;
  const people = useMemo(
    () => eventPlayerPool({ invites: invites.data || [], rsvps: rsvps.data || [], athletes: athletes.data || [], dues: dues || [] }),
    [invites.data, rsvps.data, athletes.data, dues],
  );
  // Os acompanhantes sem conta: só a sugestão de modalidades os usa.
  const guests = useMemo(() => {
    const doConvite = eventGuestCompanions(invites.data || []);
    return [...doConvite, ...eventDueGuests(dues || [], doConvite)];
  }, [invites.data, dues]);
  return { people, guests, isLoading: invites.isLoading, isError: invites.isError };
}
