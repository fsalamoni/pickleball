import { describe, it, expect } from 'vitest';
import { categoryBand, declaredBand, playerVsCategory, bandOfNumber, bandRangeText, LEVEL_BAND_RANGE } from './levelStandard.js';

const cat = (code, label) => categoryBand(code, label);

describe('tabela de padronização de níveis', () => {
  it('as faixas do Flavio, com os limites inclusivos', () => {
    expect(bandOfNumber(2.999)).toBe('beginner');
    expect(bandOfNumber(3)).toBe('intermediate_a');
    expect(bandOfNumber(3.499)).toBe('intermediate_a');
    expect(bandOfNumber(3.5)).toBe('intermediate_b');
    expect(bandOfNumber(3.999)).toBe('intermediate_b');
    expect(bandOfNumber(4)).toBe('advanced');
    expect(bandOfNumber(4.499)).toBe('advanced');
    expect(bandOfNumber(4.5)).toBe('pro');
    expect(bandOfNumber(7.2)).toBe('pro');
  });

  it('o caso relatado: intermediário com DUPR 3,27 serve no Intermediário', () => {
    expect(playerVsCategory(cat('intermediate'), { dupr: 3.27, declared: 'intermediario' })).toMatchObject({ side: null });
    expect(playerVsCategory(cat('3.000-3.999'), { dupr: 3.27 })).toMatchObject({ side: null, by: 'dupr' });
    expect(playerVsCategory(cat('3.000-3.499'), { dupr: 3.27 })).toMatchObject({ side: null });
    // Plus: a categoria está acima → pode, com aviso.
    expect(playerVsCategory(cat('3.500-3.999'), { dupr: 3.27, declared: 'intermediario_plus' })).toMatchObject({ side: null, by: 'declared' });
    expect(playerVsCategory(cat('3.500-3.999'), { dupr: 3.27 })).toMatchObject({ side: 'up' });
    expect(playerVsCategory(cat('beginner'), { dupr: 3.27, declared: 'intermediario' })).toMatchObject({ side: 'down', by: 'dupr' });
  });

  it('quem está no meio dos parâmetros nunca cai num buraco', () => {
    for (const n of [3.9995, 3.9999, 4.4999]) expect(bandOfNumber(n)).toBeTruthy();
    expect(playerVsCategory(cat('intermediate'), { dupr: 3.999 })).toMatchObject({ side: null });
    expect(playerVsCategory(cat('advanced'), { dupr: 4 })).toMatchObject({ side: null });
    expect(playerVsCategory(cat('advanced'), { dupr: 3.999 })).toMatchObject({ side: 'up' });
    expect(playerVsCategory(cat('pro'), { platform: 4.5 })).toMatchObject({ side: null, by: 'platform' });
  });

  it('serve por QUALQUER um dos três: declarado, DUPR ou nível 2–8', () => {
    expect(playerVsCategory(cat('beginner'), { dupr: 3.4, declared: 'iniciante_plus' })).toMatchObject({ side: null, by: 'declared' });
    expect(playerVsCategory(cat('advanced'), { dupr: 3.8, platform: 4.2 })).toMatchObject({ side: null, by: 'platform' });
    expect(playerVsCategory(cat('advanced'), { declared: 'avancado' })).toMatchObject({ side: null });
    expect(playerVsCategory(cat('pro'), { declared: 'open' })).toMatchObject({ side: null });
  });

  it('nenhum confere: decide o mais confiável (DUPR → 2–8 → declarado)', () => {
    expect(playerVsCategory(cat('advanced'), { dupr: 3.2, platform: 4.8 })).toMatchObject({ side: 'up', by: 'dupr' });
    expect(playerVsCategory(cat('advanced'), { platform: 4.8, declared: 'intermediario' })).toMatchObject({ side: 'down', by: 'platform' });
    expect(playerVsCategory(cat('advanced'), { declared: 'iniciante_2' })).toMatchObject({ side: 'up', by: 'declared' });
  });

  it('OPEN e o desconhecido nunca barram', () => {
    expect(cat('open')).toEqual({ open: true });
    expect(playerVsCategory(cat('open'), { dupr: 2.1 })).toBeNull();
    expect(playerVsCategory(cat('other', 'Categoria livre'), { dupr: 2.1 })).toBeNull();
    expect(playerVsCategory(cat('other', 'Feminino Ouro'), { dupr: 2.1 })).toBeNull();
    expect(playerVsCategory(cat('intermediate'), {})).toBeNull();
  });

  it('entende os nomes próprios das categorias', () => {
    expect(cat('other', 'Intermediário A').band).toBe('intermediate_a');
    expect(cat('other', 'Inter B').band).toBe('intermediate_b');
    expect(cat('other', 'Intermediário Plus').band).toBe('intermediate_b');
    expect(cat('other', 'Intermediário básico').band).toBe('intermediate_a');
    expect(cat('other', 'Intermediário avançado').band).toBe('intermediate_b');
    expect(cat('other', 'Iniciantes').band).toBe('beginner');
    expect(cat('other', 'Avançado').band).toBe('advanced');
    expect(cat('other', 'Profissional').band).toBe('pro');
    expect(cat('other', '3.0 a 3.5').range).toEqual([3, 3.5]);
    expect(cat('other', '3,000–3,999').range).toEqual([3, 4]);
    expect(cat('other', '4.5+').range).toEqual([4.5, Infinity]);
    expect(cat('intermediate_plus').band).toBe('intermediate_b');
    expect(cat('elite').band).toBe('pro');
  });

  it('o nível declarado do cadastro', () => {
    expect(declaredBand('iniciante_1').band).toBe('beginner');
    expect(declaredBand('intermediario').range).toEqual(LEVEL_BAND_RANGE.intermediate);
    expect(declaredBand('intermediario_plus').band).toBe('intermediate_b');
    expect(declaredBand('open').band).toBe('pro');
    expect(declaredBand('')).toBeNull();
  });

  it('explica a faixa', () => {
    expect(bandRangeText(LEVEL_BAND_RANGE.beginner)).toMatch(/até 2,999/);
    expect(bandRangeText(LEVEL_BAND_RANGE.intermediate)).toMatch(/3,000 a 3,999/);
    expect(bandRangeText(LEVEL_BAND_RANGE.pro)).toMatch(/a partir de 4,500/);
  });
});
