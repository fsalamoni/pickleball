/**
 * MONTAGEM POR ETAPAS — a regra (docs/26 §32).
 *
 * O modelo gravado mora em `stageBuilderConfig.js` (leve). Aqui fica o que
 * se faz com ele:
 *
 *  - `eliminationFromFeeder`/`buildEliminationRounds`: "Montar eliminatória
 *    completa" — as rodadas até a final, já ligadas. Os lados sem adversário
 *    (byes) viram ENTRADA DIRETA na rodada seguinte: com 9 inscritos em 3
 *    grupos, o 1º do A e o 1º do B entram direto na semifinal, sem jogo
 *    fantasma;
 *  - `linkFromPrevious`: "Ligar automaticamente" uma rodada à anterior;
 *  - `validateStageLinks`: o que a tela confere antes de salvar;
 *  - `describeSource`/`gameNumbers`: "1º do Grupo A", "Vencedor do J3";
 *  - `resolveRound`: as origens viram inscritos de verdade;
 *  - `planStageGames`: o que criar, corrigir e tirar para o mata-mata andar
 *    jogo a jogo (nunca toca jogo com resultado);
 *  - `stagePlacements`: pódio e colocação pela final MARCADA;
 *  - `describeKnockoutRounds`: o mata-mata em palavras, jogo a jogo
 *    (regulamento);
 *  - `buildStageDiagram`: o desenho da chave, no mesmo formato de
 *    `buildKnockoutDiagram` (o `V2BracketTree` desenha os dois).
 *
 * PURO. Sem React, sem Firebase.
 */
import { t } from '@/core/i18n';
import { MATCH_STATUS, PHASE_DIVISION_MODE, TOURNAMENT_STAGE_TYPE } from './constants.js';
import { KNOCKOUT_ROUND, SOURCE_KIND, normalizeSource } from './stageBuilderConfig.js';
import { groupLetter } from './grouping.js';
import { bracketSeedOrder, nextPowerOfTwo, seededRng, shuffle } from './drawPrimitives.js';
import { advancingIds, isMatchDecided, matchLoserIds, matchWinnerIds } from './progression.js';
import { CROSS_GROUP_METHOD, normalizeCrossGroupMethod, rankAcrossGroups, withoutLastPlaced } from './crossGroup.js';

export { KNOCKOUT_ROUND, SOURCE_KIND };

const GROUPED = new Set([
  TOURNAMENT_STAGE_TYPE.GROUPS,
  TOURNAMENT_STAGE_TYPE.ROUND_ROBIN,
  TOURNAMENT_STAGE_TYPE.AMERICANO,
]);

const isKo = (s) => s?.type === KNOCKOUT_ROUND;
const slotKey = (stage, game) => `${stage}:${game}`;

/* -------------------------------------------------------------------------- */
/* Estrutura                                                                  */
/* -------------------------------------------------------------------------- */

/** A etapa que alimenta uma rodada: a mais próxima antes dela que não é mata-mata (-1: nenhuma). */
export function feederIndexOf(stages, index) {
  for (let i = index - 1; i >= 0; i -= 1) if (!isKo(stages[i])) return i;
  return -1;
}

/**
 * Quantos grupos a etapa tem, quando isso já se sabe. `null` = depende de
 * quantos se inscreverem (divisão por "até N por grupo").
 */
export function knownGroupCount(stage, real) {
  if (Number.isFinite(real) && real > 0) return real;
  if (!stage || isKo(stage)) return null;
  if (!GROUPED.has(stage.type)) return 1;
  if (Array.isArray(stage.custom_group_sizes) && stage.custom_group_sizes.length > 0) {
    return stage.custom_group_sizes.length;
  }
  if (stage.division_mode === PHASE_DIVISION_MODE.SINGLE) return 1;
  if (stage.division_mode === PHASE_DIVISION_MODE.GROUP_COUNT) return Math.max(1, Number(stage.group_count) || 1);
  return null;
}

/** Número de cada jogo das rodadas de mata-mata (J1, J2…), na ordem das etapas. */
export function gameNumbers(stages) {
  const map = new Map();
  let n = 0;
  (stages || []).forEach((s, si) => {
    if (!isKo(s)) return;
    (s.slots || []).forEach((_, pi) => { n += 1; map.set(slotKey(si, pi + 1), n); });
  });
  return map;
}

/** A final: o jogo marcado, ou o único jogo (fora o 3º) da última rodada. */
export function finalSlotOf(stages) {
  const list = stages || [];
  for (let si = 0; si < list.length; si += 1) {
    if (!isKo(list[si])) continue;
    const p = (list[si].slots || []).findIndex((s) => s?.final);
    if (p >= 0) return { stage: si, game: p + 1 };
  }
  for (let si = list.length - 1; si >= 0; si -= 1) {
    if (!isKo(list[si])) continue;
    const jogos = (list[si].slots || []).map((s, i) => ({ s, i })).filter(({ s }) => !s?.third_place);
    return jogos.length === 1 ? { stage: si, game: jogos[0].i + 1 } : null;
  }
  return null;
}

