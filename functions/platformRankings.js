/**
 * RECÁLCULO DE TODOS OS RANKINGS DA PLATAFORMA, no servidor.
 *
 * Uma passada só, a partir da MESMA leitura, produzindo os três rankings que
 * dependem de resultado de partida:
 *
 *   · ELO / ranking nacional   → `player_ratings` + `rating_history`
 *   · rating estilo DUPR 2–8   → `player_skill_ratings` + `skill_rating_history`
 *   · ranking de DUPLAS        → `doubles_rankings`
 *
 * ## Por que isto existe (e por que no servidor)
 *
 * Materializar ranking é escrita em coleção que, pelas regras, só o admin da
 * plataforma escreve — e com razão: é o placar oficial de todo mundo. O
 * cliente tentava recalcular na publicação, mas quem publica um dia de jogo
 * quase nunca é o admin: a escrita era recusada e o erro caía num `catch` com
 * log. Na prática, o ranking só se atualizava quando o admin clicava no botão.
 * Aqui a função roda com privilégio de servidor, então funciona para QUALQUER
 * pessoa que publique um resultado.
 *
 * ## O que foi corrigido junto
 *
 * O recálculo de servidor que já existia (`ranking.js`) lia apenas
 * `tournament_matches` — ignorava `club_event_games`, que é onde vivem os
 * resultados de dia de jogo. Como o cliente lia os dois, os dois escreviam
 * rankings DIFERENTES na mesma coleção e vencia quem rodasse por último: uma
 * mudança de status de torneio apagava do ranking nacional todos os dias de
 * jogo. Aqui as duas fontes entram sempre, como no cliente.
 *
 * ## Coalescência (por que não recalcula N vezes)
 *
 * Publicar um dia de jogo escreve dezenas de partidas de uma vez, e cada
 * escrita acorda um gatilho. Recalcular a plataforma inteira por partida seria
 * absurdo. O controle é um "lease" em `platform_settings/ranking_worker`:
 * quem chega primeiro recalcula; quem chega durante marca `pending` e sai na
 * hora; ao terminar, quem estava rodando vê o `pending` e faz UMA passada
 * final. Resultado: a rajada inteira custa duas passadas, e a última enxerga
 * todos os resultados.
 *
 * Os motores são cópias fiéis dos do cliente, com teste de paridade em
 * `functions/engines/parity.test.js`.
 */

const { FieldValue } = require('firebase-admin/firestore');

const {
  computeRatings, seedFromLevelOrdinal, resolveSideUids, toMillis,
  computeSignature, isEligible, LEVEL_IDS, FINISHED_STATUSES,
} = require('./ranking');
const { computeDuprRatings, seedFromProfile } = require('./engines/dupr');
const { computeDoublesRanking } = require('./engines/doubles');
const { impressaoDosResultados } = require('./rankingCatchUp');
const { loadLeagueGames } = require('./leagueRanking');
const { normalizeWalkoverPolicy, walkoverTreatment } = require('./walkoverPolicy');
const {
  SPORT_RANKINGS, esportesDosJogos, linhasDoEsporte, idDaLinha,
} = require('./sportRankings');

/* --------------------------------------------------------------- constantes */

const ELO_COLLECTION = 'player_ratings';
const ELO_HISTORY = 'rating_history';
const ELO_HISTORY_MAX = 50;

const DUPR_COLLECTION = 'player_skill_ratings';
const DUPR_HISTORY = 'skill_rating_history';
const DUPR_HISTORY_MAX = 150;

const DOUBLES_COLLECTION = 'doubles_rankings';

const SAFE_BATCH_WRITE_SIZE = 450;
/** Gravando rating + histórico no mesmo lote são 2 escritas por atleta. */
const COMBINED_BATCH_ROWS = 200;

const WORKER_DOC = 'ranking_worker';
const SETTINGS_COLLECTION = 'platform_settings';
/** A regra do admin para o W.O. no ranking (docs/18 §11). */
const RANKING_POLICY_DOC = 'ranking_policy';
/** Depois disto, um lease é considerado abandonado (instância morreu no meio). */
const LEASE_TTL_MS = 9 * 60 * 1000;
/** Teto de passadas extras por rajada — evita ping-pong infinito. */
const MAX_PASSADAS_EXTRAS = 2;

/**
 * Tabela de níveis (id + USAP) para a semente do rating 2.0–8.0.
 * Espelha `src/modules/leveling/data/levels.js`; a ORDEM importa (o ELO usa o
 * índice) e o `usap` importa (o motor DUPR converte o texto em rating).
 * O teste de paridade confere a ordem contra a tabela do cliente.
 */
const LEVEL_TABLE = [
  { id: 'iniciante_1', usap: '1.0 – 1.5' },
  { id: 'iniciante_2', usap: '2.0' },
  { id: 'iniciante_plus', usap: '2.5' },
  { id: 'intermediario', usap: '3.0' },
  { id: 'intermediario_plus', usap: '3.5' },
  { id: 'avancado', usap: '4.0' },
  { id: 'pro', usap: '4.5' },
  { id: 'open', usap: '5.0+' },
];

/* ------------------------------------------------------------- normalização */

/**
 * Por que uma partida DECIDIDA ficou fora dos rankings. São os motivos que o
 * painel do admin mostra — o "joguei e não apareci" deixa de ser mistério.
 */
