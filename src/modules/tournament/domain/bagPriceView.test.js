import { describe, it, expect } from 'vitest';
import { entryPriceRange, modalityPriceView } from './bag.js';
import { facetValues } from './modalityFinder.js';

const sacola = { mode: 'count', tiers: [10000, 7500], modality_kinds: { livre: 'free', propria: 'own' } };

describe('modalityPriceView — a modalidade não fala de valor quando a sacola cobra pela contagem (docs/64 §5)', () => {
  it('sem sacola: o valor da modalidade, ou gratuita', () => {
    expect(modalityPriceView(null, { id: 'a', entry_fee_cents: 5000 })).toEqual({ kind: 'fee', cents: 5000 });
    expect(modalityPriceView(null, { id: 'a' })).toEqual({ kind: 'free' });
  });
  it('sacola por modalidade: o de sempre', () => {
    expect(modalityPriceView({ mode: 'modality' }, { id: 'a', entry_fee_cents: 5000 })).toEqual({ kind: 'fee', cents: 5000 });
  });
  it('pela contagem: nada de valor — nunca "gratuita", mesmo com valor 0 gravado', () => {
    expect(modalityPriceView(sacola, { id: 'a' })).toEqual({ kind: 'bag' });
    expect(modalityPriceView(sacola, { id: 'a', entry_fee_cents: 5000 })).toEqual({ kind: 'bag' });
  });
  it('fora da contagem: gratuita, valor próprio, equipe com valor próprio', () => {
    expect(modalityPriceView(sacola, { id: 'livre', entry_fee_cents: 5000 })).toEqual({ kind: 'free' });
    expect(modalityPriceView(sacola, { id: 'propria', entry_fee_cents: 4000 })).toEqual({ kind: 'fee', cents: 4000 });
    expect(modalityPriceView(sacola, { id: 'eq', team_config: {}, entry_fee_cents: 9000 })).toEqual({ kind: 'fee', cents: 9000 });
  });
  it('o explorador não põe a modalidade da contagem no filtro de valor', () => {
    expect(facetValues('valor', { id: 'a' }, { sacola })).toEqual([]);
    expect(facetValues('valor', { id: 'a' }, {})[0].key).toBe('gratuita');
  });
});

describe('entryPriceRange — o valor de entrada que a capa mostra (docs/26 §25)', () => {
  it('sem modalidades: nada a dizer', () => {
    expect(entryPriceRange(null, [])).toBeNull();
  });
  it('menor e maior; gratuita conta como zero', () => {
    expect(entryPriceRange(null, [{ id: 'a', entry_fee_cents: 9000 }, { id: 'b', entry_fee_cents: 6000 }, { id: 'c' }]))
      .toEqual({ min: 0, max: 9000 });
  });
  it('sacola por contagem: a modalidade da contagem custa o 1º degrau', () => {
    expect(entryPriceRange(sacola, [{ id: 'a' }, { id: 'propria', entry_fee_cents: 4000 }])).toEqual({ min: 4000, max: 10000 });
  });
});
