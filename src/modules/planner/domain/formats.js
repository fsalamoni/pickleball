/**
 * OS FORMATOS QUE O PLANEJADOR SABE SUGERIR (docs/61 §12, flag `format_planner`).
 *
 * Para cada formato, a conta de quantas pessoas ele aceita, quantos jogos gera
 * e quanto tempo de quadra pede. É o que o motor (`planner.js`) usa para
 * montar e comparar cenários. As regras de cada formato são as do torneio e do
 * dia de jogo (Americano que fecha, grupos de 4–5, chave com byes), lidas das
 * próprias funções do torneio, nunca copiadas.
 *
 * Unidade de tempo: o "horário" (um jogo numa quadra). Um turno de 4 h com
 * jogos de 20 min tem 12 horários; com 4 quadras, 48 jogos no máximo.
 *
 * Puro — sem React, sem Firebase.
 */
import { tk } from '@/core/i18n';
import { americanoFits } from '@/modules/tournament/domain/americanoExceptions';
import { etapaGroupSizes } from '@/modules/tournament/domain/americanoEtapas';
import { bestGroupPlan } from '@/modules/tournament/domain/groupPlan';

/** Ids dos formatos do planejador (de tela; nada disso vai ao banco nesta etapa). */
export const PLAN_FORMAT = Object.freeze({
  AMERICANO: 'americano',
  AMERICANO_ETAPAS: 'americano_etapas',
  MEXICANO: 'mexicano',
  ROUND_ROBIN_PAIRS: 'round_robin_pairs',
  GROUPS_KNOCKOUT: 'groups_knockout',
  KNOCKOUT_CONSOLATION: 'knockout_consolation',
  PLAY: 'play',
});

/**
 * O que cada formato é. `pairs`: precisa de duplas fixas. `champion`: termina
 * com campeão. `flex`: o número de jogos se ajusta ao tempo (rodadas, etapas
 * ou jogo livre). `effort`: de 1 a 3, o trabalho de conduzir (sorteio, chave,
 * lançamento).
 */
export const PLAN_FORMAT_META = Object.freeze({
  [PLAN_FORMAT.AMERICANO]: {
    label: tk('Americano'), pairs: false, champion: true, flex: false, effort: 1,
    body: tk('Todos jogam com todos, com a dupla mudando a cada jogo.'),
  },
  [PLAN_FORMAT.AMERICANO_ETAPAS]: {
    label: tk('Americano em etapas'), pairs: false, champion: true, flex: true, effort: 2,
    body: tk('Americanos em grupos, refeitos a cada etapa, com uma classificação só.'),
  },
  [PLAN_FORMAT.MEXICANO]: {
    label: tk('Mexicano'), pairs: false, champion: true, flex: true, effort: 2,
    body: tk('As duplas de cada rodada saem da classificação: jogos sempre equilibrados.'),
  },
  [PLAN_FORMAT.ROUND_ROBIN_PAIRS]: {
    label: tk('Duplas em pontos corridos'), pairs: true, champion: true, flex: false, effort: 1,
    body: tk('Duplas fixas, todas contra todas.'),
  },
  [PLAN_FORMAT.GROUPS_KNOCKOUT]: {
    label: tk('Duplas: grupos e chave'), pairs: true, champion: true, flex: false, effort: 3,
    body: tk('Duplas fixas em grupos de 4 ou 5; as melhores vão para a chave.'),
  },
  [PLAN_FORMAT.KNOCKOUT_CONSOLATION]: {
    label: tk('Duplas: chave com consolação'), pairs: true, champion: true, flex: false, effort: 2,
    body: tk('Duplas fixas em mata-mata; quem perde o primeiro jogo disputa a consolação.'),
  },
  [PLAN_FORMAT.PLAY]: {
    label: tk('Dia de jogo (Americano aprimorado)'), pairs: false, champion: false, flex: true, effort: 1,
    body: tk('Jogo livre com fila e placar: cada partida sai na hora, quem chega entra.'),
  },
});

export const PLAN_FORMATS = Object.freeze(Object.values(PLAN_FORMAT));

/**
 * JOGO DE SIMPLES (um contra um; docs/62 §5K). Os três formatos de inscrição
 * fixa valem com cada pessoa no lugar da dupla; os de dupla que roda
 * (Americano, Americano em etapas, Mexicano) não existem em simples.
 */
const ROTULO_EM_SIMPLES = Object.freeze({
  [PLAN_FORMAT.ROUND_ROBIN_PAIRS]: tk('Simples em pontos corridos'),
  [PLAN_FORMAT.GROUPS_KNOCKOUT]: tk('Simples: grupos e chave'),
  [PLAN_FORMAT.KNOCKOUT_CONSOLATION]: tk('Simples: chave com consolação'),
  [PLAN_FORMAT.PLAY]: tk('Dia de jogo de simples (Americano aprimorado)'),
});

