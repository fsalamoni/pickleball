/**
 * EXCEÇÕES À REGRA do Americano — o caso do número de atletas que não fecha.
 *
 * No Americano cada atleta joga UMA vez com cada outro atleta como parceiro.
 * São C(N,2) duplas e cada jogo fecha duas, então a conta só fecha quando
 * C(N,2) é par: N ≡ 0 ou 1 (mod 4). Com 6, 7, 10, 11, 14, 15… sobra
 * exatamente UMA dupla, e o sorteio recusava (`americanoMatchCount`).
 *
 * A exceção (escolha de quem organiza, nunca automática): a escala joga todas
 * as duplas menos uma, e a dupla que sobrou faz um JOGO DE COMPLEMENTO contra
 * dois atletas "emprestados" — por padrão os dois últimos colocados, depois
 * de todos os critérios de desempate. Quem organiza também escolhe como esse
 * jogo conta na classificação dos emprestados:
 *  - `drop_worst` (padrão): o pior jogo de cada emprestado é descartado, e
 *    todos terminam com o mesmo número de jogos contados;
 *  - `count_all`: todos os jogos contam (os emprestados ficam com um a mais);
 *  - `only_pair`: o complemento conta só para a dupla que faltava;
 *  - `per_game`: NÃO há jogo de complemento — os dois da dupla que sobrou
 *    ficam com um jogo a menos e a fase classifica por média por jogo
 *    (`complementPerGameOf` → `perGameOrder`, como na chegada atrasada).
 * No rating e no DUPR todo jogo vale normalmente (decisão do dono,
 * 2026-12-09) — esta conta mexe só na CLASSIFICAÇÃO do torneio.
 *
 * Onde mora: `tournament_modalities.stages[i].exceptions[]` (campo opcional) e
 * `tournament_matches.exception` no jogo de complemento. Zero regra nova.
 *
 * PURO. Sem React, sem Firebase.
 */
import { t, tk } from '@/core/i18n';
import { seededRng, shuffle } from './drawPrimitives.js';
import { gamesTotal, getMatchResult } from './scoring.js';
import { MATCH_STATUS, TOURNAMENT_STAGE_TYPE } from './constants.js';
import { americanoGroupSizes } from '@/core/domain/americanoGroups.js';

export const EXCEPTION_KIND = Object.freeze({
  AMERICANO_COMPLEMENT: 'americano_complement',
  // Desistência no meio de pontos corridos / grupos (`phaseExceptions.js`).
  WITHDRAWAL: 'withdrawal',
  // Chave de consolação no mata-mata: quem perde o 1º jogo joga de novo.
  CONSOLATION: 'consolation',
  // Americano: quem chega depois (turno da tarde) tem substituto nas rodadas
  // em que não estava e a fase classifica por média por jogo.
  LATE_ARRIVAL: 'late_arrival',
});

/** Desistência: o que acontece com os jogos de quem saiu. Valores gravados. */
export const WITHDRAWAL_MODE = Object.freeze({
  // Regra da USA Pickleball (12.C.4.a / 12.C.4.a): os resultados de quem
  // desistiu não contam na classificação, e ele não avança.
  REMOVE_RESULTS: 'remove_results',
  // Os jogos já disputados valem; os que faltavam são W.O. para o adversário.
  KEEP_PLAYED: 'keep_played',
  // Americano: nos jogos que faltavam entra um SUBSTITUTO (outro atleta do
  // grupo) que não pontua na classificação; o jogo vale para os outros três.
  // W.O. não serve no Americano: o parceiro de quem saiu perderia sem jogar.
  SUBSTITUTE: 'substitute',
});

/** Teto de inscrições numa exceção de desistência (uma fase nunca chega perto). */
const MAX_WITHDRAWN = 64;

