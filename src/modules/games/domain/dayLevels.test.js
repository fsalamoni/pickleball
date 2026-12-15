import { describe, it, expect } from 'vitest';
import { SPORT } from '@/core/domain/sports';
import { sportLevelGap, sportLevelLabel, sportLevelValue } from '@/core/domain/sportLevels';
import { dayLevelScale } from './dayLevels.js';
import {
  PLAY_GROUP_GAP_OPTIONS, PLAY_GROUP_LEVEL_STEPS, describeGroupRules, fitsLevelGap,
  groupsConfigWarnings, levelInRange, normalizePlayGroup,
} from './playGroups.js';

const BAD = SPORT.BADMINTON;
const v = (id) => sportLevelValue(BAD, id);
const nome = (id) => sportLevelLabel(BAD, id);
const grupo = (extra) => normalizePlayGroup({ id: 'g', name: 'G', ...extra });

describe('dayLevelScale — a escala de nível do dia de jogo', () => {
  it('⭐ pickleball (ou dia sem esporte): a régua 2.0–8.0 de sempre, bit a bit', () => {
    [null, {}, { sport: SPORT.PICKLEBALL }].forEach((dia) => {
      const e = dayLevelScale(dia);
      expect(e.sport).toBeNull();
      expect(e.steps.map((s) => s.value)).toEqual([...PLAY_GROUP_LEVEL_STEPS]);
      expect(e.steps[0].label).toBe('2.0');
      expect(e.gaps.map((g) => g.value)).toEqual([...PLAY_GROUP_GAP_OPTIONS]);
      expect(e.label(3.5)).toBe('3.5');
      expect(e.range).toBeUndefined();
      expect(e.gapChip).toBeUndefined();
    });
  });

  it('outro esporte: os níveis DELE, com os nomes dele, e a diferença em "níveis"', () => {
    const e = dayLevelScale({ sport: BAD });
    expect(e.sport).toBe(BAD);
    expect(e.steps.map((s) => s.label)).toEqual(['beginner', 'c', 'b', 'a', 'main'].map(nome));
    expect(e.steps.map((s) => s.value)).toEqual([2, 3.5, 5, 6.5, 8]);
    expect(e.gaps.map((g) => g.value)).toEqual([1, 2, 3].map((n) => sportLevelGap(BAD, n)));
    expect(e.gaps.map((g) => g.label)).toEqual(['1 nível', '2 níveis', '3 níveis']);
    expect(e.label(v('b'))).toBe(nome('b'));
    expect(e.gapLabel(sportLevelGap(BAD, 2))).toBe('2 níveis');
  });

  it('a faixa e a diferença do grupo saem escritas com os nomes dos níveis', () => {
    const e = dayLevelScale({ sport: BAD });
    expect(e.range(v('c'), v('a'))).toBe(`${nome('c')} a ${nome('a')}`);
    expect(e.range(v('b'), null)).toBe(`${nome('b')} ou mais`);
    expect(e.range(null, v('b'))).toBe(`Até ${nome('b')}`);
    expect(e.range(null, null)).toBe('');
    expect(e.gapChip(sportLevelGap(BAD, 1))).toBe('Diferença máx. de 1 nível');
  });
});

describe('os grupos do Play num dia de outro esporte', () => {
  const escala = dayLevelScale({ sport: BAD });

  it('⭐ o grupo guarda e devolve os números do esporte sem distorcer', () => {
    const g = grupo({ level_min: v('c'), level_max: v('a'), max_level_gap: sportLevelGap(BAD, 1) });
    expect(g.level_min).toBe(v('c'));
    expect(g.level_max).toBe(v('a'));
    expect(g.max_level_gap).toBe(sportLevelGap(BAD, 1));
    expect(levelInRange(v('b'), g.level_min, g.level_max)).toBe(true);
    expect(levelInRange(v('main'), g.level_min, g.level_max)).toBe(false);
    const par = (a, b) => [{ level_value: v(a) }, { level_value: v(b) }];
    expect(fitsLevelGap(par('c', 'b'), g.max_level_gap)).toBe(true);
    expect(fitsLevelGap(par('c', 'a'), g.max_level_gap)).toBe(false);
  });

  it('os chips falam a língua do esporte; sem a escala, seguem como sempre', () => {
    const g = grupo({ level_min: v('c'), level_max: v('a'), max_level_gap: sportLevelGap(BAD, 2) });
    const chips = (lista) => Object.fromEntries(lista.map((c) => [c.key, c.label]));
    expect(chips(describeGroupRules(g, escala))).toMatchObject({
      nivel: `${nome('c')} a ${nome('a')}`, gap: 'Diferença máx. de 2 níveis',
    });
    const pickle = grupo({ level_min: 3, level_max: 4, max_level_gap: 1 });
    expect(describeGroupRules(pickle, dayLevelScale(null))).toEqual(describeGroupRules(pickle));
    expect(chips(describeGroupRules(pickle))).toMatchObject({ nivel: 'Nível 3.0–4.0', gap: 'Diferença máx. de nível 1.0' });
  });

  it('⭐ faixas de níveis vizinhos não são buraco; só avisa quando um nível do esporte fica de fora', () => {
    const cfg = (faixas) => ({ groups: faixas.map(([de, ate], i) => grupo({ id: `g${i}`, name: `G${i}`, level_min: v(de), level_max: v(ate) })) });
    const buracos = (c, scale) => groupsConfigWarnings(c, { scale }).filter((a) => a.key.startsWith('faixa-'));

    const vizinhos = cfg([['beginner', 'c'], ['b', 'main']]);
    expect(buracos(vizinhos, escala)).toEqual([]);
    // Sem a escala do esporte a mesma configuração pareceria ter um buraco de 3.5 a 5.0.
    expect(buracos(vizinhos, null)).toHaveLength(1);

    const pulou = buracos(cfg([['beginner', 'c'], ['a', 'main']]), escala);
    expect(pulou).toHaveLength(1);
    expect(pulou[0].text).toContain(nome('b'));
  });
});
