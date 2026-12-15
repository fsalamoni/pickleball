/**
 * Inscrição → "entrant", o formato que os motores de fase consomem.
 *
 * Existia uma cópia disto em cada lugar que precisava traduzir uma inscrição
 * fora do serviço (o painel de entrada direta, a prévia da próxima fase). Cópia
 * que diverge aqui é grave e silenciosa: o `strength` é o que ordena os cabeças,
 * então uma tela ordenaria diferente da outra sem erro nenhum na tela.
 */

import { isDefaultSport } from '@/core/domain/sports';
import { combinedStrength } from './seeding.js';
import { registrationLevelMeta } from './modalityLevel.js';

/**
 * @param {object} reg inscrição
 * @param {{ isTeam?: boolean, modality?: object|null }} [options] `modality`
 *   diz o ESPORTE: em outro esporte a força sai do nível declarado nele
 *   (docs/62 §5I). Sem ela vale o pickleball, como sempre.
 * @returns {{ id: string, members: string[], label: string, strength: number }}
 */
export function registrationToEntrant(reg, { isTeam = false, modality = null } = {}) {
  if (isTeam || reg?.kind === 'team') {
    return {
      id: reg.id,
      members: [reg.id],
      label: reg.team_name || reg.label || reg.id,
      strength: -1,
    };
  }
  return {
    id: reg.id,
    members: [reg.id],
    label: reg.label || reg.player_a_name || reg.id,
    strength: combinedStrength(registrationLevelMeta(modality, reg), { useUnified: !isDefaultSport(modality) }),
  };
}

/** Lista de inscrições → entrants, na mesma ordem. */
export function registrationsToEntrants(registrations = [], options = {}) {
  return registrations.map((r) => registrationToEntrant(r, options));
}