/** Nome da rodada pela distância até a final. */
export function roundNameByDepth(depth) {
  switch (depth) {
    case 0: return t('Final');
    case 1: return t('Semifinal');
    case 2: return t('Quartas de final');
    case 3: return t('Oitavas de final');
    case 4: return t('16 avos de final');
    case 5: return t('32 avos de final');
    default: return t('Rodada eliminatória');
  }
}

/* -------------------------------------------------------------------------- */
/* Ligação automática                                                         */
/* -------------------------------------------------------------------------- */

/**
 * Quem sai da etapa alimentadora, por colocação: todos os 1ºs, depois os 2ºs…
 * e por fim os melhores da colocação da repescagem.
 */
export function qualifierTiers(feeder, feederIndex, groupCount) {
  const g = Math.max(1, Math.floor(groupCount) || 1);
  const porGrupo = Array.isArray(feeder?.qualifiers_by_group) && feeder.qualifiers_by_group.length > 0
    ? feeder.qualifiers_by_group
    : null;
  const per = Math.max(0, Math.floor(Number(feeder?.qualifiers_per_group)) || 0);
  const perOf = (i) => (porGrupo ? Math.max(0, Math.floor(Number(porGrupo[i])) || 0) : per);
  const maxPer = Math.max(0, ...Array.from({ length: g }, (_, i) => perOf(i)));
  const tiers = [];
  for (let pos = 1; pos <= maxPer; pos += 1) {
    const tier = [];
    for (let gi = 0; gi < g; gi += 1) {
      if (perOf(gi) >= pos) tier.push({ kind: SOURCE_KIND.GROUP, stage: feederIndex, group: gi, pos });
    }
    if (tier.length) tiers.push(tier);
  }
  const extras = Math.max(0, Math.floor(Number(feeder?.wildcard_slots)) || 0);
  if (extras > 0) {
    const pos = Math.max(0, Math.floor(Number(feeder?.wildcard_from_position)) || 0) || maxPer + 1;
    tiers.push(Array.from({ length: extras }, (_, i) => ({ kind: SOURCE_KIND.BEST, stage: feederIndex, pos, rank: i + 1 })));
  }
  return tiers;
}

const grupoDe = (src) => (src?.kind === SOURCE_KIND.GROUP ? src.group : null);
/** Em que rodada duas posições da chave podem se encontrar (1 = já na primeira). */
const rodadaDoEncontro = (p, q) => Math.floor(Math.log2(p ^ q)) + 1;

/**
 * Distribui as origens nos números de cabeça (1, 2, 3…) para que gente do
 * MESMO GRUPO se encontre o mais tarde possível — de preferência só na final.
 * Os 1ºs ficam com os números de cima, na ordem dos grupos; cada colocação
 * seguinte escolhe, vaga a vaga, quem fica mais longe dos colegas de grupo
 * (no empate, o cruzamento clássico: o 1º do A pega o 2º do B).
 *
 * @returns {object[]} origens na ordem de cabeça
 */
export function arrangeSeeds(tiers) {
  const total = tiers.reduce((s, tier) => s + tier.length, 0);
  if (total === 0) return [];
  const size = nextPowerOfTwo(total);
  const order = bracketSeedOrder(size);
  const posDoCabeca = new Map(order.map((cab, pos) => [cab, pos]));
  const naPosicao = new Map();
  const seeded = [];
  let proximo = 1;
  tiers.forEach((tier) => {
    const restantes = tier.slice();
    tier.forEach(() => {
      const pos = posDoCabeca.get(proximo);
      const adversario = naPosicao.get(pos ^ 1);
      const gAdv = grupoDe(adversario);
      let melhor = 0;
      let melhorNota = null;
      restantes.forEach((c, i) => {
        const g = grupoDe(c);
        let distancia = Infinity;
        if (g != null) {
          naPosicao.forEach((outro, p) => {
            if (grupoDe(outro) === g) distancia = Math.min(distancia, rodadaDoEncontro(pos, p));
          });
        }
        const parceiro = gAdv != null && g === (gAdv ^ 1) ? 0 : 1;
        const perto = gAdv != null && g != null ? Math.abs(g - gAdv) : 0;
        const nota = [distancia, -parceiro, -perto, -i];
        const melhorQue = (x, y) => {
          for (let k = 0; k < x.length; k += 1) if (x[k] !== y[k]) return x[k] > y[k];
          return false;
        };
        if (!melhorNota || melhorQue(nota, melhorNota)) { melhorNota = nota; melhor = i; }
      });
      const escolhido = restantes.splice(melhor, 1)[0];
      naPosicao.set(pos, escolhido);
      seeded.push(escolhido);
      proximo += 1;
    });
  });
  return seeded;
}

/**
 * As rodadas até a final a partir das origens em ordem de cabeça. Quem não
 * tem adversário na rodada entra direto na seguinte (é a mesma regra dos
 * byes para os melhores cabeças, sem jogo fantasma).
 *
 * @param {object[]} seeded origens na ordem de cabeça (`arrangeSeeds`)
 * @param {{ startIndex: number, thirdPlace?: boolean, phaseNo?: number, phaseName?: string }} opts
 * @returns {object[]} etapas `knockout_round`, a gravar a partir de `startIndex`
 */
