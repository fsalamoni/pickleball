/**
 * RECUPERAÇÃO DOS RANKINGS — o gatilho que não disparou.
 *
 * Os rankings da plataforma (ELO, 2.0–8.0 e duplas) são recalculados por
 * GATILHO: cada resultado publicado acorda uma Cloud Function. Gatilho tem um
 * ponto cego: se a função não existe no momento da escrita, o evento se perde —
 * não há fila, não há nova tentativa. E a função pode deixar de existir por
 * motivos que nada têm a ver com o PickleRush:
 *
 * 🐞 2026-09-22: o projeto Firebase é compartilhado com outro aplicativo, e o
 * deploy dele apagou as funções daqui. Um dia de jogo publicado naquela noite
 * (12 partidas) NUNCA entrou no ranking 2.0–8.0 — a última passada do servidor
 * era de 18/09. Quando as funções voltaram, nada aconteceu, porque nada novo foi
 * escrito: o ranking esperava um evento que já tinha passado.
 *
 * ## O que esta peça faz
 *
 * Cada passada do servidor guarda uma IMPRESSÃO do que leu (quantas partidas de
 * torneio decididas, quantos jogos de dia de jogo publicados e a assinatura dos
 * torneios elegíveis). A recuperação agendada lê a impressão ATUAL — duas
 * contagens (uma leitura por mil documentos) e a lista de torneios — e compara.
 * Diferente, ou sem impressão nenhuma (a primeira vez depois deste deploy),
 * pede um recálculo. Igual, não faz nada: não grava, não suja o histórico.
 *
 * Limite honesto: editar o PLACAR de um jogo já publicado não muda contagem
 * nem assinatura. Se essa edição acontecer justamente com as funções fora do
 * ar, ela só entra na próxima passada. Contar tudo campo a campo custaria ler a
 * base inteira a cada meia hora — é o preço que não vale a pena pagar pelo caso
 * mais raro.
 */

const { createHash } = require('node:crypto');

const { computeSignature, FINISHED_STATUSES } = require('./ranking');
const { LEAGUE_RANKING_STATUSES, leagueSignature } = require('./leagueRanking');

/** Status do espelho de dia de jogo que conta para o ranking. */
const STATUS_JOGO_PUBLICADO = 'finished';

/**
 * A impressão de uma leitura. É o que a passada grava e o que a recuperação
 * compara — as duas pontas usam ESTA função, para não divergirem.
 *
 * A assinatura dos torneios vai como hash: com cem torneios ela passa de 5 kB,
 * e o que importa é só saber se mudou.
 *
 * Ligas: a contagem dos jogos `done` das ligas que valem e a assinatura delas
 * (id + situação) — cancelar uma liga muda o ranking sem mudar contagem nenhuma.
 *
 * @param {{ partidasTorneio: number, jogosEvento: number, assinatura: string, jogosLiga?: number, assinaturaLigas?: string }} p
 * @returns {{ tournament_matches: number, club_event_games: number, signature_hash: string, league_matches: number, league_hash: string }}
 */
function impressaoDosResultados({ partidasTorneio, jogosEvento, assinatura, jogosLiga = 0, assinaturaLigas = '' }) {
  return {
    tournament_matches: Number(partidasTorneio) || 0,
    club_event_games: Number(jogosEvento) || 0,
    signature_hash: createHash('sha1').update(String(assinatura || '')).digest('hex'),
    league_matches: Number(jogosLiga) || 0,
    league_hash: createHash('sha1').update(String(assinaturaLigas || '')).digest('hex'),
  };
}

/**
 * Faltou alguma passada? Sem impressão anterior conta como "faltou": é o caso
 * da primeira execução depois deste deploy, e o caso de uma passada que morreu
 * antes de gravar o resultado.
 *
 * @param {object|null|undefined} anterior impressão gravada pela última passada
 * @param {object} atual impressão lida agora
 * @returns {boolean}
 */
function precisaRecuperar(anterior, atual) {
  if (!anterior || typeof anterior !== 'object') return true;
  return anterior.tournament_matches !== atual.tournament_matches
    || anterior.club_event_games !== atual.club_event_games
    || anterior.signature_hash !== atual.signature_hash
    || anterior.league_matches !== atual.league_matches
    || anterior.league_hash !== atual.league_hash;
}

/** Instante em ms de um campo gravado (Timestamp do Firestore, Date ou número). */
function emMs(v) {
  if (!v) return 0;
  if (typeof v === 'number') return v;
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (v instanceof Date) return v.getTime();
  return 0;
}

/** De quanto em quanto tempo a conferência COMPLETA roda mesmo sem motivo. */
const CONFERENCIA_PERIODICA_MS = 6 * 60 * 60 * 1000;
/** Igual ao lease de `platformRankings.js`: passada mais velha que isso morreu no meio. */
const LEASE_PRESO_MS = 9 * 60 * 1000;

