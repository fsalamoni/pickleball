/**
 * Agregação pura do desempenho pessoal do jogador.
 *
 * Recebe o histórico de participações (já montado por
 * `tournament/domain/participation.js`, agrupado por torneio) e consolida um
 * resumo de desempenho: jogos, vitórias/derrotas, aproveitamento, pódios e
 * títulos — geral e por formato. Sem I/O: apenas transformação de dados.
 */

import { MODALITY_FORMAT, TOURNAMENT_STATUS, TOURNAMENT_STAGE_TYPE } from '@/modules/tournament/domain/constants';
import { isDefaultSport } from '@/core/domain/sports';

/**
 * Estruturas que geram jogos 2×2 (duplas) MESMO com inscrição individual: a
 * Americana e o Mexicano montam duplas por rotação a partir dos inscritos
 * individuais. Uma modalidade com `format: 'singles'` mas com uma dessas fases
 * é, na prática, jogada em DUPLAS.
 */
const ROTATION_DOUBLES_STAGES = new Set([
  TOURNAMENT_STAGE_TYPE.AMERICANO,
  TOURNAMENT_STAGE_TYPE.MEXICANO,
  // Americano em etapas: cada etapa é um Americano — duplas por rotação.
  TOURNAMENT_STAGE_TYPE.AMERICANO_ETAPAS,
]);

/** A modalidade tem alguma fase de rotação (americana/mexicano) → jogos 2×2. */
function modalityPlaysDoubles(modality) {
  const stages = Array.isArray(modality?.stages) ? modality.stages : [];
  return stages.some((s) => ROTATION_DOUBLES_STAGES.has(s?.type));
}

/** Aproveitamento (0–1) a partir de vitórias e derrotas, ou null se não houve jogos decididos. */
export function winRate(wins, losses) {
  const decided = (Number(wins) || 0) + (Number(losses) || 0);
  if (decided === 0) return null;
  return (Number(wins) || 0) / decided;
}

/**
 * Normaliza qualquer rótulo de formato para os DOIS únicos formatos reais da
 * plataforma: 'singles' (individual) e 'doubles' (duplas). Só um rótulo
 * explicitamente 'singles' vira individual; qualquer outro — 'doubles',
 * 'americano', 'mexicano', 'king_of_court', vazio/indefinido — é DUPLAS,
 * porque nesses formatos os jogos são disputados em duplas.
 *
 * @param {string|null|undefined} format
 * @returns {'singles'|'doubles'}
 */
export function normalizeStatsFormat(format) {
  return format === MODALITY_FORMAT.SINGLES ? MODALITY_FORMAT.SINGLES : MODALITY_FORMAT.DOUBLES;
}

/**
 * Descobre o formato REAL de uma inscrição para fins de estatística.
 *
 * Regra do produto: o formato é uma propriedade do JOGO, não de quem está
 * cadastrado. É DUPLAS quando:
 *  - a inscrição tem um PARCEIRO (mesmo convidado avulso, sem conta — basta o
 *    nome); OU
 *  - a modalidade é de rotação (Americana/Mexicano): a inscrição é individual,
 *    mas os jogos são 2×2 — o parceiro muda a cada rodada.
 * Só é individual quando NÃO há parceiro, NÃO é rotação, E a modalidade é
 * explicitamente 'singles' (ex.: pontos corridos/chaves 1×1).
 *
 * @param {{ player_b_user_id?: string, player_b_name?: string }|null|undefined} registration
 * @param {{ format?: string, stages?: Array<{type?: string}> }|null|undefined} modality
 * @returns {'singles'|'doubles'}
 */
export function resolveEntryFormat(registration, modality) {
  const hasPartner = Boolean(
    registration?.player_b_user_id || String(registration?.player_b_name || '').trim(),
  );
  if (hasPartner) return MODALITY_FORMAT.DOUBLES;
  // Americana/Mexicano: inscrição individual, mas jogos 2×2 (duplas por rotação).
  if (modalityPlaysDoubles(modality)) return MODALITY_FORMAT.DOUBLES;
  return normalizeStatsFormat(modality?.format);
}

function emptyBucket() {
  return { played: 0, wins: 0, losses: 0 };
}

function accumulate(bucket, ranking) {
  bucket.played += Number(ranking.played) || 0;
  bucket.wins += Number(ranking.wins) || 0;
  bucket.losses += Number(ranking.losses) || 0;
}

/**
 * Consolida o desempenho do jogador a partir do histórico agrupado por torneio.
 *
 * @param {Array<{ tournament: object|null, entries: Array<object> }>} history
 * @returns {{
 *   tournaments: number,
 *   registrations: number,
 *   played: number,
 *   wins: number,
 *   losses: number,
 *   winRate: number|null,
 *   titles: number,
 *   podiums: number,
 *   byFormat: Record<string, { played: number, wins: number, losses: number, winRate: number|null }>,
 * }}
 */
export function buildPlayerStats(history) {
  // Os esportes não se misturam (docs/62 §1 e §5H): até a etapa 7 estes números
  // são os de PICKLEBALL — a categoria de outro esporte fica fora (ela segue
  // no histórico de torneios). Modalidade que não carregou conta como antes.
  const groups = (Array.isArray(history) ? history : [])
    .map((g) => ({ ...g, entries: (g?.entries || []).filter((e) => isDefaultSport(e?.modality)) }))
    .filter((g) => g.entries.length > 0);

  const totals = emptyBucket();
  const byFormat = {};
  let registrations = 0;
  let titles = 0;
  let podiums = 0;

  groups.forEach((group) => {
    const finished = group?.tournament?.status === TOURNAMENT_STATUS.FINISHED;
    (group?.entries || []).forEach((entry) => {
      registrations += 1;
      const ranking = entry?.ranking;
      if (!ranking) return;

      accumulate(totals, ranking);

      // Formato REAL (duplas quando há parceiro; americano conta como duplas).
      const format = resolveEntryFormat(entry?.registration, entry?.modality);
      if (!byFormat[format]) byFormat[format] = emptyBucket();
      accumulate(byFormat[format], ranking);

      // Pódios e títulos só contam em torneios já encerrados.
      if (finished && ranking.position) {
        if (ranking.position === 1) titles += 1;
        if (ranking.position <= 3) podiums += 1;
      }
    });
  });

  const byFormatWithRate = {};
  Object.entries(byFormat).forEach(([format, b]) => {
    byFormatWithRate[format] = { ...b, winRate: winRate(b.wins, b.losses) };
  });

  return {
    tournaments: groups.length,
    registrations,
    played: totals.played,
    wins: totals.wins,
    losses: totals.losses,
    winRate: winRate(totals.wins, totals.losses),
    titles,
    podiums,
    byFormat: byFormatWithRate,
  };
}