export function buildEliminationRounds(seeded, opts = {}) {
  const n = (seeded || []).length;
  if (n < 2) return [];
  const start = Math.max(0, Math.floor(opts.startIndex) || 0);
  const order = bracketSeedOrder(nextPowerOfTwo(n));
  let atual = order.map((cab) => (cab <= n ? seeded[cab - 1] : null));
  const rodadas = [];
  while (atual.length > 1) {
    const etapa = start + rodadas.length;
    const slots = [];
    const proxima = [];
    for (let i = 0; i < atual.length; i += 2) {
      const a = atual[i];
      const b = atual[i + 1];
      if (a && b) {
        slots.push({ a, b });
        proxima.push({ kind: SOURCE_KIND.WINNER, stage: etapa, game: slots.length });
      } else {
        proxima.push(a || b || null);
      }
    }
    if (slots.length) rodadas.push(slots);
    atual = proxima;
  }
  const ultima = rodadas[rodadas.length - 1];
  ultima[0].final = true;
  const semi = rodadas[rodadas.length - 2];
  const comTerceiro = Boolean(opts.thirdPlace) && semi?.length === 2;
  if (comTerceiro) {
    const etapaSemi = start + rodadas.length - 2;
    ultima.push({
      a: { kind: SOURCE_KIND.LOSER, stage: etapaSemi, game: 1 },
      b: { kind: SOURCE_KIND.LOSER, stage: etapaSemi, game: 2 },
      third_place: true,
    });
  }
  return rodadas.map((slots, i) => {
    const depth = rodadas.length - 1 - i;
    const name = depth === 0 && comTerceiro ? t('Final e 3º lugar') : roundNameByDepth(depth);
    return {
      type: KNOCKOUT_ROUND,
      name,
      ...(opts.phaseNo ? { phase_no: opts.phaseNo } : {}),
      ...(opts.phaseName ? { phase_name: opts.phaseName } : {}),
      slots,
      auto_links: true,
    };
  });
}

/**
 * "Montar eliminatória completa" a partir de uma etapa alimentadora (grupos,
 * pontos corridos…). Sem alimentadora (o mata-mata é a 1ª etapa), os lados
 * são os cabeças 1..`entrants`.
 *
 * @param {{ feeder?: object|null, feederIndex: number, groupCount?: number|null,
 *   entrants?: number, startIndex: number, thirdPlace?: boolean,
 *   phaseNo?: number, phaseName?: string }} input
 * @returns {{ stages: object[], issue: string|null }}
 */
export function eliminationFromFeeder(input) {
  const { feeder, feederIndex } = input;
  let seeded;
  if (feeder && feederIndex >= 0) {
    const g = knownGroupCount(feeder, input.groupCount);
    if (g == null) {
      return { stages: [], issue: t('O número de grupos só se sabe no sorteio; as ligações serão feitas nele.') };
    }
    seeded = arrangeSeeds(qualifierTiers(feeder, feederIndex, g));
  } else {
    const n = Math.max(0, Math.floor(Number(input.entrants)) || 0);
    seeded = Array.from({ length: n }, (_, i) => ({ kind: SOURCE_KIND.SEED, seed: i + 1 }));
  }
  if (seeded.length < 2) {
    return { stages: [], issue: t('São precisos ao menos 2 classificados para um mata-mata.') };
  }
  return { stages: buildEliminationRounds(seeded, input), issue: null };
}

/**
 * "Ligar automaticamente" uma rodada à anterior: vencedor do J1 × vencedor
 * do J2, e assim por diante; a final ganha o 3º lugar com os perdedores da
 * semifinal quando pedido.
 */
export function linkFromPrevious(prev, prevIndex, { thirdPlace = false } = {}) {
  const n = (prev?.slots || []).filter((s) => !s?.third_place).length;
  const venc = Array.from({ length: n }, (_, i) => ({ kind: SOURCE_KIND.WINNER, stage: prevIndex, game: i + 1 }));
  const slots = [];
  for (let i = 0; i + 1 < venc.length; i += 2) slots.push({ a: venc[i], b: venc[i + 1] });
  if (venc.length % 2 === 1) slots.push({ a: venc[venc.length - 1], b: null });
  if (slots.length === 1) {
    slots[0].final = true;
    if (thirdPlace && n === 2) {
      slots.push({
        a: { kind: SOURCE_KIND.LOSER, stage: prevIndex, game: 1 },
        b: { kind: SOURCE_KIND.LOSER, stage: prevIndex, game: 2 },
        third_place: true,
      });
    }
  }
  return slots;
}

/* -------------------------------------------------------------------------- */
/* Texto                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * A origem em palavras: "1º do Grupo A", "Melhor 3º colocado",
 * "Vencedor do J3", "Cabeça 1".
 *
 * @param {object} src
 * @param {{ stages?: object[], numbers?: Map, groupCounts?: object, names?: object }} [ctx]
 */
