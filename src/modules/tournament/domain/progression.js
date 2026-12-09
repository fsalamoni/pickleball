/**
 * Progressão de fases eliminatórias e de sistema suíço.
 *
 * Estas funções são PURAS: recebem os jogos já persistidos (com resultados) e
 * calculam quais novos jogos devem ser criados para avançar a competição —
 * vencedores das chaves, próxima rodada do suíço, e o trânsito de
 * vencedores/perdedores na dupla eliminação. Nenhum I/O acontece aqui.
 *
 * O serviço (matchService.advanceStage) aplica o resultado destas funções,
 * persistindo e agendando os novos jogos.
 */

import { MATCH_STATUS } from './constants.js';
import { tk } from '@/core/i18n';
import { nextPowerOfTwo, buildKnockoutBracket, bracketSeedOrder } from './draw.js';
import { pairSwissRound, recommendedSwissRounds } from './swiss.js';
import { mexicanoNextRound } from './mexicano.js';
import { nextEtapa } from './americanoEtapas.js';
import { isLuckyLoserMatch, isConsolationMatch, CONSOLATION_BRACKET } from './luckyLoser.js';

/* ------------------------------ helpers --------------------------------- */

/** Ids do lado vencedor de um jogo decidido (ou null se indefinido). */
export function matchWinnerIds(m) {
  const a = m.side_a_ids || [];
  const b = m.side_b_ids || [];
  // Bye: apenas um lado preenchido → esse lado é o vencedor.
  if (a.length && !b.length) return a;
  if (b.length && !a.length) return b;
  if (m.winner_side === 'a') return a;
  if (m.winner_side === 'b') return b;
  return null;
}

/** Ids do lado perdedor de um jogo decidido (ou [] em bye, null se indefinido). */
export function matchLoserIds(m) {
  const a = m.side_a_ids || [];
  const b = m.side_b_ids || [];
  if (a.length && !b.length) return [];
  if (b.length && !a.length) return [];
  if (m.winner_side === 'a') return b;
  if (m.winner_side === 'b') return a;
  return null;
}

/** Um jogo está decidido quando tem vencedor e está concluído (ou é WO/bye). */
export function isMatchDecided(m) {
  if (matchWinnerIds(m) == null) return false;
  return m.status === MATCH_STATUS.FINISHED || m.status === MATCH_STATUS.WALKOVER;
}

/**
 * LUCKY LOSER (exceção à regra, docs/61): o vencedor deste jogo desistiu antes
 * do jogo seguinte e quem perdeu segue na chave no lugar dele. Vale enquanto
 * quem desistiu (`lucky_loser_out`) ainda é o vencedor gravado — se o
 * resultado for corrigido e o vencedor mudar, a marca deixa de valer sozinha.
 */
export { isLuckyLoserMatch };

/** Quem segue na chave a partir deste jogo decidido: o vencedor, ou o lucky loser. */
export function advancingIds(m) {
  return (isLuckyLoserMatch(m) ? matchLoserIds(m) : matchWinnerIds(m)) || [];
}

/** Converte uma lista de ids no formato de "lado" aceito pela persistência. */
function sideFromIds(ids) {
  if (!ids || ids.length === 0) return null;
  return ids.length === 1 ? ids[0] : ids;
}

function groupByRound(matches) {
  const map = new Map();
  matches.forEach((m) => {
    const r = m.round || 1;
    if (!map.has(r)) map.set(r, []);
    map.get(r).push(m);
  });
  return map;
}

/* ------------------------------ Knockout -------------------------------- */

/** Os ids de dois lados são os mesmos (ordem importa: A é A, B é B)? */
function sameIds(x, y) {
  const a = x || [];
  const b = y || [];
  return a.length === b.length && a.every((id, i) => id === b[i]);
}

/** Jogo ainda intocado: agendado, sem games, sem vencedor — pode ser refeito. */
function isUntouched(m) {
  return m.status === MATCH_STATUS.SCHEDULED
    && !(m.games || []).length
    && m.winner_side == null;
}

