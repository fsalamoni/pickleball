/**
 * De onde vem quem forma os GRUPOS da próxima fase (docs/26 §34).
 *
 * O mata-mata já dizia, vaga a vaga, de onde vem cada lado ("1º do Grupo A",
 * "melhor 2º"). Os grupos da fase seguinte (grupos, pontos corridos divididos,
 * Americano em grupos e a 1ª etapa do Americano em etapas) ganham a mesma
 * escolha, num campo opcional da PRÓXIMA fase:
 *
 *  - `balanced` (padrão, ausente): o de sempre — todos num pote, serpentina
 *    por nível e gênero (`assignBalancedGroups`).
 *  - `pots`: por colocação — pote 1 com os 1ºs, pote 2 com os 2ºs…; cada pote
 *    é sorteado entre os grupos, um de cada pote por grupo, sem repetir o
 *    grupo de origem quando dá (o sorteio da Copa do Mundo).
 *  - `manual`: a organização diz, grupo a grupo, quem entra em cada vaga
 *    (`group_seats`: "1º do Grupo A", "melhor 2º"…); o que não for dito é
 *    sorteado como nos potes.
 *
 * Puro e determinístico (sorteio com semente).
 */

import { seededRng, shuffle } from './drawPrimitives.js';
import { rankAcrossGroups } from './crossGroup.js';
import { groupLetter } from './grouping.js';
import { TOURNAMENT_STAGE_TYPE, PHASE_DIVISION_MODE, PHASE_FEED_MODE } from './constants.js';
import { supportsGroups, BRACKET_FORMATS } from './phases.js';
import {
  GROUP_COMPOSITION, SEAT_KIND, SEAT_LIMITS, normalizeSeat, normalizeSeats, compositionOf, seatsForStorage,
} from './groupCompositionConfig.js';
import { t, tk } from '@/core/i18n';

export {
  GROUP_COMPOSITION, SEAT_KIND, SEAT_LIMITS, normalizeSeat, normalizeSeats, compositionOf, seatsForStorage,
};

export const GROUP_COMPOSITION_LABELS = Object.freeze({
  [GROUP_COMPOSITION.BALANCED]: tk('Sorteio equilibrado por nível'),
  [GROUP_COMPOSITION.POTS]: tk('Sorteio por colocação (potes)'),
  [GROUP_COMPOSITION.MANUAL]: tk('Montar vaga a vaga'),
});

export const GROUP_COMPOSITION_HINTS = Object.freeze({
  [GROUP_COMPOSITION.BALANCED]: tk('Todos os classificados num pote só, espalhados por nível e gênero.'),
  [GROUP_COMPOSITION.POTS]: tk('Pote 1 com os 1ºs colocados, pote 2 com os 2ºs…; cada grupo recebe um de cada pote, sorteado, evitando dois do mesmo grupo de origem.'),
  [GROUP_COMPOSITION.MANUAL]: tk('Você diz quem entra em cada vaga (1º do Grupo A, melhor 2º…). O que ficar sem dizer é sorteado por colocação.'),
});

/**
 * A escolha vale para esta fase? Só numa fase que NÃO é a primeira, que vem de
 * fase de grupos (não de mata-mata) e forma grupos a partir de um pote: grupos
 * ou pontos corridos/Americano divididos em vários grupos, juntando todos os
 * classificados, ou o Americano em etapas (a 1ª etapa).
 */
export function compositionApplies(phase, { isFirst = false, prevIsKo = false } = {}) {
  if (!phase || isFirst || prevIsKo) return false;
  if (phase.type === TOURNAMENT_STAGE_TYPE.AMERICANO_ETAPAS) return true;
  if (BRACKET_FORMATS.has(phase.type) || !supportsGroups(phase.type)) return false;
  if ((phase.feed_mode || PHASE_FEED_MODE.POOL_ALL) !== PHASE_FEED_MODE.POOL_ALL) return false;
  return (phase.division_mode || PHASE_DIVISION_MODE.SINGLE) !== PHASE_DIVISION_MODE.SINGLE;
}