/** Quem joga contra a dupla que faltou. Valores gravados: nunca renomeie. */
export const COMPLEMENT_OPPONENTS = Object.freeze({
  WORST: 'worst',
  RANDOM: 'random',
  MANUAL: 'manual',
  // Os dois de nível mais próximo da dupla (o `strength` da inscrição).
  LEVEL: 'level',
});

/** Como o complemento conta para os emprestados. Valores gravados. */
export const COMPLEMENT_COUNT = Object.freeze({
  DROP_WORST: 'drop_worst',
  COUNT_ALL: 'count_all',
  ONLY_PAIR: 'only_pair',
  // Sem jogo de complemento: a fase classifica por MÉDIA por jogo (a saída B
  // do plano — os dois da dupla que sobrou ficam com um jogo a menos).
  PER_GAME: 'per_game',
});

export const COMPLEMENT_OPPONENTS_LABELS = Object.freeze({
  [COMPLEMENT_OPPONENTS.WORST]: tk('Os dois últimos colocados'),
  [COMPLEMENT_OPPONENTS.RANDOM]: tk('Dois atletas sorteados'),
  [COMPLEMENT_OPPONENTS.MANUAL]: tk('Dois atletas escolhidos pela organização'),
  [COMPLEMENT_OPPONENTS.LEVEL]: tk('Os dois de nível mais próximo da dupla'),
});

export const COMPLEMENT_COUNT_LABELS = Object.freeze({
  [COMPLEMENT_COUNT.DROP_WORST]: tk('Descartar o pior jogo de quem foi chamado'),
  [COMPLEMENT_COUNT.COUNT_ALL]: tk('Contar todos os jogos'),
  [COMPLEMENT_COUNT.ONLY_PAIR]: tk('Contar só para a dupla que faltou'),
  [COMPLEMENT_COUNT.PER_GAME]: tk('Sem jogo de complemento: classificar por média por jogo'),
});

const valido = (obj, v, padrao) => (Object.values(obj).includes(v) ? v : padrao);

/** O número de atletas fecha um Americano? (N ≡ 0 ou 1 mod 4, N ≥ 4) */
export function americanoFits(n) {
  const k = Math.trunc(Number(n) || 0);
  return k >= 4 && (k * (k - 1)) % 4 === 0;
}

/** O número de atletas pede a exceção do complemento (6, 7, 10, 11…). */
export function americanoNeedsComplement(n) {
  const k = Math.trunc(Number(n) || 0);
  return k >= 6 && !americanoFits(k);
}

/** Os números que fecham mais perto de N (um abaixo e um acima). */
export function nearestAmericanoSizes(n) {
  const k = Math.trunc(Number(n) || 0);
  let abaixo = null;
  for (let x = k - 1; x >= 4; x -= 1) if (americanoFits(x)) { abaixo = x; break; }
  let acima = k + 1;
  while (!americanoFits(acima)) acima += 1;
  return { below: abaixo, above: acima };
}

/**
 * Lista de exceções gravada numa fase, normalizada. Só os tipos conhecidos
 * ficam; um por tipo. Qual tipo vale em qual formato é `phases.js` quem
 * decide (o complemento só no Americano; a desistência nos pontos corridos).
 * @param {any} raw
 * @returns {Array<object>}
 */
