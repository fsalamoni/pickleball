import { describe, it, expect } from 'vitest';
import { SPORT, SPORT_IDS, sportLevelsOf } from './sports.js';
import {
  SPORT_LEVELS, hasSportLevels, sportLevelGap, sportLevelGapCount, sportLevelLabel, sportLevelNear,
  sportLevelOptions, sportLevelRank, sportLevelSteps, sportLevelTerm, sportLevelValue, sportsWithoutLevel,
} from './sportLevels.js';

describe('nível declarado por esporte', () => {
  it('⭐ os ids são gravados: a lista e a ordem de cada esporte não mudam', () => {
    const ids = (s) => SPORT_LEVELS[s].map((n) => n.id);
    expect(ids(SPORT.BEACH_TENNIS)).toEqual(['beginner', 'd', 'c', 'b', 'a', 'pro']);
    expect(ids(SPORT.TENNIS)).toEqual(['beginner', 'c5', 'c4', 'c3', 'c2', 'c1', 'pro']);
    expect(ids(SPORT.PADEL)).toEqual(['beginner', 'c7', 'c6', 'c5', 'c4', 'c3', 'c2', 'c1', 'pro']);
    expect(ids(SPORT.BADMINTON)).toEqual(['beginner', 'c', 'b', 'a', 'main']);
    expect(ids(SPORT.TABLE_TENNIS)).toEqual(['beginner', 'o', 'n', 'm', 'l', 'k', 'j', 'i', 'h', 'g', 'f', 'e', 'd', 'c', 'b', 'a']);
    expect(ids(SPORT.SQUASH)).toEqual(['beginner', 'c6', 'c5', 'c4', 'c3', 'c2', 'c1', 'pro']);
  });

  it('todo esporte que não é pickleball tem lista; o pickleball segue na régua própria', () => {
    SPORT_IDS.forEach((s) => expect(hasSportLevels(s)).toBe(s !== SPORT.PICKLEBALL));
    expect(sportLevelOptions(SPORT.PICKLEBALL)).toEqual([]);
    expect(hasSportLevels('constructor')).toBe(false);
  });

  it('cada esporte usa os próprios nomes', () => {
    expect(sportLevelLabel(SPORT.BEACH_TENNIS, 'c')).toBe('Categoria C');
    expect(sportLevelLabel(SPORT.TENNIS, 'c3')).toBe('3ª classe');
    expect(sportLevelLabel(SPORT.PADEL, 'c5')).toBe('5ª categoria');
    expect(sportLevelLabel(SPORT.BADMINTON, 'main')).toBe('Principal');
    expect(sportLevelLabel(SPORT.TABLE_TENNIS, 'f')).toBe('Rating F');
    expect(sportLevelLabel(SPORT.SQUASH, 'beginner')).toBe('Principiante');
    expect(sportLevelTerm(SPORT.PADEL)).toBe('Categoria');
    expect(sportLevelTerm(SPORT.TABLE_TENNIS)).toBe('Rating');
  });

  it('nível que este código não conhece aparece como foi gravado e não tem força', () => {
    expect(sportLevelLabel(SPORT.TENNIS, 'c9')).toBe('c9');
    expect(sportLevelRank(SPORT.TENNIS, 'c9')).toBeNull();
    expect(sportLevelRank(SPORT.TENNIS, undefined)).toBeNull();
  });

  it('a posição é a força: do mais fraco ao mais forte', () => {
    expect(sportLevelRank(SPORT.PADEL, 'beginner')).toBe(0);
    expect(sportLevelRank(SPORT.PADEL, 'c1')).toBeGreaterThan(sportLevelRank(SPORT.PADEL, 'c7'));
    expect(sportLevelRank(SPORT.BEACH_TENNIS, 'a')).toBeGreaterThan(sportLevelRank(SPORT.BEACH_TENNIS, 'c'));
  });

  it('tênis de mesa: a categoria feminina vai até a letra J, e o que a pessoa já tem não some', () => {
    const valores = (o) => sportLevelOptions(SPORT.TABLE_TENNIS, o).map((x) => x.value);
    expect(valores()).toHaveLength(16);
    expect(valores({ gender: 'female' })).toEqual(['beginner', 'j', 'i', 'h', 'g', 'f', 'e', 'd', 'c', 'b', 'a']);
    expect(valores({ gender: 'female', current: 'm' })).toContain('m');
    expect(sportLevelOptions(SPORT.TENNIS, { gender: 'female' })).toHaveLength(7);
  });

  it('diz quais esportes estão sem nível (o pickleball não conta aqui)', () => {
    const esportes = [SPORT.PICKLEBALL, SPORT.PADEL, SPORT.SQUASH];
    expect(sportsWithoutLevel(esportes, { padel: 'c5' })).toEqual([SPORT.SQUASH]);
    expect(sportsWithoutLevel(esportes, { padel: 'c5', squash: 'inventado' })).toEqual([SPORT.SQUASH]);
    expect(sportsWithoutLevel([SPORT.PICKLEBALL], {})).toEqual([]);
  });
});

