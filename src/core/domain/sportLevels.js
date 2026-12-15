/**
 * ⭐ COMO CADA ESPORTE CHAMA O NÍVEL DO JOGADOR (docs/62 §5B) — fonte única.
 *
 * Fora do pickleball o nível não é um número: é a CATEGORIA ou a CLASSE que a
 * federação, o clube ou o professor dão à pessoa. Aqui a pessoa DECLARA a
 * dela, com o nome que o esporte usa no Brasil; a plataforma não classifica
 * ninguém. O pickleball não está nesta lista: segue na régua própria
 * (autoindicação, teste, DUPR).
 *
 *  - Beach tennis: Iniciante, D, C, B, A, PRO (CBT: PRO, A, B, C; D e
 *    Iniciante nos circuitos locais).
 *  - Tênis: Iniciante, 5ª a 1ª classe, Profissional.
 *  - Padel: Iniciante, 7ª a 1ª categoria, Profissional (COBRAPA).
 *  - Badminton: Iniciante, classes C, B e A, Principal.
 *  - Tênis de mesa: Iniciante e a letra do rating da CBTM (O até A no
 *    masculino; J até A no feminino).
 *  - Squash: Principiante, 6ª a 1ª classe, Profissional.
 *
 * Cada lista vai do mais FRACO ao mais FORTE: a posição é a força
 * (`sportLevelRank`). Os ids são GRAVADOS (`users.sport_levels`,
 * `athlete_profiles.sport_levels`): nunca renomeie; nível novo entra na
 * posição certa com id novo.
 *
 * Lógica pura. Arquivo fora do pacote inicial: só telas preguiçosas o importam.
 */
import { t, tk } from '@/core/i18n';
import { SPORT, DEFAULT_SPORT } from './sports.js';

const um = (id, label, n) => Object.freeze({ id, label, n });
const INICIANTE = um('beginner', tk('Iniciante'));
const PROFISSIONAL = um('pro', tk('Profissional'));
/** Uma sequência com o mesmo molde: `serie('{n}ª classe', [5, 4, 3, 2, 1], 'c')`. */
const serie = (label, ns, prefixo = '') => ns.map((n) => um(`${prefixo}${String(n).toLowerCase()}`, label, n));

const CLASSE_N = tk('{n}ª classe');
const LETRAS_DO_RATING = ['O', 'N', 'M', 'L', 'K', 'J', 'I', 'H', 'G', 'F', 'E', 'D', 'C', 'B', 'A'];
/** No feminino o rating da CBTM vai de J a A. */
const LETRAS_SO_DO_MASCULINO = new Set(['o', 'n', 'm', 'l', 'k']);

export const SPORT_LEVELS = Object.freeze({
  [SPORT.BEACH_TENNIS]: Object.freeze([INICIANTE, ...serie(tk('Categoria {n}'), ['D', 'C', 'B', 'A']), um('pro', tk('PRO'))]),
  [SPORT.TENNIS]: Object.freeze([INICIANTE, ...serie(CLASSE_N, [5, 4, 3, 2, 1], 'c'), PROFISSIONAL]),
  [SPORT.PADEL]: Object.freeze([INICIANTE, ...serie(tk('{n}ª categoria'), [7, 6, 5, 4, 3, 2, 1], 'c'), PROFISSIONAL]),
  [SPORT.BADMINTON]: Object.freeze([INICIANTE, ...serie(tk('Classe {n}'), ['C', 'B', 'A']), um('main', tk('Principal'))]),
  [SPORT.TABLE_TENNIS]: Object.freeze([INICIANTE, ...serie(tk('Rating {n}'), LETRAS_DO_RATING)]),
  [SPORT.SQUASH]: Object.freeze([um('beginner', tk('Principiante')), ...serie(CLASSE_N, [6, 5, 4, 3, 2, 1], 'c'), PROFISSIONAL]),
});

/** Como o esporte chama o nível: é o rótulo do campo. */
const TERMO = Object.freeze({
  [SPORT.BEACH_TENNIS]: tk('Categoria'),
  [SPORT.TENNIS]: tk('Classe'),
  [SPORT.PADEL]: tk('Categoria'),
  [SPORT.BADMINTON]: tk('Classe'),
  [SPORT.TABLE_TENNIS]: tk('Rating'),
  [SPORT.SQUASH]: tk('Classe'),
});