/**
 * Progressão do mata-mata simples, CONFRONTO A CONFRONTO.
 *
 * A chave é uma árvore: o jogo `p` da rodada `r + 1` é disputado pelos
 * vencedores dos jogos `2p − 1` e `2p` da rodada `r`. Assim que os DOIS
 * jogos que alimentam um confronto estão decididos, ele já pode ser criado —
 * sem esperar o resto da rodada. É o que deixa a chave andar sozinha:
 * quem venceu cedo já sabe contra quem joga, e a quadra não fica parada
 * esperando o último jogo da rodada.
 *
 * 🐞 Antes a rodada seguinte só nascia quando TODOS os jogos da rodada atual
 * terminavam, e por um botão. Numa chave de 16, a semifinal de cima esperava
 * a última quarta de baixo.
 *
 * Também corrige: se um resultado é refeito (o vencedor mudou) e o confronto
 * seguinte ainda não começou, ele é atualizado com o vencedor certo
 * (`updates`). Confronto que já tem placar nunca é tocado.
 *
 * A disputa de 3º lugar (opção da fase) nasce quando as duas semifinais estão
 * decididas, na rodada da final, posição 2.
 *
 * @param {Array<object>} matches jogos da fase (com resultados)
 * @param {{ thirdPlace?: boolean }} [options]
 * @returns {{ pending: true }
 *   | { complete: true, championIds: string[] }
 *   | { matches: Array<object>, updates: Array<{ id: string, side_a: any, side_b: any }>, nextRound: number }}
 */
export function knockoutNextRound(matches, options = {}) {
  if (!matches || matches.length === 0) return { pending: true };
  const main = matches.filter((m) => !m.third_place && !isConsolationMatch(m));
  if (main.length === 0) return { pending: true };
  const arvore = arvoreDe(main);
  const { firstRound, finalRound, at } = arvore;

  const toCreate = [];
  const updates = [];
  // Confronto que deve existir na posição (r, p) com os lados a/b.
  const ensure = (round, position, a, b, extra = {}, arv = arvore) => {
    const existing = extra.third_place
      ? matches.find((m) => m.third_place) || null
      : arv.at(round, position);
    if (!existing) {
      toCreate.push({
        round,
        position,
        side_a: sideFromIds(a),
        side_b: sideFromIds(b),
        bye: !a.length || !b.length,
        ...extra,
      });
      return;
    }
    if (existing.id && isUntouched(existing)
      && (!sameIds(existing.side_a_ids, a) || !sameIds(existing.side_b_ids, b))) {
      updates.push({ id: existing.id, side_a: sideFromIds(a), side_b: sideFromIds(b) });
    }
  };

  // A árvore anda confronto a confronto (vale para a principal e a consolação).
  const avancar = (arv, extra = {}) => {
    for (let r = arv.firstRound; r < arv.finalRound; r += 1) {
      const count = Math.ceil(arv.firstSize / 2 ** (r - arv.firstRound));
      for (let p = 1; p <= Math.ceil(count / 2); p += 1) {
        const fa = arv.at(r, 2 * p - 1);
        const fb = 2 * p <= count ? arv.at(r, 2 * p) : null;
        if (!fa || !isMatchDecided(fa)) continue;
        if (2 * p <= count && (!fb || !isMatchDecided(fb))) continue;
        const a = advancingIds(fa);
        const b = fb ? advancingIds(fb) : [];
        if (!a.length && !b.length) continue;
        ensure(r + 1, p, a, b, extra, arv);
      }
    }
  };
  avancar(arvore);

  // Disputa de 3º lugar: os perdedores das duas semifinais.
  if (options.thirdPlace && finalRound - 1 >= firstRound) {
    const s1 = at(finalRound - 1, 1);
    const s2 = at(finalRound - 1, 2);
    if (s1 && s2 && isMatchDecided(s1) && isMatchDecided(s2)) {
      // Semifinal com lucky loser: quem perdeu está na final e quem venceu
      // desistiu — não há disputa de 3º; o outro semifinalista fica com o 3º.
      const l1 = isLuckyLoserMatch(s1) ? [] : matchLoserIds(s1) || [];
      const l2 = isLuckyLoserMatch(s2) ? [] : matchLoserIds(s2) || [];
      if (l1.length && l2.length) ensure(finalRound, 2, l1, l2, { third_place: true });
    }
  }

  // CHAVE DE CONSOLAÇÃO (exceção, docs/61): nasce de uma vez quando todos os
  // primeiros jogos terminam; depois anda como a principal. Enquanto ela não
  // tem campeão, a fase não está concluída.
  let consolacaoAberta = false;
  if (options.consolation) {
    const cons = matches.filter(isConsolationMatch);
    if (cons.length === 0) {
      const entrants = consolationEntrants(arvore);
      if (entrants === null) consolacaoAberta = true;
      else if (entrants.length >= 2) toCreate.push(...consolationFirstRound(entrants));
    } else {
      const arvCons = arvoreDe(cons);
      avancar(arvCons, { bracket: CONSOLATION_BRACKET });
      const finalCons = arvCons.at(arvCons.finalRound, 1);
      consolacaoAberta = !finalCons || !isMatchDecided(finalCons);
    }
  }

  if (toCreate.length || updates.length) {
    const nextRound = toCreate.length ? Math.max(...toCreate.map((m) => m.round)) : finalRound;
    return { matches: toCreate, updates, nextRound };
  }
  const final = at(finalRound, 1);
  if (final && isMatchDecided(final) && !consolacaoAberta) {
    return { complete: true, championIds: matchWinnerIds(final) };
  }
  return { pending: true };
}