export function normalizeExceptions(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const vistos = new Set();
  raw.forEach((e) => {
    if (!e || vistos.has(e.kind)) return;
    if (e.kind === EXCEPTION_KIND.WITHDRAWAL) {
      const entrants = [...new Set((Array.isArray(e.entrants) ? e.entrants : [])
        .map((id) => String(id || '').trim()).filter(Boolean))].slice(0, MAX_WITHDRAWN);
      if (entrants.length === 0) return;
      vistos.add(e.kind);
      out.push({
        kind: e.kind,
        mode: valido(WITHDRAWAL_MODE, e.mode, WITHDRAWAL_MODE.REMOVE_RESULTS),
        entrants,
      });
      return;
    }
    if (e.kind === EXCEPTION_KIND.CONSOLATION) {
      vistos.add(e.kind);
      out.push({ kind: e.kind });
      return;
    }
    if (e.kind === EXCEPTION_KIND.LATE_ARRIVAL) {
      const porId = new Map();
      (Array.isArray(e.entrants) ? e.entrants : []).forEach((x) => {
        const id = String(x?.id || '').trim();
        const from = Math.floor(Number(x?.from_round));
        if (id && from >= 2 && !porId.has(id)) porId.set(id, { id, from_round: from });
      });
      if (porId.size === 0) return;
      vistos.add(e.kind);
      out.push({ kind: e.kind, entrants: [...porId.values()].slice(0, MAX_WITHDRAWN) });
      return;
    }
    if (e.kind !== EXCEPTION_KIND.AMERICANO_COMPLEMENT) return;
    vistos.add(e.kind);
    out.push({
      kind: e.kind,
      opponents: valido(COMPLEMENT_OPPONENTS, e.opponents, COMPLEMENT_OPPONENTS.WORST),
      count: valido(COMPLEMENT_COUNT, e.count, COMPLEMENT_COUNT.DROP_WORST),
    });
  });
  return out;
}

/**
 * Formatos com o jogo de complemento: o Americano e o Americano em etapas
 * (grupos de 6 ou 7 quando o número não fecha grupos de 4, 5, 8 ou 9).
 */
export const COMPLEMENT_STAGE_TYPES = Object.freeze([
  TOURNAMENT_STAGE_TYPE.AMERICANO,
  TOURNAMENT_STAGE_TYPE.AMERICANO_ETAPAS,
]);

/**
 * Formatos com a exceção de desistência: os de inscrição FIXA (cada um contra
 * cada outro) e o Americano, onde a desistência tem saída própria (substituto).
 */
export const WITHDRAWAL_STAGE_TYPES = Object.freeze([
  TOURNAMENT_STAGE_TYPE.ROUND_ROBIN,
  TOURNAMENT_STAGE_TYPE.GROUPS,
  ...COMPLEMENT_STAGE_TYPES,
]);

/** Os modos de desistência que valem neste formato (o primeiro é o padrão). */
export function withdrawalModesFor(type) {
  return COMPLEMENT_STAGE_TYPES.includes(type)
    ? [WITHDRAWAL_MODE.SUBSTITUTE]
    : [WITHDRAWAL_MODE.REMOVE_RESULTS, WITHDRAWAL_MODE.KEEP_PLAYED];
}

/**
 * As exceções que valem NESTE formato: o complemento só no Americano (e no
 * Americano em etapas); a
 * desistência só em pontos corridos e grupos. O resto é descartado — trocar o
 * formato da fase não deixa uma exceção órfã valendo.
 */
export function exceptionsForType(type, raw) {
  return normalizeExceptions(raw).filter((e) => {
    if (e.kind === EXCEPTION_KIND.AMERICANO_COMPLEMENT || e.kind === EXCEPTION_KIND.LATE_ARRIVAL) {
      return COMPLEMENT_STAGE_TYPES.includes(type);
    }
    if (e.kind === EXCEPTION_KIND.CONSOLATION) return type === TOURNAMENT_STAGE_TYPE.KNOCKOUT;
    return WITHDRAWAL_STAGE_TYPES.includes(type);
  }).map((e) => {
    if (e.kind !== EXCEPTION_KIND.WITHDRAWAL) return e;
    // Modo que não vale no formato (a fase trocou de tipo) cai no padrão dele.
    const modos = withdrawalModesFor(type);
    return modos.includes(e.mode) ? e : { ...e, mode: modos[0] };
  });
}

/**
 * Os substitutos gravados num jogo (`tournament_matches.substitutes`):
 * `[{ out, in }]` — quem saiu e quem entrou no lugar dele.
 */