/** O esporte tem nível DECLARADO aqui? (o pickleball não: régua própria). */
export function hasSportLevels(sport) {
  return sport !== DEFAULT_SPORT && Object.hasOwn(SPORT_LEVELS, sport);
}

/** "Categoria", "Classe" ou "Rating" — o nome do nível no esporte. */
export function sportLevelTerm(sport) {
  return hasSportLevels(sport) ? t(TERMO[sport]) : t('Nível');
}

const rotulo = (nivel) => t(nivel.label, nivel.n === undefined ? undefined : { n: nivel.n });

/** O nome do nível na tela; id que este código não conhece aparece como foi gravado. */
export function sportLevelLabel(sport, id) {
  const nivel = hasSportLevels(sport) ? SPORT_LEVELS[sport].find((n) => n.id === id) : null;
  return nivel ? rotulo(nivel) : String(id || '');
}

/**
 * O que o seletor oferece, do mais fraco ao mais forte. No tênis de mesa a
 * categoria feminina vai só até a letra J — mas o que a pessoa JÁ tem
 * (`current`) nunca sai da lista.
 *
 * @returns {Array<{ value: string, label: string }>}
 */
export function sportLevelOptions(sport, { gender, current } = {}) {
  if (!hasSportLevels(sport)) return [];
  const soFeminino = sport === SPORT.TABLE_TENNIS && gender === 'female';
  return SPORT_LEVELS[sport]
    .filter((n) => !soFeminino || !LETRAS_SO_DO_MASCULINO.has(n.id) || n.id === current)
    .map((n) => ({ value: n.id, label: rotulo(n) }));
}

/** A força do nível dentro do esporte (0 = o mais fraco); desconhecido = `null`, e não barra ninguém. */
export function sportLevelRank(sport, id) {
  const i = hasSportLevels(sport) ? SPORT_LEVELS[sport].findIndex((n) => n.id === id) : -1;
  return i < 0 ? null : i;
}

/** Os esportes da lista que ainda estão sem nível declarado (o pickleball não conta aqui). */
export function sportsWithoutLevel(sports = [], levels = {}) {
  return sports.filter((s) => hasSportLevels(s) && sportLevelRank(s, levels?.[s]) === null);
}

/* ------------------- o nível do esporte na conta do sorteio ------------------- */

// Os sorteios do dia de jogo comparam NÚMEROS numa régua de 2 a 8 (docs/13).
// O nível declarado de um esporte entra nela pela posição: o mais fraco vale 2,
// o mais forte 8. Serve só para comparar gente DENTRO do mesmo esporte — nunca
// vira nível de pickleball nem o contrário (docs/62 §5D).
const EIXO_MIN = 2;
const EIXO_MAX = 8;
const passo = (sport) => (EIXO_MAX - EIXO_MIN) / (SPORT_LEVELS[sport].length - 1);
const arred = (n) => Math.round(n * 100) / 100;

/** O nível do esporte como número do sorteio; desconhecido = `null`. */
export function sportLevelValue(sport, id) {
  const rank = sportLevelRank(sport, id);
  return rank === null ? null : arred(EIXO_MIN + rank * passo(sport));
}

/** Os níveis do esporte para um seletor de faixa, do mais fraco ao mais forte. */
export function sportLevelSteps(sport) {
  if (!hasSportLevels(sport)) return [];
  return SPORT_LEVELS[sport].map((n, i) => ({ value: arred(EIXO_MIN + i * passo(sport)), label: rotulo(n) }));
}

/** O nome do nível mais próximo de um número do sorteio. */
export function sportLevelNear(sport, value) {
  const n = Number(value);
  if (!hasSportLevels(sport) || value == null || value === '' || !Number.isFinite(n)) return '';
  const lista = SPORT_LEVELS[sport];
  const i = Math.round((n - EIXO_MIN) / passo(sport));
  return rotulo(lista[Math.min(lista.length - 1, Math.max(0, i))]);
}

/**
 * "Até N níveis de diferença" como número do sorteio. Leva meio degrau de
 * folga: os valores são arredondados, e sem ela quem está a exatos N níveis
 * seria barrado por um centésimo.
 */
export function sportLevelGap(sport, n) {
  return hasSportLevels(sport) ? arred((n + 0.5) * passo(sport)) : null;
}

/** Quantos níveis de diferença um valor gravado por `sportLevelGap` representa. */
export function sportLevelGapCount(sport, gap) {
  return hasSportLevels(sport) ? Math.max(1, Math.round(Number(gap) / passo(sport) - 0.5)) : null;
}
