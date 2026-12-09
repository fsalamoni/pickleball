/**
 * Domínio puro do FORMATO DE EQUIPES em torneios (flag team_tournaments).
 *
 * Uma modalidade "de equipes" é disputada por EQUIPES (cada equipe é uma
 * inscrição com vários atletas). Duas equipes se enfrentam num CONFRONTO, que é
 * decidido por várias ETAPAS (sub-jogos): dupla masculina, dupla feminina, dupla
 * mista e/ou simples. O criador do torneio define livremente quantas e quais
 * etapas compõem um confronto e se todas são disputadas ("todas") ou se vale o
 * "melhor de X" (primeira equipe a vencer X etapas).
 *
 * As FASES (pontos corridos, grupos, chaves, mata-mata…) reaproveitam o motor
 * existente — a única diferença é que o "participante" é uma equipe e cada
 * "jogo" da fase é um CONFRONTO de equipes.
 *
 * Este módulo é 100% puro (sem Firebase/React): valida configuração, elencos e
 * escalações, apura o resultado de um confronto e monta a classificação de
 * equipes com os critérios de desempate pedidos. Nada aqui escreve no banco.
 */

import {
  GENDER_CATEGORY, COMPETITION_GENDER, TARGET_SCORE, TOURNAMENT_STAGE_TYPE,
  PHASE_DIVISION_MODE,
  rotulos,
} from './constants.js';
import { t, tk } from '@/core/i18n';

/** Gênero da equipe (composição do elenco). Reaproveita os valores de categoria. */
export const TEAM_GENDER = Object.freeze({
  MALE: GENDER_CATEGORY.MALE, // 'male'
  FEMALE: GENDER_CATEGORY.FEMALE, // 'female'
  MIXED: GENDER_CATEGORY.MIXED, // 'mixed'
});

export const TEAM_GENDER_LABELS = rotulos({
  [TEAM_GENDER.MALE]: tk('Masculina'),
  [TEAM_GENDER.FEMALE]: tk('Feminina'),
  [TEAM_GENDER.MIXED]: tk('Mista'),
});

/** Tipo de cada ETAPA (sub-jogo) de um confronto de equipes. */
export const TEAM_ETAPA_TYPE = Object.freeze({
  MENS_DOUBLES: 'mens_doubles', // dupla masculina (2 homens por lado)
  WOMENS_DOUBLES: 'womens_doubles', // dupla feminina (2 mulheres por lado)
  MIXED_DOUBLES: 'mixed_doubles', // dupla mista (1 homem + 1 mulher por lado)
  SINGLES: 'singles', // simples (1 jogador por lado)
});

export const TEAM_ETAPA_TYPE_LABELS = rotulos({
  [TEAM_ETAPA_TYPE.MENS_DOUBLES]: tk('Dupla masculina'),
  [TEAM_ETAPA_TYPE.WOMENS_DOUBLES]: tk('Dupla feminina'),
  [TEAM_ETAPA_TYPE.MIXED_DOUBLES]: tk('Dupla mista'),
  [TEAM_ETAPA_TYPE.SINGLES]: tk('Simples'),
});

/** Como o confronto é decidido. */
export const TEAM_WIN_RULE = Object.freeze({
  ALL: 'all', // disputam-se TODAS as etapas; vence quem ganhar mais
  BEST_OF: 'best_of', // primeira equipe a vencer `win_target` etapas
});

export const TEAM_WIN_RULE_LABELS = rotulos({
  [TEAM_WIN_RULE.ALL]: tk('Disputar todas as etapas'),
  [TEAM_WIN_RULE.BEST_OF]: tk('Melhor de X (primeira a atingir o alvo)'),
});

/** Modo do SIMPLES dentro do confronto de equipes. */
export const TEAM_SINGLES_MODE = Object.freeze({
  SINGLE: 'single_player', // um único jogador de cada equipe disputa
  ROTATING: 'rotating_points', // todos jogam, trocando a cada X pontos
});

export const TEAM_SINGLES_MODE_LABELS = rotulos({
  [TEAM_SINGLES_MODE.SINGLE]: tk('Um jogador por equipe'),
  [TEAM_SINGLES_MODE.ROTATING]: tk('Todos jogam (rodízio por pontos)'),
});

/** Limites de segurança (evitam configurações abusivas). */
export const TEAM_LIMITS = Object.freeze({
  MIN_TEAM_SIZE: 2,
  MAX_TEAM_SIZE: 20,
  MIN_ETAPAS: 1,
  MAX_ETAPAS: 15,
  MIN_ROTATION_POINTS: 1,
  MAX_ROTATION_POINTS: 99,
});

/**
 * Quantos GAMES (sets) decidem UMA etapa. 1 = jogo único; 3/5 = melhor de.
 * Definido na criação da modalidade (padrão da modalidade) e, opcionalmente,
 * por etapa (ex.: as duplas em melhor de 3 e o simples em jogo único).
 */
export const TEAM_SETS_OPTIONS = Object.freeze([1, 3, 5]);

/** Pontuação alvo de cada game de uma etapa. */
export const TEAM_TARGET_SCORE_OPTIONS = Object.freeze([
  TARGET_SCORE.ELEVEN, TARGET_SCORE.FIFTEEN, TARGET_SCORE.TWENTY_ONE,
]);

export const TEAM_SETS_LABELS = rotulos({
  1: tk('Game único'),
  3: tk('Melhor de 3 games'),
  5: tk('Melhor de 5 games'),
});

/** Rótulo curto da regra de placar de uma etapa (ex.: "11 pts · melhor de 3"). */
export function formatEtapaScoringLabel(scoring) {
  const sets = Number(scoring?.sets_per_match) || 1;
  const target = Number(scoring?.target_score) || TARGET_SCORE.ELEVEN;
  return sets === 1 ? t('{target} pontos · game único', { target }) : t('{target} pontos · melhor de {sets}', { target, sets });
}

const ETAPA_TYPES = new Set(Object.values(TEAM_ETAPA_TYPE));

/** Nº de jogadores por lado numa etapa (2 para duplas, 1 para simples). */
export function etapaPlayersPerSide(type) {
  return type === TEAM_ETAPA_TYPE.SINGLES ? 1 : 2;
}

/**
 * Gêneros exigidos por lado numa etapa, quando aplicável. `null` = sem
 * restrição de gênero (simples é livre; mistas exigem 1 de cada).
 * @returns {{ male: number, female: number }|null}
 */
export function etapaGenderNeeds(type) {
  switch (type) {
    case TEAM_ETAPA_TYPE.MENS_DOUBLES:
      return { male: 2, female: 0 };
    case TEAM_ETAPA_TYPE.WOMENS_DOUBLES:
      return { male: 0, female: 2 };
    case TEAM_ETAPA_TYPE.MIXED_DOUBLES:
      return { male: 1, female: 1 };
    case TEAM_ETAPA_TYPE.SINGLES:
    default:
      return null;
  }
}

function trimmed(v) {
  return String(v ?? '').trim();
}

