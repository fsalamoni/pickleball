/**
 * Jogos do evento de clube (docs/59 §11): o TORNEIO do evento.
 *
 * Ler é uma consulta comum a `tournaments` (leitura pública fora do
 * rascunho): `club_event_id ==` e `status in` (sem o rascunho — senão a regra
 * de lista recusa). Duas igualdades, sem índice composto. Criar o torneio e
 * acertar a equipe dele é do servidor (`games_tournament`, `eventManage`).
 */
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '@/core/config/firebase';
import { VISIBLE_TOURNAMENT_STATUSES } from '@/modules/tournament/domain/constants';
import { manageAction } from '@/modules/events/services/eventManageService';

/** Os torneios que dizem ser do evento (quem escolhe o do evento é `pickEventTournament`). */
export async function listEventTournaments(eventId) {
  if (!db || !eventId) return [];
  const snap = await getDocs(query(
    collection(db, 'tournaments'),
    where('club_event_id', '==', String(eventId)),
    where('status', 'in', [...VISIBLE_TOURNAMENT_STATUSES]),
  ));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/** Abre (e, com `create`, cria) o torneio do evento, acertando a equipe dele com quem organiza. */
export function openEventTournament(eventId, { create = false } = {}) {
  return manageAction('games_tournament', { id: eventId, create });
}
