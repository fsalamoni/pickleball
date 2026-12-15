/**
 * O esporte de uma RESERVA (docs/62, etapa 2).
 *
 * A quadra é a fonte: ela diz quais esportes recebe (`sportsOf(quadra)`), e a
 * reserva grava em qual deles a pessoa vai jogar — campo opcional `sport`,
 * lido sempre por `sportOf(reserva)` (ausente = pickleball).
 */
import { DEFAULT_SPORT, sportsOf } from '@/core/domain/sports';
import { t } from '@/core/i18n';

/** As quadras que recebem o esporte; sem esporte pedido, todas. */
export function courtsForSport(courts = [], sport = '') {
  return sport ? courts.filter((c) => sportsOf(c).includes(sport)) : courts;
}

/**
 * O campo `sport` de uma reserva nova, pronto para espalhar no documento.
 *
 *  - esporte pedido: a quadra tem de recebê-lo;
 *  - nada pedido e a quadra recebe UM esporte: é ele;
 *  - nada pedido e a quadra recebe vários: falta a escolha.
 *
 * Reserva de pickleball que ninguém precisou escolher não grava nada: a arena
 * só de pickleball segue escrevendo o documento de sempre.
 *
 * @param {object|null} court a quadra da reserva (nula na arena sem quadras)
 * @param {string} [requested] o esporte que a tela mandou
 * @returns {{ sport?: string }}
 * @throws {Error} quando a quadra não recebe o esporte ou falta escolher
 */
export function bookingSportField(court, requested = '') {
  const sports = sportsOf(court);
  if (requested) {
    if (!sports.includes(requested)) throw new Error(t('Esta quadra não recebe o esporte escolhido.'));
    return { sport: requested };
  }
  if (sports.length > 1) throw new Error(t('Escolha o esporte da reserva.'));
  return sports[0] === DEFAULT_SPORT ? {} : { sport: sports[0] };
}