export function substitutesOf(m) {
  return (Array.isArray(m?.substitutes) ? m.substitutes : [])
    .map((s) => ({ out: String(s?.out || ''), in: String(s?.in || ''), ...(s?.late ? { late: true } : {}) }))
    .filter((s) => s.out && s.in);
}

/** A chegada atrasada, se a fase (Americano) a tem; senão `null`. */
export function lateArrivalOf(phase) {
  if (!phase || !COMPLEMENT_STAGE_TYPES.includes(phase.type)) return null;
  return normalizeExceptions(phase.exceptions).find((e) => e.kind === EXCEPTION_KIND.LATE_ARRIVAL) || null;
}

/** A chave de consolação, se a fase (mata-mata) a tem; senão `null`. */
export function consolationOf(phase) {
  if (!phase || phase.type !== TOURNAMENT_STAGE_TYPE.KNOCKOUT) return null;
  return normalizeExceptions(phase.exceptions).find((e) => e.kind === EXCEPTION_KIND.CONSOLATION) || null;
}

/** As fases com a chave de consolação ligada/desligada (para gravar em `stages`). */
export function stagesWithConsolation(stages, stageIndex, on) {
  return (Array.isArray(stages) ? stages : []).map((s, i) => {
    if (i !== stageIndex) return s;
    const outras = normalizeExceptions(s?.exceptions).filter((e) => e.kind !== EXCEPTION_KIND.CONSOLATION);
    const lista = on ? [...outras, { kind: EXCEPTION_KIND.CONSOLATION }] : outras;
    const { exceptions: _antigo, ...resto } = s || {};
    return lista.length > 0 ? { ...resto, exceptions: lista } : resto;
  });
}

/** O texto da chave de consolação — o mesmo em toda tela que mostra o aviso. */
export function describeConsolation(exception) {
  if (!exception) return null;
  return {
    title: t('Chave de consolação'),
    lines: [
      t('Quem perde o primeiro jogo na chave principal (quem passou direto, o primeiro jogo que disputou) joga uma segunda chave, à parte: todo mundo garante ao menos dois jogos.'),
      t('A consolação nasce quando todos os primeiros jogos terminam. Quem perdeu por W.O. ou desistiu não entra nela.'),
      t('Ela não muda o pódio nem a classificação da chave principal. No rating e no DUPR os jogos valem normalmente.'),
    ],
  };
}

/** A exceção do complemento, se a fase (Americano) a tem; senão `null`. */
export function americanoComplementOf(phase) {
  if (!phase || !COMPLEMENT_STAGE_TYPES.includes(phase.type)) return null;
  return normalizeExceptions(phase.exceptions)
    .find((e) => e.kind === EXCEPTION_KIND.AMERICANO_COMPLEMENT) || null;
}

/**
 * A exceção pede o JOGO de complemento? Não na saída "média por jogo": ali a
 * escala fica quase completa e ninguém espera jogo nenhum. Toda trava "gere o
 * complemento antes" pergunta a esta, nunca a `americanoComplementOf`.
 */
export function americanoComplementGameOf(phase) {
  const e = americanoComplementOf(phase);
  return e && e.count !== COMPLEMENT_COUNT.PER_GAME ? e : null;
}

/**
 * A exceção do complemento VALE com estes tamanhos? Ela é "se precisar": com
 * um número que fecha o Americano, o sorteio a ignora e nada a anuncia.
 * `sizes`: quantos há em cada tabela da fase (no Americano em etapas, o
 * total). Vazio ⇒ `null` (não se sabe ainda).
 */
export function complementApplies(phase, sizes = []) {
  if (!americanoComplementOf(phase)) return false;
  const ns = (sizes || []).map(Number).filter((n) => Number.isFinite(n) && n > 0);
  if (ns.length === 0) return null;
  if (phase.type === TOURNAMENT_STAGE_TYPE.AMERICANO_ETAPAS) {
    return !americanoGroupSizes(ns.reduce((s, n) => s + n, 0), phase.max_per_group || 4);
  }
  return ns.some((n) => !americanoFits(n));
}