/** A estrutura de uma árvore de mata-mata a partir dos jogos gravados. */
function arvoreDe(lista) {
  const rounds = groupByRound(lista);
  const firstRound = Math.min(...rounds.keys());
  const firstMatches = rounds.get(firstRound);
  // Posições da 1ª rodada (os byes também são jogos gravados, como W.O.).
  const firstSize = Math.max(firstMatches.length, ...firstMatches.map((m) => m.position || 0));
  const finalRound = firstRound + Math.ceil(Math.log2(Math.max(1, firstSize)));
  const at = (r, p) => (rounds.get(r) || []).find((m) => (m.position || 0) === p) || null;
  return { firstRound, firstSize, finalRound, at };
}

/** Perdeu JOGANDO: jogo disputado, com placar — não W.O. nem lucky loser. */
function perdeuJogando(m) {
  return isMatchDecided(m) && m.status === MATCH_STATUS.FINISHED && !m.walkover
    && (m.side_a_ids || []).length > 0 && (m.side_b_ids || []).length > 0
    && !isLuckyLoserMatch(m);
}

/**
 * Quem entra na CHAVE DE CONSOLAÇÃO: quem perdeu o PRIMEIRO jogo que disputou
 * na chave principal — o jogo da 1ª rodada ou, para quem passou direto (bye),
 * o da 2ª. Perder por W.O. (ou como quem desistiu) não dá vaga.
 *
 * Cada um leva o NÚMERO DE CABEÇA da posição que ocupava na chave principal
 * (ordem canônica), e a lista sai nessa ordem: na consolação os byes vão aos
 * melhores, como na principal.
 *
 * @returns {Array<{ ids: string[], seed: number }>|null} `null` enquanto algum
 *   primeiro jogo não terminou; `[]` numa chave pequena demais (até 4 vagas,
 *   em que a consolação repetiria a disputa de 3º).
 */