const MOTIVO_FORA = Object.freeze({
  /** Torneio em rascunho, privado, cancelado, arquivado ou apagado. */
  TORNEIO_FORA: 'torneio_fora',
  /** Inscrição sem conta na plataforma (jogador digitado, provisório, vaga). */
  SEM_CONTA: 'sem_conta',
  /** Jogo de dia de jogo com lado vazio ou atleta sem uid. */
  JOGO_INCOMPLETO: 'jogo_incompleto',
  /** Partida marcada como encerrada sem vencedor. */
  SEM_VENCEDOR: 'sem_vencedor',
});

/** Por que o torneio não é elegível — o motivo que a pessoa consegue agir. */
function motivoDoTorneio(t) {
  if (!t) return 'apagado';
  if (t.archived === true) return 'arquivado';
  if (t.status === 'draft') return 'rascunho';
  if (t.status === 'cancelled') return 'cancelado';
  if (t.visibility !== 'public') return 'privado';
  return 'outro';
}

/** Relatório vazio: só contagens e ids — o documento do worker é público. */
function relatorioVazio() {
  return {
    torneio: { lidas: 0, usadas: 0, por_motivo: {}, torneio_fora: {} },
    dia_de_jogo: { lidas: 0, usadas: 0, por_motivo: {} },
    /** Jogos de LIGA (`leagueRanking.js`): os decididos lidos, os usados e por quê. */
    liga: { lidas: 0, usadas: 0, por_motivo: {} },
    /** W.O. e jogo sem placar: contam no ELO e no de duplas, não no 2.0–8.0. */
    sem_placar: 0,
    /** W.O. pela regra do admin (docs/18 §11): quantos, pela metade e fora de cada ranking. */
    wo: { total: 0, elo_meio: 0, elo_fora: 0, duplas_fora: 0 },
    /** Torneios com partidas fora, os que mais perdem primeiro (até 10). */
    torneios: [],
  };
}

function somar(mapa, chave) {
  mapa[chave] = (mapa[chave] || 0) + 1;
}

/**
 * Constrói a lista de jogos normalizados a partir das DUAS fontes.
 * Espelha `src/modules/rating/domain/gameLog.js` + o filtro de elegibilidade
 * de `ratingService.recomputeAllRatings({ onlyPublicClosed: true })`.
 *
 * Com `report` (ver `relatorioVazio`), conta POR QUE cada partida decidida
 * ficou de fora — o resultado é o mesmo com ou sem ele.
 *
 * @param {object} p
 * @param {Array} p.tournamentMatches jogos de torneio finalizados
 * @param {Array} p.clubEventMatches jogos de `club_event_games` finalizados
 * @param {Map} p.regById inscrições por id
 * @param {Set} p.eligibleTournamentIds torneios públicos e encerrados
 * @param {Map} [p.tournamentById] torneios por id (só para o relatório)
 * @param {object} [p.report] relatório a preencher
 * @param {{ games: Array, fora: string[], lidos: number }} [p.league] jogos de liga já resolvidos (`loadLeagueGames`)
 * @returns {Array<object>}
 */