/** A fase classifica por média por jogo por causa do complemento sem jogo? */
export function complementPerGameOf(phase) {
  return americanoComplementOf(phase)?.count === COMPLEMENT_COUNT.PER_GAME;
}

/** As fases com a exceção ligada/desligada (para gravar em `stages`). */
export function stagesWithComplement(stages, stageIndex, exception) {
  return (Array.isArray(stages) ? stages : []).map((s, i) => {
    if (i !== stageIndex) return s;
    const outras = normalizeExceptions(s?.exceptions)
      .filter((e) => e.kind !== EXCEPTION_KIND.AMERICANO_COMPLEMENT);
    const lista = exception
      ? [...outras, normalizeExceptions([{ ...exception, kind: EXCEPTION_KIND.AMERICANO_COMPLEMENT }])[0]]
      : outras;
    const { exceptions: _antigo, ...resto } = s || {};
    return lista.length > 0 ? { ...resto, exceptions: lista } : resto;
  });
}

/** É o jogo de complemento? */
export function isComplementMatch(m) {
  return m?.exception?.kind === EXCEPTION_KIND.AMERICANO_COMPLEMENT;
}

export const idsDoLado = (m, lado) => {
  const ids = m?.[lado === 'a' ? 'side_a_ids' : 'side_b_ids'];
  if (Array.isArray(ids) && ids.length) return ids.map(String);
  const bruto = m?.[lado === 'a' ? 'side_a' : 'side_b'];
  if (Array.isArray(bruto)) return bruto.map(String);
  if (bruto == null) return [];
  return String(bruto).split('+').map((s) => s.trim()).filter(Boolean);
};
const chaveDupla = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const encerrado = (m) => m?.status === MATCH_STATUS.FINISHED || m?.status === MATCH_STATUS.WALKOVER;

/**
 * As duplas que a escala deixou de fora, grupo a grupo (`m.group`; sem grupo,
 * a fase inteira). `covered` diz se o jogo de complemento já existe.
 *
 * @param {Array<object>} matches jogos da fase
 * @returns {Array<{ group: string|null, pair: [string, string], covered: boolean, players: string[], regularDone: boolean }>}
 */
export function americanoMissingPairs(matches, { withdrawn = [] } = {}) {
  // Dupla com quem desistiu não tem complemento: quem saiu não joga mais.
  const saiu = new Set((withdrawn || []).map(String));
  const grupos = new Map();
  const grupoDe = (m) => {
    const k = m?.group || '';
    if (!grupos.has(k)) grupos.set(k, { jogadores: new Set(), duplas: new Set(), cobertas: new Set(), pendentes: 0 });
    return grupos.get(k);
  };
  (matches || []).forEach((m) => {
    const g = grupoDe(m);
    if (isComplementMatch(m)) {
      const [a, b] = (m.exception.pair || []).map(String);
      if (a && b) g.cobertas.add(chaveDupla(a, b));
      return;
    }
    if (!encerrado(m)) g.pendentes += 1;
    // Num jogo com substituto, a escala é a ORIGINAL: a dupla de quem saiu
    // continua "jogada" (o substituto não forma dupla nova na conta).
    const original = new Map(substitutesOf(m).map((s) => [s.in, s.out]));
    ['a', 'b'].forEach((lado) => {
      const ids = idsDoLado(m, lado).map((id) => original.get(id) || id);
      ids.forEach((id) => g.jogadores.add(id));
      if (ids.length === 2) g.duplas.add(chaveDupla(ids[0], ids[1]));
    });
  });
  const out = [];
  grupos.forEach((g, k) => {
    const jogadores = [...g.jogadores].sort();
    for (let i = 0; i < jogadores.length; i += 1) {
      for (let j = i + 1; j < jogadores.length; j += 1) {
        const chave = chaveDupla(jogadores[i], jogadores[j]);
        if (g.duplas.has(chave)) continue;
        if (saiu.has(jogadores[i]) || saiu.has(jogadores[j])) continue;
        out.push({
          group: k || null,
          pair: [jogadores[i], jogadores[j]],
          covered: g.cobertas.has(chave),
          players: jogadores.filter((id) => !saiu.has(id)),
          regularDone: g.pendentes === 0,
        });
      }
    }
  });
  return out;
}