export function consolationEntrants(arvore) {
  const { firstRound, firstSize, at } = arvore;
  if (firstSize < 4) return [];
  const ordem = bracketSeedOrder(nextPowerOfTwo(firstSize * 2));
  const out = [];
  for (let q = 1; q <= firstSize; q += 1) {
    const m = at(firstRound, q);
    if (!m) continue;
    const a = m.side_a_ids || [];
    const b = m.side_b_ids || [];
    const seedDe = (lado) => ordem[2 * (q - 1) + (lado === 'a' ? 0 : 1)] || 0;
    if (a.length && b.length) {
      if (!isMatchDecided(m)) return null;
      if (perdeuJogando(m)) {
        const lado = m.winner_side === 'a' ? 'b' : 'a';
        out.push({ ids: (lado === 'a' ? a : b).map(String), seed: seedDe(lado) });
      }
    } else if (a.length || b.length) {
      // Passou direto: o primeiro jogo dele é o da 2ª rodada.
      const lado = a.length ? 'a' : 'b';
      const quem = (a.length ? a : b).map(String);
      const r2 = at(firstRound + 1, Math.ceil(q / 2));
      if (!r2 || !isMatchDecided(r2)) return null;
      if (perdeuJogando(r2) && sameIds((matchLoserIds(r2) || []).map(String), quem)) {
        out.push({ ids: quem, seed: seedDe(lado) });
      }
    }
  }
  return out.sort((x, y) => x.seed - y.seed);
}

/** A 1ª rodada da consolação: uma chave nova, cabeças pela ordem da principal. */
function consolationFirstRound(entrants) {
  const chaves = entrants.map((_, i) => String(i));
  const { matches } = buildKnockoutBracket(chaves, { seedCount: chaves.length });
  const ladoDe = (k) => (k == null ? [] : entrants[Number(k)].ids);
  return matches.map((m) => {
    const a = ladoDe(m.side_a);
    const b = ladoDe(m.side_b);
    return {
      bracket: CONSOLATION_BRACKET,
      round: 1,
      position: m.position,
      side_a: sideFromIds(a),
      side_b: sideFromIds(b),
      bye: !a.length || !b.length,
    };
  });
}

/**
 * O que muda ao chamar (ou desfazer) o LUCKY LOSER num jogo de mata-mata: o
 * vencedor desistiu antes do jogo seguinte e quem perdeu entra no lugar dele.
 * Só num jogo DISPUTADO (W.O. não tem "perdedor que jogou"), fora da final e
 * da disputa de 3º, e só enquanto o jogo seguinte não começou — depois disso
 * quem desistiu leva W.O. naquele jogo, como sempre.
 *
 * Numa semifinal, a disputa de 3º ainda intocada é apagada (`dropIds`): quem
 * perdeu a semifinal está na final, e o 3º fica com o outro semifinalista.
 *
 * @param {object[]} matches jogos da fase (mata-mata)
 * @param {string} matchId
 * @param {{ undo?: boolean }} [opts]
 * @returns {{ error: string } | { match: object, out: string[], in: string[], dropIds: string[] }}
 */