function normalizeMatches({
  tournamentMatches, clubEventMatches, regById, eligibleTournamentIds,
  tournamentById = null, report = null, league = null, sport = null,
}) {
  // `sport`: `null` = pickleball (o de sempre, que pula todo jogo com esporte);
  // um id = só os jogos daquele esporte (docs/62 §5M).
  const doEsporte = ({ sport: s } = {}) => (s || null) === sport;
  // O match tie-break (`mtb`) vale UM game nas somas (docs/62 §5J).
  const parcial = (g, lado) => {
    if (sport && g && g.mtb) return (Number(g[lado]) || 0) > (Number(g[lado === 'a' ? 'b' : 'a']) || 0) ? 1 : 0;
    return Number(g && g[lado]) || 0;
  };
  const out = [];
  const porTorneio = new Map();
  const foraDoTorneio = (tid, motivo, extra = {}) => {
    if (!report) return;
    somar(report.torneio.por_motivo, motivo);
    const chave = tid || 'sem_torneio';
    const atual = porTorneio.get(chave) || { id: tid || null, fora: 0, motivo, sem_conta: 0, inscricoes_sem_conta: new Set() };
    atual.fora += 1;
    if (extra.semConta) {
      atual.sem_conta += 1;
      extra.semConta.forEach((rid) => atual.inscricoes_sem_conta.add(rid));
    }
    porTorneio.set(chave, atual);
  };

  tournamentMatches.forEach((m) => {
    // Confrontos de EQUIPES não pontuam aqui: cada etapa já é espelhada com os
    // uids reais em `club_event_games`, e contariam duas vezes.
    if (m.team_confrontation) return;
    // Cada jogo leva a cópia do esporte da modalidade (pickleball não grava
    // nada): cada esporte só soma os seus (docs/62 §5H e §5M).
    if (!doEsporte(m)) return;
    if (report) report.torneio.lidas += 1;
    if (m.winner_side !== 'a' && m.winner_side !== 'b') {
      if (report) somar(report.torneio.por_motivo, MOTIVO_FORA.SEM_VENCEDOR);
      return;
    }
    if (!eligibleTournamentIds.has(m.tournament_id)) {
      if (report) {
        const t = tournamentById ? tournamentById.get(m.tournament_id) : null;
        somar(report.torneio.torneio_fora, motivoDoTorneio(t));
      }
      foraDoTorneio(m.tournament_id, MOTIVO_FORA.TORNEIO_FORA);
      return;
    }
    const a = resolveSideUids(m.side_a_ids, regById);
    const b = resolveSideUids(m.side_b_ids, regById);
    if (!a.complete || !b.complete) {
      const semConta = [...(m.side_a_ids || []), ...(m.side_b_ids || [])]
        .filter((rid) => !resolveSideUids([rid], regById).complete);
      foraDoTorneio(m.tournament_id, MOTIVO_FORA.SEM_CONTA, { semConta });
      return;
    }
    const games = Array.isArray(m.games) ? m.games : [];
    const pontosA = games.reduce((s, g) => s + parcial(g, 'a'), 0);
    const pontosB = games.reduce((s, g) => s + parcial(g, 'b'), 0);
    if (report) {
      report.torneio.usadas += 1;
      if (pontosA + pontosB <= 0) report.sem_placar += 1;
    }
    out.push({
      side_a: a.uids,
      side_b: b.uids,
      winner: m.winner_side,
      points_a: pontosA,
      points_b: pontosB,
      tournament_id: m.tournament_id || null,
      // W.O. e o motivo: a regra do admin decide quanto ele vale (`aplicarRegraDoWo`).
      wo: m.status === 'walkover',
      wo_reason: m.status === 'walkover' ? (m.wo_reason || null) : null,
      at: toMillis(m.result_recorded_at) || toMillis(m.updated_at) || toMillis(m.created_at),
    });
  });

  // Dias de jogo (clube e atleta): os ids já são uids de verdade e NÃO
  // dependem de torneio público/encerrado — publicar já é a escolha do dono.
  clubEventMatches.forEach((m) => {
    if (!doEsporte(m)) return;
    if (report) report.dia_de_jogo.lidas += 1;
    if (m.winner_side !== 'a' && m.winner_side !== 'b') {
      if (report) somar(report.dia_de_jogo.por_motivo, MOTIVO_FORA.SEM_VENCEDOR);
      return;
    }
    const sideA = Array.isArray(m.side_a_ids) ? m.side_a_ids : [];
    const sideB = Array.isArray(m.side_b_ids) ? m.side_b_ids : [];
    if (sideA.length === 0 || sideB.length === 0
      || sideA.some((u) => !u) || sideB.some((u) => !u)) {
      if (report) somar(report.dia_de_jogo.por_motivo, MOTIVO_FORA.JOGO_INCOMPLETO);
      return;
    }
    const pontosA = Number(m.score_a) || 0;
    const pontosB = Number(m.score_b) || 0;
    if (report) {
      report.dia_de_jogo.usadas += 1;
      if (pontosA + pontosB <= 0) report.sem_placar += 1;
    }
    out.push({
      side_a: sideA,
      side_b: sideB,
      winner: m.winner_side,
      points_a: pontosA,
      points_b: pontosB,
      tournament_id: m.tournament_id || null,
      source: m.source || 'club_event_game',
      event_id: m.event_id || null,
      club_id: m.club_id || null,
      at: toMillis(m.result_recorded_at) || toMillis(m.created_at) || Date.now(),
    });
  });

  // Ligas: as MESMAS regras do torneio, já aplicadas em `leagueRanking.js`.
  if (league) {
    if (report) {
      report.liga.lidas += league.lidos || 0;
      (league.fora || []).forEach((motivo) => somar(report.liga.por_motivo, motivo));
    }
    (league.games || []).forEach((j) => {
      const pontosA = j.games.reduce((s, g) => s + g.a, 0);
      const pontosB = j.games.reduce((s, g) => s + g.b, 0);
      if (report) {
        report.liga.usadas += 1;
        if (pontosA + pontosB <= 0) report.sem_placar += 1;
      }
      out.push({
        side_a: j.side_a,
        side_b: j.side_b,
        winner: j.winner,
        points_a: pontosA,
        points_b: pontosB,
        tournament_id: null,
        league_id: j.league.id,
        source: 'league',
        wo: j.wo === true,
        wo_reason: j.wo === true ? (j.wo_reason || null) : null,
        at: j.at || Date.now(),
      });
    });
  }

  if (report) {
    report.torneios = Array.from(porTorneio.values())
      .sort((x, y) => y.fora - x.fora || String(x.id).localeCompare(String(y.id)))
      .slice(0, 10)
      .map((t) => {
        const torneio = tournamentById && t.id ? tournamentById.get(t.id) : null;
        return {
          id: t.id,
          // O nome só vai quando o torneio é legível por todos (não arquivado):
          // este relatório mora num documento de leitura pública.
          nome: torneio && torneio.archived !== true ? String(torneio.name || '') : null,
          motivo: t.motivo === MOTIVO_FORA.TORNEIO_FORA ? motivoDoTorneio(torneio) : MOTIVO_FORA.SEM_CONTA,
          partidas_fora: t.fora,
          inscricoes_sem_conta: t.inscricoes_sem_conta.size,
        };
      });
  }

  return out;
}

