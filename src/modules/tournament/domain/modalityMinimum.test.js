import { describe, it, expect } from 'vitest';
import {
  normalizeMinimumPlan, effectiveMinimum, mergeBlockers, mergeSuggestions, planMinimum,
  countByModality, isModalityClosed, canUndoMerge,
} from './modalityMinimum.js';

const regs = (modality_id, n, status = 'confirmed') => Array.from({ length: n }, (_, i) => ({ id: `${modality_id}_${status}_${i}`, modality_id, status }));
const mod = (id, extra = {}) => ({ id, name: id, format: 'doubles', gender_category: 'female', age_category: 'open', max_entries: 16, ...extra });

describe('plano do mínimo', () => {
  it('normaliza e só guarda destinos quando a ação é juntar', () => {
    expect(normalizeMinimumPlan(null)).toBeNull();
    const p = normalizeMinimumPlan({ count: '4', action: 'merge', targets: ['a', 'a', 'b', 'x/y'], auto: true });
    expect(p).toEqual({ count: 4, action: 'merge', targets: ['a', 'b'], only_if_target_below: false, respect_capacity: true, fallback: 'ask', auto: true });
    expect(normalizeMinimumPlan({ action: 'keep', targets: ['a'], auto: true })).toMatchObject({ targets: [], auto: false });
    expect(normalizeMinimumPlan({ action: 'bobagem', count: 1 })).toMatchObject({ action: 'ask', count: null });
  });

  it('o plano vence o padrão; número em branco usa o do padrão', () => {
    const padrao = { format_rule: { snapshot: { minimum: { count: 4, action: 'cancel', auto: true } } } };
    expect(effectiveMinimum(padrao)).toMatchObject({ count: 4, action: 'cancel', auto: true, source: 'pattern' });
    expect(effectiveMinimum({ ...padrao, minimum_plan: { action: 'merge', targets: ['b'] } })).toMatchObject({ count: 4, action: 'merge', source: 'plan' });
    expect(effectiveMinimum({ minimum_plan: { action: 'cancel' } })).toBeNull();
    expect(effectiveMinimum({})).toBeNull();
  });
});

describe('quem pode receber a junção', () => {
  it('gênero e idade aceitam só o mais abrangente', () => {
    const f50 = mod('f50', { age_category: '50plus' });
    expect(mergeBlockers(f50, mod('f35', { age_category: '35plus' }))).toEqual([]);
    expect(mergeBlockers(mod('f35', { age_category: '35plus' }), f50)).toEqual(['age']);
    expect(mergeBlockers(f50, mod('masc', { gender_category: 'male' }))).toEqual(['gender']);
    expect(mergeBlockers(f50, mod('aberta', { gender_category: 'open' }))).toEqual([]);
    expect(mergeBlockers(f50, mod('mista', { gender_category: 'mixed' }))).toEqual(['gender']);
  });

  it('esporte, tipo, destino fechado ou jogado barram', () => {
    const a = mod('a');
    expect(mergeBlockers(a, mod('b', { sport: 'padel' }))).toEqual(['sport']);
    expect(mergeBlockers(a, mod('b', { format: 'singles' }))).toEqual(['kind']);
    expect(mergeBlockers(a, mod('b', { closed: { kind: 'cancelled' } }))).toEqual(['closed']);
    expect(mergeBlockers(a, mod('b'), { played: ['b'] })).toEqual(['played']);
    expect(mergeBlockers(a, a)).toEqual(['same']);
  });

  it('sugere o mais abrangente primeiro', () => {
    const lista = [mod('f35', { age_category: '35plus' }), mod('aberta', { gender_category: 'open' }), mod('masc', { gender_category: 'male' })];
    expect(mergeSuggestions(mod('f50', { age_category: '50plus' }), lista, {}).map((m) => m.id)).toEqual(['aberta', 'f35']);
  });
});

