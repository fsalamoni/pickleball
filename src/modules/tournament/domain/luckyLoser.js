/**
 * Marcas do mata-mata. Lucky loser (exceção à regra, docs/61): o vencedor de um jogo do mata-mata
 * desistiu e quem perdeu segue na chave no lugar dele. Arquivo-folha (sem
 * imports) para o selo das telas públicas não puxar o motor de progressão.
 *
 * A marca `lucky_loser_out` guarda QUEM desistiu; ela só vale enquanto essa
 * pessoa ainda é o vencedor gravado — se o resultado for corrigido e o
 * vencedor mudar, a marca deixa de valer sozinha.
 */
export function isLuckyLoserMatch(m) {
  const fora = Array.isArray(m?.lucky_loser_out) ? m.lucky_loser_out.map(String) : [];
  const lado = m?.winner_side === 'a' ? m.side_a_ids : m?.winner_side === 'b' ? m.side_b_ids : null;
  const vencedor = (lado || []).map(String);
  return fora.length > 0 && vencedor.length === fora.length && fora.every((id) => vencedor.includes(id));
}

/**
 * CHAVE DE CONSOLAÇÃO (exceção à regra, docs/61): quem perde o PRIMEIRO jogo
 * da chave principal disputa uma segunda chave, à parte. Os jogos dela ficam
 * na mesma fase com `bracket: 'cons'` — fora da chave principal, do pódio e da
 * classificação da fase. O valor é gravado: nunca renomeie.
 */
export const CONSOLATION_BRACKET = 'cons';

/** É um jogo da chave de consolação? */
export function isConsolationMatch(m) {
  return m?.bracket === CONSOLATION_BRACKET;
}