/**
 * A regra do W.O. do admin (`platform_settings/ranking_policy.walkover`,
 * docs/18 §11): separa os jogos do ranking nacional (ELO, com `weight` 0,5 no
 * W.O. pela metade) dos do ranking de duplas. O 2.0–8.0 recebe todos — ele já
 * ignora jogo sem placar. Jogo que não é W.O. passa igual.
 *
 * @returns {{ elo: Array, duplas: Array }}
 */
function aplicarRegraDoWo(matches, regra, report = null) {
  const elo = [];
  const duplas = [];
  matches.forEach((m) => {
    if (!m.wo) { elo.push(m); duplas.push(m); return; }
    const { eloWeight, doubles } = walkoverTreatment(regra, m.wo_reason);
    if (report) {
      report.wo.total += 1;
      if (eloWeight === 0) report.wo.elo_fora += 1;
      else if (eloWeight < 1) report.wo.elo_meio += 1;
      if (!doubles) report.wo.duplas_fora += 1;
    }
    if (eloWeight > 0) elo.push(eloWeight === 1 ? m : { ...m, weight: eloWeight });
    if (doubles) duplas.push(m);
  });
  return { elo, duplas };
}

function flattenSide(side) {
  return {
    rating: side.rating,
    peak: side.peak_rating,
    games: side.games,
    wins: side.wins,
    losses: side.losses,
    balance: side.points_balance,
    tournaments: side.tournaments,
    reliability: side.reliability,
    provisional: side.provisional,
  };
}

/** Dados de exibição de um atleta, para as linhas materializadas. */
function perfilResumo(profile) {
  return {
    platform_name: profile.platform_name || 'Atleta',
    photo_url: profile.photo_url || '',
    city: profile.city || null,
    state: profile.state || null,
    level: profile.level || null,
    leveling_level: profile.leveling_level || null,
    gender: profile.gender || null,
    age: Number.isFinite(profile.age) ? profile.age : null,
    club_ids: Array.isArray(profile.club_ids) ? profile.club_ids : [],
    clubs: Array.isArray(profile.clubs) ? profile.clubs : [],
  };
}

/**
 * Próximo histórico de ELO de um atleta, ou `null` quando não há o que gravar.
 *
 * Só ganha ponto quando o rating mudou em relação ao ÚLTIMO ponto: o histórico
 * é a evolução do atleta, não um registro de quantas vezes o servidor rodou.
 * Guarda os `ELO_HISTORY_MAX` mais recentes.
 *
 * @param {{ points?: Array<{ at: number, rating: number }> }|undefined} anterior
 * @param {number} rating
 * @param {number} agoraMs
 * @returns {Array<{ at: number, rating: number }>|null}
 */
function proximoHistoricoElo(anterior, rating, agoraMs) {
  const pontos = Array.isArray(anterior && anterior.points) ? anterior.points : [];
  const ultimo = pontos[pontos.length - 1];
  if (ultimo && ultimo.rating === rating) return null;
  return [...pontos.slice(-(ELO_HISTORY_MAX - 1)), { at: agoraMs, rating }];
}

/** Grava um conjunto de documentos em lotes seguros. */
async function gravarEmLotes(db, colecao, linhas, idDe, tamanho = SAFE_BATCH_WRITE_SIZE) {
  for (let i = 0; i < linhas.length; i += tamanho) {
    const batch = db.batch();
    linhas.slice(i, i + tamanho).forEach((linha) => {
      batch.set(db.collection(colecao).doc(idDe(linha)), {
        ...linha,
        updated_at: FieldValue.serverTimestamp(),
      });
    });
    // eslint-disable-next-line no-await-in-loop
    await batch.commit();
  }
}

/** Apaga documentos que não fazem mais parte do ranking (jogos removidos). */
async function apagarOrfaos(db, colecao, idsAtuais, idsExistentes) {
  const vivos = new Set(idsAtuais);
  const mortos = idsExistentes.filter((id) => !vivos.has(id));
  for (let i = 0; i < mortos.length; i += SAFE_BATCH_WRITE_SIZE) {
    const batch = db.batch();
    mortos.slice(i, i + SAFE_BATCH_WRITE_SIZE)
      .forEach((id) => batch.delete(db.collection(colecao).doc(id)));
    // eslint-disable-next-line no-await-in-loop
    await batch.commit();
  }
  return mortos.length;
}

/** O nome de quem teve a conta excluída — o MESMO de `accountDeletion.js`. */
const ATLETA_REMOVIDO = 'Atleta removido';

/**
 * Quais destes uids são de CONTA EXCLUÍDA: sem perfil público E sem
 * `users/{uid}`. Só consulta `users` para quem já está sem perfil (poucos).
 *
 * 🐞 A exclusão de cadastro apaga o rating da pessoa e pseudonimiza o
 * histórico, mas o uid fica nas partidas — e a passada seguinte RECRIAVA a
 * linha dela no ranking, como "Atleta", "Local não informado", ocupando uma
 * posição e abrindo um perfil que não existe.
 *
 * Quem não tem perfil mas TEM conta (não apareceu no diretório ainda) segue
 * no ranking como sempre.
 *
 * @param {import('firebase-admin/firestore').Firestore} db
 * @param {string[]} uids
 * @param {Map<string, object>} profileById
 * @returns {Promise<Set<string>>}
 */
