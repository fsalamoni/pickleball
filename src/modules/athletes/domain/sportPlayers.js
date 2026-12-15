/**
 * "Encontrar jogadores" num esporte que NÃO é o pickleball (docs/62 §5E).
 *
 * No pickleball a busca parte do ranking da plataforma (ou do DUPR). Os outros
 * esportes ainda não têm ranking aqui (etapa 7): quem aparece é quem DISSE que
 * joga o esporte, e a proximidade é pelo nível que cada um declarou NELE — o
 * rating e o nível de pickleball nunca entram na conta.
 *
 * Nível desconhecido não barra ninguém: quem não declarou segue na lista (no
 * fim dela) e só sai quando a pessoa pede "nível parecido" tendo o dela.
 */
import { sportLevelsOf, sportsOf } from '@/core/domain/sports';
import { sportLevelGap, sportLevelValue } from '@/core/domain/sportLevels';

/**
 * @param {Array<object>} athletes o diretório (`athlete_profiles`)
 * @param {{ sport: string, uid?: string|null, myLevel?: number|null, closeOnly?: boolean }} opts
 *   `myLevel`: o meu nível NO ESPORTE, no eixo do sorteio (`useMyLevelFor`).
 * @returns {Array<object>} cada pessoa com `sport_level` (o id declarado, ou
 *   `null`) e `level_gap` (a distância até o meu nível, ou `null`), dos mais
 *   próximos aos mais distantes; sem nível, por nome, no fim.
 */
export function sportPlayers(athletes, { sport, uid = null, myLevel = null, closeOnly = false } = {}) {
  const meu = Number.isFinite(myLevel) ? myLevel : null;
  const perto = sportLevelGap(sport, 1);
  return (athletes || [])
    .filter((a) => a?.id && a.id !== uid && sportsOf(a).includes(sport))
    .map((a) => {
      const id = sportLevelsOf(a)[sport] || null;
      const valor = sportLevelValue(sport, id);
      return { ...a, sport_level: id, level_gap: meu != null && valor != null ? Math.abs(valor - meu) : null };
    })
    .filter((p) => !closeOnly || meu == null || (p.level_gap != null && p.level_gap <= perto))
    .sort((a, b) => (a.level_gap ?? Infinity) - (b.level_gap ?? Infinity)
      || String(a.platform_name || '').localeCompare(String(b.platform_name || '')));
}