export function luckyLoserPlan(matches, matchId, opts = {}) {
  const lista = matches || [];
  const m = lista.find((x) => x.id === matchId);
  if (!m) return { error: tk('Jogo não encontrado.') };
  const principais = lista.filter((x) => !x.third_place && !isConsolationMatch(x));
  if (m.third_place) return { error: tk('A disputa de 3º lugar não tem jogo seguinte.') };
  if (isConsolationMatch(m)) return { error: tk('Na chave de consolação quem desiste leva W.O. no jogo seguinte.') };
  // Com a consolação já sorteada, quem perdeu o 1º jogo já tem lugar nela:
  // trocar o perdedor agora deixaria alguém nas duas chaves (ou em nenhuma).
  const consolacao = lista.filter(isConsolationMatch);
  if (consolacao.length > 0) {
    const naConsolacao = new Set(consolacao.flatMap((x) => [...(x.side_a_ids || []), ...(x.side_b_ids || [])]).map(String));
    const lados = [...(m.side_a_ids || []), ...(m.side_b_ids || [])].map(String);
    if (lados.some((id) => naConsolacao.has(id))) {
      return { error: tk('A chave de consolação já foi sorteada com quem perdeu este jogo.') };
    }
    // Desfazer devolveria ao 1º jogo perdido alguém que ficou fora da consolação.
    const perdedor = String((matchLoserIds(m) || [])[0] || '');
    const primeiro = principais
      .filter((x) => (x.side_a_ids || []).length && (x.side_b_ids || []).length
        && [...x.side_a_ids, ...x.side_b_ids].map(String).includes(perdedor))
      .sort((x, y) => (x.round || 1) - (y.round || 1))[0];
    if (opts.undo && perdedor && primeiro?.id === m.id) {
      return { error: tk('A chave de consolação já foi sorteada: desfazer deixaria quem perdeu fora dela.') };
    }
  }
  const { finalRound } = arvoreDe(principais);
  const r = m.round || 1;
  if (r >= finalRound) return { error: tk('Na final não há jogo seguinte.') };
  const proximo = principais.find((x) => (x.round || 1) === r + 1 && (x.position || 0) === Math.ceil((m.position || 1) / 2));
  if (proximo && !isUntouched(proximo)) {
    return { error: tk('O jogo seguinte já começou: quem desistiu leva W.O. nele.') };
  }
  const terceiro = r === finalRound - 1 ? lista.find((x) => x.third_place) : null;
  if (terceiro && !isUntouched(terceiro)) {
    return { error: tk('A disputa de 3º lugar já começou.') };
  }
  if (opts.undo) {
    if (!isLuckyLoserMatch(m)) return { error: tk('Este jogo não tem lucky loser.') };
    return { match: m, out: [], in: [], dropIds: [] };
  }
  const disputado = m.status === MATCH_STATUS.FINISHED && !m.walkover
    && (m.side_a_ids || []).length > 0 && (m.side_b_ids || []).length > 0 && isMatchDecided(m);
  if (!disputado) return { error: tk('O lucky loser só vale para um jogo disputado, com vencedor.') };
  if (isLuckyLoserMatch(m)) return { error: tk('Este jogo já tem lucky loser.') };
  return {
    match: m,
    out: (matchWinnerIds(m) || []).map(String),
    in: (matchLoserIds(m) || []).map(String),
    dropIds: terceiro?.id ? [terceiro.id] : [],
  };
}

/* ------------------------------ Swiss ----------------------------------- */

/**
 * Calcula a próxima rodada do sistema suíço, a partir da classificação atual.
 *
 * @param {Array<object>} matches jogos da fase (com resultados)
 * @param {string[]} participantIds todos os participantes ativos
 * @param {{ seed?: string, totalRounds?: number }} [options]
 * @returns {{ pending: true } | { complete: true } | { matches: Array<object>, nextRound: number }}
 */
export function swissNextRound(matches, participantIds, options = {}) {
  const seed = options.seed || 'swiss';
  const totalRounds = options.totalRounds || recommendedSwissRounds(participantIds.length);
  if (!matches || matches.length === 0) return { pending: true };

  const rounds = groupByRound(matches);
  const maxRound = Math.max(...rounds.keys());
  const current = rounds.get(maxRound);
  if (!current.every(isMatchDecided)) return { pending: true };
  if (maxRound >= totalRounds) return { complete: true };

  // Classificação acumulada (1 ponto por vitória/bye).
  const points = new Map(participantIds.map((id) => [id, 0]));
  const byes = new Map(participantIds.map((id) => [id, 0]));
  const past = [];
  matches.forEach((m) => {
    const a = (m.side_a_ids || [])[0];
    const b = (m.side_b_ids || [])[0];
    if (a && b) past.push([a, b]);
    if (!isMatchDecided(m)) return;
    const winnerIds = matchWinnerIds(m) || [];
    const w = winnerIds[0];
    const isBye = !(a && b);
    if (w != null && points.has(w)) points.set(w, points.get(w) + 1);
    if (isBye && w != null && byes.has(w)) byes.set(w, byes.get(w) + 1);
  });

  const standings = participantIds.map((id) => ({
    id,
    points: points.get(id) || 0,
    byesReceived: byes.get(id) || 0,
  }));

  const { pairings } = pairSwissRound(standings, past, { round: maxRound + 1, seed });
  const next = pairings.map((p, i) => ({
    round: maxRound + 1,
    position: i + 1,
    side_a: p.side_a,
    side_b: p.side_b ?? null,
    bye: Boolean(p.bye),
  }));
  return { matches: next, nextRound: maxRound + 1 };
}