async function contasExcluidas(db, uids, profileById) {
  const semPerfil = [...new Set(uids)].filter((u) => u && !profileById.has(u));
  const fora = new Set();
  for (let i = 0; i < semPerfil.length; i += 100) {
    const fatia = semPerfil.slice(i, i + 100);
    // eslint-disable-next-line no-await-in-loop
    const docs = await db.getAll(...fatia.map((u) => db.collection('users').doc(u)));
    docs.forEach((d, j) => { if (!d.exists) fora.add(fatia[j]); });
  }
  return fora;
}

/**
 * Tira do ranking INDIVIDUAL as linhas de contas excluídas e renumera. Pura.
 * Os jogos continuam valendo para os adversários — a conta só não ocupa
 * posição. (No de duplas a parceria segue, com o nome "Atleta removido": a
 * linha é também de quem continua na plataforma.)
 *
 * @template T
 * @param {Array<T & { uid: string }>} linhas
 * @param {Set<string>} excluidas
 * @param {{ renumerar?: boolean }} [opts]
 * @returns {T[]}
 */
function semContasExcluidas(linhas, excluidas, { renumerar = false } = {}) {
  const ficam = (linhas || []).filter((l) => !excluidas.has(l.uid));
  return renumerar ? ficam.map((l, i) => ({ ...l, position: i + 1 })) : ficam;
}

/* --------------------------------------------------------------- o recálculo */

/**
 * Recalcula e materializa TODOS os rankings da plataforma.
 *
 * @param {import('firebase-admin/firestore').Firestore} db
 * @returns {Promise<object>} resumo (para o log da função)
 */