/**
 * Os dois adversários do jogo de complemento.
 *
 * @param {{ ranked: string[], pair: string[], rule: string, manual?: string[], seed?: string }} p
 *   `ranked`: ids na ordem da classificação (1º primeiro), com todos os
 *   critérios de desempate já aplicados.
 * @returns {{ borrowed?: [string, string], error?: string }}
 */
export function pickComplementOpponents({ ranked = [], pair = [], rule, manual = [], seed = 'complemento', levels = {} } = {}) {
  const fora = new Set(pair.map(String));
  const elegiveis = ranked.map(String).filter((id) => !fora.has(id));
  if (elegiveis.length < 2) return { error: tk('Não há atletas suficientes para o jogo de complemento.') };
  if (rule === COMPLEMENT_OPPONENTS.MANUAL) {
    const escolha = [...new Set((manual || []).map(String))];
    if (escolha.length !== 2 || !escolha.every((id) => elegiveis.includes(id))) {
      return { error: tk('Escolha dois atletas do grupo, diferentes dos dois da dupla que faltou.') };
    }
    return { borrowed: escolha };
  }
  if (rule === COMPLEMENT_OPPONENTS.RANDOM) {
    const sorteados = shuffle(elegiveis, seededRng(seed)).slice(0, 2);
    return { borrowed: sorteados };
  }
  if (rule === COMPLEMENT_OPPONENTS.LEVEL) {
    // Nível desconhecido não barra ninguém: vai para o fim da fila (e, entre
    // os de mesma distância, vem antes quem está mais abaixo na tabela). Sem
    // o nível da dupla a régua não existe: valem os dois últimos da tabela
    // daquele momento.
    const nivel = (id) => {
      const v = Number(levels?.[id]);
      return Number.isFinite(v) && v >= 0 ? v : null;
    };
    const daDupla = pair.map((id) => nivel(String(id))).filter((v) => v != null);
    if (daDupla.length > 0) {
      const alvo = daDupla.reduce((s, v) => s + v, 0) / daDupla.length;
      const pos = new Map(elegiveis.map((id, i) => [id, i]));
      const dist = (id) => (nivel(id) == null ? Infinity : Math.abs(nivel(id) - alvo));
      const ordem = [...elegiveis].sort((a, b) => dist(a) - dist(b) || pos.get(b) - pos.get(a));
      return { borrowed: ordem.slice(0, 2) };
    }
  }
  // Os dois últimos: o penúltimo e o último da tabela, fora a dupla.
  return { borrowed: elegiveis.slice(-2) };
}

/**
 * Os jogos de complemento a criar agora.
 *
 * @param {{
 *   matches: object[],
 *   standings: Array<string[]>,  ids de cada tabela da fase, na ordem da classificação
 *   rule: string, manual?: string[], seed?: string,
 * }} p
 * @returns {{ matches: object[], error?: string }}
 */