/* ------------------------- Double elimination --------------------------- */

/**
 * Plano (puro, sem jogadores) da chave de dupla eliminação para `size` slots
 * (potência de 2). Cada nó descreve de onde vêm seus dois lados.
 *
 * Chaves dos nós: `wb-<r>-<p>`, `lb-<r>-<p>`, `gf-1`, `gf-2`.
 * Origem de um lado:
 *  - { type:'slot', index }    → posição inicial (WB rodada 1)
 *  - { type:'winner', key }    → vencedor de outro nó
 *  - { type:'loser', key }     → perdedor de outro nó
 *
 * @param {number} size potência de 2 (>= 2)
 * @returns {{ nodes: Array<object>, byKey: Map<string, object>, wbRounds: number, lbRounds: number, lbFinalKey: string|null, wbFinalKey: string }}
 */
export function doubleEliminationPlan(size) {
  const M = Math.log2(size);
  const nodes = [];
  const push = (n) => nodes.push(n);

  // Winners bracket
  for (let r = 1; r <= M; r += 1) {
    const count = size >> r;
    for (let p = 1; p <= count; p += 1) {
      if (r === 1) {
        push({
          key: `wb-1-${p}`, bracket: 'wb', round: 1, position: p,
          a: { type: 'slot', index: 2 * p - 2 },
          b: { type: 'slot', index: 2 * p - 1 },
        });
      } else {
        push({
          key: `wb-${r}-${p}`, bracket: 'wb', round: r, position: p,
          a: { type: 'winner', key: `wb-${r - 1}-${2 * p - 1}` },
          b: { type: 'winner', key: `wb-${r - 1}-${2 * p}` },
        });
      }
    }
  }
  const wbFinalKey = `wb-${M}-1`;

  // Losers bracket: 2M-2 rodadas (alterna consolidação/junção).
  const lbRounds = M > 1 ? 2 * M - 2 : 0;
  for (let r = 1; r <= lbRounds; r += 1) {
    if (r === 1) {
      const count = size >> 2; // S/4
      for (let p = 1; p <= count; p += 1) {
        push({
          key: `lb-1-${p}`, bracket: 'lb', round: 1, position: p,
          a: { type: 'loser', key: `wb-1-${2 * p - 1}` },
          b: { type: 'loser', key: `wb-1-${2 * p}` },
        });
      }
    } else if (r % 2 === 0) {
      // Junção: vencedor da LB anterior x perdedor de WB rodada (r/2 + 1).
      const wbRound = r / 2 + 1;
      const count = size >> wbRound;
      for (let p = 1; p <= count; p += 1) {
        push({
          key: `lb-${r}-${p}`, bracket: 'lb', round: r, position: p,
          a: { type: 'winner', key: `lb-${r - 1}-${p}` },
          b: { type: 'loser', key: `wb-${wbRound}-${p}` },
        });
      }
    } else {
      // Consolidação: vencedores da LB anterior entre si.
      const count = countLbWinners(size, r - 1) / 2;
      for (let p = 1; p <= count; p += 1) {
        push({
          key: `lb-${r}-${p}`, bracket: 'lb', round: r, position: p,
          a: { type: 'winner', key: `lb-${r - 1}-${2 * p - 1}` },
          b: { type: 'winner', key: `lb-${r - 1}-${2 * p}` },
        });
      }
    }
  }
  const lbFinalKey = lbRounds > 0 ? `lb-${lbRounds}-1` : null;

  // Grand final (e reset condicional).
  const lbChampSource = lbFinalKey
    ? { type: 'winner', key: lbFinalKey }
    : { type: 'loser', key: 'wb-1-1' }; // size===2
  push({
    key: 'gf-1', bracket: 'gf', round: 1, position: 1,
    a: { type: 'winner', key: wbFinalKey },
    b: lbChampSource,
  });
  push({
    key: 'gf-2', bracket: 'gf', round: 2, position: 1, reset: true,
    a: { type: 'winner', key: wbFinalKey },
    b: lbChampSource,
  });

  const byKey = new Map(nodes.map((n) => [n.key, n]));
  return { nodes, byKey, wbRounds: M, lbRounds, lbFinalKey, wbFinalKey };
}

