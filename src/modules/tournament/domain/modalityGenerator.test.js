import { describe, expect, it } from 'vitest';
import { GENERATOR_MAX, generateModalities, generatedName } from './modalityGenerator.js';

const F = [{ value: 'singles', label: 'Simples' }, { value: 'doubles', label: 'Duplas' }];
const G = [{ value: 'male', label: 'Masculino' }, { value: 'mixed', label: 'Misto' }];
const A = [{ value: 'open', label: 'Open' }, { value: 'custom:l1', label: '75+' }];
const L = [{ value: 'intermediate', label: 'Intermediário' }, { value: 'other:n1', label: 'Série A' }];
const ctx = {
  ageList: ['open', { key: 'l1', label: '75+', min: 75, max: null }],
  levelList: ['intermediate', { key: 'n1', label: 'Série A' }],
};

describe('generateModalities', () => {
  it('combina os eixos, pula simples misto e nomeia sem "Open" de idade', () => {
    const { rows, skipped } = generateModalities({ formats: F, genders: G, ages: A, levels: L }, ctx);
    expect(skipped).toBe(4);
    expect(rows).toHaveLength(12);
    expect(rows[0].name).toBe('Simples Masculino Intermediário');
    const custom = rows.find((r) => r.key === 'doubles|mixed|custom:l1|other:n1');
    expect(custom.name).toBe('Duplas Misto 75+ Série A');
    expect(custom.fields).toMatchObject({
      format: 'doubles', gender_category: 'mixed', age_category: 'custom', age_label: '75+', age_min: 75,
      skill_level: 'other', level_label: 'Série A',
    });
  });
  it('marca o que já existe com o mesmo nome', () => {
    const { rows } = generateModalities(
      { formats: [F[1]], genders: [G[0]], ages: [A[0]], levels: [L[0]] },
      { ...ctx, existingNames: ['  duplas masculino INTERMEDIÁRIO '] },
    );
    expect(rows[0].duplicate).toBe(true);
  });
  it('limita a quantidade e avisa', () => {
    const muitos = Array.from({ length: 70 }, (_, i) => ({ value: `l${i}`, label: `N${i}` }));
    const r = generateModalities({ formats: [F[1]], genders: [G[0]], ages: [A[0]], levels: muitos }, ctx);
    expect(r.rows).toHaveLength(GENERATOR_MAX);
    expect(r.tooMany).toBe(true);
  });
  it('sem escolha em algum eixo, nada sai', () => {
    expect(generateModalities({ formats: F, genders: G, ages: [], levels: L }, ctx).rows).toEqual([]);
  });
  it('nome digitado vence; vazio volta ao sugerido', () => {
    expect(generatedName({ name: 'A' }, '  B ')).toBe('B');
    expect(generatedName({ name: 'A' }, '   ')).toBe('A');
  });
});