export function planComplementMatches({ matches = [], standings = [], rule, manual = [], seed = 'complemento', withdrawn = [], levels = {} } = {}) {
  const faltando = americanoMissingPairs(matches, { withdrawn }).filter((f) => !f.covered);
  if (faltando.length === 0) return { matches: [], error: tk('Nenhuma dupla ficou de fora: não há jogo de complemento a gerar.') };
  if (rule === COMPLEMENT_OPPONENTS.MANUAL && faltando.length > 1) {
    return { matches: [], error: tk('A escolha manual vale para um jogo de complemento por vez.') };
  }
  const out = [];
  for (const f of faltando) {
    if (rule === COMPLEMENT_OPPONENTS.WORST && !f.regularDone) {
      return { matches: [], error: tk('Os dois últimos colocados só são conhecidos quando todos os jogos do grupo terminarem.') };
    }
    // Só quem está no grupo da dupla: no Americano em etapas a tabela é a da
    // fase inteira, e o complemento é jogado dentro do grupo da etapa.
    const tabela = (standings.find((ids) => ids.map(String).includes(f.pair[0])) || f.players)
      .map(String).filter((id) => f.players.includes(id));
    const { borrowed, error } = pickComplementOpponents({
      ranked: tabela, pair: f.pair, rule, manual, levels, seed: `${seed}:${f.group || ''}`,
    });
    if (error) return { matches: [], error };
    const doGrupo = matches.filter((m) => (m.group || null) === f.group);
    const ultimaRodada = Math.max(0, ...doGrupo.map((m) => Number(m.round) || 0));
    out.push({
      group: f.group,
      round: ultimaRodada + 1,
      position: 1,
      side_a: f.pair,
      side_b: borrowed,
      exception: {
        kind: EXCEPTION_KIND.AMERICANO_COMPLEMENT,
        pair: f.pair,
        borrowed,
        opponents: valido(COMPLEMENT_OPPONENTS, rule, COMPLEMENT_OPPONENTS.WORST),
      },
    });
  }
  return { matches: out };
}

/**
 * O que a CLASSIFICAÇÃO deixa de contar por causa do complemento: devolve
 * `(jogo, id) => boolean` ou `null` (nada a pular). Vale para os
 * emprestados; a dupla que faltou sempre conta o complemento.
 *
 * O "pior jogo" é o do ponto de vista do atleta: derrota antes de vitória,
 * depois o pior saldo, depois menos pontos feitos. Empatado com o próprio
 * complemento, sai o complemento.
 *
 * @param {Array<object>} matches jogos de UMA tabela
 * @param {object|Function} scoringConfig
 * @param {string} [countMode] o da fase; ausente ⇒ o gravado no jogo ⇒ `drop_worst`
 */
export function complementSkip(matches, scoringConfig, countMode) {
  const complementos = (matches || []).filter((m) => isComplementMatch(m) && encerrado(m));
  if (complementos.length === 0) return null;
  const pular = new Map();
  const marca = (m, id) => {
    if (!pular.has(m)) pular.set(m, new Set());
    pular.get(m).add(String(id));
  };
  const resultado = (m) => getMatchResult(m, typeof scoringConfig === 'function' ? scoringConfig(m) : scoringConfig);
  const pontos = (m, lado) => gamesTotal(m.games, lado);

  complementos.forEach((c) => {
    const modo = valido(COMPLEMENT_COUNT, countMode || c.exception?.count, COMPLEMENT_COUNT.DROP_WORST);
    if (modo === COMPLEMENT_COUNT.COUNT_ALL) return;
    const emprestados = (c.exception?.borrowed || []).map(String);
    if (modo === COMPLEMENT_COUNT.ONLY_PAIR) {
      emprestados.forEach((id) => marca(c, id));
      return;
    }
    emprestados.forEach((id) => {
      let pior = null;
      let chavePior = null;
      (matches || []).forEach((m) => {
        if (!encerrado(m)) return;
        const lado = idsDoLado(m, 'a').includes(id) ? 'a' : (idsDoLado(m, 'b').includes(id) ? 'b' : null);
        if (!lado) return;
        const r = resultado(m);
        if (!r.finished) return;
        const outro = lado === 'a' ? 'b' : 'a';
        const chave = [r.winner === lado ? 1 : 0, pontos(m, lado) - pontos(m, outro), pontos(m, lado)];
        const menor = !chavePior
          || chave[0] < chavePior[0]
          || (chave[0] === chavePior[0] && (chave[1] < chavePior[1]
            || (chave[1] === chavePior[1] && (chave[2] < chavePior[2]
              || (chave[2] === chavePior[2] && m === c)))));
        if (menor) { pior = m; chavePior = chave; }
      });
      if (pior) marca(pior, id);
    });
  });
  if (pular.size === 0) return null;
  return (m, id) => Boolean(pular.get(m)?.has(String(id)));
}

