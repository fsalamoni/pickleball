import { describe, it, expect } from 'vitest';
import { splitPartnerInstallments, partnerCategory, normalizePartner, mergePartnerEdit } from './partners.js';

describe('parceiros: parcelas e regras da tela', () => {
  it('divide o total em parcelas mensais, o resto na primeira, sem passar do fim do mês', () => {
    const p = splitPartnerInstallments(100001, 3, '2026-01-31');
    expect(p.map((x) => x.due)).toEqual(['2026-01-31', '2026-02-28', '2026-03-31']);
    expect(p.map((x) => x.amount_cents)).toEqual([33335, 33333, 33333]);
    expect(p.reduce((s, x) => s + x.amount_cents, 0)).toBe(100001);
    expect(splitPartnerInstallments(0, 3, '2026-01-31')).toEqual([]);
    expect(splitPartnerInstallments(100, 99, '2026-01-01')).toHaveLength(24);
  });

  it('a categoria segue o sentido do dinheiro', () => {
    expect(partnerCategory('receive', 'sponsor')).toBe('sponsorship');
    expect(partnerCategory('pay', 'supplier', 'sponsorship')).toBe('balls');
    expect(partnerCategory('none', 'media', 'shirts')).toBe('');
  });

  it('parcela paga não muda numa edição', () => {
    const { value } = normalizePartner({ name: 'Loja', type: 'sponsor', installments: [{ id: 'p1', due: '2026-12-01', amount_cents: 100 }] });
    const salvo = { ...value, installments: [{ ...value.installments[0], paid_at: '2026-12-02', paid_by: 'a' }] };
    const r = mergePartnerEdit(salvo, { ...value, installments: [{ id: 'p1', due: '2026-12-01', amount_cents: 5 }] });
    expect(r.error).toMatch(/desfaça/);
    const ok = mergePartnerEdit(salvo, { ...value, notes: 'oi' });
    expect(ok.value.installments[0]).toMatchObject({ paid_at: '2026-12-02', paid_by: 'a', amount_cents: 100 });
  });
});
