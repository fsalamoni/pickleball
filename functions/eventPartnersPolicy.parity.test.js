/**
 * PARIDADE cliente × servidor dos PARCEIROS do evento (docs/65 §5): o que a
 * tela confere antes de enviar e mostra no resumo é a mesma régua que o
 * servidor aplica, e as parcelas que entram nas contas saem iguais.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import * as c from '@/modules/events/domain/partners.js';

const require = createRequire(import.meta.url);
const s = require('./eventPartnersPolicy.js');

const ENTRADAS = [
  {},
  { name: '  ' },
  { name: 'Loja', type: 'xpto' },
  { name: 'Loja', type: 'sponsor', status: 'closed', tier: 'Ouro', contact: { email: 'A@B.COM', phone: '51 9' },
    installments: [{ due: '2026-12-01', amount_cents: 1000 }, { due: '2027-01-01', amount_cents: 2500.7 }],
    counterparts: [{ text: 'Logo', due: '2026-12-10' }, { text: 'Faixa na quadra' }] },
  { name: 'Loja', type: 'sponsor', counterparts: [{ text: '' }] },
  { name: 'Loja', type: 'sponsor', contact: { email: 'nao-e-email', site: 'http://x.com' } },
  { name: 'Loja', type: 'sponsor', contact: { site: 'http://x.com' } },
  { name: 'Gráfica', type: 'supplier', money: 'pay', category: 'shirts', responsible_uid: 'dono' },
  { name: 'Gráfica', type: 'supplier', money: 'pay', category: 'sponsorship' },
  { name: 'Rádio', type: 'media', money: 'in_kind', installments: [{ due: '2026-12-01', amount_cents: 10 }] },
  { name: 'X', installments: [{ due: '2026-13-40', amount_cents: 10 }] },
  { name: 'X', installments: [{ due: '2026-12-01', amount_cents: 0 }] },
  { name: 'X', installments: Array.from({ length: 25 }, () => ({ due: '2026-12-01', amount_cents: 1 })) },
];

describe('paridade: parceiros do evento', () => {
  it('mesmas listas e limites', () => {
    expect(c.PARTNER_TYPES).toEqual(s.TYPES);
    expect(c.PARTNER_STATUS).toEqual(s.STATUS);
    expect(c.PARTNER_MONEY).toEqual(s.MONEY);
    expect(c.PARTNER_DEFAULT_MONEY).toEqual(s.DEFAULT_MONEY);
    expect(c.PARTNER_DEFAULT_CATEGORY).toEqual(s.DEFAULT_CATEGORY);
    expect(c.PARTNER_INCOME_CATEGORIES).toEqual(s.INCOME_CATEGORIES);
    expect(c.PARTNER_EXPENSE_CATEGORIES).toEqual(s.EXPENSE_CATEGORIES);
    expect(c.PARTNER_LIMITS).toEqual(s.LIMITS);
    expect(Object.keys(c.PARTNER_TYPE_LABELS)).toEqual(s.TYPES);
    expect(Object.keys(c.PARTNER_STATUS_LABELS)).toEqual(s.STATUS);
    expect(Object.keys(c.PARTNER_MONEY_LABELS)).toEqual(s.MONEY);
  });

  it('mesma normalização, edição, situação, resumo e lançamentos', () => {
    const opts = { responsaveis: ['dono'] };
    const salvos = [];
    ENTRADAS.forEach((e) => {
      const a = c.normalizePartner(e, opts);
      const b = s.normalizePartner(e, opts);
      expect(a).toEqual(b);
      if (b.value) salvos.push({ id: `p${salvos.length}`, ...b.value });
    });
    expect(salvos.length).toBeGreaterThan(2);
    const base = salvos.find((p) => p.installments?.length === 2);
    const pago = { ...base, installments: base.installments.map((x, i) => (i ? x : { ...x, paid_at: '2026-12-02', paid_by: 'dono' })) };
    const recusado = { ...base, id: 'rec', status: 'declined' };
    const lista = [pago, recusado, ...salvos];
    lista.forEach((p) => {
      expect(c.partnerState(p, '2026-12-16')).toEqual(s.partnerState(p, '2026-12-16'));
      expect(c.mergePartnerEdit(p, { ...p, notes: 'x' })).toEqual(s.mergePartnerEdit(p, { ...p, notes: 'x' }));
    });
    expect(c.partnersSummary(lista, '2026-12-16')).toEqual(s.partnersSummary(lista, '2026-12-16'));
    expect(c.partnerAccountEntries(lista)).toEqual(s.accountEntries(lista));
    expect(s.accountEntries([pago]).map((x) => x.auto)).toEqual(['partner', 'partner_planned']);
  });
});