/** O nome do formato (chave de tradução) no jogo de duplas ou de simples. */
export function planFormatLabel(format, singles = false) {
  return (singles && ROTULO_EM_SIMPLES[format]) || PLAN_FORMAT_META[format]?.label || format;
}

/**
 * Os formatos que podem entrar. Em simples só os de inscrição fixa; o dia de
 * jogo só entra quando o esporte COMEÇA no tipo de jogo pedido (`daySingles`:
 * tênis de mesa e squash começam em simples) — o tipo de cada quadra do dia
 * sai do esporte, não de um campo que o planejador pudesse gravar.
 */
export function planFormatChoices({ singles = false, daySingles = false } = {}) {
  return PLAN_FORMATS.filter((f) => (f === PLAN_FORMAT.PLAY
    ? singles === daySingles
    : !singles || PLAN_FORMAT_META[f].pairs));
}

/** Exceções à regra que o planejador pode propor (as do torneio, docs/61). */
export const PLAN_EXCEPTION = Object.freeze({
  COMPLEMENT: 'americano_complement',
  CONSOLATION: 'consolation',
  MEXICANO_BYE: 'mexicano_bye',
});

const pow2 = (n) => { let p = 1; while (p < n) p *= 2; return p; };
const log2ceil = (n) => Math.ceil(Math.log2(Math.max(1, n)));
const comb2 = (n) => (n * (n - 1)) / 2;

/** Jogos de um Americano de `n` (com o jogo de complemento quando não fecha). */
export function americanoMatchCount(n) {
  const exatos = Math.floor((n * (n - 1)) / 4);
  return americanoFits(n) ? exatos : exatos + 1;
}

/** Horários que `matches` jogos pedem com `c` quadras e no máximo `par` jogos ao mesmo tempo. */
const horarios = (matches, c, par) => Math.ceil(matches / Math.max(1, Math.min(c, par)));

/** Horários de um mata-mata de `entrants` com `c` quadras (cada rodada depois da outra). */
function horariosDaChave(entrants, c) {
  if (entrants < 2) return 0;
  const tamanho = pow2(entrants);
  let total = 0;
  let jogos = entrants - tamanho / 2; // 1ª rodada (os byes não jogam)
  for (let r = tamanho / 2; r >= 1; r /= 2) {
    if (jogos > 0) total += Math.ceil(jogos / Math.max(1, c));
    jogos = r / 2;
  }
  return total;
}

/**
 * A conta de um formato para `n` pessoas.
 *
 * Devolve `null` quando o formato não serve para esse número (ou pede uma
 * exceção que não está liberada). Para os formatos fixos, `slotsFor(c)` diz
 * quantos horários ele ocupa com `c` quadras; para os flexíveis, `fill(c,
 * slots)` diz quantos jogos cabem em `slots` horários.
 *
 * ponytail: os horários são estimados por jogos ÷ quadras, rodada a rodada só
 * no mata-mata. A grade real do torneio (`scheduling.js`) pode pedir um
 * horário a mais quando uma rodada não enche as quadras — por isso a tela
 * chama o resultado de estimativa. Trocar por uma simulação da grade se a
 * diferença incomodar.
 *
 * @param {string} format
 * @param {number} n pessoas
 * @param {{ allowExceptions?: boolean, singles?: boolean }} [opts] `singles`: jogo de um contra um
 */