export function describeSource(src, ctx = {}) {
  const s = normalizeSource(src);
  if (!s) return t('A definir');
  const numero = (x) => ctx.numbers?.get(slotKey(x.stage, x.game)) ?? x.game;
  switch (s.kind) {
    case SOURCE_KIND.GROUP: {
      const g = knownGroupCount(ctx.stages?.[s.stage], ctx.groupCounts?.[s.stage]);
      return g === 1
        ? t('{pos}º colocado', { pos: s.pos })
        : t('{pos}º do Grupo {grupo}', { pos: s.pos, grupo: groupLetter(s.group) });
    }
    case SOURCE_KIND.BEST:
      return s.rank === 1
        ? t('Melhor {pos}º colocado', { pos: s.pos })
        : t('{rank}º melhor {pos}º colocado', { rank: s.rank, pos: s.pos });
    case SOURCE_KIND.WINNER: return t('Vencedor do J{n}', { n: numero(s) });
    case SOURCE_KIND.LOSER: return t('Perdedor do J{n}', { n: numero(s) });
    case SOURCE_KIND.SEED: return t('Cabeça {n}', { n: s.seed });
    case SOURCE_KIND.PICK: {
      const nome = s.id ? ctx.names?.[s.id] : null;
      return nome ? t('Escolhido: {nome}', { nome }) : t('A escolher');
    }
    default: return t('A definir');
  }
}

/* -------------------------------------------------------------------------- */
/* Conferência                                                                */
/* -------------------------------------------------------------------------- */

const chaveDaOrigem = (s) => {
  switch (s.kind) {
    case SOURCE_KIND.GROUP: return `g:${s.stage}:${s.group}:${s.pos}`;
    case SOURCE_KIND.BEST: return `b:${s.stage}:${s.pos}:${s.rank}`;
    case SOURCE_KIND.WINNER: return `w:${s.stage}:${s.game}`;
    case SOURCE_KIND.LOSER: return `l:${s.stage}:${s.game}`;
    case SOURCE_KIND.SEED: return `s:${s.seed}`;
    default: return s.id ? `p:${s.id}` : null;
  }
};

/**
 * O que precisa estar certo antes de salvar (ou de sortear, com o número
 * real de grupos em `groupCounts`).
 *
 * @param {object[]} stages etapas normalizadas
 * @param {{ groupCounts?: Record<number, number> }} [opts]
 * @returns {{ valid: boolean, errors: string[], warnings: string[] }}
 */
export function validateStageLinks(stages, opts = {}) {
  const list = stages || [];
  const errors = [];
  const warnings = [];
  if (!list.some(isKo)) return { valid: true, errors, warnings };
  const numbers = gameNumbers(list);
  const ctx = { stages: list, numbers, groupCounts: opts.groupCounts };
  const usadas = new Map();
  const vencedoresUsados = new Set();
  let viuMataMata = false;

  list.forEach((stage, si) => {
    const etapa = stage.name || t('Etapa {n}', { n: si + 1 });
    if (!isKo(stage)) {
      if (viuMataMata) errors.push(t('{etapa}: uma etapa de grupos depois do mata-mata ainda não é aceita.', { etapa }));
      return;
    }
    viuMataMata = true;
    const slots = stage.slots || [];
    if (slots.length === 0) errors.push(t('{etapa}: não tem nenhum jogo.', { etapa }));
    slots.forEach((slot, pi) => {
      const jogo = t('J{n}', { n: numbers.get(slotKey(si, pi + 1)) });
      [['a', t('lado A')], ['b', t('lado B')]].forEach(([lado, nomeLado]) => {
        const src = normalizeSource(slot?.[lado]);
        if (!src) {
          errors.push(t('{jogo}: falta dizer de onde vem o {lado}.', { jogo, lado: nomeLado }));
          return;
        }
        const texto = describeSource(src, ctx);
        if (src.kind === SOURCE_KIND.WINNER || src.kind === SOURCE_KIND.LOSER) {
          const alvo = list[src.stage];
          if (src.stage >= si || !isKo(alvo) || src.game > (alvo.slots || []).length) {
            errors.push(t('{jogo}: "{origem}" aponta para um jogo que não existe ou que vem depois.', { jogo, origem: texto }));
            return;
          }
          if (src.kind === SOURCE_KIND.WINNER) vencedoresUsados.add(slotKey(src.stage, src.game));
        }
        if (src.kind === SOURCE_KIND.GROUP || src.kind === SOURCE_KIND.BEST) {
          const alvo = list[src.stage];
          if (src.stage >= si || !alvo || isKo(alvo)) {
            errors.push(t('{jogo}: "{origem}" precisa vir de uma etapa de grupos anterior.', { jogo, origem: texto }));
            return;
          }
          const g = knownGroupCount(alvo, opts.groupCounts?.[src.stage]);
          if (src.kind === SOURCE_KIND.GROUP && g != null && src.group >= g) {
            errors.push(t('{jogo}: "{origem}" não existe — a etapa tem {n} grupo(s).', { jogo, origem: texto, n: g }));
          }
        }
        const chave = chaveDaOrigem(src);
        if (chave == null) return;
        if (usadas.has(chave)) {
          errors.push(t('"{origem}" está em dois jogos ({j1} e {j2}).', { origem: texto, j1: usadas.get(chave), j2: jogo }));
        } else {
          usadas.set(chave, jogo);
        }
      });
    });
  });

  const marcadas = list.reduce((n, s) => n + (isKo(s) ? (s.slots || []).filter((x) => x?.final).length : 0), 0);
  const final = finalSlotOf(list);
  if (marcadas > 1) errors.push(t('Há mais de um jogo marcado como final.'));
  else if (!final) errors.push(t('Falta dizer qual jogo é a final.'));

  list.forEach((stage, si) => {
    if (!isKo(stage)) return;
    (stage.slots || []).forEach((slot, pi) => {
      const k = slotKey(si, pi + 1);
      if (slot?.third_place || vencedoresUsados.has(k)) return;
      if (final && final.stage === si && final.game === pi + 1) return;
      warnings.push(t('O vencedor do J{n} não segue para nenhum jogo.', { n: numbers.get(k) }));
    });
  });

  return { valid: errors.length === 0, errors, warnings };
}

