/**
 * PARIDADE cliente × servidor da PREMIAÇÃO do torneio (docs/65 §11): o que a
 * tela confere antes de enviar e mostra é a mesma régua que o servidor grava.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import * as c from '@/modules/tournament/domain/awards.js';

const require = createRequire(import.meta.url);
const s = require('./tournamentAwardsPolicy.js');

const OPCOES = { modalityIds: ['m1', 'm2'], partnerIds: ['pa1'] };
const ENTRADAS = [
  { kind: 'medal', place: '1', modality_id: 'm1', qty: 2, unit_cents: 1500, show_public: true },
  { kind: 'trophy', place: '2', qty: '3', unit_cents: 4000.9, status: 'ready', due: '2026-12-20' },
  { kind: 'money', place: '1', qty: 1, unit_cents: 50000, show_public: true, notes: '  Pix no pódio  ' },
  { kind: 'money', place: '1', qty: 1 },
  { kind: 'kit', place: 'all', qty: 40, source: 'partner', partner_id: 'pa1', name: '  Kit   do atleta ' },
  { kind: 'kit', place: 'all', qty: 40, source: 'partner' },
  { kind: 'gift', place: '', qty: 5, source: 'partner', partner_id: 'zz' },
  { kind: 'gift', place: '', qty: 5, source: 'own', unit_cents: 900 },
  { kind: 'medal', place: '1', modality_id: 'm9', qty: 2 },
  { kind: 'medal', place: '7', qty: 2 },
  { kind: 'xpto', place: '1', qty: 2 },
  { kind: 'medal', place: '3', qty: 0 },
  { kind: 'medal', place: '3', qty: 999999, due: '2026-13-40', status: 'perdido' },
  {},
  null,
];

describe('paridade: premiação do torneio', () => {
  it('mesmas listas e limites', () => {
    expect(c.AWARD_KINDS).toEqual(s.KINDS);
    expect(c.AWARD_PLACES).toEqual(s.PLACES);
    expect(c.AWARD_SOURCES).toEqual(s.SOURCES);
    expect(c.AWARD_STATUS).toEqual(s.STATUS);
    expect(c.AWARD_LIMITS).toEqual(s.LIMITS);
    expect(Object.keys(c.AWARD_KIND_LABELS)).toEqual(s.KINDS);
    expect(Object.keys(c.AWARD_SOURCE_LABELS)).toEqual(s.SOURCES);
    expect(Object.keys(c.AWARD_STATUS_LABELS)).toEqual(s.STATUS);
  });

  it('normalizeAward igual nos dois lados (com e sem o que existe)', () => {
    ENTRADAS.forEach((e) => {
      expect(c.normalizeAward(e, OPCOES)).toEqual(s.normalizeAward(e, OPCOES));
      expect(c.normalizeAward(e)).toEqual(s.normalizeAward(e));
    });
  });

  it('custo e vitrine pública iguais; a vitrine não leva custo, origem nem anotação', () => {
    const itens = ENTRADAS.map((e, i) => s.normalizeAward(e, OPCOES).value && { ...s.normalizeAward(e, OPCOES).value, id: `a${i}` }).filter(Boolean);
    itens.forEach((a) => expect(c.awardCost(a)).toBe(s.awardCost(a)));
    expect(c.publicAwards(itens)).toEqual(s.publicAwards(itens));
    s.publicAwards(itens).forEach((p) => {
      expect(p).not.toHaveProperty('unit_cents');
      expect(p).not.toHaveProperty('source');
      expect(p).not.toHaveProperty('notes');
    });
  });

  it('previsão nas contas: só o que a organização paga e ainda falta comprar', () => {
    const itens = [
      { id: 'a', kind: 'medal', name: 'Medalha', qty: 2, unit_cents: 1500, source: 'buy', status: 'todo', modality_id: 'm1' },
      { id: 'b', kind: 'money', name: 'Prêmio', qty: 1, unit_cents: 50000, source: 'buy', status: 'todo', due: '2026-12-01' },
      { id: 'c', kind: 'trophy', name: 'Troféu', qty: 1, unit_cents: 9000, source: 'buy', status: 'ready' },
      { id: 'd', kind: 'kit', name: 'Kit', qty: 40, unit_cents: 3000, source: 'partner', status: 'todo' },
    ];
    const l = s.accountEntries(itens, '2026-12-20');
    expect(l.map((x) => [x.id, x.category, x.date, x.amount_cents, x.planned, x.auto, x.modality_id])).toEqual([
      ['award:b', 'other_expense', '2026-12-01', 50000, true, 'award_planned', undefined],
      ['award:a', 'trophies', '2026-12-20', 3000, true, 'award_planned', 'm1'],
    ]);
    expect(s.accountEntries(itens, '')).toHaveLength(1);
  });
});
