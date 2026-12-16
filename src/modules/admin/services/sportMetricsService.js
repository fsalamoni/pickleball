/**
 * Números da plataforma por ESPORTE (docs/62 §5O), para o Painel admin →
 * Visão geral. Só contagens no servidor (`getCountFromServer`), uma por
 * coleção e esporte — nenhum documento é lido.
 *
 * O pickleball não entra: sem esporte gravado é pickleball, e "quem não
 * escolheu" não se conta por consulta. Cada contagem falha sozinha e volta
 * `null` ("não deu para contar"), nunca zero (docs/27).
 */
import { collection, getCountFromServer, query, where } from 'firebase/firestore';
import { db } from '@/core/config/firebase';

/** O que se conta e por qual campo: lista (`array-contains`) ou cópia única (`==`). */
export const SPORT_METRICS = Object.freeze([
  { id: 'users', col: 'users', field: 'sports', lista: true },
  { id: 'arenas', col: 'arenas', field: 'sports', lista: true },
  { id: 'clubs', col: 'clubs', field: 'sports', lista: true },
  { id: 'coaches', col: 'coaches', field: 'sports', lista: true },
  { id: 'modalities', col: 'tournament_modalities', field: 'sport', lista: false },
  { id: 'game_days', col: 'game_days', field: 'sport', lista: false },
  { id: 'leagues', col: 'leagues', field: 'sport', lista: false },
  { id: 'listings', col: 'market_listings', field: 'sports', lista: true },
]);

/** @returns {Promise<Record<string, number|null>>} contagem por métrica (`null` = falhou). */
export async function countSportMetrics(sport) {
  const r = await Promise.allSettled(SPORT_METRICS.map((m) => getCountFromServer(
    query(collection(db, m.col), where(m.field, m.lista ? 'array-contains' : '==', sport)),
  )));
  return Object.fromEntries(SPORT_METRICS.map((m, i) => [m.id, r[i].status === 'fulfilled' ? r[i].value.data().count : null]));
}