/* -------------------------------------------------------------------------- */
/* Resolver: origem → inscrito                                                */
/* -------------------------------------------------------------------------- */

const idsDe = (e) => (Array.isArray(e?.members) && e.members.length ? e.members : e?.id ? [e.id] : null);
const jogoNa = (matchesByStage, stage, game) => (matchesByStage?.[stage] || [])
  .find((m) => Number(m?.position) === game && !m?.placeholder) || null;

/**
 * Quem ocupa a origem. `pending: true` enquanto não se sabe (grupo sem
 * classificação fechada, jogo sem resultado, escolha em aberto).
 *
 * @param {object} src
 * @param {{ stages: object[], standings?: Record<number, Array<{ index?: number, ranked: object[], headToHead?: Map }>>,
 *   matchesByStage?: Record<number, object[]>, seeds?: object[], picks?: Record<string, object> }} ctx
 *   `standings[etapa]` só existe quando a classificação da etapa está FECHADA.
 * @returns {{ ids: string[]|null, entrant: object|null, pending: boolean }}
 */
export function resolveSource(src, ctx = {}) {
  const s = normalizeSource(src);
  const pendente = { ids: null, entrant: null, pending: true };
  if (!s) return pendente;
  const achou = (entrant) => (entrant ? { ids: idsDe(entrant), entrant, pending: false } : { ids: null, entrant: null, pending: false });
  switch (s.kind) {
    case SOURCE_KIND.GROUP: {
      const grupos = ctx.standings?.[s.stage];
      if (!grupos) return pendente;
      const g = grupos.find((x, i) => (x.index ?? i) === s.group);
      return achou(g?.ranked?.[s.pos - 1] || null);
    }
    case SOURCE_KIND.BEST: {
      const grupos = ctx.standings?.[s.stage];
      if (!grupos) return pendente;
      // Os citados um a um ("2º do Grupo A") não concorrem ao "melhor 2º".
      const citados = new Set();
      (ctx.stages || []).forEach((st) => (st?.slots || []).forEach((slot) => [slot?.a, slot?.b].forEach((o) => {
        const x = normalizeSource(o);
        if (x?.kind === SOURCE_KIND.GROUP && x.stage === s.stage && x.pos === s.pos) citados.add(x.group);
      })));
      const metodo = normalizeCrossGroupMethod(ctx.stages?.[s.stage]?.cross_group_method);
      const candidatos = grupos
        .map((g, i) => ({ g, gi: g.index ?? i }))
        .filter(({ g, gi }) => !citados.has(gi) && g.ranked?.[s.pos - 1])
        .map(({ g }) => {
          const e = { ...g.ranked[s.pos - 1], rank: s.pos };
          return metodo === CROSS_GROUP_METHOD.DROP_LAST ? withoutLastPlaced(e, g) : e;
        });
      const ordem = rankAcrossGroups(candidatos, { byPosition: false, method: metodo });
      return achou(ordem[s.rank - 1] || null);
    }
    case SOURCE_KIND.WINNER:
    case SOURCE_KIND.LOSER: {
      const m = jogoNa(ctx.matchesByStage, s.stage, s.game);
      if (!m || !isMatchDecided(m)) return pendente;
      // Quem SEGUE na chave (lucky loser incluso), nunca o vencedor cru.
      const ids = s.kind === SOURCE_KIND.WINNER ? advancingIds(m) : matchLoserIds(m);
      return ids?.length ? { ids, entrant: null, pending: false } : { ids: null, entrant: null, pending: false };
    }
    case SOURCE_KIND.SEED:
      if (!ctx.seeds) return pendente;
      return achou(ctx.seeds[s.seed - 1] || null);
    case SOURCE_KIND.PICK:
      if (!s.id) return pendente;
      return ctx.picks?.[s.id] ? achou(ctx.picks[s.id]) : pendente;
    default:
      return pendente;
  }
}

/** Os lados de cada jogo de uma rodada, já com quem ocupa cada origem. */
export function resolveRound(stages, stageIndex, ctx = {}) {
  const stage = stages?.[stageIndex];
  if (!isKo(stage)) return [];
  const c = { ...ctx, stages };
  return (stage.slots || []).map((slot, i) => ({
    game: i + 1,
    a: resolveSource(slot?.a, c),
    b: resolveSource(slot?.b, c),
    ...(slot?.final ? { final: true } : {}),
    ...(slot?.third_place ? { third_place: true } : {}),
  }));
}

/* -------------------------------------------------------------------------- */
/* Execução: os jogos do mata-mata andando                                    */
/* -------------------------------------------------------------------------- */