async function recomputeAllPlatformRankings(db) {
  // 1) Leitura — UMA vez, para os três rankings.
  const [
    tournamentMatchesSnap, clubEventGamesSnap, regsSnap, profilesSnap, tournamentsSnap, regraSnap,
  ] = await Promise.all([
    db.collection('tournament_matches').where('status', 'in', FINISHED_STATUSES).get(),
    db.collection('club_event_games').where('status', '==', 'finished').get(),
    db.collection('tournament_registrations').get(),
    db.collection('athlete_profiles').get(),
    db.collection('tournaments').get(),
    db.collection(SETTINGS_COLLECTION).doc(RANKING_POLICY_DOC).get(),
  ]);
  const ligas = await loadLeagueGames(db);
  const regraDoWo = normalizeWalkoverPolicy(regraSnap.exists ? (regraSnap.data() || {}).walkover : null);

  const tournaments = tournamentsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const eligibleTournamentIds = new Set(tournaments.filter(isEligible).map((t) => t.id));
  const ratingSignature = computeSignature(tournaments);

  const regById = new Map(regsSnap.docs.map((d) => [d.id, d.data()]));
  const profileById = new Map(profilesSnap.docs.map((d) => [d.id, { uid: d.id, ...d.data() }]));

  const tournamentById = new Map(tournaments.map((t) => [t.id, t]));
  const foraDoRanking = relatorioVazio();
  const matches = normalizeMatches({
    tournamentMatches: tournamentMatchesSnap.docs.map((d) => d.data()),
    clubEventMatches: clubEventGamesSnap.docs.map((d) => d.data()),
    regById,
    eligibleTournamentIds,
    tournamentById,
    report: foraDoRanking,
    league: ligas,
  });

  // 2) Sementes — cada motor tem a sua escala.
  const eloSeeds = {};
  const duprSeeds = {};
  profileById.forEach((profile, uid) => {
    const idx = LEVEL_IDS.indexOf(profile.leveling_level);
    if (idx >= 0) eloSeeds[uid] = seedFromLevelOrdinal(idx, LEVEL_IDS.length);
    duprSeeds[uid] = seedFromProfile(profile, LEVEL_TABLE);
  });

  // 3) Os três rankings, dos mesmos jogos.
  const porRegra = aplicarRegraDoWo(matches, regraDoWo, foraDoRanking);
  const elo = computeRatings(porRegra.elo, eloSeeds);
  const dupr = computeDuprRatings(matches, { seeds: duprSeeds });
  const duplas = computeDoublesRanking(porRegra.duplas, { minGames: 1 });

  const snapshotAt = Date.now();

  // Contas excluídas: jogam nas contas dos outros, mas não ocupam posição.
  const excluidas = await contasExcluidas(db, elo.map((p) => p.player_id)
    .concat(dupr.map((p) => p.player_id)), profileById);

  /* -------------------------------------------------------- ELO / nacional */
  const eloRows = semContasExcluidas(elo.map((p, index) => ({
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
    position: index + 1,
    ...perfilResumo(profileById.get(p.player_id) || {}),
  })), excluidas, { renumerar: true });

  const [eloHistorySnap, eloExistingSnap] = await Promise.all([
    db.collection(ELO_HISTORY).get(),
    db.collection(ELO_COLLECTION).get(),
  ]);
  const eloHistoryByUid = new Map(eloHistorySnap.docs.map((d) => [d.id, d.data()]));

  for (let i = 0; i < eloRows.length; i += COMBINED_BATCH_ROWS) {
    const batch = db.batch();
    eloRows.slice(i, i + COMBINED_BATCH_ROWS).forEach((row) => {
      batch.set(db.collection(ELO_COLLECTION).doc(row.uid), {
        ...row, updated_at: FieldValue.serverTimestamp(),
      });
      // O histórico só ganha ponto quando o rating MUDOU. Antes, toda passada
      // somava um ponto para todo mundo — e com a recuperação agendada as
      // passadas sem jogo novo apagariam, 50 pontos depois, a evolução real.
      const points = proximoHistoricoElo(eloHistoryByUid.get(row.uid), row.rating, snapshotAt);
      if (!points) return;
      batch.set(db.collection(ELO_HISTORY).doc(row.uid), {
        uid: row.uid, points, updated_at: FieldValue.serverTimestamp(),
      });
    });
    // eslint-disable-next-line no-await-in-loop
    await batch.commit();
  }
  const eloRemovidos = await apagarOrfaos(
    db, ELO_COLLECTION, eloRows.map((r) => r.uid), eloExistingSnap.docs.map((d) => d.id),
  );

  /* ------------------------------------------------- rating estilo DUPR 2–8 */
  const duprRows = semContasExcluidas(dupr.map((p) => {
    const profile = profileById.get(p.player_id) || {};
    const d = flattenSide(p.doubles);
    const s = flattenSide(p.singles);
    return {
      uid: p.player_id,
      ...perfilResumo(profile),
      dupr_id: profile.dupr_id || null,
      seed_rating: duprSeeds[p.player_id] !== undefined ? duprSeeds[p.player_id] : null,
      doubles_rating: d.rating,
      doubles_peak: d.peak,
      doubles_games: d.games,
      doubles_wins: d.wins,
      doubles_losses: d.losses,
      doubles_balance: d.balance,
      doubles_reliability: d.reliability,
      doubles_provisional: d.provisional,
      singles_rating: s.rating,
      singles_peak: s.peak,
      singles_games: s.games,
      singles_wins: s.wins,
      singles_losses: s.losses,
      singles_balance: s.balance,
      singles_reliability: s.reliability,
      singles_provisional: s.provisional,
    };
  }), excluidas);
  const trajByUid = new Map(dupr.map((p) => [p.player_id, {
    doubles: (p.doubles.trajectory || []).slice(-DUPR_HISTORY_MAX),
    singles: (p.singles.trajectory || []).slice(-DUPR_HISTORY_MAX),
  }]));

  const duprExistingSnap = await db.collection(DUPR_COLLECTION).get();
  for (let i = 0; i < duprRows.length; i += COMBINED_BATCH_ROWS) {
    const batch = db.batch();
    duprRows.slice(i, i + COMBINED_BATCH_ROWS).forEach((row) => {
      batch.set(db.collection(DUPR_COLLECTION).doc(row.uid), {
        ...row, updated_at: FieldValue.serverTimestamp(),
      });
      const traj = trajByUid.get(row.uid) || { doubles: [], singles: [] };
      batch.set(db.collection(DUPR_HISTORY).doc(row.uid), {
        uid: row.uid,
        doubles: traj.doubles,
        singles: traj.singles,
        updated_at: FieldValue.serverTimestamp(),
      });
    });
    // eslint-disable-next-line no-await-in-loop
    await batch.commit();
  }
  const duprRemovidos = await apagarOrfaos(
    db, DUPR_COLLECTION, duprRows.map((r) => r.uid), duprExistingSnap.docs.map((d) => d.id),
  );

  /* ------------------------------------------------------ ranking de duplas */
  // Nomes e fotos vão junto: a página lê UMA coleção e já desenha a tabela,
  // sem ter de buscar o perfil de cada atleta para descobrir como se chamam.
  const duplasRows = duplas.map((r) => ({
    pair_key: r.pair_key,
    player_ids: r.player_ids,
    players: r.player_ids.map((uid) => {
      const perfil = profileById.get(uid) || {};
      return {
        uid,
        name: excluidas.has(uid) ? ATLETA_REMOVIDO : (perfil.platform_name || perfil.full_name || 'Atleta'),
        photo: excluidas.has(uid) ? '' : (perfil.photo_url || ''),
        // A tela não abre perfil de conta excluída (ele não existe mais).
        ...(excluidas.has(uid) ? { removed: true } : {}),
      };
    }),
    games: r.games,
    wins: r.wins,
    losses: r.losses,
    win_rate: r.win_rate,
    points_for: r.points_for,
    points_against: r.points_against,
    points_balance: r.points_balance,
    position: r.position,
  }));

  const duplasExistingSnap = await db.collection(DOUBLES_COLLECTION).get();
  await gravarEmLotes(db, DOUBLES_COLLECTION, duplasRows, (r) => r.pair_key);
  const duplasRemovidas = await apagarOrfaos(
    db, DOUBLES_COLLECTION, duplasRows.map((r) => r.pair_key),
    duplasExistingSnap.docs.map((d) => d.id),
  );

  /* ------------------------------------- ranking de cada esporte (§5M, docs/62) */
  const tournamentMatchesData = tournamentMatchesSnap.docs.map((d) => d.data());
  const clubEventGamesData = clubEventGamesSnap.docs.map((d) => d.data());
  const esportes = esportesDosJogos({
    tournamentMatches: tournamentMatchesData, clubEventMatches: clubEventGamesData, leagueBySport: ligas.bySport,
  });
  const jogosPorEsporte = new Map(esportes.map((sport) => [sport, aplicarRegraDoWo(normalizeMatches({
    tournamentMatches: tournamentMatchesData,
    clubEventMatches: clubEventGamesData,
    regById,
    eligibleTournamentIds,
    league: { games: (ligas.bySport || {})[sport] || [] },
    sport,
  }), regraDoWo).elo]));
  const uidsDosEsportes = [];
  jogosPorEsporte.forEach((js) => js.forEach((m) => uidsDosEsportes.push(...m.side_a, ...m.side_b)));
  const excluidasEsportes = await contasExcluidas(db, uidsDosEsportes, profileById);
  const esporteRows = [];
  jogosPorEsporte.forEach((js, sport) => esporteRows.push(...linhasDoEsporte(sport, js, {
    profileById, excluidas: excluidasEsportes, resumo: perfilResumo,
  })));
  const esportesExistingSnap = await db.collection(SPORT_RANKINGS).get();
  await gravarEmLotes(db, SPORT_RANKINGS, esporteRows, idDaLinha);
  const esportesRemovidos = await apagarOrfaos(
    db, SPORT_RANKINGS, esporteRows.map(idDaLinha), esportesExistingSnap.docs.map((d) => d.id),
  );

  /* --------------------------------------------------------------- estado */
  await db.collection(SETTINGS_COLLECTION).doc('global').set({
    ratings_signature: ratingSignature,
    ratings_recomputed_at: FieldValue.serverTimestamp(),
    dupr_ratings_recomputed_at: FieldValue.serverTimestamp(),
    doubles_ranking_recomputed_at: FieldValue.serverTimestamp(),
  }, { merge: true });

  return {
    // O que esta passada LEU. A recuperação agendada compara com o banco e,
    // se entrou resultado sem passada (gatilho perdido), recalcula.
    fingerprint: impressaoDosResultados({
      partidasTorneio: tournamentMatchesSnap.size,
      jogosEvento: clubEventGamesSnap.size,
      assinatura: ratingSignature,
      jogosLiga: ligas.lidos,
      assinaturaLigas: ligas.signature,
    }),
    matchesUsed: matches.length,
    // POR QUE o que não entrou não entrou — o painel do admin explica.
    excluded: foraDoRanking,
    eloPlayers: eloRows.length,
    duprPlayers: duprRows.length,
    // Contas excluídas que ainda aparecem em partidas (fora do ranking
    // individual). Só a contagem: o documento do worker é público.
    removedAccounts: excluidas.size,
    doublesPairs: duplasRows.length,
    // Ranking de cada esporte: quantos atletas em cada um (só contagens).
    sports: Object.fromEntries(esportes.map((s) => [s, esporteRows.filter((r) => r.sport === s).length])),
    removed: { elo: eloRemovidos, dupr: duprRemovidos, doubles: duplasRemovidas, sports: esportesRemovidos },
  };
}

