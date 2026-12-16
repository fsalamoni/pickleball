/**
 * RANKING DE CADA ESPORTE (docs/62 §5M) — os esportes que não são pickleball.
 *
 * Roda na MESMA passada do recálculo da plataforma (`platformRankings.js`),
 * sobre a MESMA leitura: os jogos de torneio com `sport` (cópia da modalidade),
 * os jogos de dia de jogo publicados com `sport` e os jogos das ligas de outro
 * esporte. Cada esporte tem a sua conta (os esportes nunca se misturam), com o
 * MESMO motor do ranking nacional (ELO) e a MESMA regra do W.O.
 *
 * Grava `sport_rankings/{esporte}_{uid}` (só o servidor; a regra recusa
 * escrita até do admin, como nos outros rankings). A tela lê por
 * `where('sport', '==', x)` — uma igualdade, sem índice composto.
 *
 * ponytail: todo mundo começa no mesmo rating (sem semente pelo nível
 * declarado no esporte); semear exige a ordem dos níveis de cada esporte no
 * servidor, com paridade contra `src/core/domain/sportLevels.js`.
 */

const { computeRatings } = require('./ranking');

const SPORT_RANKINGS = 'sport_rankings';
const ESPORTE = /^[a-z][a-z_]{1,29}$/;

const esporteDe = ({ sport } = {}) => (typeof sport === 'string' && ESPORTE.test(sport) ? sport : null);

/** Os esportes (fora o pickleball) que têm algum jogo nas fontes. Puro. */
function esportesDosJogos({ tournamentMatches = [], clubEventMatches = [], leagueBySport = {} } = {}) {
  const todos = new Set(Object.keys(leagueBySport).filter((s) => ESPORTE.test(s)));
  [...tournamentMatches, ...clubEventMatches].forEach((m) => {
    const s = esporteDe(m || {});
    if (s) todos.add(s);
  });
  return [...todos].sort();
}

/**
 * As linhas do ranking de UM esporte (pura). `jogos` já normalizados e com a
 * regra do W.O. aplicada (a parte do ELO).
 */
function linhasDoEsporte(sport, jogos, { profileById = new Map(), excluidas = new Set(), resumo = () => ({}) } = {}) {
  return computeRatings(jogos, {})
    .filter((p) => !excluidas.has(p.player_id))
    .map((p, i) => {
      const perfil = profileById.get(p.player_id) || {};
      const { sport_levels: niveis } = perfil;
      return {
        sport,
        uid: p.player_id,
        rating: p.rating,
        peak_rating: p.peak_rating,
        games: p.games,
        wins: p.wins,
        losses: p.losses,
        points_for: p.points_for,
        points_against: p.points_against,
        points_balance: p.points_balance,
        tournaments: p.tournaments,
        position: i + 1,
        ...resumo(perfil),
        // Os níveis do resumo são os do pickleball: aqui não valem.
        level: null,
        leveling_level: null,
        // O nível declarado NESTE esporte.
        sport_level: (niveis && typeof niveis === 'object' && typeof niveis[sport] === 'string') ? niveis[sport] : null,
      };
    });
}

const idDaLinha = (l) => `${l.sport}_${l.uid}`;

module.exports = {
  SPORT_RANKINGS, esporteDe, esportesDosJogos, linhasDoEsporte, idDaLinha,
};