const mesmoLado = (x, y) => [...(x || [])].sort().join('+') === [...(y || [])].sort().join('+');

/**
 * Jogo de mata-mata que NUNCA muda: tem os dois lados e já saiu do "agendado"
 * (em andamento, com placar, W.O. de verdade, cancelado). O bye (um lado só)
 * não é resultado: segue a origem dele.
 */
export function isLockedStageGame(m) {
  if (!(m?.side_a_ids || []).length || !(m?.side_b_ids || []).length) return false;
  return Boolean(m.status) && m.status !== MATCH_STATUS.SCHEDULED;
}

/**
 * O que gravar para o mata-mata montado ficar em dia com o que já se sabe:
 * cada jogo de cada rodada vira (ou continua) um jogo de verdade quando os
 * DOIS lados estão definidos. Um lado vazio (a origem não existiu: "3º do
 * Grupo C" num grupo de 2) vira bye — o outro lado segue. As rodadas são
 * vistas em ordem, já com o que a anterior criou, então byes em cascata
 * andam de uma vez.
 *
 * Nunca toca jogo travado (`isLockedStageGame`). Jogo sem resultado cuja
 * origem mudou é corrigido (`update`); cuja origem voltou a ser incerta
 * (resultado desfeito), sai (`remove`).
 *
 * @param {object[]} stages
 * @param {{ standings?: object, matchesByStage?: Record<number, object[]>, seeds?: object[], picks?: Record<string, object> }} ctx
 *   o mesmo de `resolveSource`; `matchesByStage` são os jogos GRAVADOS.
 * @returns {{ create: object[], update: object[], remove: object[], empty: Array<{ stage: number, game: number }>,
 *   waiting: number, locked: number }} `create`/`update`: `{ stage, game, a, b, bye, final?, third_place?, id? }`.
 */
export function planStageGames(stages, ctx = {}) {
  const list = stages || [];
  const work = {};
  Object.entries(ctx.matchesByStage || {}).forEach(([k, v]) => { work[k] = [...(v || [])]; });
  const out = { create: [], update: [], remove: [], empty: [], waiting: 0, locked: 0 };
  list.forEach((s, si) => {
    if (!isKo(s)) return;
    resolveRound(list, si, { ...ctx, matchesByStage: work }).forEach((r) => {
      const atual = jogoNa(work, si, r.game);
      const troca = (novo) => { work[si] = [...(work[si] || []).filter((m) => m !== atual), ...(novo ? [novo] : [])]; };
      if (atual && isLockedStageGame(atual)) { out.locked += 1; return; }
      const a = r.a.ids || [];
      const b = r.b.ids || [];
      const incerto = r.a.pending || r.b.pending;
      if (incerto || (!a.length && !b.length)) {
        if (incerto) out.waiting += 1; else out.empty.push({ stage: si, game: r.game });
        if (atual) { out.remove.push({ id: atual.id, stage: si, game: r.game }); troca(null); }
        return;
      }
      const bye = !a.length || !b.length;
      const jogo = {
        stage: si, game: r.game, a, b, bye,
        ...(r.final ? { final: true } : {}),
        ...(r.third_place ? { third_place: true } : {}),
      };
      if (atual && mesmoLado(atual.side_a_ids, a) && mesmoLado(atual.side_b_ids, b)) return;
      if (atual) out.update.push({ ...jogo, id: atual.id }); else out.create.push(jogo);
      troca({
        ...(atual || {}),
        position: r.game,
        side_a_ids: a,
        side_b_ids: b,
        winner_side: null,
        status: bye ? MATCH_STATUS.WALKOVER : MATCH_STATUS.SCHEDULED,
      });
    });
  });
  return out;
}

/** O mata-mata montado terminou: final decidida (e o 3º lugar, se houver). */
export function stageBuiltComplete(stages, matchesByStage) {
  const list = stages || [];
  const final = finalSlotOf(list);
  if (!final) return false;
  const decidido = (si, gi) => { const m = jogoNa(matchesByStage, si, gi); return Boolean(m && isMatchDecided(m)); };
  if (!decidido(final.stage, final.game)) return false;
  return list.every((s, si) => !isKo(s) || (s.slots || []).every((slot, pi) => !slot?.third_place || decidido(si, pi + 1)));
}

/**
 * A ordem dos cabeças quando o mata-mata é a 1ª etapa: o nível (mais forte
 * primeiro), e o sorteio só entre quem empata — o mesmo critério da chave de
 * sempre. Quem não tem nível vai para o fim, sorteado.
 */
export function orderSeedEntrants(entrants, seed) {
  const forca = (e) => (Number.isFinite(e?.strength) && e.strength >= 0 ? e.strength : -1);
  return shuffle(entrants || [], seededRng(seed)).sort((x, y) => forca(y) - forca(x));
}

/** Os inscritos escolhidos a dedo nas rodadas (`pick`): não jogam a 1ª etapa. */
export function pickedIds(stages) {
  const ids = new Set();
  (stages || []).forEach((s) => (isKo(s) ? s.slots || [] : []).forEach((slot) => [slot?.a, slot?.b].forEach((o) => {
    const x = normalizeSource(o);
    if (x?.kind === SOURCE_KIND.PICK && x.id) ids.add(x.id);
  })));
  return ids;
}