describe('sportLevelsOf (o que vale do `sport_levels` gravado)', () => {
  it('⭐ sem nada gravado, nada: quem não escolheu esporte segue como sempre', () => {
    expect(sportLevelsOf({})).toEqual({});
    expect(sportLevelsOf(null)).toEqual({});
    expect(sportLevelsOf({ sport_levels: 'x' })).toEqual({});
  });

  it('só vale o nível de esporte que está na lista da pessoa (a gravação é por merge)', () => {
    const doc = { sports: ['pickleball', 'padel'], sport_levels: { padel: 'c5', tennis: 'c3', pickleball: 'x' } };
    expect(sportLevelsOf(doc)).toEqual({ padel: 'c5' });
  });

  it('valor que não é texto curto fica de fora', () => {
    const doc = { sports: ['padel', 'squash', 'tennis'], sport_levels: { padel: 5, squash: 'x'.repeat(21), tennis: '' } };
    expect(sportLevelsOf(doc)).toEqual({});
  });
});

describe('o nível do esporte como número do sorteio (docs/62 §5D)', () => {
  const comLista = SPORT_IDS.filter(hasSportLevels);

  it('⭐ em todo esporte o nível mais fraco vale 2 e o mais forte 8, sempre crescendo', () => {
    comLista.forEach((s) => {
      const valores = SPORT_LEVELS[s].map((n) => sportLevelValue(s, n.id));
      expect(valores[0]).toBe(2);
      expect(valores.at(-1)).toBe(8);
      valores.slice(1).forEach((v, i) => expect(v).toBeGreaterThan(valores[i]));
    });
  });

  it('nível desconhecido, de outro esporte ou do pickleball não vira número', () => {
    expect(sportLevelValue(SPORT.PADEL, 'inventado')).toBeNull();
    expect(sportLevelValue(SPORT.PADEL, undefined)).toBeNull();
    expect(sportLevelValue(SPORT.BADMINTON, 'c7')).toBeNull();
    expect(sportLevelValue(SPORT.PICKLEBALL, 'beginner')).toBeNull();
  });

  it('os degraus do seletor são os níveis do esporte, com o nome e o número de cada um', () => {
    const degraus = sportLevelSteps(SPORT.BADMINTON);
    expect(degraus.map((d) => d.value)).toEqual([2, 3.5, 5, 6.5, 8]);
    expect(degraus.map((d) => d.label)).toEqual(SPORT_LEVELS[SPORT.BADMINTON].map((n) => sportLevelLabel(SPORT.BADMINTON, n.id)));
    expect(sportLevelSteps(SPORT.PICKLEBALL)).toEqual([]);
  });

  it('o número volta ao nome do nível mais próximo; vazio e pickleball não têm nome', () => {
    comLista.forEach((s) => {
      SPORT_LEVELS[s].forEach((n) => {
        expect(sportLevelNear(s, sportLevelValue(s, n.id))).toBe(sportLevelLabel(s, n.id));
      });
    });
    expect(sportLevelNear(SPORT.BADMINTON, 3.4)).toBe(sportLevelLabel(SPORT.BADMINTON, 'c'));
    expect(sportLevelNear(SPORT.BADMINTON, 99)).toBe(sportLevelLabel(SPORT.BADMINTON, 'main'));
    expect(sportLevelNear(SPORT.BADMINTON, null)).toBe('');
    expect(sportLevelNear(SPORT.BADMINTON, '')).toBe('');
    expect(sportLevelNear(SPORT.PICKLEBALL, 3.5)).toBe('');
  });

  it('⭐ "até N níveis" deixa passar quem está a N níveis e barra quem está a N+1, em todo esporte', () => {
    comLista.forEach((s) => {
      const valores = SPORT_LEVELS[s].map((n) => sportLevelValue(s, n.id));
      [1, 2, 3].filter((n) => n + 1 < valores.length).forEach((n) => {
        const limite = sportLevelGap(s, n);
        for (let i = 0; i + n < valores.length; i += 1) {
          expect(valores[i + n] - valores[i]).toBeLessThanOrEqual(limite);
          if (i + n + 1 < valores.length) expect(valores[i + n + 1] - valores[i]).toBeGreaterThan(limite);
        }
        expect(sportLevelGapCount(s, limite)).toBe(n);
      });
    });
    expect(sportLevelGap(SPORT.PICKLEBALL, 1)).toBeNull();
    expect(sportLevelGapCount(SPORT.PICKLEBALL, 1)).toBeNull();
  });
});
