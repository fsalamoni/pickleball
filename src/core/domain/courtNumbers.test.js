import { describe, it, expect } from 'vitest';
import {
  parseCourtNumbers, normalizeCourtNumbers, courtNumberAt, courtsInUse, findCourtConflicts, courtNumbersText,
} from './courtNumbers.js';

describe('números das quadras', () => {
  it('lê lista, faixa e "e", na ordem digitada, sem repetir', () => {
    expect(parseCourtNumbers('3, 1').numbers).toEqual([3, 1]);
    expect(parseCourtNumbers('1-3').numbers).toEqual([1, 2, 3]);
    expect(parseCourtNumbers('2 e 5').numbers).toEqual([2, 5]);
    expect(parseCourtNumbers('4 4 4').numbers).toEqual([4]);
    expect(parseCourtNumbers([2, '7']).numbers).toEqual([2, 7]);
  });

  it('diz o que não entendeu em vez de engolir', () => {
    expect(parseCourtNumbers('3, central, 99')).toEqual({ numbers: [3], invalid: ['central', '99'] });
  });

  it('vazio grava null (vale 1…N)', () => {
    expect(normalizeCourtNumbers('')).toBeNull();
    expect(normalizeCourtNumbers(null)).toBeNull();
    expect(normalizeCourtNumbers('x')).toBeNull();
    expect(normalizeCourtNumbers('2,3')).toEqual([2, 3]);
    expect(courtNumbersText([2, 3])).toBe('2, 3');
  });

  it('a k-ésima quadra vira o número do local; sem lista, o próprio k', () => {
    expect(courtNumberAt([3, 4], 1)).toBe(3);
    expect(courtNumberAt([3, 4], 2)).toBe(4);
    // Além da lista (contagem maior que a lista antiga): o próprio k.
    expect(courtNumberAt([3, 4], 3)).toBe(3);
    expect(courtNumberAt(null, 2)).toBe(2);
    expect(courtsInUse(2, null)).toEqual([1, 2]);
    expect(courtsInUse(2, [5])).toEqual([5]);
  });

  it('conflito só com horário sobreposto E quadra em comum; encostar não conflita', () => {
    const h = (hh) => new Date(2026, 11, 12, hh).getTime();
    const itens = [
      { key: 'a', start: h(9), end: h(12), courts: [1], explicit: false },
      { key: 'b', start: h(9), end: h(12), courts: [1], explicit: false },
      { key: 'c', start: h(9), end: h(12), courts: [2], explicit: true },
      { key: 'd', start: h(12), end: h(14), courts: [1], explicit: true },
      { key: 'e', start: NaN, courts: [1] },
    ];
    const r = findCourtConflicts(itens);
    expect(r).toHaveLength(1);
    expect(r[0].a.key).toBe('a');
    expect(r[0].b.key).toBe('b');
    expect(r[0].courts).toEqual([1]);
    expect(r[0].explicit).toBe(false);
  });

  it('sem fim, vale até o fim do dia', () => {
    const h = (hh) => new Date(2026, 11, 12, hh).getTime();
    const r = findCourtConflicts([
      { key: 'manha', start: h(9), courts: [3] },
      { key: 'tarde', start: h(15), end: h(18), courts: [3] },
    ]);
    expect(r).toHaveLength(1);
  });
});