/**
 * POR OCORRÊNCIA, não por relógio (docs/60 §5.3). A conferência completa lê a
 * lista inteira de torneios e as ligas — feita a cada 30 min, ela crescia com
 * a base para sempre. Agora a execução de 30 min lê SÓ o documento do
 * trabalhador e confere a lista inteira apenas quando há um motivo:
 *
 *  - `sem-registro`: nunca conferiu (primeira vez depois deste deploy);
 *  - `pedido`: a vigilância viu função apagada e recriada (o caso de 2026-09-22)
 *    e gravou `catchup_requested_ms`;
 *  - `falha`: a última passada terminou em erro depois da última conferência;
 *  - `lease-preso`: uma passada começou e não terminou (estouro de tempo ou de
 *    memória mata o processo sem gravar o erro);
 *  - `periodica`: rede de segurança, a cada 6 h.
 *
 * @param {object} worker `platform_settings/ranking_worker`
 * @param {number} agoraMs
 * @returns {string|null} o motivo, ou `null` (nada a conferir)
 */
function motivoDaConferencia(worker, agoraMs) {
  const w = worker || {};
  const ultima = emMs(w.last_catchup_ms);
  if (!ultima) return 'sem-registro';
  if (emMs(w.catchup_requested_ms) > ultima) return 'pedido';
  const erro = emMs(w.last_error_at);
  if (erro > ultima && erro >= emMs(w.last_run_at)) return 'falha';
  const desde = emMs(w.running_since);
  if (desde && agoraMs - desde > LEASE_PRESO_MS) return 'lease-preso';
  if (agoraMs - ultima >= CONFERENCIA_PERIODICA_MS) return 'periodica';
  return null;
}

/**
 * Lê a impressão ATUAL do banco, barata: duas contagens e a lista de torneios.
 * @param {import('firebase-admin/firestore').Firestore} db
 */
async function lerImpressaoAtual(db) {
  const [partidas, jogos, torneios, ligas] = await Promise.all([
    db.collection('tournament_matches').where('status', 'in', FINISHED_STATUSES).count().get(),
    db.collection('club_event_games').where('status', '==', STATUS_JOGO_PUBLICADO).count().get(),
    db.collection('tournaments').get(),
    db.collection('leagues').where('status', 'in', LEAGUE_RANKING_STATUSES).get(),
  ]);
  const contagens = await Promise.all(ligas.docs.map((d) => d.ref.collection('matches').where('status', '==', 'done').count().get()));
  return impressaoDosResultados({
    partidasTorneio: partidas.data().count,
    jogosEvento: jogos.data().count,
    assinatura: computeSignature(torneios.docs.map((d) => ({ id: d.id, ...d.data() }))),
    jogosLiga: contagens.reduce((s, c) => s + c.data().count, 0),
    assinaturaLigas: leagueSignature(ligas.docs.map((d) => ({ id: d.id, status: d.data().status }))),
  });
}

/**
 * Confere e, se faltou passada, pede o recálculo.
 *
 * @param {import('firebase-admin/firestore').Firestore} db
 * @param {object} deps
 * @param {(db: object, motivo: string, opts?: object) => Promise<object>} deps.requestRankingRecompute
 * @param {(db: object) => Promise<object>} [deps.lerImpressao] injetável nos testes
 * @param {object} [deps.logger]
 * @returns {Promise<{ ran: boolean, reason: string }>}
 */
async function recuperarSeFaltou(db, deps) {
  const log = deps.logger || console;
  const lerImpressao = deps.lerImpressao || lerImpressaoAtual;

  const agora = Number(deps.agoraMs) || Date.now();
  const ref = db.collection('platform_settings').doc('ranking_worker');
  const workerSnap = await ref.get();
  const worker = workerSnap.exists ? workerSnap.data() : {};
  const motivo = motivoDaConferencia(worker, agora);
  if (!motivo) return { ran: false, reason: 'sem-motivo' };
  const anterior = worker.last_result ? worker.last_result.fingerprint : null;

  const atual = await lerImpressao(db);
  // Marca a conferência feita (a próxima só com um motivo novo). Falhar aqui
  // não impede a recuperação: no pior caso a próxima execução confere de novo.
  try {
    await ref.set({ last_catchup_ms: agora, last_catchup_reason: motivo }, { merge: true });
  } catch (err) {
    log.warn('Ranking: não deu para marcar a conferência.', { err: err && err.message });
  }
  if (!precisaRecuperar(anterior, atual)) return { ran: false, reason: 'em-dia' };

  log.info('Ranking: resultado sem passada correspondente — recuperando.', { anterior, atual, motivo });
  const res = await deps.requestRankingRecompute(db, 'recuperacao-agendada', { logger: log });
  return { ran: Boolean(res && res.ran), reason: res && res.ran ? 'recalculado' : (res && res.reason) || 'coalesced' };
}

module.exports = {
  impressaoDosResultados,
  motivoDaConferencia,
  CONFERENCIA_PERIODICA_MS,
  precisaRecuperar,
  lerImpressaoAtual,
  recuperarSeFaltou,
  STATUS_JOGO_PUBLICADO,
};