/* ------------------------------------------------------------ coalescência */

/**
 * Tenta tomar o lease. Se já há um recálculo em curso, apenas marca `pending`.
 * @returns {Promise<boolean>} `true` se tomou o lease (deve recalcular)
 */
async function tomarLease(db, motivo) {
  const ref = db.collection(SETTINGS_COLLECTION).doc(WORKER_DOC);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const atual = snap.exists ? snap.data() : {};
    const desde = toMillis(atual.running_since);
    const emCurso = desde > 0 && Date.now() - desde < LEASE_TTL_MS;
    if (emCurso) {
      // Alguém já está recalculando: basta avisar que chegou coisa nova.
      tx.set(ref, { pending: true, last_request_reason: motivo || null }, { merge: true });
      return false;
    }
    tx.set(ref, {
      running_since: FieldValue.serverTimestamp(),
      pending: false,
      last_request_reason: motivo || null,
    }, { merge: true });
    return true;
  });
}

/**
 * Ao terminar uma passada: se chegou pedido novo no meio, limpa a marca e
 * devolve `true` para rodar mais uma vez. Senão, solta o lease.
 */
async function consumirPendente(db, resumo) {
  const ref = db.collection(SETTINGS_COLLECTION).doc(WORKER_DOC);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const pendente = Boolean(snap.exists && snap.data().pending);
    if (pendente) {
      tx.set(ref, {
        pending: false,
        running_since: FieldValue.serverTimestamp(),
        last_run_at: FieldValue.serverTimestamp(),
        last_result: resumo || null,
      }, { merge: true });
      return true;
    }
    tx.set(ref, {
      pending: false,
      running_since: null,
      last_run_at: FieldValue.serverTimestamp(),
      last_result: resumo || null,
    }, { merge: true });
    return false;
  });
}

/** Solta o lease depois de uma falha, para a próxima publicação não travar. */
async function soltarLease(db, erro) {
  const patch = { running_since: null, pending: false };
  // Só registra erro quando houve erro: soltar o lease também é o caminho
  // normal ao bater o teto de passadas, e marcar isso como falha poluiria o
  // diagnóstico de quem for investigar um problema de verdade.
  if (erro) {
    patch.last_error = String((erro && erro.message) || erro);
    patch.last_error_at = FieldValue.serverTimestamp();
  }
  try {
    await db.collection(SETTINGS_COLLECTION).doc(WORKER_DOC).set(patch, { merge: true });
  } catch (falha) {
    // Se nem isto grava, o TTL do lease resolve na próxima publicação.
  }
}

