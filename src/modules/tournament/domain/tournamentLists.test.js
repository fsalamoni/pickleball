import { describe, it, expect } from 'vitest';
import {
  AGE_BRACKETS, AGE_RULE, AGE_REF, CUSTOM_AGE, DEFAULT_AGE_LIST,
  ageCategoryOf, ageCategoryText, ageCategoryKey, ageCategoryLabel, ageCategoryFields, ageCategoryChoices,
  ageCountsForFederation, ageRefOf, ageReferenceDate, ageReferenceText, ageRuleText, isOpenAge, normalizeAgeRef,
} from './tournamentLists.js';
import { AGE_CATEGORY, AGE_CATEGORY_LABELS } from './constants.js';

describe('catálogo de faixas etárias', () => {
  it('contém a lista padrão de sempre, com os mesmos ids', () => {
    expect(DEFAULT_AGE_LIST).toEqual(['open', 'u19', '35plus', '50plus', '60plus', '70plus']);
    DEFAULT_AGE_LIST.forEach((id) => expect(AGE_BRACKETS).toContain(id));
  });
  it('toda faixa do catálogo tem nome', () => {
    AGE_BRACKETS.forEach((id) => expect(AGE_CATEGORY_LABELS[id]).toBeTruthy());
  });
  it('Sub-N é até N−1 anos; N+ é N anos ou mais; Open sem limite', () => {
    expect(AGE_RULE.u19).toEqual({ min: null, max: 18 });
    expect(AGE_RULE.u10).toEqual({ min: null, max: 9 });
    expect(AGE_RULE['90plus']).toEqual({ min: 90, max: null });
    expect(AGE_RULE.open).toEqual({ min: null, max: null });
  });
});

describe('ageCategoryOf', () => {
  it('sem faixa gravada é Open', () => {
    expect(ageCategoryOf({})).toMatchObject({ id: 'open', min: null, max: null, custom: false });
    expect(isOpenAge({})).toBe(true);
  });
  it('faixa do catálogo', () => {
    expect(ageCategoryOf({ age_category: '50plus' })).toMatchObject({ label: '50+', min: 50, max: null });
    expect(ageCategoryText({ age_category: 'u19' })).toBe(AGE_CATEGORY_LABELS.u19);
  });
  it('linha própria usa a fotografia gravada', () => {
    const m = { age_category: CUSTOM_AGE, age_label: 'Master 55', age_min: 55, age_max: 64 };
    expect(ageCategoryOf(m)).toEqual({ id: CUSTOM_AGE, label: 'Master 55', min: 55, max: 64, custom: true });
    expect(ageCategoryKey(m)).toBe('custom:master 55');
    expect(ageCountsForFederation(m)).toBe(false);
  });
  it('linha própria inválida nunca barra ninguém', () => {
    expect(ageCategoryOf({ age_category: CUSTOM_AGE, age_label: 'X', age_min: 60, age_max: 50 })).toMatchObject({ min: null, max: null });
    expect(ageCategoryOf({ age_category: CUSTOM_AGE, age_min: 'abc' })).toMatchObject({ min: null, max: null });
  });
  it('id desconhecido aparece como foi gravado', () => {
    expect(ageCategoryLabel('sub-7')).toBe('sub-7');
    expect(ageCategoryOf({ age_category: 'sub-7' })).toMatchObject({ min: null, max: null });
  });
});

describe('ageCategoryFields (o que a modalidade grava)', () => {
  it('faixa do catálogo grava só o id', () => {
    expect(ageCategoryFields({ age_category: '35plus', age_label: 'x' })).toEqual({ age_category: '35plus' });
    expect(ageCategoryFields({})).toEqual({ age_category: AGE_CATEGORY.OPEN });
  });
  it('linha própria grava nome e regra', () => {
    expect(ageCategoryFields({ age_category: CUSTOM_AGE, age_label: ' Sub 8 ', age_max: '7' }))
      .toEqual({ age_category: CUSTOM_AGE, age_label: 'Sub 8', age_min: null, age_max: 7 });
  });
  it('linha própria sem nome, sem regra ou invertida vira Open', () => {
    expect(ageCategoryFields({ age_category: CUSTOM_AGE, age_min: 10 })).toEqual({ age_category: 'open' });
    expect(ageCategoryFields({ age_category: CUSTOM_AGE, age_label: 'A' })).toEqual({ age_category: 'open' });
    expect(ageCategoryFields({ age_category: CUSTOM_AGE, age_label: 'A', age_min: 30, age_max: 20 })).toEqual({ age_category: 'open' });
  });
});

describe('ageCategoryChoices', () => {
  it('oferece a lista padrão, com a regra ao lado', () => {
    const opts = ageCategoryChoices();
    expect(opts.map((o) => o.value)).toEqual(DEFAULT_AGE_LIST);
    expect(opts[1].hint).toBe(ageRuleText({ max: 18 }));
  });
  it('a faixa que a modalidade já tem entra sempre', () => {
    expect(ageCategoryChoices({ current: { age_category: '40plus' } }).map((o) => o.value)).toContain('40plus');
    const proprio = ageCategoryChoices({ current: { age_category: CUSTOM_AGE, age_label: 'Sub 8', age_max: 7 } });
    expect(proprio.at(-1)).toMatchObject({ value: CUSTOM_AGE, label: 'Sub 8' });
  });
});

describe('como a idade é contada (tournaments.age_ref)', () => {
  const now = new Date(2026, 4, 10);
  it('ausente = na inscrição', () => {
    expect(ageRefOf({})).toBe(AGE_REF.TODAY);
    expect(ageReferenceDate({}, now)).toBe(now);
    expect(ageReferenceText({}, now)).toBe('');
  });
  it('no ano = 31/12 do ano do torneio', () => {
    const d = ageReferenceDate({ age_ref: 'dec31', starts_at: '2027-03-14' }, now);
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2027, 11, 31]);
    expect(ageReferenceText({ age_ref: 'dec31', starts_at: '2027-03-14' }, now)).toContain('31/12/2027');
  });
  it('sem data de início, vale o ano de agora', () => {
    expect(ageReferenceDate({ age_ref: 'dec31' }, now).getFullYear()).toBe(2026);
  });
  it('normaliza o valor gravado', () => {
    expect(normalizeAgeRef('dec31')).toBe('dec31');
    expect(normalizeAgeRef('event')).toBe('today');
    expect(normalizeAgeRef(undefined)).toBe('today');
  });
});