/**
 * O texto da exceção — o MESMO na aba de sorteio, na classificação, na página
 * pública, no telão e na impressão. Toda tela que mostra o selo usa este.
 *
 * @param {object|null} exception a de `americanoComplementOf`
 * @returns {{ title: string, lines: string[] }|null}
 */
export function describeAmericanoComplement(exception, { etapas = false, conditional = false } = {}) {
  if (!exception) return null;
  // `conditional`: o número de atletas ainda não se sabe (o padrão de
  // formato, o regulamento antes do sorteio) — a regra vale SE não fechar.
  const sobra = conditional
    ? (etapas
      ? t('Se o número de atletas não fechar grupos de 4, 5, 8 ou 9, entram grupos de 6 ou 7: em cada um deles sobra uma dupla, e os dois atletas dela fariam um jogo a menos. Se fechar, nada disto se aplica.')
      : t('Se o número de atletas não permitir que todas as duplas joguem exatamente uma vez (6, 7, 10, 11…), sobra uma dupla, e os dois atletas dela fariam um jogo a menos. Se fechar, nada disto se aplica.'))
    : etapas
    ? t('O número de atletas não fecha grupos de 4, 5, 8 ou 9: nas etapas com um grupo de 6 ou 7, sobra nele uma dupla, e os dois atletas dela fazem um jogo a menos.')
    : t('O número de atletas não permite que todas as duplas joguem exatamente uma vez: sempre sobra uma dupla, e os dois atletas dela fazem um jogo a menos.');
  if (exception.count === COMPLEMENT_COUNT.PER_GAME) {
    return {
      title: t('Americano com um jogo a menos, classificado por média'),
      lines: [
        sobra,
        t('Não há jogo de complemento: a classificação compara a MÉDIA por jogo (aproveitamento e saldo por partida), para que o jogo a menos não pese.'),
        t('No rating e no DUPR todos os jogos valem normalmente.'),
      ],
    };
  }
  const adversarios = {
    [COMPLEMENT_OPPONENTS.WORST]: t('os dois últimos colocados, depois de todos os critérios de desempate'),
    [COMPLEMENT_OPPONENTS.RANDOM]: t('dois atletas sorteados'),
    [COMPLEMENT_OPPONENTS.MANUAL]: t('dois atletas escolhidos pela organização'),
    [COMPLEMENT_OPPONENTS.LEVEL]: t('os dois atletas de nível mais próximo do nível da dupla (sem nível cadastrado, os dois últimos colocados)'),
  }[exception.opponents];
  const contagem = {
    [COMPLEMENT_COUNT.DROP_WORST]: t('Para os dois chamados, o pior dos seus jogos é descartado na classificação: todos terminam com o mesmo número de jogos contados.'),
    [COMPLEMENT_COUNT.COUNT_ALL]: t('Todos os jogos contam na classificação, inclusive o de complemento: os dois chamados ficam com um jogo a mais.'),
    [COMPLEMENT_COUNT.ONLY_PAIR]: t('O jogo de complemento conta só para a dupla que faltou; para os dois chamados ele não entra na classificação.'),
  }[exception.count];
  return {
    title: t('Americano com jogo de complemento'),
    lines: [
      sobra,
      t('Para compensar, essa dupla faz um jogo de complemento contra {adversarios}.', { adversarios }),
      contagem,
      t('No rating e no DUPR todos os jogos valem normalmente.'),
    ],
  };
}
