/**
 * Histórico de participações do usuário em torneios.
 *
 * Faz a busca dos dados (inscrições, torneios, modalidades e jogos) e delega
 * a agregação à função pura `buildParticipationHistory` (domain/participation).
 * A colocação é a do pódio (`modalityPlacement`), a mesma da tela do torneio.
 */

import { listMyRegistrations } from './registrationService.js';
import { getTournament } from './tournamentService.js';
import { getModality } from './modalityService.js';
import { listAllMatchesForModality } from './matchService.js';
import { buildParticipationHistory } from '../domain/participation.js';
import { modalityPlacement } from '../domain/podium.js';
import { isModalityComplete } from '../domain/tournamentCompletion.js';

function uniq(list) {
  return Array.from(new Set(list.filter(Boolean)));
}

/**
 * Monta o histórico de participações de um usuário (agrupado por torneio).
 * @param {string} userId
 * @returns {Promise<Array<object>>}
 */
export async function getMyTournamentHistory(userId) {
  if (!userId) return [];
  const registrations = await listMyRegistrations(userId);
  if (registrations.length === 0) return [];

  const tournamentIds = uniq(registrations.map((r) => r.tournament_id));
  const modalityIds = uniq(registrations.map((r) => r.modality_id));

  const [tournaments, modalities, matchPairs] = await Promise.all([
    Promise.all(tournamentIds.map((id) => getTournament(id).catch(() => null))),
    Promise.all(modalityIds.map((id) => getModality(id).catch(() => null))),
    Promise.all(modalityIds.map(async (id) => [id, await listAllMatchesForModality(id).catch(() => null)])),
  ]);

  const tournamentById = new Map(tournaments.filter(Boolean).map((t) => [t.id, t]));
  const modalityById = new Map(modalities.filter(Boolean).map((m) => [m.id, m]));
  const placementByModality = new Map();
  matchPairs.forEach(([id, matches]) => {
    const modality = modalityById.get(id);
    // Jogos que não carregaram: a linha fica sem colocação (não vira "0 jogos").
    if (!modality || !Array.isArray(matches)) return;
    const tournament = tournamentById.get(modality.tournament_id) || null;
    placementByModality.set(id, {
      placement: modalityPlacement({ modality, tournament, matches }),
      complete: isModalityComplete(modality, matches),
    });
  });

  return buildParticipationHistory(registrations, { userId, tournamentById, modalityById, placementByModality });
}
