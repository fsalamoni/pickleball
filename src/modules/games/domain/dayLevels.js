/**
 * A ESCALA DE NÍVEL de um dia de jogo — o que a tela oferece e mostra quando
 * fala de nível (faixa e diferença máxima dos grupos do Play, nível do
 * convidado avulso).
 *
 * No pickleball é a régua 2.0–8.0 de sempre, bit a bit. Num dia de OUTRO
 * esporte são os níveis DAQUELE esporte, com os nomes dele (categoria, classe,
 * rating — `core/domain/sportLevels.js`), e o que é gravado é o número que o
 * sorteio compara (`sportLevelValue`). O nível de um esporte nunca vale no
 * outro (docs/62 §5D).
 *
 * Fonte única: nenhuma tela monta a lista de níveis de um dia por conta própria.
 */
import { t, tn } from '@/core/i18n';
import { isDefaultSport, sportOf } from '@/core/domain/sports';
import {
  hasSportLevels, sportLevelGap, sportLevelGapCount, sportLevelNear, sportLevelSteps, sportLevelTerm,
} from '@/core/domain/sportLevels';
import { PLAY_GROUP_GAP_OPTIONS, PLAY_GROUP_LEVEL_STEPS } from './playGroups.js';

const umaCasa = (n) => Number(n).toFixed(1);
const niveis = (n) => tn(n, '{n} nível', '{n} níveis', { n });

/** Até quantos níveis de diferença o grupo de um dia de outro esporte oferece. */
const GAP_COUNTS = [1, 2, 3];

/**
 * @param {object|null} gameDay
 * @returns {{
 *   sport: string|null, term: string,
 *   steps: Array<{ value: number, label: string }>,
 *   gaps: Array<{ value: number, label: string }>,
 *   label: (value: number) => string, gapLabel: (gap: number) => string,
 *   range?: (min: number|null, max: number|null) => string, gapChip?: (gap: number) => string,
 * }} `sport` é `null` no pickleball (a régua de sempre). `range` e `gapChip`
 *   (os chips de `describeGroupRules`) só existem no outro esporte.
 */
export function dayLevelScale(gameDay) {
  const sport = sportOf(gameDay);
  if (isDefaultSport(gameDay) || !hasSportLevels(sport)) {
    return {
      sport: null,
      term: t('Nível'),
      steps: PLAY_GROUP_LEVEL_STEPS.map((n) => ({ value: n, label: umaCasa(n) })),
      gaps: PLAY_GROUP_GAP_OPTIONS.map((n) => ({ value: n, label: umaCasa(n) })),
      label: umaCasa,
      gapLabel: umaCasa,
    };
  }
  const perto = (value) => sportLevelNear(sport, value);
  return {
    sport,
    term: sportLevelTerm(sport),
    steps: sportLevelSteps(sport),
    gaps: GAP_COUNTS.map((n) => ({ value: sportLevelGap(sport, n), label: niveis(n) })),
    label: perto,
    gapLabel: (gap) => niveis(sportLevelGapCount(sport, gap)),
    range: (min, max) => {
      if (min != null && max != null) return t('{de} a {ate}', { de: perto(min), ate: perto(max) });
      if (min != null) return t('{de} ou mais', { de: perto(min) });
      if (max != null) return t('Até {ate}', { ate: perto(max) });
      return '';
    },
    gapChip: (gap) => t('Diferença máx. de {n}', { n: niveis(sportLevelGapCount(sport, gap)) }),
  };
}