function clampInt(value, min, max, fallback) {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/**
 * Normaliza e valida a configuração de uma modalidade de equipes.
 *
 * @param {object} input
 * @param {number} input.team_size          atletas por equipe (elenco)
 * @param {string} input.gender             'male' | 'female' | 'mixed'
 * @param {Array}  input.etapas             etapas do confronto (ordem importa)
 * @param {string} input.win_rule           'all' | 'best_of'
 * @param {number} [input.win_target]       para best_of: etapas para vencer
 * @param {string} [input.singles_mode]     'single_player' | 'rotating_points'
 * @param {number} [input.singles_rotation_points] para rotating: troca a cada X
 * @returns {{ valid: boolean, errors: Record<string,string>, value: object }}
 */
export function normalizeTeamConfig(input = {}) {
  const errors = {};

  const gender = Object.values(TEAM_GENDER).includes(input.gender)
    ? input.gender
    : TEAM_GENDER.MIXED;

  const teamSize = clampInt(input.team_size, TEAM_LIMITS.MIN_TEAM_SIZE, TEAM_LIMITS.MAX_TEAM_SIZE, 4);

  // Mistas: metade masculina, metade feminina (mesmo nº de vagas).
  let maleSlots = 0;
  let femaleSlots = 0;
  if (gender === TEAM_GENDER.MALE) {
    maleSlots = teamSize;
  } else if (gender === TEAM_GENDER.FEMALE) {
    femaleSlots = teamSize;
  } else {
    if (teamSize % 2 !== 0) {
      errors.team_size = t('Equipes mistas precisam de um número par de atletas (metade masculina, metade feminina).');
    }
    maleSlots = Math.floor(teamSize / 2);
    femaleSlots = teamSize - maleSlots;
  }

  // Placar PADRÃO das etapas (cada etapa pode sobrescrever).
  const setsPerEtapa = TEAM_SETS_OPTIONS.includes(Number(input.sets_per_etapa))
    ? Number(input.sets_per_etapa)
    : 1;
  const targetScore = TEAM_TARGET_SCORE_OPTIONS.includes(Number(input.target_score))
    ? Number(input.target_score)
    : TARGET_SCORE.ELEVEN;

  // Etapas (sub-jogos do confronto).
  const rawEtapas = Array.isArray(input.etapas) ? input.etapas : [];
  const etapas = rawEtapas
    .slice(0, TEAM_LIMITS.MAX_ETAPAS)
    .map((e, i) => normalizeEtapaSpec(e, i))
    .filter(Boolean);

  if (etapas.length < TEAM_LIMITS.MIN_ETAPAS) {
    errors.etapas = t('Defina ao menos uma etapa (sub-jogo) para o confronto.');
  }

  // Coerência de gênero: uma equipe só masculina não pode ter etapa feminina/mista.
  const usesFemale = etapas.some((e) => e.type === TEAM_ETAPA_TYPE.WOMENS_DOUBLES || e.type === TEAM_ETAPA_TYPE.MIXED_DOUBLES);
  const usesMale = etapas.some((e) => e.type === TEAM_ETAPA_TYPE.MENS_DOUBLES || e.type === TEAM_ETAPA_TYPE.MIXED_DOUBLES);
  if (gender === TEAM_GENDER.MALE && usesFemale) {
    errors.etapas = t('Equipe masculina não pode ter etapa feminina ou mista.');
  }
  if (gender === TEAM_GENDER.FEMALE && usesMale) {
    errors.etapas = t('Equipe feminina não pode ter etapa masculina ou mista.');
  }

  const winRule = Object.values(TEAM_WIN_RULE).includes(input.win_rule)
    ? input.win_rule
    : TEAM_WIN_RULE.ALL;

  // Alvo do "melhor de X": por padrão a maioria simples das etapas.
  const majority = Math.floor(etapas.length / 2) + 1;
  let winTarget = winRule === TEAM_WIN_RULE.BEST_OF
    ? clampInt(input.win_target, 1, Math.max(1, etapas.length), majority)
    : etapas.length;
  if (winRule === TEAM_WIN_RULE.BEST_OF && etapas.length > 0 && winTarget > etapas.length) {
    winTarget = etapas.length;
  }

  const singlesMode = Object.values(TEAM_SINGLES_MODE).includes(input.singles_mode)
    ? input.singles_mode
    : TEAM_SINGLES_MODE.SINGLE;
  const singlesRotationPoints = clampInt(
    input.singles_rotation_points,
    TEAM_LIMITS.MIN_ROTATION_POINTS,
    TEAM_LIMITS.MAX_ROTATION_POINTS,
    5,
  );

  const value = {
    team_size: teamSize,
    gender,
    male_slots: maleSlots,
    female_slots: femaleSlots,
    etapas,
    win_rule: winRule,
    win_target: winTarget,
    singles_mode: singlesMode,
    singles_rotation_points: singlesRotationPoints,
    // Placar padrão de cada etapa (games e pontos por game).
    sets_per_etapa: setsPerEtapa,
    target_score: targetScore,
  };

  return { valid: Object.keys(errors).length === 0, errors, value };
}

/**
 * Normaliza a especificação de UMA etapa (na configuração da modalidade).
 * `sets_per_match` e `target_score` são OPCIONAIS: `null` significa "usa o
 * padrão da modalidade" — assim o admin define uma vez e só sobrescreve onde
 * quiser (ex.: simples em game único, duplas em melhor de 3).
 */
function normalizeEtapaSpec(e, index) {
  const type = ETAPA_TYPES.has(e?.type) ? e.type : null;
  if (!type) return null;
  const sets = TEAM_SETS_OPTIONS.includes(Number(e?.sets_per_match)) ? Number(e.sets_per_match) : null;
  const target = TEAM_TARGET_SCORE_OPTIONS.includes(Number(e?.target_score)) ? Number(e.target_score) : null;
  return {
    id: trimmed(e?.id) || `etapa_${index + 1}`,
    type,
    label: trimmed(e?.label).slice(0, 60) || TEAM_ETAPA_TYPE_LABELS[type],
    sets_per_match: sets,
    target_score: target,
  };
}

/**
 * Regra de placar EFETIVA de uma etapa: o override da etapa quando houver,
 * senão o padrão da modalidade, senão o padrão da plataforma (11 pts, game
 * único). Aceita a etapa pela spec (config) ou pelo id/índice.
 *
 * @param {object} config  team_config normalizada
 * @param {object|string|number} etapaOrId  spec da etapa, id, ou índice
 * @returns {{ sets_per_match: number, target_score: number, win_by_two: boolean, max_score_cap: null }}
 */
export function resolveEtapaScoring(config = {}, etapaOrId = null) {
  const specs = Array.isArray(config.etapas) ? config.etapas : [];
  let spec = null;
  if (etapaOrId && typeof etapaOrId === 'object') {
    spec = specs.find((s) => s.id === etapaOrId.id) || etapaOrId;
  } else if (typeof etapaOrId === 'number') {
    spec = specs[etapaOrId] || null;
  } else if (typeof etapaOrId === 'string') {
    spec = specs.find((s) => s.id === etapaOrId) || null;
  }
  const fallbackSets = TEAM_SETS_OPTIONS.includes(Number(config.sets_per_etapa))
    ? Number(config.sets_per_etapa) : 1;
  const fallbackTarget = TEAM_TARGET_SCORE_OPTIONS.includes(Number(config.target_score))
    ? Number(config.target_score) : TARGET_SCORE.ELEVEN;
  const sets = TEAM_SETS_OPTIONS.includes(Number(spec?.sets_per_match))
    ? Number(spec.sets_per_match) : fallbackSets;
  const target = TEAM_TARGET_SCORE_OPTIONS.includes(Number(spec?.target_score))
    ? Number(spec.target_score) : fallbackTarget;
  return { sets_per_match: sets, target_score: target, win_by_two: true, max_score_cap: null };
}

/**
 * Valida o ELENCO (roster) de uma equipe contra a configuração da modalidade.
 * @param {Array<{user_id?:string,name?:string,gender?:string}>} members
 * @param {object} config  saída de normalizeTeamConfig().value
 * @returns {{ valid: boolean, errors: string[], males: number, females: number }}
 */
export function validateTeamRoster(members = [], config = {}) {
  const errors = [];
  const list = Array.isArray(members) ? members.filter(Boolean) : [];
  const males = list.filter((m) => m.gender === COMPETITION_GENDER.MALE).length;
  const females = list.filter((m) => m.gender === COMPETITION_GENDER.FEMALE).length;

  if (list.length !== config.team_size) {
    errors.push(t('A equipe precisa de exatamente {team_size} atleta(s).', { team_size: config.team_size }));
  }
  if (config.gender === TEAM_GENDER.MIXED) {
    if (males !== config.male_slots || females !== config.female_slots) {
      errors.push(t('Equipe mista: {male_slots} masculino(s) e {female_slots} feminino(s).', { male_slots: config.male_slots, female_slots: config.female_slots }));
    }
  } else if (config.gender === TEAM_GENDER.MALE && females > 0) {
    errors.push(t('Equipe masculina só aceita atletas masculinos.'));
  } else if (config.gender === TEAM_GENDER.FEMALE && males > 0) {
    errors.push(t('Equipe feminina só aceita atletas femininas.'));
  }
  // Sem repetição de atleta no mesmo elenco.
  const ids = list.map((m) => m.user_id).filter(Boolean);
  if (new Set(ids).size !== ids.length) {
    errors.push(t('Há atleta repetido no elenco.'));
  }

  return { valid: errors.length === 0, errors, males, females };
}

/**
 * Valida a ESCALAÇÃO de um confronto (quem joga cada etapa, por lado),
 * informada pelo admin no momento do jogo.
 *
 * Regras:
 *  - cada etapa precisa do nº certo de jogadores por lado e do gênero correto;
 *  - todos os jogadores escalados precisam pertencer ao elenco daquela equipe;
 *  - AS DUPLAS MISTAS NÃO REPETEM JOGADORES entre si (dentro do mesmo lado);
 *  - no simples "um jogador", um por lado; no rodízio, uma ORDEM de jogadores.
 *
 * @param {Array<{type:string, side_a:string[], side_b:string[]}>} lineup
 * @param {object} config       saída de normalizeTeamConfig().value
 * @param {string[]} rosterAIds ids do elenco da equipe A
 * @param {string[]} rosterBIds ids do elenco da equipe B
 * @param {Map<string,string>} [genderById] id -> 'male'|'female' (p/ checar gênero)
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateConfrontationLineup(lineup = [], config = {}, rosterAIds = [], rosterBIds = [], genderById = new Map()) {
  const errors = [];
  const rosterA = new Set(rosterAIds.filter(Boolean));
  const rosterB = new Set(rosterBIds.filter(Boolean));
  const mixedA = []; // jogadores usados em mistas (lado A) — não podem repetir
  const mixedB = [];

  (Array.isArray(lineup) ? lineup : []).forEach((etapa, i) => {
    const type = etapa?.type;
    const label = TEAM_ETAPA_TYPE_LABELS[type] || t('Etapa {v1}', { v1: i + 1 });
    const a = (etapa?.side_a || []).filter(Boolean);
    const b = (etapa?.side_b || []).filter(Boolean);

    // Etapa ainda intocada (sem escalação e sem placar) não é erro: o confronto
    // pode ser lançado aos poucos, etapa a etapa.
    if (a.length === 0 && b.length === 0 && etapaGames(etapa).length === 0) return;

    // Pertencimento ao elenco.
    if (a.some((id) => !rosterA.has(id))) errors.push(t('{label}: jogador do lado A fora do elenco.', { label }));
    if (b.some((id) => !rosterB.has(id))) errors.push(t('{label}: jogador do lado B fora do elenco.', { label }));

    // Sem repetir o mesmo jogador dentro do mesmo lado da etapa.
    if (new Set(a).size !== a.length || new Set(b).size !== b.length) {
      errors.push(t('{label}: jogador repetido na mesma dupla.', { label }));
    }

    if (type === TEAM_ETAPA_TYPE.SINGLES) {
      // Um jogador (modo single) ou uma ORDEM de rodízio (todos jogam,
      // trocando a cada X pontos) — nesta a ordem precisa de ao menos 2.
      if (config.singles_mode === TEAM_SINGLES_MODE.SINGLE) {
        if (a.length !== 1) errors.push(t('{label}: escale 1 jogador no lado A.', { label }));
        if (b.length !== 1) errors.push(t('{label}: escale 1 jogador no lado B.', { label }));
      } else {
        if (a.length < 2) errors.push(t('{label}: defina a ordem do rodízio do lado A (ao menos 2 atletas).', { label }));
        if (b.length < 2) errors.push(t('{label}: defina a ordem do rodízio do lado B (ao menos 2 atletas).', { label }));
      }
      return;
    }

    const perSide = etapaPlayersPerSide(type);
    if (a.length !== perSide) errors.push(t('{label}: o lado A precisa de {perSide} jogador(es).', { label, perSide }));
    if (b.length !== perSide) errors.push(t('{label}: o lado B precisa de {perSide} jogador(es).', { label, perSide }));

    // Checagem de gênero por etapa (quando o mapa de gênero é fornecido).
    const needs = etapaGenderNeeds(type);
    if (needs && genderById && genderById.size > 0) {
      const countGender = (ids, g) => ids.filter((id) => genderById.get(id) === g).length;
      [['A', a], ['B', b]].forEach(([sideLabel, ids]) => {
        if (countGender(ids, COMPETITION_GENDER.MALE) !== needs.male
          || countGender(ids, COMPETITION_GENDER.FEMALE) !== needs.female) {
          errors.push(t('{label}: composição de gênero inválida no lado {sideLabel}.', { label, sideLabel }));
        }
      });
    }

    if (type === TEAM_ETAPA_TYPE.MIXED_DOUBLES) {
      mixedA.push(...a);
      mixedB.push(...b);
    }
  });

  // Duplas mistas não repetem jogadores (entre as mistas do mesmo lado).
  if (new Set(mixedA).size !== mixedA.length) errors.push(t('As duplas mistas do lado A repetem jogador(es).'));
  if (new Set(mixedB).size !== mixedB.length) errors.push(t('As duplas mistas do lado B repetem jogador(es).'));

  return { valid: errors.length === 0, errors };
}

/* -------------------------------------------------------------------------
 * RESULTADO DE UMA ETAPA — games (sets) ou game único
 *
 * Uma etapa é um jogo de verdade: pode ser decidida num único game ou em
 * "melhor de 3/5", conforme a modalidade define (padrão + override por etapa).
 * O lançamento guarda `games: [{ a, b }, …]`. O formato antigo (um único par
 * `score_a`/`score_b`) continua sendo lido como um game só — nada quebra.
 * ------------------------------------------------------------------------- */

/**
 * Placar de um lado: `null`, `undefined` e `''` significam "não lançado"
 * (nunca zero — senão um game em branco viria como 0×0 e contaria).
 */
function scoreNum(value) {
  if (value === null || value === undefined || value === '') return NaN;
  const n = Number(value);
  return Number.isFinite(n) ? n : NaN;
}

/** Um game é válido para contagem? (dois placares lançados e sem empate) */
function gameCounts(game) {
  return Number.isFinite(game?.a) && Number.isFinite(game?.b) && game.a !== game.b;
}

/**
 * Games de uma etapa, normalizados. Lê `games[]` e, na sua ausência, o par
 * legado `score_a`/`score_b`. Games em branco (sem os dois placares) são
 * descartados — só entram na conta os efetivamente disputados.
 *
 * @param {object} etapa
 * @returns {Array<{ a: number, b: number }>}
 */
export function etapaGames(etapa) {
  const raw = Array.isArray(etapa?.games) ? etapa.games : null;
  const list = raw && raw.length
    ? raw
    : (etapa?.score_a != null || etapa?.score_b != null
      ? [{ a: etapa.score_a, b: etapa.score_b }]
      : []);
  return list
    .map((g) => ({ a: scoreNum(g?.a), b: scoreNum(g?.b) }))
    .filter((g) => Number.isFinite(g.a) && Number.isFinite(g.b));
}

/**
 * Apura UMA etapa conforme a regra de placar dela.
 *
 * - game único: vence quem fizer mais pontos no game;
 * - melhor de N: vence quem primeiro ganhar ceil(N/2) games.
 *
 * `points_a`/`points_b` somam os pontos de TODOS os games (base do saldo de
 * pontos na classificação de equipes).
 *
 * @param {object} etapa   { games?, score_a?, score_b? }
 * @param {object} [config] team_config (para resolver a regra da etapa)
 * @returns {{
 *   games: Array<{a:number,b:number}>, sets_a: number, sets_b: number,
 *   points_a: number, points_b: number, winner: ('a'|'b'|null), decided: boolean,
 *   sets_needed: number, scoring: object,
 * }}
 */
export function computeEtapaResult(etapa, config = {}) {
  const scoring = resolveEtapaScoring(config, etapa?.id != null ? etapa : null);
  const games = etapaGames(etapa);
  const setsNeeded = Math.ceil(scoring.sets_per_match / 2);

  let setsA = 0;
  let setsB = 0;
  let pointsA = 0;
  let pointsB = 0;
  games.forEach((g) => {
    pointsA += g.a;
    pointsB += g.b;
    if (!gameCounts(g)) return;
    if (g.a > g.b) setsA += 1;
    else setsB += 1;
  });

  const decided = setsA >= setsNeeded || setsB >= setsNeeded;
  const winner = decided ? (setsA > setsB ? 'a' : 'b') : null;

  return {
    games,
    sets_a: setsA,
    sets_b: setsB,
    points_a: pointsA,
    points_b: pointsB,
    winner,
    decided,
    sets_needed: setsNeeded,
    scoring,
  };
}

/** Uma etapa está decidida? (games suficientes vencidos pela regra da etapa) */
export function etapaDecided(etapa, config = {}) {
  return computeEtapaResult(etapa, config).decided;
}

/** Vencedor de uma etapa: 'a' | 'b' | null. */
export function etapaWinner(etapa, config = {}) {
  return computeEtapaResult(etapa, config).winner;
}

/**
 * Problemas de placar de UMA etapa, para avisar o admin sem travar o
 * lançamento (placar de "quem chegou primeiro" às vezes foge da regra).
 * @returns {string[]}
 */
export function etapaScoreIssues(etapa, config = {}) {
  const res = computeEtapaResult(etapa, config);
  const { target_score: target } = res.scoring;
  const issues = [];
  res.games.forEach((g, i) => {
    const rotulo = res.games.length > 1 ? t('Game {v1}: ', { v1: i + 1 }) : '';
    if (g.a === g.b) {
      issues.push(t('{rotulo}empate não decide um game.', { rotulo }));
      return;
    }
    const hi = Math.max(g.a, g.b);
    const lo = Math.min(g.a, g.b);
    if (hi < target) issues.push(t('{rotulo}nenhum lado chegou a {target} pontos.', { rotulo, target }));
    else if (hi - lo < 2) issues.push(t('{rotulo}é preciso vencer por 2 pontos de vantagem.', { rotulo }));
  });
  return issues;
}

/**
 * Apura o resultado de UM confronto de equipes a partir dos resultados das
 * etapas e da configuração da modalidade.
 *
 * @param {{ etapas?: Array }} confrontation  etapas com score_a/score_b
 * @param {object} config                     saída de normalizeTeamConfig().value
 * @returns {{
 *   decided: boolean, winner: ('a'|'b'|null),
 *   etapaWins: { a: number, b: number },
 *   points: { a: number, b: number },
 *   etapasDecided: number, etapasTotal: number, target: number,
 * }}
 */
export function computeConfrontationResult(confrontation = {}, config = {}) {
  const etapas = Array.isArray(confrontation.etapas) ? confrontation.etapas : [];
  const etapaWins = { a: 0, b: 0 };
  const points = { a: 0, b: 0 };
  const sets = { a: 0, b: 0 };
  let decidedCount = 0;
  const etapaResults = [];

  etapas.forEach((e) => {
    const res = computeEtapaResult(e, config);
    etapaResults.push(res);
    // Pontos somam todos os games da etapa (base do saldo de pontos).
    points.a += res.points_a;
    points.b += res.points_b;
    sets.a += res.sets_a;
    sets.b += res.sets_b;
    if (res.winner) {
      decidedCount += 1;
      etapaWins[res.winner] += 1;
    }
  });

  const total = etapas.length;
  const winRule = config.win_rule || TEAM_WIN_RULE.ALL;
  const target = winRule === TEAM_WIN_RULE.BEST_OF
    ? (Number(config.win_target) || (Math.floor(total / 2) + 1))
    : total;

  let decided = false;
  let winner = null;

  if (winRule === TEAM_WIN_RULE.BEST_OF) {
    // Primeira equipe a atingir o alvo vence — não precisa jogar as demais.
    if (etapaWins.a >= target) { decided = true; winner = 'a'; }
    else if (etapaWins.b >= target) { decided = true; winner = 'b'; }
  } else {
    // Todas as etapas: decidido quando todas têm vencedor.
    if (total > 0 && decidedCount === total) {
      decided = true;
      if (etapaWins.a > etapaWins.b) winner = 'a';
      else if (etapaWins.b > etapaWins.a) winner = 'b';
      else winner = null; // empate em nº de etapas (raro em nº ímpar)
    }
  }

  return {
    decided,
    winner,
    etapaWins,
    points,
    sets,
    etapaResults,
    etapasDecided: decidedCount,
    etapasTotal: total,
    target,
  };
}

function emptyTeamStat(id) {
  return {
    team_id: id,
    confrontations_played: 0,
    confrontation_wins: 0,
    confrontation_losses: 0,
    confrontation_draws: 0,
    etapa_wins: 0,
    etapa_losses: 0,
    points_for: 0,
    points_against: 0,
  };
}

/**
 * Monta as estatísticas brutas por equipe a partir de uma lista de confrontos.
 * Cada confronto: { team_a_id, team_b_id, etapas:[...] } (resultados). Só os
 * confrontos DECIDIDOS contam vitória/derrota; etapas e pontos somam sempre.
 *
 * @param {Array} confrontations
 * @param {string[]} teamIds
 * @param {object} config
 * @returns {Array} stats por equipe
 */
export function buildTeamStandings(confrontations = [], teamIds = [], config = {}) {
  const stats = new Map();
  teamIds.forEach((id) => stats.set(String(id), emptyTeamStat(String(id))));
  const ensure = (id) => {
    const key = String(id);
    if (!stats.has(key)) stats.set(key, emptyTeamStat(key));
    return stats.get(key);
  };

  (confrontations || []).forEach((c) => {
    const aId = c?.team_a_id;
    const bId = c?.team_b_id;
    if (!aId || !bId) return;
    const res = computeConfrontationResult(c, config);
    const sa = ensure(aId);
    const sb = ensure(bId);

    // Etapas e pontos somam mesmo com o confronto em andamento.
    sa.etapa_wins += res.etapaWins.a;
    sa.etapa_losses += res.etapaWins.b;
    sb.etapa_wins += res.etapaWins.b;
    sb.etapa_losses += res.etapaWins.a;
    sa.points_for += res.points.a;
    sa.points_against += res.points.b;
    sb.points_for += res.points.b;
    sb.points_against += res.points.a;

    if (!res.decided) return;
    sa.confrontations_played += 1;
    sb.confrontations_played += 1;
    if (res.winner === 'a') {
      sa.confrontation_wins += 1;
      sb.confrontation_losses += 1;
    } else if (res.winner === 'b') {
      sb.confrontation_wins += 1;
      sa.confrontation_losses += 1;
    } else {
      sa.confrontation_draws += 1;
      sb.confrontation_draws += 1;
    }
  });

  return Array.from(stats.values());
}

/**
 * Vencedor do confronto direto entre DUAS equipes (para desempate). Retorna o
 * team_id vencedor, ou null se não há confronto decidido entre elas.
 */
export function headToHeadWinner(confrontations, xId, yId, config) {
  for (const c of confrontations || []) {
    const pair = [c?.team_a_id, c?.team_b_id];
    if (!pair.includes(xId) || !pair.includes(yId)) continue;
    const res = computeConfrontationResult(c, config);
    if (!res.decided || !res.winner) continue;
    const winnerId = res.winner === 'a' ? c.team_a_id : c.team_b_id;
    return winnerId;
  }
  return null;
}

/**
 * Ordena a classificação de equipes com os critérios pedidos, nesta ordem:
 *   1. mais VITÓRIAS DE CONFRONTO (equipe × equipe);
 *   2. melhor SALDO DE ETAPAS (vitórias − derrotas de etapas de confronto);
 *   3. melhor SALDO DE PONTOS (pontos a favor − contra);
 *   4. CONFRONTO DIRETO entre as empatadas.
 *
 * @param {Array} standings   saída de buildTeamStandings
 * @param {Array} confrontations  para o confronto direto
 * @param {object} config
 * @returns {Array} standings ordenados com `position`
 */
export function rankTeamStandings(standings = [], confrontations = [], config = {}) {
  const etapaBalance = (s) => (s.etapa_wins || 0) - (s.etapa_losses || 0);
  const pointBalance = (s) => (s.points_for || 0) - (s.points_against || 0);
  const base = (standings || []).slice().sort((x, y) => {
    // 1) vitórias de confronto
    if (y.confrontation_wins !== x.confrontation_wins) return y.confrontation_wins - x.confrontation_wins;
    // 2) saldo de etapas (vitórias − derrotas)
    if (etapaBalance(y) !== etapaBalance(x)) return etapaBalance(y) - etapaBalance(x);
    // 3) saldo de pontos
    if (pointBalance(y) !== pointBalance(x)) return pointBalance(y) - pointBalance(x);
    return 0;
  });

  // 4) confronto direto: só reordena PARES ainda empatados nos critérios acima.
  const tiedEqual = (a, b) => a.confrontation_wins === b.confrontation_wins
    && etapaBalance(a) === etapaBalance(b)
    && pointBalance(a) === pointBalance(b);

  for (let i = 0; i < base.length - 1; i += 1) {
    const cur = base[i];
    const nxt = base[i + 1];
    if (tiedEqual(cur, nxt)) {
      const h2h = headToHeadWinner(confrontations, cur.team_id, nxt.team_id, config);
      if (h2h === nxt.team_id) {
        base[i] = nxt;
        base[i + 1] = cur;
      }
    }
  }

  return base.map((s, i) => ({ ...s, position: i + 1 }));
}

/** Classificação de equipes pronta (stats + ordenação). */
export function buildTeamRanking(confrontations, teamIds, config) {
  const standings = buildTeamStandings(confrontations, teamIds, config);
  return rankTeamStandings(standings, confrontations, config);
}

/** Id determinístico do espelho de UMA etapa de confronto no ranking individual. */
export function etapaMirrorId(matchId, etapaKey) {
  return `team_${matchId}_${etapaKey}`;
}

/**
 * Converte as ETAPAS decididas de um confronto nos documentos espelhados que
 * alimentam o RANKING INDIVIDUAL de cada atleta (mesma base `club_event_games`
 * usada pelos dias de jogo). Cada etapa vira um "jogo" com os uids reais dos
 * jogadores, `kind` 'singles' (1×1) ou 'doubles' (2×2). É idempotente: devolve
 * o que gravar e o que remover (etapas que deixaram de ser válidas/decididas).
 *
 * Só espelha etapas em que TODOS os jogadores dos dois lados têm conta
 * (uid ∈ `validUids`) e os lados têm o mesmo tamanho (1 ou 2). As DUPLAS
 * (2×2) sempre entram, valendo como duplas autônomas para cada jogador.
 * O SIMPLES só entra quando há um único responsável por equipe
 * (`config.singles_mode === 'single_player'`): no RODÍZIO por pontos
 * (`rotating_points`) o simples é dividido entre todos os atletas e NÃO
 * é espelhado — segue contando apenas para a equipe. A exclusão do rodízio
 * usa o modo configurado (não apenas o tamanho do lado), cobrindo elencos
 * pequenos onde o rodízio poderia ter 1–2 jogadores.
 *
 * @param {object} args
 * @param {string} args.matchId
 * @param {string} args.tournamentId
 * @param {string} args.modalityId
 * @param {string} [args.eventTitle]
 * @param {Array} args.etapas       [{ id, type, side_a:[uid], side_b:[uid], score_a, score_b }]
 * @param {Set<string>|string[]} args.validUids  uids com conta (elenco das duas equipes)
 * @param {object} [args.config]    team_config (resolve regra da etapa e modo do simples)
 * @returns {{ toWrite: Array<{id:string, payload:object}>, toRemove: string[] }}
 */
export function buildConfrontationRankingMirror({
  matchId, tournamentId, modalityId, eventTitle = '', etapas = [], validUids = [], config = {},
} = {}) {
  const valid = validUids instanceof Set ? validUids : new Set(validUids || []);
  const toWrite = [];
  const toRemove = [];
  // Simples em rodízio: o ponto é dividido entre todo o elenco, então nenhuma
  // etapa de simples desse confronto conta para o ranking individual.
  const rotatingSingles = config?.singles_mode === TEAM_SINGLES_MODE.ROTATING;

  (etapas || []).forEach((etapa, i) => {
    const key = etapa?.id || `etapa_${i + 1}`;
    const id = etapaMirrorId(matchId, key);
    const rawA = (etapa?.side_a || []).filter(Boolean);
    const rawB = (etapa?.side_b || []).filter(Boolean);
    const a = rawA.filter((u) => valid.has(u));
    const b = rawB.filter((u) => valid.has(u));

    const res = computeEtapaResult(etapa, config);
    const decided = res.decided;
    const sizeOk = a.length === b.length && (a.length === 1 || a.length === 2);
    const allReal = a.length === rawA.length && b.length === rawB.length;
    const noOverlap = !a.some((u) => b.includes(u));
    // Simples com responsável único conta; simples em rodízio, não.
    const isRotatingSinglesEtapa = etapa?.type === TEAM_ETAPA_TYPE.SINGLES && rotatingSingles;

    if (!decided || !sizeOk || !allReal || !noOverlap || isRotatingSinglesEtapa) {
      toRemove.push(id);
      return;
    }
    const winner = res.winner;
    const scoreA = res.points_a;
    const scoreB = res.points_b;
    toWrite.push({
      id,
      payload: {
        id,
        source: 'team_confrontation',
        event_id: modalityId,
        event_title: eventTitle || '',
        tournament_id: tournamentId || null,
        modality_id: modalityId || null,
        match_id: matchId,
        date_id: 'team',
        club_id: null,
        game_id: id,
        kind: a.length === 1 ? 'singles' : 'doubles',
        side_a: a.join('+'),
        side_b: b.join('+'),
        side_a_ids: a,
        side_b_ids: b,
        score_a: scoreA,
        score_b: scoreB,
        sets_a: res.sets_a,
        sets_b: res.sets_b,
        games: res.games.map((g) => ({ a: g.a, b: g.b })),
        winner_side: winner,
        status: 'finished',
      },
    });
  });

  return { toWrite, toRemove };
}

/* -------------------------------------------------------------------------
 * INSCRIÇÃO DE EQUIPE — vagas (slots) do elenco
 *
 * O formulário de inscrição não pede "uma lista livre de atletas": ele mostra
 * exatamente as VAGAS que a modalidade define (quantidade e composição de
 * gênero). Estas funções derivam essas vagas da `team_config` e fazem a ponte
 * entre "vagas preenchidas" (UI) e "members[]" (banco).
 * ------------------------------------------------------------------------- */

/**
 * Vagas do elenco, na ordem em que o formulário as apresenta.
 *
 * - Equipe masculina/feminina: `team_size` vagas do gênero da equipe.
 * - Equipe mista: `male_slots` vagas masculinas seguidas de `female_slots`
 *   femininas (a composição definida na modalidade).
 *
 * @param {object} config  saída de normalizeTeamConfig().value
 * @returns {Array<{ key: string, index: number, gender: 'male'|'female', label: string, short: string }>}
 */
export function buildRosterSlots(config = {}) {
  const size = clampInt(config.team_size, TEAM_LIMITS.MIN_TEAM_SIZE, TEAM_LIMITS.MAX_TEAM_SIZE, 0);
  if (!size) return [];

  const gender = config.gender;
  let genders;
  if (gender === TEAM_GENDER.MIXED) {
    const males = Number(config.male_slots) || 0;
    const females = Number(config.female_slots) || Math.max(0, size - males);
    genders = [
      ...Array.from({ length: males }, () => COMPETITION_GENDER.MALE),
      ...Array.from({ length: females }, () => COMPETITION_GENDER.FEMALE),
    ].slice(0, size);
  } else {
    const g = gender === TEAM_GENDER.FEMALE ? COMPETITION_GENDER.FEMALE : COMPETITION_GENDER.MALE;
    genders = Array.from({ length: size }, () => g);
  }

  let male = 0;
  let female = 0;
  return genders.map((g, index) => {
    const isMale = g === COMPETITION_GENDER.MALE;
    const n = isMale ? (male += 1) : (female += 1);
    const noun = isMale ? t('Atleta masculino') : t('Atleta feminina');
    return {
      key: `slot_${index + 1}`,
      index,
      gender: g,
      // Em equipes de um só gênero não faz sentido repetir o gênero em cada vaga.
      label: gender === TEAM_GENDER.MIXED ? `${noun} ${n}` : t('Atleta {v1}', { v1: index + 1 }),
      short: gender === TEAM_GENDER.MIXED ? `${isMale ? 'M' : 'F'}${n}` : `${index + 1}`,
    };
  });
}

/**
 * Distribui um elenco já gravado (`members[]`) nas vagas da modalidade, para
 * o formulário de EDIÇÃO. Cada vaga recebe o primeiro atleta compatível com o
 * seu gênero; atletas sem gênero declarado preenchem vagas que sobraram.
 * O que não couber volta em `extras` (acontece quando a modalidade muda de
 * composição depois da inscrição) — nunca some silenciosamente.
 *
 * @param {Array} members
 * @param {object} config
 * @returns {{ filled: Array<object|null>, extras: Array<object> }}
 */
export function assignMembersToSlots(members = [], config = {}) {
  const slots = buildRosterSlots(config);
  const pool = (Array.isArray(members) ? members : []).filter(Boolean);
  const used = new Set();
  const filled = slots.map((slot) => {
    const exact = pool.findIndex((m, i) => !used.has(i) && m.gender === slot.gender);
    const idx = exact >= 0 ? exact : pool.findIndex((m, i) => !used.has(i) && !m.gender);
    if (idx < 0) return null;
    used.add(idx);
    return { ...pool[idx], gender: slot.gender };
  });
  const extras = pool.filter((_, i) => !used.has(i));
  return { filled, extras };
}

/**
 * Converte as vagas preenchidas no formulário em `members[]` para gravação.
 * O gênero vem SEMPRE da vaga (a composição é a definida na modalidade) e
 * vagas vazias/sem nome são descartadas.
 *
 * @param {Array<object|null>} slotValues  alinhado a buildRosterSlots(config)
 * @param {object} config
 * @returns {Array<{user_id: string|null, name: string, gender: string, photo_url: string|null, level: string|null}>}
 */
export function membersFromSlots(slotValues = [], config = {}) {
  const slots = buildRosterSlots(config);
  return slots
    .map((slot, i) => {
      const value = slotValues[i];
      const name = trimmed(value?.name);
      if (!value || !name) return null;
      return {
        user_id: value.user_id || null,
        name,
        gender: slot.gender,
        photo_url: value.photo_url || null,
        level: value.level || null,
      };
    })
    .filter(Boolean);
}

/**
 * Resumo do preenchimento do elenco, para o rótulo de progresso do formulário.
 * @returns {{ required: number, filled: number, missing: number, missingMale: number, missingFemale: number, complete: boolean }}
 */
export function rosterProgress(slotValues = [], config = {}) {
  const slots = buildRosterSlots(config);
  let filled = 0;
  let missingMale = 0;
  let missingFemale = 0;
  slots.forEach((slot, i) => {
    if (trimmed(slotValues[i]?.name)) {
      filled += 1;
    } else if (slot.gender === COMPETITION_GENDER.FEMALE) {
      missingFemale += 1;
    } else {
      missingMale += 1;
    }
  });
  return {
    required: slots.length,
    filled,
    missing: slots.length - filled,
    missingMale,
    missingFemale,
    complete: slots.length > 0 && filled === slots.length,
  };
}

/** Normaliza um nome de equipe para comparação (sem acento, caixa baixa). */
function normalizeTeamName(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Valida a inscrição de uma equipe CONTRA as equipes já inscritas na mesma
 * modalidade: nome não pode repetir e nenhum atleta com conta pode estar em
 * duas equipes. `currentTeamId` isenta a própria equipe (edição).
 *
 * @param {object} args
 * @param {string} args.teamName
 * @param {Array} args.members
 * @param {Array} args.existingTeams   inscrições-equipe da modalidade
 * @param {string|null} [args.currentTeamId]
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateTeamAgainstExisting({
  teamName = '', members = [], existingTeams = [], currentTeamId = null,
} = {}) {
  const errors = [];
  const others = (Array.isArray(existingTeams) ? existingTeams : [])
    .filter((tt) => tt && tt.id !== currentTeamId);

  const name = normalizeTeamName(teamName);
  if (name && others.some((tt) => normalizeTeamName(tt.team_name || tt.label) === name)) {
    errors.push(t('Já existe uma equipe com esse nome nesta modalidade.'));
  }

  const takenBy = new Map();
  others.forEach((tt) => {
    (tt.member_uids || (tt.members || []).map((m) => m?.user_id) || []).filter(Boolean).forEach((uid) => {
      if (!takenBy.has(uid)) takenBy.set(uid, tt.team_name || tt.label || t('outra equipe'));
    });
  });
  (Array.isArray(members) ? members : []).forEach((m) => {
    if (m?.user_id && takenBy.has(m.user_id)) {
      errors.push(t('{nome} já está inscrito(a) na equipe "{equipe}".', { nome: m.name || t('Atleta'), equipe: takenBy.get(m.user_id) }));
    }
  });

  return { valid: errors.length === 0, errors };
}

/**
 * Atletas (uids) já comprometidos com outras equipes da modalidade — o
 * formulário os remove da busca para não oferecer quem não pode ser escolhido.
 *
 * @param {Array} existingTeams
 * @param {string|null} [currentTeamId]
 * @returns {string[]}
 */
export function uidsInOtherTeams(existingTeams = [], currentTeamId = null) {
  return (Array.isArray(existingTeams) ? existingTeams : [])
    .filter((tt) => tt && tt.id !== currentTeamId)
    .flatMap((tt) => (tt.member_uids && tt.member_uids.length
      ? tt.member_uids
      : (tt.members || []).map((m) => m?.user_id)))
    .filter(Boolean);
}

/**
 * O usuário participa desta inscrição? Cobre os três formatos existentes:
 * individual (`user_id`), dupla (`player_a/b_user_id`) e EQUIPE (`member_uids`
 * — todo o elenco, não só quem inscreveu).
 *
 * @param {object} registration
 * @param {string|null} uid
 * @returns {boolean}
 */
export function registrationIncludesUid(registration, uid) {
  if (!registration || !uid) return false;
  return registration.user_id === uid
    || registration.player_a_user_id === uid
    || registration.player_b_user_id === uid
    || (Array.isArray(registration.member_uids) && registration.member_uids.includes(uid))
    || (Array.isArray(registration.members) && registration.members.some((m) => m?.user_id === uid));
}

/* -------------------------------------------------------------------------
 * ESCALAÇÃO DO CONFRONTO — quem joga cada etapa
 *
 * A modalidade define QUAIS etapas existem e o que cada uma exige (2 homens,
 * 2 mulheres, 1+1, ou simples). Estas funções derivam as VAGAS de escalação de
 * cada etapa (por lado) e sugerem uma escalação válida a partir do elenco —
 * o admin ajusta o que quiser em cima disso.
 * ------------------------------------------------------------------------- */

/**
 * Vagas de escalação de UMA etapa, por lado (na ordem em que a UI as mostra).
 *
 * - dupla masculina: 2 vagas masculinas;
 * - dupla feminina: 2 vagas femininas;
 * - dupla mista: vaga 1 masculina, vaga 2 feminina;
 * - simples (1 jogador): 1 vaga livre;
 * - simples (rodízio): uma vaga por atleta do elenco, rotuladas pela ORDEM
 *   de entrada (1º, 2º, …) — é a ordem do rodízio por pontos.
 *
 * @param {object} spec        etapa da config ({ type })
 * @param {object} config      team_config normalizada
 * @param {number} [rosterSize] tamanho do elenco (para o rodízio)
 * @returns {Array<{ index: number, gender: ('male'|'female'|null), label: string }>}
 */
export function etapaLineupSlots(spec, config = {}, rosterSize = 0) {
  const type = spec?.type;
  if (type === TEAM_ETAPA_TYPE.SINGLES) {
    if (config.singles_mode === TEAM_SINGLES_MODE.ROTATING) {
      const n = Math.max(2, Number(rosterSize) || Number(config.team_size) || 2);
      return Array.from({ length: n }, (_, i) => ({
        index: i, gender: null, label: t('{v1}º a jogar', { v1: i + 1 }),
      }));
    }
    return [{ index: 0, gender: null, label: t('Atleta') }];
  }
  if (type === TEAM_ETAPA_TYPE.MIXED_DOUBLES) {
    return [
      { index: 0, gender: COMPETITION_GENDER.MALE, label: t('Masculino') },
      { index: 1, gender: COMPETITION_GENDER.FEMALE, label: t('Feminina') },
    ];
  }
  const needs = etapaGenderNeeds(type);
  const gender = needs && needs.female > 0 ? COMPETITION_GENDER.FEMALE : COMPETITION_GENDER.MALE;
  return [
    { index: 0, gender, label: t('Atleta 1') },
    { index: 1, gender, label: t('Atleta 2') },
  ];
}

/**
 * Sugere uma escalação válida para UM lado, etapa a etapa, a partir do elenco.
 *
 * Distribui o rodízio de forma justa: entre os atletas elegíveis para a vaga,
 * escolhe primeiro quem tem menos etapas escaladas até ali (e, no desempate, a
 * ordem do elenco). Nas duplas MISTAS, respeita a regra de não repetir o mesmo
 * atleta entre as mistas do mesmo lado.
 *
 * @param {object} config  team_config normalizada
 * @param {Array<{ id: string, gender?: string }>} roster elenco do lado
 * @returns {Array<string[]>} um array de ids por etapa (na ordem das etapas)
 */
export function suggestSideLineup(config = {}, roster = []) {
  const specs = Array.isArray(config.etapas) ? config.etapas : [];
  const players = (Array.isArray(roster) ? roster : []).filter((p) => p && p.id);
  const load = new Map(players.map((p) => [p.id, 0]));
  const mixedUsed = new Set();

  return specs.map((spec) => {
    const slots = etapaLineupSlots(spec, config, players.length);
    const chosen = [];
    // Rodízio do simples: a ordem é o próprio elenco (todos jogam).
    if (spec.type === TEAM_ETAPA_TYPE.SINGLES && config.singles_mode === TEAM_SINGLES_MODE.ROTATING) {
      return players.map((p) => p.id);
    }
    slots.forEach((slot) => {
      const candidates = players.filter((p) => {
        if (chosen.includes(p.id)) return false;
        if (slot.gender && p.gender && p.gender !== slot.gender) return false;
        if (slot.gender && !p.gender) return false;
        if (spec.type === TEAM_ETAPA_TYPE.MIXED_DOUBLES && mixedUsed.has(p.id)) return false;
        return true;
      });
      if (candidates.length === 0) return;
      candidates.sort((x, y) => (load.get(x.id) || 0) - (load.get(y.id) || 0));
      const pick = candidates[0];
      chosen.push(pick.id);
      load.set(pick.id, (load.get(pick.id) || 0) + 1);
      if (spec.type === TEAM_ETAPA_TYPE.MIXED_DOUBLES) mixedUsed.add(pick.id);
    });
    return chosen;
  });
}

/**
 * Etapas "em branco" de um confronto, prontas para o lançamento: uma por etapa
 * da modalidade, já com o número certo de games (1 para game único, N para
 * melhor de N) e a escalação que já estiver salva.
 *
 * @param {object} config  team_config normalizada
 * @param {object} [match] confronto salvo (para reaproveitar etapas gravadas)
 * @returns {Array<object>}
 */
export function buildEtapaDrafts(config = {}, match = null) {
  const saved = Array.isArray(match?.etapas) ? match.etapas : [];
  return (config.etapas || []).map((spec, i) => {
    const prev = saved.find((e) => e?.id === spec.id) || saved[i] || {};
    const scoring = resolveEtapaScoring(config, spec);
    const savedGames = etapaGames(prev);
    const games = Array.from({ length: scoring.sets_per_match }, (_, gi) => ({
      a: savedGames[gi] ? savedGames[gi].a : '',
      b: savedGames[gi] ? savedGames[gi].b : '',
    }));
    return {
      id: spec.id,
      type: spec.type,
      label: spec.label || TEAM_ETAPA_TYPE_LABELS[spec.type],
      scoring,
      side_a: Array.isArray(prev.side_a) ? prev.side_a.filter(Boolean) : [],
      side_b: Array.isArray(prev.side_b) ? prev.side_b.filter(Boolean) : [],
      games,
    };
  });
}

/**
 * Converte as etapas do formulário no payload de gravação: descarta games em
 * branco e mantém `score_a`/`score_b` agregados (compat com o que já existe e
 * com quem lê o confronto sem conhecer games).
 *
 * @param {Array<object>} drafts
 * @param {object} config
 * @returns {Array<object>}
 */
export function etapasToPayload(drafts = [], config = {}) {
  return (Array.isArray(drafts) ? drafts : []).map((e) => {
    const res = computeEtapaResult(e, config);
    return {
      id: e.id,
      type: e.type,
      side_a: (e.side_a || []).filter(Boolean),
      side_b: (e.side_b || []).filter(Boolean),
      games: res.games.map((g) => ({ a: g.a, b: g.b })),
      // Agregados (compat + leitura rápida): pontos somados dos games.
      score_a: res.games.length ? res.points_a : null,
      score_b: res.games.length ? res.points_b : null,
      sets_a: res.sets_a,
      sets_b: res.sets_b,
      winner_side: res.winner,
    };
  });
}

/* -------------------------------------------------------------------------
 * ESTRUTURA DA COMPETIÇÃO — confrontos, grupos e chaves
 * ------------------------------------------------------------------------- */

/** Um jogo persistido é um CONFRONTO de equipes com os dois lados definidos? */
export function isTeamConfrontation(match) {
  return Boolean(match)
    && Array.isArray(match.side_a_ids) && match.side_a_ids.length > 0
    && Array.isArray(match.side_b_ids) && match.side_b_ids.length > 0;
}

/** Converte um jogo persistido no confronto que o domínio entende. */
export function matchToConfrontation(match) {
  return {
    match_id: match?.id || null,
    team_a_id: match?.side_a_ids?.[0] || null,
    team_b_id: match?.side_b_ids?.[0] || null,
    etapas: Array.isArray(match?.etapas) ? match.etapas : [],
  };
}

/**
 * Organiza os confrontos de uma modalidade de equipes na ESTRUTURA da
 * competição: uma seção por fase e, dentro dela, por grupo (pontos corridos /
 * grupos) ou por rodada/chave (mata-mata, dupla eliminação, suíço).
 *
 * Puro: recebe os jogos já lidos e devolve a árvore para a UI.
 *
 * Quando a fase é definida como GRUPO ÚNICO (`division_mode: 'single'` na
 * modalidade), os confrontos aparecem numa só sequência por rodada — sem
 * dividir em Grupo A/B —, mesmo que um sorteio antigo tenha marcado `m.group`.
 * Segue o que a modalidade define, igual à classificação. Só colapsa com o modo
 * declarado explicitamente; uma fase de grupos legada sem o campo mantém os
 * grupos sorteados.
 *
 * @param {Array<object>} matches
 * @param {Array<object>} [stages] fases da modalidade (rótulos e modo de divisão)
 * @returns {Array<{
 *   stageIndex: number, stageType: string, isBracket: boolean,
 *   sections: Array<{ key: string, kind: 'group'|'round', name: string, matches: object[] }>,
 * }>}
 */
export function buildConfrontationStructure(matches = [], stages = []) {
  const byStage = new Map();
  (Array.isArray(matches) ? matches : []).forEach((m) => {
    const si = Number(m?.stage_index ?? 0);
    if (!byStage.has(si)) byStage.set(si, []);
    byStage.get(si).push(m);
  });

  return [...byStage.keys()].sort((a, b) => a - b).map((stageIndex) => {
    const list = byStage.get(stageIndex);
    const stageType = list[0]?.stage_type || stages?.[stageIndex]?.type || null;
    // Grupo único definido na modalidade: ignora os marcadores de grupo do
    // sorteio e exibe os confrontos por rodada (uma sequência só).
    const singleGroupIntended =
      stages?.[stageIndex]?.division_mode === PHASE_DIVISION_MODE.SINGLE;
    const groups = singleGroupIntended ? [] : [...new Set(list.map((m) => m.group).filter(Boolean))]
      .sort((a, b) => String(a).localeCompare(String(b), 'pt-BR'));

    let sections;
    if (groups.length > 0) {
      sections = groups.map((name) => ({
        key: `g:${name}`,
        kind: 'group',
        name,
        matches: sortConfrontations(list.filter((m) => m.group === name)),
      }));
      const semGrupo = list.filter((m) => !m.group);
      if (semGrupo.length > 0) {
        sections.push({ key: 'g:sem', kind: 'group', name: t('Sem grupo'), matches: sortConfrontations(semGrupo) });
      }
    } else {
      const rounds = [...new Set(list.map((m) => `${m.bracket || ''}|${m.round || 1}`))];
      sections = rounds
        .map((key) => {
          const [bracket, round] = key.split('|');
          const sec = list.filter((m) => (m.bracket || '') === bracket && String(m.round || 1) === round);
          return {
            key: `r:${key}`,
            kind: 'round',
            bracket: bracket || null,
            round: Number(round),
            name: confrontationRoundLabel({ bracket: bracket || null, round: Number(round) }, list),
            matches: sortConfrontations(sec),
          };
        })
        .sort((x, y) => (x.bracket || '').localeCompare(y.bracket || '') || x.round - y.round);
    }

    return {
      stageIndex,
      stageType,
      // Chave (mata-mata) é o que se desenha em árvore; pontos corridos também
      // tem rodadas, mas classifica por tabela.
      isBracket: BRACKET_STAGE_TYPES.has(stageType),
      sections,
    };
  });
}

/** Formatos eliminatórios: a "classificação" é a própria árvore da chave. */
const BRACKET_STAGE_TYPES = new Set([
  TOURNAMENT_STAGE_TYPE.KNOCKOUT,
  TOURNAMENT_STAGE_TYPE.DOUBLE_KNOCKOUT,
]);

function sortConfrontations(list) {
  return list.slice().sort((a, b) => (a.round || 1) - (b.round || 1) || (a.position || 0) - (b.position || 0));
}

/**
 * Rótulo de uma rodada de confrontos. Em mata-mata simples nomeia as fases
 * finais (Final, Semifinal, Quartas…) contando a partir da última rodada.
 */
export function confrontationRoundLabel(ref, allMatches = []) {
  const bracket = ref?.bracket || null;
  const round = Number(ref?.round) || 1;
  if (bracket === 'gf') return round === 2 ? t('Grande final (reset)') : t('Grande final');
  if (bracket === 'wb') return t('Chave dos vencedores — rodada {round}', { round });
  if (bracket === 'lb') return t('Repescagem — rodada {round}', { round });
  if (bracket === 'cons') return t('Consolação — rodada {round}', { round });
  // A consolação não conta para nomear as fases da chave principal.
  const rounds = (allMatches || []).filter((m) => m?.bracket !== 'cons').map((m) => Number(m.round) || 1);
  const last = rounds.length ? Math.max(...rounds) : round;
  const fromEnd = last - round;
  const named = [t('Final'), t('Semifinais'), t('Quartas de final'), t('Oitavas de final')];
  const isBracketLike = (allMatches || []).some((m) => BRACKET_STAGE_TYPES.has(m.stage_type));
  if (isBracketLike && fromEnd < named.length) return named[fromEnd];
  return t('Rodada {round}', { round });
}

/**
 * Classificação de equipes POR GRUPO (a tabela do grupo). Quando não há grupos,
 * devolve uma única tabela ("Classificação geral") — é o caso de pontos
 * corridos em grupo único, exatamente como o formato pede.
 *
 * @param {object} args
 * @param {Array<object>} args.matches            confrontos (jogos) da fase
 * @param {Array<object>} args.teamRegistrations  inscrições-equipe
 * @param {object} args.config                    team_config
 * @param {boolean} [args.singleGroup]            quando a fase é "grupo único"
 *   na modalidade: força UMA tabela combinando todos os confrontos, mesmo que um
 *   sorteio antigo tenha marcado `m.group` (deve seguir o que a modalidade define).
 * @returns {Array<{ name: string|null, rows: Array<object> }>}
 */
export function buildTeamGroupTables({ matches = [], teamRegistrations = [], config = {}, singleGroup = false } = {}) {
  const nameById = new Map(teamRegistrations.map((tt) => [tt.id, tt.team_name || tt.label || t('Equipe')]));
  const playable = (Array.isArray(matches) ? matches : []).filter(isTeamConfrontation);
  const groups = [...new Set(playable.map((m) => m.group).filter(Boolean))]
    .sort((a, b) => String(a).localeCompare(String(b), 'pt-BR'));

  const tableFor = (name, list) => {
    const confrontations = list.map(matchToConfrontation);
    const ids = [...new Set(confrontations.flatMap((c) => [c.team_a_id, c.team_b_id]).filter(Boolean))];
    const rows = buildTeamRanking(confrontations, ids, config).map((row) => ({
      ...row,
      team_name: nameById.get(row.team_id) || t('Equipe'),
    }));
    return { name, rows };
  };

  if (singleGroup || groups.length === 0) {
    // Grupo único (por definição da modalidade) ou formato sem grupos: uma só
    // tabela combinando todos os confrontos. Em chave, a classificação é a
    // própria árvore.
    return [tableFor(null, playable)];
  }
  return groups.map((name) => tableFor(name, playable.filter((m) => m.group === name)));
}

/* -------------------------------------------------------------------------
 * ESTADO DE UM CONFRONTO — o vocabulário do organizador
 *
 * Um CONFRONTO (equipe × equipe) é o "jogo" da fase. Ele se divide em ETAPAS
 * (as partidas: dupla masculina, feminina, mista, simples) e cada etapa é
 * disputada em GAMES (sets). Dois momentos distintos, na ordem em que
 * acontecem na quadra:
 *
 *   1. INICIAR A PARTIDA — o organizador define a ESCALAÇÃO: quem joga cada
 *      etapa e, no simples em rodízio, a ordem de entrada;
 *   2. LANÇAR O RESULTADO — o organizador registra os GAMES de cada etapa.
 *
 * Estas funções dizem em que ponto o confronto está, para a UI oferecer a ação
 * certa (e só ela) em cada momento.
 * ------------------------------------------------------------------------- */

/** Quantos jogadores a etapa exige por lado (conforme a config). */
function requiredLineupSize(spec, config, rosterSize) {
  return etapaLineupSlots(spec, config, rosterSize).length;
}

/**
 * Estado da ESCALAÇÃO de um confronto.
 *
 * @param {object} match       confronto persistido (com `etapas`)
 * @param {object} config      team_config
 * @param {{ rosterASize?: number, rosterBSize?: number }} [sizes] tamanho dos
 *   elencos (só importa para o simples em rodízio, cuja ordem tem 1 vaga por
 *   atleta); na ausência, usa o tamanho de equipe da modalidade.
 * @returns {{
 *   total: number, escaladas: number, pendentes: number,
 *   completa: boolean, iniciada: boolean,
 * }}
 */
export function confrontationLineupStatus(match, config = {}, sizes = {}) {
  const specs = Array.isArray(config.etapas) ? config.etapas : [];
  const saved = Array.isArray(match?.etapas) ? match.etapas : [];
  const sizeA = Number(sizes.rosterASize) || Number(config.team_size) || 0;
  const sizeB = Number(sizes.rosterBSize) || Number(config.team_size) || 0;

  let escaladas = 0;
  let algumaEscalada = false;
  specs.forEach((spec, i) => {
    const etapa = saved.find((e) => e?.id === spec.id) || saved[i] || {};
    const a = (etapa.side_a || []).filter(Boolean);
    const b = (etapa.side_b || []).filter(Boolean);
    if (a.length > 0 || b.length > 0) algumaEscalada = true;
    if (a.length >= requiredLineupSize(spec, config, sizeA)
      && b.length >= requiredLineupSize(spec, config, sizeB)) {
      escaladas += 1;
    }
  });

  return {
    total: specs.length,
    escaladas,
    pendentes: Math.max(0, specs.length - escaladas),
    completa: specs.length > 0 && escaladas === specs.length,
    iniciada: algumaEscalada,
  };
}

/**
 * Retrato completo de um confronto para a UI (admin e público): estado da
 * escalação, apuração das etapas e um rótulo curto do momento.
 *
 * @param {object} match
 * @param {object} config
 * @param {object} [sizes] ver confrontationLineupStatus
 * @returns {{
 *   lineup: object, result: object,
 *   stage: 'pendente'|'escalado'|'em_andamento'|'encerrado',
 *   label: string,
 * }}
 */
export function confrontationSnapshot(match, config = {}, sizes = {}) {
  const lineup = confrontationLineupStatus(match, config, sizes);
  const result = computeConfrontationResult({ etapas: match?.etapas || [] }, config);

  let stage = 'pendente';
  if (result.decided) stage = 'encerrado';
  else if (result.etapasDecided > 0) stage = 'em_andamento';
  else if (lineup.iniciada) stage = 'escalado';

  const label = {
    pendente: t('Aguardando escalação'),
    escalado: t('Escalado — aguardando resultado'),
    em_andamento: t('Em andamento ({etapasDecided}/{etapasTotal} etapas)', { etapasDecided: result.etapasDecided, etapasTotal: result.etapasTotal }),
    encerrado: result.winner ? t('Encerrado') : t('Encerrado (empate em etapas)'),
  }[stage];

  return { lineup, result, stage, label };
}