/** A vaga em palavras: "1º do Grupo A", "Melhor 2º colocado", "Sorteada". */
export function describeSeat(seat) {
  const s = normalizeSeat(seat);
  if (!s) return t('Sorteada');
  if (s.kind === SEAT_KIND.GROUP) return t('{pos}º do Grupo {grupo}', { pos: s.pos, grupo: groupLetter(s.group) });
  return s.rank === 1
    ? t('Melhor {pos}º colocado', { pos: s.pos })
    : t('{rank}º melhor {pos}º colocado', { rank: s.rank, pos: s.pos });
}

const chave = (s) => (s.kind === SEAT_KIND.GROUP ? `g:${s.group}:${s.pos}` : `b:${s.pos}:${s.rank}`);

/**
 * O que precisa estar certo nas vagas. `prev` é a fase anterior (para saber
 * quantos grupos e classificados ela tem, quando já se sabe).
 *
 * @returns {{ errors: string[], warnings: string[] }}
 */
export function validateSeats(seats, { prevGroups = null, qualifiers = null } = {}) {
  const errors = [];
  const warnings = [];
  const vistas = new Map();
  normalizeSeats(seats).forEach((g, gi) => g.forEach((s) => {
    if (!s) return;
    const txt = describeSeat(s);
    if (vistas.has(chave(s))) {
      errors.push(t('"{origem}" está em dois grupos ({g1} e {g2}).', { origem: txt, g1: vistas.get(chave(s)), g2: groupLetter(gi) }));
      return;
    }
    vistas.set(chave(s), groupLetter(gi));
    if (s.kind === SEAT_KIND.GROUP && prevGroups != null && s.group >= prevGroups) {
      errors.push(t('"{origem}" não existe — a fase anterior tem {n} grupo(s).', { origem: txt, n: prevGroups }));
    }
    if (qualifiers != null && s.pos > qualifiers) {
      warnings.push(t('"{origem}": a fase anterior classifica {n} por grupo; a vaga pode ficar sorteada.', { origem: txt, n: qualifiers }));
    }
  }));
  return { errors, warnings };
}

/* -------------------------------------------------------------------------- */
/* Montagem                                                                   */
/* -------------------------------------------------------------------------- */

const nomeDoGrupo = (i) => `Grupo ${groupLetter(i)}`;
const origem = (e) => e?._groupIndex ?? -1;
const colocacao = (e) => Number(e?._seedRank) || 99;

/**
 * Põe cada um num grupo: por colocação (pote), sorteado dentro do pote, um de
 * cada pote por grupo e sem repetir o grupo de origem quando há escolha.
 */
function distribuirPorPotes(entrants, groups, sizes, seed) {
  const rng = seededRng(`${seed}:potes`);
  const potes = new Map();
  entrants.forEach((e) => {
    const k = colocacao(e);
    if (!potes.has(k)) potes.set(k, []);
    potes.get(k).push(e);
  });
  [...potes.keys()].sort((a, b) => a - b).forEach((k, pi) => {
    const doPote = new Map(groups.map((g) => [g.index, 0]));
    shuffle(potes.get(k), rng).forEach((e) => {
      const livres = groups.filter((g) => g.entrants.length < sizes[g.index]);
      if (livres.length === 0) return;
      // Serpentina entre os potes: o pote par começa pelo grupo A, o ímpar pelo último.
      const ordem = pi % 2 === 0 ? livres : livres.slice().reverse();
      const custo = (g) => (g.entrants.some((x) => origem(x) >= 0 && origem(x) === origem(e)) ? 1000 : 0)
        + doPote.get(g.index) * 10
        + g.entrants.length;
      let melhor = ordem[0];
      ordem.forEach((g) => { if (custo(g) < custo(melhor)) melhor = g; });
      melhor.entrants.push(e);
      doPote.set(melhor.index, doPote.get(melhor.index) + 1);
    });
  });
  return groups;
}

