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

const LOGO = 'https://firebasestorage.googleapis.com/v0/b/proj.appspot.com/o/uploads%2Fdono%2Fpatrocinio%2Flogo.png?alt=media&token=1';

const ENTRADAS = [
  { name: 'Banco', type: 'sponsor', status: 'closed', show_public: true, presents: 'event', logo_url: LOGO, contact: { site: 'https://banco.com' } },
  { name: 'Loja Nova', type: 'sponsor', status: 'proposal', show_public: true },
  { name: 'Rede', type: 'supporter', status: 'finished', show_public: true, presents: 'modality', modality_id: 'm1' },
  { name: 'Rede', type: 'supporter', presents: 'modality' },
  { name: 'Rádio Q', type: 'media', status: 'delivered', show_public: true, presents: 'court', court: 'Quadra 1' },
  { name: 'Q', type: 'sponsor', presents: 'court' },
  { name: 'L', type: 'sponsor', logo_url: 'https://evil.com/x.png' },
  { name: 'Fornece', type: 'supplier', status: 'closed', show_public: true, presents: 'event', logo_url: LOGO },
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
    expect(c.PARTNER_PUBLIC_TYPES).toEqual(s.PUBLIC_TYPES);
    expect(c.PARTNER_PRESENTS).toEqual(s.PRESENTS);
    expect(c.PARTNER_PUBLIC_STATUS).toEqual(s.PUBLIC_STATUS);
    expect(Object.keys(c.PARTNER_PRESENTS_LABELS)).toEqual(s.PRESENTS);
    expect(c.PARTNER_SEGMENT_TYPES).toEqual(s.SEGMENT_TYPES);
  });

  it('mesmas cotas de patrocínio e a categoria do fornecedor (docs/65 §8.5)', () => {
    const casos = [
      [{ name: 'Master', amount_cents: 500000, counterparts: ['Logo na camiseta', { text: 'Faixa na quadra central' }, ''] }, { name: 'Ouro', id: 't9' }],
      [{ name: 'Ouro' }, { name: 'ouro' }],
      [{ name: 'x' }],
      [{ name: 'Prata', counterparts: ['ok'] }],
      [{ name: 'Prata', counterparts: Array.from({ length: 11 }, (_, i) => `Item ${i}`) }],
      Array.from({ length: 11 }, (_, i) => ({ name: `Cota ${i}` })),
      'nada',
    ];
    casos.forEach((x) => expect(c.normalizeTiers(x)).toEqual(s.normalizeTiers(x)));
    const vazio = { size: 'md', card: false, description: '', image_url: '', link_url: '', offer: false, slots: 0, show_price: false };
    expect(s.normalizeTiers(casos[0]).value).toEqual([
      { id: 't1', name: 'Master', amount_cents: 500000, counterparts: ['Logo na camiseta', 'Faixa na quadra central'], ...vazio },
      { id: 't9', name: 'Ouro', amount_cents: 0, counterparts: [], ...vazio },
    ]);
    expect(s.normalizeTiers(casos[1]).error).toMatch(/mesmo nome/);
    const forn = { name: 'Gráfica', type: 'supplier', segment: 'Camisetas' };
    expect(c.normalizePartner(forn)).toEqual(s.normalizePartner(forn));
    expect(s.normalizePartner(forn).value.segment).toBe('Camisetas');
    expect(s.normalizePartner({ ...forn, type: 'sponsor' }).value.segment).toBe('');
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
    expect(c.publicSponsors(lista)).toEqual(s.publicSponsors(lista));
    // Só o acordo fechado, marcado e do tipo de vitrine; quem apresenta o evento vem primeiro.
    expect(s.publicSponsors(lista).map((x) => [x.name, x.presents, x.modality_id, x.court])).toEqual([
      ['Banco', 'event', '', ''], ['Rede', 'modality', 'm1', ''], ['Rádio Q', 'court', '', 'Quadra 1'],
    ]);
    expect(s.publicSponsors(lista)[0]).toMatchObject({ logo_url: LOGO, link: 'https://banco.com' });
    expect(Object.keys(s.publicSponsors(lista)[0])).not.toContain('contact');
  });

  it('mesmas imagens, descrição, link, ordem por cota e cotas à venda (docs/65 §5.5)', () => {
    const BANNER = LOGO.replace('logo.png', 'banner.jpg');
    const casos = [
      { name: 'Marca', type: 'sponsor', banner_url: BANNER, banner_alt: '  Faixa  azul ', screen_url: BANNER, description: 'Linha 1  \r\n\r\n\r\n  Linha 2', link_url: 'https://marca.com/promo', link_label: 'Ver ofertas' },
      { name: 'Marca', type: 'sponsor', banner_url: 'https://evil.com/b.png' },
      { name: 'Marca', type: 'sponsor', screen_url: 'https://evil.com/b.png' },
      { name: 'Marca', type: 'sponsor', link_url: 'http://marca.com' },
      { name: 'Marca', type: 'supplier', banner_url: BANNER, description: 'x', link_url: 'https://a.com' },
    ];
    casos.forEach((e) => expect(c.normalizePartner(e)).toEqual(s.normalizePartner(e)));
    expect(s.normalizePartner(casos[0]).value).toMatchObject({
      banner_alt: 'Faixa azul', description: 'Linha 1\n\nLinha 2', link_url: 'https://marca.com/promo', link_label: 'Ver ofertas',
    });
    expect(s.normalizePartner(casos[1]).error).toMatch(/banner/);
    expect(s.normalizePartner(casos[2]).error).toMatch(/telão/);
    expect(s.normalizePartner(casos[3]).error).toMatch(/https/);
    expect(s.normalizePartner(casos[4]).value).toMatchObject({ banner_url: '', description: '', link_url: '' });

    const cotas = s.normalizeTiers([
      { name: 'Master', size: 'xl', card: true, offer: true, slots: 1, show_price: true, amount_cents: 500000, description: 'A maior', image_url: LOGO, link_url: 'https://wa.me/5551999', counterparts: ['Nome na quadra'] },
      { name: 'Ouro', size: 'lg', offer: true, slots: 3 },
      { name: 'Apoio', size: 'gigante', offer: false },
    ]).value;
    expect(c.normalizeTiers(cotas)).toEqual(s.normalizeTiers(cotas));
    expect(cotas.map((x) => x.size)).toEqual(['xl', 'lg', 'md']);
    expect(s.normalizeTiers([{ name: 'X1', image_url: 'https://evil.com/a.png' }]).error).toMatch(/imagem da cota/);
    expect(s.normalizeTiers([{ name: 'X1', link_url: 'ftp://a' }]).error).toMatch(/link da cota/);
    expect(c.normalizeTiers([{ name: 'X1', link_url: 'ftp://a' }])).toEqual(s.normalizeTiers([{ name: 'X1', link_url: 'ftp://a' }]));

    const parceiros = [
      { id: 'a', name: 'Zeta', type: 'sponsor', status: 'closed', show_public: true, tier: 'ouro' },
      { id: 'b', name: 'Alfa', type: 'sponsor', status: 'closed', show_public: true },
      { id: 'c', name: 'Beta', type: 'sponsor', status: 'finished', show_public: true, tier: 'Master', logo_url: LOGO },
      { id: 'd', name: 'Gama', type: 'sponsor', status: 'closed', show_public: true, tier: 'Ouro', presents: 'event' },
      { id: 'e', name: 'Sem vitrine', type: 'sponsor', status: 'closed', tier: 'Ouro' },
      { id: 'f', name: 'Conversa', type: 'sponsor', status: 'talking', show_public: true, tier: 'Ouro' },
    ];
    expect(c.publicSponsors(parceiros, cotas)).toEqual(s.publicSponsors(parceiros, cotas));
    // Quem apresenta o evento primeiro; depois a ordem das cotas; sem cota por último.
    expect(s.publicSponsors(parceiros, cotas).map((x) => [x.name, x.tier, x.size, x.card])).toEqual([
      ['Gama', 'Ouro', 'xl', false], ['Beta', 'Master', 'xl', true], ['Zeta', 'Ouro', 'lg', false], ['Alfa', '', 'md', false],
    ]);
    expect(c.publicTierOffers(cotas, parceiros)).toEqual(s.publicTierOffers(cotas, parceiros));
    // Master: 1 vaga, já fechada; Ouro: 3 vagas, 3 fechados (com e sem vitrine), conversa não conta.
    expect(s.publicTierOffers(cotas, parceiros).map((x) => [x.name, x.slots, x.left, x.price_cents])).toEqual([
      ['Master', 1, 0, 500000], ['Ouro', 3, 0, 0],
    ]);
  });
});