export function evaluateFormat(format, n, { allowExceptions = false, singles = false } = {}) {
  if (!Number.isInteger(n) || n < 4) return null;
  if (singles && !PLAN_FORMAT_META[format]?.pairs && format !== PLAN_FORMAT.PLAY) return null;
  const base = { format, people: n, unpaired: 0, exception: null, singles: Boolean(singles) };
  // Quantas pessoas formam um lado nos formatos de inscrição fixa.
  const lado = singles ? 1 : 2;
  const fixos = (p) => ({ pairs: singles ? null : p, unpaired: n % lado });
  switch (format) {
    case PLAN_FORMAT.AMERICANO: {
      const fecha = americanoFits(n);
      if (!fecha && !allowExceptions) return null;
      const matches = americanoMatchCount(n);
      const par = Math.floor(n / 4);
      return {
        ...base,
        exception: fecha ? null : PLAN_EXCEPTION.COMPLEMENT,
        matches, maxCourts: par,
        games: { min: n - 1, max: fecha ? n - 1 : n },
        slotsFor: (c) => horarios(matches, c, par),
      };
    }
    case PLAN_FORMAT.AMERICANO_ETAPAS: {
      if (n < 8) return null;
      let sizes = etapaGroupSizes(n, 4);
      let exception = null;
      if (!sizes) {
        if (!allowExceptions) return null;
        sizes = etapaGroupSizes(n, 4, { complement: true });
        exception = PLAN_EXCEPTION.COMPLEMENT;
      }
      if (!sizes || sizes.length < 2) return null;
      const porEtapa = sizes.reduce((s, g) => s + americanoMatchCount(g), 0);
      const par = sizes.reduce((s, g) => s + Math.floor(g / 4), 0);
      const menor = Math.min(...sizes);
      const maior = Math.max(...sizes);
      const slotsDaEtapa = (c) => horarios(porEtapa, c, par);
      return {
        ...base, exception, groups: sizes, maxCourts: par, minRounds: 2,
        fill(c, slots) {
          const etapas = Math.min(6, Math.floor(slots / slotsDaEtapa(c)));
          if (etapas < 2) return null;
          return {
            etapas,
            matches: etapas * porEtapa,
            slots: etapas * slotsDaEtapa(c),
            games: { min: etapas * (menor - 1), max: etapas * (maior - 1) + (exception ? etapas : 0) },
          };
        },
      };
    }
    case PLAN_FORMAT.MEXICANO: {
      const porRodada = Math.floor(n / 4);
      const folgam = n - 4 * porRodada;
      return {
        ...base, exception: folgam ? PLAN_EXCEPTION.MEXICANO_BYE : null, maxCourts: porRodada, minRounds: 3,
        fill(c, slots) {
          const porHorario = Math.ceil(porRodada / Math.max(1, Math.min(c, porRodada)));
          const rodadas = Math.min(8, Math.floor(slots / porHorario));
          if (rodadas < 3) return null;
          const folgas = rodadas * folgam;
          return {
            rounds: rodadas,
            matches: rodadas * porRodada,
            slots: rodadas * porHorario,
            games: { min: rodadas - Math.ceil(folgas / n), max: rodadas - Math.floor(folgas / n) },
          };
        },
      };
    }
    case PLAN_FORMAT.PLAY: {
      const porQuadra = 2 * lado;
      const par = Math.floor(n / porQuadra);
      return {
        ...base, maxCourts: par, minRounds: 1,
        fill(c, slots) {
          const quadras = Math.min(c, par);
          if (quadras < 1 || slots < 1) return null;
          const matches = quadras * slots;
          const media = (porQuadra * matches) / n;
          if (media < 1) return null; // alguém ficaria sem jogar
          return { matches, slots, games: { min: Math.floor(media), max: Math.ceil(media) } };
        },
      };
    }
    case PLAN_FORMAT.ROUND_ROBIN_PAIRS: {
      const p = Math.floor(n / lado);
      if (p < 3 || p > 7) return null;
      const matches = comb2(p);
      const par = Math.floor(p / 2);
      return {
        ...base, ...fixos(p), matches, maxCourts: par,
        games: { min: p - 1, max: p - 1 },
        slotsFor: (c) => horarios(matches, c, par),
      };
    }
    case PLAN_FORMAT.GROUPS_KNOCKOUT: {
      const p = Math.floor(n / lado);
      if (p < 6) return null;
      const plano = bestGroupPlan(p, { qualifiersPerGroup: 2 });
      if (!plano || plano.groupCount < 2) return null;
      const q = plano.qualifiers;
      const matches = plano.totalMatches + Math.max(0, q - 1);
      const par = Math.floor(p / 2);
      return {
        ...base, ...fixos(p), groups: plano.sizes, matches, maxCourts: par,
        games: { min: plano.matchesPerEntrant.min, max: plano.matchesPerEntrant.max + log2ceil(q) },
        slotsFor: (c) => horarios(plano.totalMatches, c, par) + horariosDaChave(q, Math.min(c, par)),
      };
    }
    case PLAN_FORMAT.KNOCKOUT_CONSOLATION: {
      if (!allowExceptions) return null;
      const p = Math.floor(n / lado);
      if (p < 5) return null;
      const b = pow2(p);
      // Quem perde o primeiro jogo: os da 1ª rodada e cerca de metade de quem passou direto.
      const entram = (p - b / 2) + Math.floor((b - p) / 2);
      if (entram < 2) return null;
      const matches = (p - 1) + (entram - 1);
      const par = Math.floor(p / 2);
      return {
        ...base, ...fixos(p), exception: PLAN_EXCEPTION.CONSOLATION, matches, maxCourts: par,
        games: { min: 2, max: log2ceil(p) },
        slotsFor: (c) => Math.max(horarios(matches, c, par), horariosDaChave(p, Math.min(c, par))),
      };
    }
    default:
      return null;
  }
}

/** Menor número de quadras com que o formato fixo cabe em `slots` horários (`null` se não cabe). */
export function minCourtsFor(option, slots) {
  if (!option?.slotsFor) return null;
  for (let c = 1; c <= option.maxCourts; c += 1) {
    if (option.slotsFor(c) <= slots) return c;
  }
  return null;
}