/**
 * Monta os grupos da próxima fase pelo modo escolhido.
 *
 * @param {object[]} entrants os classificados (com `_groupIndex` e `_seedRank`)
 * @param {number[]} sizes os tamanhos dos grupos (da divisão da próxima fase)
 * @param {object} nextPhase
 * @param {{ seed?: string, method?: string }} [options]
 * @returns {Array<{ name: string, index: number, entrants: object[] }>|null}
 *   `null` no modo equilibrado (quem chama segue com o de sempre).
 */
export function composeNextGroups(entrants, sizes, nextPhase, options = {}) {
  const modo = compositionOf(nextPhase);
  if (modo === GROUP_COMPOSITION.BALANCED || !sizes?.length) return null;
  const seed = options.seed || 'phase';
  const groups = sizes.map((_, i) => ({ name: nomeDoGrupo(i), index: i, entrants: [] }));
  let resto = entrants.slice();

  if (modo === GROUP_COMPOSITION.MANUAL) {
    const vagas = normalizeSeats(nextPhase.group_seats);
    // Os citados um a um ("2º do Grupo A") não concorrem ao "melhor 2º".
    const citados = new Set();
    vagas.forEach((g) => g.forEach((s) => { if (s?.kind === SEAT_KIND.GROUP) citados.add(`${s.group}:${s.pos}`); }));
    const usados = new Set();
    const achar = (s) => {
      if (s.kind === SEAT_KIND.GROUP) {
        return entrants.find((e) => origem(e) === s.group && colocacao(e) === s.pos) || null;
      }
      const candidatos = entrants.filter((e) => colocacao(e) === s.pos && !citados.has(`${origem(e)}:${s.pos}`));
      const ordem = rankAcrossGroups(candidatos.map((e) => ({ ...e, rank: s.pos, _orig: e })), { byPosition: false, method: options.method });
      return ordem[s.rank - 1]?._orig || null;
    };
    vagas.forEach((g, gi) => {
      if (gi >= groups.length) return;
      g.forEach((s) => {
        if (!s) return;
        const e = achar(s);
        if (!e || usados.has(e)) return;
        usados.add(e);
        groups[gi].entrants.push(e);
      });
    });
    resto = entrants.filter((e) => !usados.has(e));
    // Um grupo com mais vagas ditas que o tamanho cresce; os outros cedem.
    const ajustados = sizes.slice();
    groups.forEach((g, i) => { if (g.entrants.length > ajustados[i]) ajustados[i] = g.entrants.length; });
    let sobra = ajustados.reduce((s, v) => s + v, 0) - entrants.length;
    for (let i = ajustados.length - 1; i >= 0 && sobra > 0; i -= 1) {
      const pode = ajustados[i] - groups[i].entrants.length;
      const tira = Math.min(pode, sobra);
      ajustados[i] -= tira;
      sobra -= tira;
    }
    return distribuirPorPotes(resto, groups, ajustados, seed);
  }

  return distribuirPorPotes(resto, groups, sizes, seed);
}

/** Uma linha para o regulamento e o resumo da fase. */
export function compositionLine(phase) {
  const modo = compositionOf(phase);
  if (modo === GROUP_COMPOSITION.MANUAL) {
    const vagas = normalizeSeats(phase.group_seats);
    const partes = vagas
      .map((g, i) => ({ g, i }))
      .filter(({ g }) => g.some(Boolean))
      .map(({ g, i }) => t('Grupo {grupo}: {vagas}', { grupo: groupLetter(i), vagas: g.filter(Boolean).map(describeSeat).join(', ') }));
    return partes.length
      ? t('Grupos montados vaga a vaga — {partes}; as demais vagas são sorteadas por colocação.', { partes: partes.join('; ') })
      : t('Grupos montados vaga a vaga (nenhuma vaga definida ainda: todas sorteadas por colocação).');
  }
  if (modo === GROUP_COMPOSITION.POTS) {
    return t('Grupos sorteados por colocação: pote 1 com os 1ºs, pote 2 com os 2ºs…, um de cada pote por grupo, evitando dois do mesmo grupo de origem.');
  }
  return t('Grupos sorteados com todos os classificados num pote só, equilibrados por nível e gênero.');
}