/**
 * Ponto de entrada dos gatilhos: pede um recálculo, coalescendo rajadas.
 *
 * @param {import('firebase-admin/firestore').Firestore} db
 * @param {string} motivo de onde veio o pedido (vai para o log)
 * @param {{ logger?: object }} [opts]
 * @returns {Promise<{ ran: boolean, reason?: string, passadas?: number }>}
 */
async function requestRankingRecompute(db, motivo, opts = {}) {
  const log = opts.logger || console;
  let tenho = false;
  try {
    tenho = await tomarLease(db, motivo);
  } catch (err) {
    log.error('Ranking: falha ao tomar o lease; recalculando assim mesmo.', err);
    tenho = true; // melhor recalcular duas vezes do que não recalcular
  }
  if (!tenho) return { ran: false, reason: 'coalesced' };

  let passadas = 0;
  let resumo = null;
  let denovo = false;
  try {
    do {
      // eslint-disable-next-line no-await-in-loop
      resumo = await recomputeAllPlatformRankings(db);
      passadas += 1;
      log.info('Rankings recalculados.', { motivo, passada: passadas, ...resumo });
      // `consumirPendente` já renova o lease quando devolve `true`, para a
      // passada seguinte continuar protegida.
      // eslint-disable-next-line no-await-in-loop
      denovo = await consumirPendente(db, resumo);
    } while (denovo && passadas <= MAX_PASSADAS_EXTRAS);
  } catch (err) {
    await soltarLease(db, err);
    throw err;
  }

  // Saímos com pedido pendente porque batemos o teto de passadas. O lease foi
  // RENOVADO pela última `consumirPendente`, então é preciso soltá-lo aqui:
  // esquecer isto travaria todos os recálculos até o TTL expirar. O pedido não
  // se perde — a próxima escrita de resultado chama tudo de novo.
  if (denovo) {
    await soltarLease(db, null);
    log.warn('Ranking: teto de passadas atingido; lease liberado.', { motivo, passadas });
  }

  return { ran: true, passadas, ...resumo };
}

/* ------------------------------------------------- que escrita importa? ---- */

/**
 * Campos de uma partida de TORNEIO que podem mudar o ranking.
 * Tudo o que não está aqui (quadra, horário, ordem no chaveamento, observação)
 * é escrita que não move pontuação nenhuma.
 */
const CAMPOS_PARTIDA_TORNEIO = Object.freeze([
  'status', 'winner_side', 'games', 'side_a_ids', 'side_b_ids',
  'tournament_id', 'team_confrontation', 'wo_reason',
]);

/** A regra do W.O. mudou? (só o campo `walkover` do documento da regra). */
function regraDoWoMudou(antes, depois) {
  const a = normalizeWalkoverPolicy(antes && antes.walkover);
  const b = normalizeWalkoverPolicy(depois && depois.walkover);
  return JSON.stringify(a) !== JSON.stringify(b);
}

/**
 * Campos da INSCRIÇÃO que mudam o ranking: quem é o atleta por trás dela, e o
 * torneio a que pertence. Pagamento, check-in, categoria e observações não —
 * a inscrição é escrita muitas vezes por motivos que não movem rating nenhum.
 */
const CAMPOS_INSCRICAO = Object.freeze([
  'player_a_user_id', 'player_b_user_id', 'tournament_id', 'format',
]);

/** Idem para o espelho de dia de jogo / evento de clube. */
const CAMPOS_JOGO_EVENTO = Object.freeze([
  'status', 'winner_side', 'score_a', 'score_b', 'side_a_ids', 'side_b_ids',
  'club_id', 'event_id',
]);

/**
 * Algum campo que MUDA O RANKING foi alterado?
 *
 * Uma partida é escrita muitas vezes por motivos que não afetam pontuação
 * (quadra, horário, observação). Recalcular a plataforma inteira nessas horas
 * é desperdício e, pior, atrasa na fila o recálculo que importa.
 *
 * Criação e exclusão sempre contam: um jogo que nasce ou some muda o ranking
 * por definição.
 *
 * @param {object|null} before
 * @param {object|null} after
 * @param {string[]} campos
 * @returns {boolean}
 */
function mudouResultado(before, after, campos) {
  if (!before || !after) return true;
  return campos.some((c) => {
    const a = before[c] === undefined ? null : before[c];
    const b = after[c] === undefined ? null : after[c];
    return JSON.stringify(a) !== JSON.stringify(b);
  });
}

module.exports = {
  recomputeAllPlatformRankings,
  requestRankingRecompute,
  normalizeMatches,
  aplicarRegraDoWo,
  regraDoWoMudou,
  RANKING_POLICY_DOC,
  relatorioVazio,
  MOTIVO_FORA,
  contasExcluidas,
  semContasExcluidas,
  ATLETA_REMOVIDO,
  proximoHistoricoElo,
  LEVEL_TABLE,
  DOUBLES_COLLECTION,
  WORKER_DOC,
  mudouResultado,
  CAMPOS_PARTIDA_TORNEIO,
  CAMPOS_INSCRICAO,
  CAMPOS_JOGO_EVENTO,
};