describe('planMinimum', () => {
  it('conta só as inscrições vivas', () => {
    expect(countByModality([...regs('a', 2), ...regs('a', 1, 'pending_payment'), ...regs('a', 3, 'cancelled'), ...regs('a', 1, 'waitlist')])).toEqual({ a: 3 });
  });

  it('juntar no primeiro destino que cumpre as condições, somando no destino', () => {
    const f50 = mod('f50', { age_category: '50plus', minimum_plan: { count: 4, action: 'merge', targets: ['cheia', 'f35'], auto: true } });
    const cheia = mod('cheia', { max_entries: 10 });
    const f35 = mod('f35', { age_category: '35plus' });
    const plano = planMinimum({ modalities: [f50, cheia, f35], registrations: [...regs('f50', 3), ...regs('cheia', 9), ...regs('f35', 6)] });
    expect(plano).toEqual([{ id: 'f50', name: 'f50', count: 3, min: 4, action: 'merge', target: 'f35', target_name: 'f35', total: 9, auto: true, reason: 'plan' }]);
  });

  it('juntar entre si: as duas abaixo viram uma só, sem voltar', () => {
    const plano = { count: 4, action: 'merge', only_if_target_below: true };
    const f50 = mod('f50', { age_category: '50plus', minimum_plan: { ...plano, targets: ['f35'] } });
    const f35 = mod('f35', { age_category: '35plus', minimum_plan: { ...plano, targets: ['f50'] } });
    const r = planMinimum({ modalities: [f50, f35], registrations: [...regs('f50', 2), ...regs('f35', 3)] });
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ id: 'f50', action: 'merge', target: 'f35', total: 5 });
  });

  it('só se o destino também precisar: destino cheio de gente cai na segunda ação', () => {
    const f50 = mod('f50', { age_category: '50plus', minimum_plan: { count: 4, action: 'merge', targets: ['f35'], only_if_target_below: true, fallback: 'cancel', auto: true } });
    const r = planMinimum({ modalities: [f50, mod('f35', { age_category: '35plus', minimum_plan: { count: 4 } })], registrations: [...regs('f50', 2), ...regs('f35', 8)] });
    expect(r[0]).toMatchObject({ action: 'cancel', reason: 'no_target', auto: true, target: null });
  });

  it('sem destino na lista, sugere e a organização confirma', () => {
    const f50 = mod('f50', { age_category: '50plus', minimum_plan: { count: 4, action: 'merge', auto: true } });
    const r = planMinimum({ modalities: [f50, mod('aberta', { gender_category: 'open' })], registrations: regs('f50', 1) });
    expect(r[0]).toMatchObject({ action: 'merge', target: 'aberta', reason: 'suggested', auto: false });
  });

  it('fora da conta: fechada, com jogo, mantida, acima do mínimo ou "jogar assim mesmo"', () => {
    const base = { minimum_plan: { count: 4, action: 'cancel' } };
    const r = planMinimum({
      modalities: [
        mod('fechada', { ...base, closed: { kind: 'merged' } }),
        mod('jogada', base),
        mod('mantida', { ...base, minimum_ack: { at_ms: 1 } }),
        mod('cheia', base),
        mod('assim', { minimum_plan: { count: 4, action: 'keep' } }),
        mod('cancela', base),
      ],
      registrations: [...regs('cheia', 4), ...regs('cancela', 1)],
      played: ['jogada'],
    });
    expect(r.map((x) => x.id)).toEqual(['cancela']);
  });

  it('modalidade fechada e desfazer', () => {
    expect(isModalityClosed({ closed: { kind: 'cancelled' } })).toBe(true);
    expect(isModalityClosed({})).toBe(false);
    expect(canUndoMerge({ id: 'j1' }, { played: [], destinationId: 'd' })).toBe(true);
    expect(canUndoMerge({ id: 'j1' }, { played: ['d'], destinationId: 'd' })).toBe(false);
    expect(canUndoMerge({ id: 'j1', undone_at_ms: 5 }, { destinationId: 'd' })).toBe(false);
  });
});