/* -------------------------------------------------------------------------- */
/* Colocação                                                                  */
/* -------------------------------------------------------------------------- */

/** Distância até a final de cada jogo da árvore (pelas origens "vencedor de"). */
function profundidades(stages) {
  const final = finalSlotOf(stages);
  const prof = new Map();
  if (!final) return prof;
  const fila = [[final.stage, final.game, 0]];
  while (fila.length) {
    const [si, gi, d] = fila.shift();
    const k = slotKey(si, gi);
    if (prof.has(k)) continue;
    prof.set(k, d);
    const slot = stages[si]?.slots?.[gi - 1];
    [slot?.a, slot?.b].forEach((o) => {
      const x = normalizeSource(o);
      if (x?.kind === SOURCE_KIND.WINNER) fila.push([x.stage, x.game, d + 1]);
    });
  }
  return prof;
}

/**
 * Colocações pela chave montada: 1º e 2º pela FINAL marcada; 3º e 4º pelo
 * jogo de 3º lugar (sem ele, os semifinalistas dividem o 3º); com
 * `allRounds`, quem cai antes divide a colocação da rodada (quartas = 5º,
 * oitavas = 9º), como no mata-mata de sempre. Só com a final decidida.
 *
 * @returns {Array<{ ids: string[], place: number }>}
 */