/** Quantos vencedores saem da rodada LB `r` (auxiliar para dimensionar). */
function countLbWinners(size, r) {
  if (r <= 0) return size >> 1; // não usado
  let winners = size >> 2; // após LB R1
  for (let k = 2; k <= r; k += 1) {
    if (k % 2 === 1) winners = winners / 2; // consolidação
    // junção (k par) mantém a quantidade
  }
  return winners;
}

/** Chave do nó de plano correspondente a um jogo persistido de dupla elim. */
function deKeyOf(m) {
  const bracket = m.bracket || 'wb';
  if (bracket === 'gf') return `gf-${m.round || 1}`;
  return `${bracket}-${m.round || 1}-${m.position || 1}`;
}

/**
 * Resolve os lados (ids) e o estado de cada nó do plano, a partir dos jogos
 * persistidos. Lida com byes (lado vazio → o outro avança).
 *
 * @returns {Map<string, { winner: string[]|null, loser: string[]|null, sideA: string[], sideB: string[], decided: boolean }>}
 */
function resolveDoubleElimination(plan, persistedByKey) {
  const state = new Map();

  const idsFromSource = (src) => {
    if (src.type === 'slot') return null; // resolvido a partir do jogo persistido WB R1
    const s = state.get(src.key);
    if (!s || !s.decided) return undefined; // ainda indefinido
    return src.type === 'winner' ? s.winner || [] : s.loser || [];
  };

  for (const node of plan.nodes) {
    const persisted = persistedByKey.get(node.key);

    let sideA;
    let sideB;
    if (node.a.type === 'slot') {
      sideA = persisted ? persisted.side_a_ids || [] : undefined;
      sideB = persisted ? persisted.side_b_ids || [] : undefined;
    } else {
      sideA = idsFromSource(node.a);
      sideB = idsFromSource(node.b);
    }

    // Reset da grand final só existe se a GF-1 foi para o lado da LB.
    if (node.key === 'gf-2') {
      const gf1 = state.get('gf-1');
      const gf1Persisted = persistedByKey.get('gf-1');
      const lbWon = gf1 && gf1.decided && gf1Persisted && gf1Persisted.winner_side === 'b';
      if (!lbWon) {
        state.set(node.key, { winner: null, loser: null, sideA: [], sideB: [], decided: false, skip: true });
        continue;
      }
    }

    if (sideA === undefined || sideB === undefined) {
      state.set(node.key, { winner: null, loser: null, sideA: [], sideB: [], decided: false });
      continue;
    }

    const a = sideA || [];
    const b = sideB || [];

    if (persisted && isMatchDecided(persisted)) {
      state.set(node.key, {
        winner: matchWinnerIds(persisted) || [],
        loser: matchLoserIds(persisted) || [],
        sideA: a, sideB: b, decided: true,
      });
      continue;
    }

    // Resolução automática por bye (sem necessidade de jogo).
    if (a.length === 0 && b.length === 0) {
      state.set(node.key, { winner: [], loser: [], sideA: a, sideB: b, decided: true });
    } else if (a.length === 0) {
      state.set(node.key, { winner: b, loser: [], sideA: a, sideB: b, decided: true, bye: true });
    } else if (b.length === 0) {
      state.set(node.key, { winner: a, loser: [], sideA: a, sideB: b, decided: true, bye: true });
    } else {
      // Ambos presentes e ainda não jogado → precisa ser disputado.
      state.set(node.key, { winner: null, loser: null, sideA: a, sideB: b, decided: false, playable: true });
    }
  }
  return state;
}

/**
 * Calcula os novos jogos da dupla eliminação a serem criados (vencedores e
 * perdedores roteados para WB/LB/GF), além de byes auto-resolvidos.
 *
 * @param {Array<object>} matches jogos persistidos da fase
 * @param {number} participantCount nº de participantes (para o tamanho da chave)
 * @returns {{ pending: true } | { complete: true, championIds: string[] } | { matches: Array<object> }}
 */