export function stagePlacements(stages, matchesByStage, { allRounds = false } = {}) {
  const out = [];
  const coloca = (ids, place) => { if (ids?.length) out.push({ ids, place }); };
  const final = finalSlotOf(stages);
  if (!final) return out;
  const mFinal = jogoNa(matchesByStage, final.stage, final.game);
  if (!mFinal || !isMatchDecided(mFinal)) return out;
  coloca(matchWinnerIds(mFinal), 1);
  coloca(matchLoserIds(mFinal), 2);
  const prof = profundidades(stages);
  const decididos = (d) => [...prof.entries()]
    .filter(([, x]) => x === d)
    .map(([k]) => { const [si, gi] = k.split(':').map(Number); return jogoNa(matchesByStage, si, gi); })
    .filter((m) => m && isMatchDecided(m));
  let terceiro = null;
  (stages || []).forEach((s, si) => (isKo(s) ? s.slots || [] : []).forEach((slot, pi) => {
    if (slot?.third_place && !terceiro) terceiro = jogoNa(matchesByStage, si, pi + 1);
  }));
  if (terceiro && isMatchDecided(terceiro)) {
    coloca(matchWinnerIds(terceiro), 3);
    coloca(matchLoserIds(terceiro), 4);
  } else if (!terceiro) {
    decididos(1).forEach((m) => coloca(matchLoserIds(m), 3));
  }
  if (allRounds) {
    const maior = Math.max(0, ...prof.values());
    for (let d = 2; d <= maior; d += 1) decididos(d).forEach((m) => coloca(matchLoserIds(m), 2 ** d + 1));
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/* Desenho                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * A chave pronta para DESENHAR, no formato de `buildKnockoutDiagram`: uma
 * coluna por rodada de mata-mata; cada célula diz de onde vêm os lados
 * (`refs`: `{ tipo: 'vencedor'|'perdedor', jogo }` ou `{ tipo: 'origem',
 * texto }`) e quais células da coluna anterior a alimentam (`feeders`, as
 * linhas). Quem entra direto numa coluna do meio aparece com o rótulo da
 * origem, sem linha. A ordem das células acompanha as linhas, de trás para
 * frente, para o desenho não se cruzar.
 *
 * @returns {null|{ sections: object[], thirdPlace: object|null, champion: object, double: false }}
 */
export function buildStageDiagram(stages, { matchesByStage = {}, groupCounts, names } = {}) {
  const list = stages || [];
  const ko = list.map((s, si) => ({ s, si })).filter(({ s }) => isKo(s));
  if (ko.length === 0) return null;
  const numbers = gameNumbers(list);
  const ctx = { stages: list, numbers, groupCounts, names };
  const refDe = (o) => {
    const x = normalizeSource(o);
    if (x?.kind === SOURCE_KIND.WINNER) return { tipo: 'vencedor', jogo: numbers.get(slotKey(x.stage, x.game)) };
    if (x?.kind === SOURCE_KIND.LOSER) return { tipo: 'perdedor', jogo: numbers.get(slotKey(x.stage, x.game)) };
    return { tipo: 'origem', texto: describeSource(x, ctx) };
  };
  let thirdPlace = null;
  const colunas = ko.map(({ s, si }) => {
    const cells = [];
    (s.slots || []).forEach((slot, pi) => {
      const real = jogoNa(matchesByStage, si, pi + 1);
      const cell = {
        ...(real || { id: `vaga-${si}-${pi + 1}`, placeholder: true }),
        number: numbers.get(slotKey(si, pi + 1)),
        refs: [refDe(slot?.a), refDe(slot?.b)],
        stageIndex: si,
        game: pi + 1,
        _slot: slot,
        ...(slot?.final ? { final: true } : {}),
      };
      if (slot?.third_place) { if (!thirdPlace) thirdPlace = { ...cell, third_place: true }; return; }
      cells.push(cell);
    });
    return { stageIndex: si, label: s.name || roundNameByDepth(null), cells };
  }).filter((c) => c.cells.length > 0);

  // Ordem pelas linhas, de trás para frente.
  for (let ci = colunas.length - 2; ci >= 0; ci -= 1) {
    const col = colunas[ci];
    const ordenadas = [];
    colunas[ci + 1].cells.forEach((cell) => [cell._slot?.a, cell._slot?.b].forEach((o) => {
      const x = normalizeSource(o);
      if (x?.kind !== SOURCE_KIND.WINNER || x.stage !== col.stageIndex) return;
      const alvo = col.cells.find((c) => c.game === x.game);
      if (alvo && !ordenadas.includes(alvo)) ordenadas.push(alvo);
    }));
    col.cells = [...ordenadas, ...col.cells.filter((c) => !ordenadas.includes(c))];
  }
  colunas.forEach((col, ci) => {
    const ant = colunas[ci - 1];
    col.cells.forEach((cell) => {
      cell.feeders = ant
        ? [cell._slot?.a, cell._slot?.b]
          .map(normalizeSource)
          .filter((x) => x?.kind === SOURCE_KIND.WINNER && x.stage === ant.stageIndex)
          .map((x) => ant.cells.findIndex((c) => c.game === x.game))
          .filter((k) => k >= 0)
        : [];
      delete cell._slot;
    });
  });
  if (thirdPlace) delete thirdPlace._slot;

  const final = finalSlotOf(list);
  const mFinal = final ? jogoNa(matchesByStage, final.stage, final.game) : null;
  const champion = {
    ids: mFinal && isMatchDecided(mFinal) ? matchWinnerIds(mFinal) : null,
    ref: final ? { tipo: 'vencedor', jogo: numbers.get(slotKey(final.stage, final.game)) } : null,
  };
  return {
    sections: [{ key: 'principal', title: null, columns: colunas.map(({ stageIndex, label, cells }) => ({ round: stageIndex, label, cells })) }],
    thirdPlace,
    champion,
    double: false,
  };
}

/**
 * A chave da modalidade montada a partir dos JOGOS gravados — o mesmo
 * desenho em toda tela (resultados, página pública, impressão, telão). O
 * número de grupos de cada etapa sai dos próprios jogos, para a origem dizer
 * "1º do Grupo C" mesmo quando o sorteio decidiu quantos grupos.
 */
export function stageDiagramFromMatches(stages, matches = []) {
  const matchesByStage = {};
  const grupos = {};
  (matches || []).forEach((m) => {
    const s = m?.stage_index ?? 0;
    (matchesByStage[s] ||= []).push(m);
    if (m?.group) (grupos[s] ||= new Set()).add(m.group);
  });
  const groupCounts = Object.fromEntries(Object.entries(grupos).map(([s, set]) => [s, set.size]));
  return buildStageDiagram(stages, { matchesByStage, groupCounts });
}

/* -------------------------------------------------------------------------- */
/* Em palavras (regulamento)                                                  */
/* -------------------------------------------------------------------------- */

/**
 * As rodadas de mata-mata em palavras, jogo a jogo: de onde vem cada lado,
 * qual é a final e a disputa de 3º, e quem ENTRA DIRETO numa rodada que não
 * é a primeira. É o que o regulamento escreve — da mesma conta que monta os
 * jogos, então nunca diverge do que acontece na quadra.
 *
 * @returns {Array<{ index: number, title: string, games: string[], direct: string[], auto: boolean }>}
 *   `auto`: a rodada é ligada automaticamente e a etapa que a alimenta ainda
 *   não tem o número de grupos fixo (o sorteio refaz pela mesma regra).
 */
export function describeKnockoutRounds(stages, { groupCounts, names } = {}) {
  const list = stages || [];
  const numbers = gameNumbers(list);
  const ctx = { stages: list, numbers, groupCounts, names };
  const out = [];
  let primeira = true;
  list.forEach((s, si) => {
    if (!isKo(s)) { primeira = true; return; }
    const games = (s.slots || []).map((slot, pi) => {
      const n = numbers.get(slotKey(si, pi + 1));
      const lados = t('{a} × {b}', { a: describeSource(slot?.a, ctx), b: describeSource(slot?.b, ctx) });
      if (slot?.third_place) return t('J{n} (disputa de 3º lugar): {lados}', { n, lados });
      if (slot?.final) return t('J{n} (final): {lados}', { n, lados });
      return t('J{n}: {lados}', { n, lados });
    });
    const direct = primeira ? [] : (s.slots || [])
      .flatMap((slot) => [slot?.a, slot?.b])
      .map(normalizeSource)
      .filter((x) => x && x.kind !== SOURCE_KIND.WINNER && x.kind !== SOURCE_KIND.LOSER)
      .map((x) => describeSource(x, ctx));
    const f = feederIndexOf(list, si);
    const auto = s.auto_links !== false && f >= 0 && knownGroupCount(list[f], groupCounts?.[f]) == null;
    out.push({ index: si, title: s.name || t('Etapa {n}', { n: si + 1 }), games, direct, auto });
    primeira = false;
  });
  return out;
}