export function doubleEliminationNextMatches(matches, participantCount) {
  if (!matches || matches.length === 0) return { pending: true };
  const size = nextPowerOfTwo(participantCount);
  if (size < 2) return { complete: true, championIds: [] };
  const plan = doubleEliminationPlan(size);
  const persistedByKey = new Map(matches.map((m) => [deKeyOf(m), m]));
  const state = resolveDoubleElimination(plan, persistedByKey);

  // Campeão?
  const gf1 = state.get('gf-1');
  const gf1Persisted = persistedByKey.get('gf-1');
  if (gf1 && gf1.decided) {
    if (gf1Persisted && gf1Persisted.winner_side === 'b') {
      const gf2 = state.get('gf-2');
      if (gf2 && gf2.decided && persistedByKey.has('gf-2')) {
        return { complete: true, championIds: gf2.winner || [] };
      }
    } else {
      return { complete: true, championIds: gf1.winner || [] };
    }
  }

  // Cria os nós jogáveis ainda não persistidos cujos lados já estão definidos
  // (e que tenham pelo menos um jogador real).
  const toCreate = [];
  for (const node of plan.nodes) {
    if (persistedByKey.has(node.key)) continue;
    if (node.a.type === 'slot') continue; // WB R1 já vem do sorteio
    const s = state.get(node.key);
    if (!s || s.skip) continue;
    const a = s.sideA || [];
    const b = s.sideB || [];
    const bothKnown = s.decided || s.playable;
    if (!bothKnown) continue;
    if (a.length === 0 && b.length === 0) continue; // nó fantasma (byes em cascata)

    toCreate.push({
      bracket: node.bracket,
      round: node.round,
      position: node.position,
      side_a: sideFromIds(a),
      side_b: sideFromIds(b),
      bye: a.length === 0 || b.length === 0,
      reset: Boolean(node.reset),
    });
  }

  if (toCreate.length === 0) return { pending: true };
  return { matches: toCreate };
}

/* ------------------------------ Dispatch -------------------------------- */

/**
 * Decide a progressão de uma fase conforme o tipo de estrutura.
 *
 * @param {string} stageType
 * @param {Array<object>} matches
 * @param {{ participantIds?: string[], participantCount?: number, seed?: string, totalRounds?: number }} ctx
 */
export function computeStageAdvance(stageType, matches, ctx = {}) {
  if (stageType === 'knockout') {
    return knockoutNextRound(matches, { thirdPlace: ctx.thirdPlace, consolation: ctx.consolation });
  }
  if (stageType === 'swiss') {
    return swissNextRound(matches, ctx.participantIds || [], {
      seed: ctx.seed,
      totalRounds: ctx.totalRounds,
    });
  }
  if (stageType === 'mexicano') {
    return mexicanoNextRound(matches, ctx.participantIds || [], {
      seed: ctx.seed,
      totalRounds: ctx.totalRounds,
    });
  }
  if (stageType === 'americano_etapas') {
    // A próxima ETAPA: grupos refeitos, misturando quem ainda não se
    // encontrou. `ctx.phase` traz quantas etapas e o tamanho dos grupos.
    return nextEtapa(matches, ctx.phase || {}, {
      seed: ctx.seed,
      excluir: ctx.excluir,
      playerMeta: ctx.playerMeta || null,
    });
  }
  if (stageType === 'double_knockout') {
    return doubleEliminationNextMatches(
      matches,
      ctx.participantCount ?? (ctx.participantIds || []).length,
    );
  }
  // Estruturas "completas" (todos os jogos saem no sorteio) não avançam.
  return { notApplicable: true };
}

/** Tipos de estrutura que suportam avanço de fase. */
export function stageSupportsAdvance(stageType) {
  return (
    stageType === 'knockout'
    || stageType === 'swiss'
    || stageType === 'double_knockout'
    || stageType === 'mexicano'
    || stageType === 'americano_etapas'
  );
}
