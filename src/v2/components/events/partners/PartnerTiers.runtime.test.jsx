/**
 * Cotas de patrocínio e categoria do fornecedor (docs/65 §8.5): a cota
 * escolhida copia as contrapartidas que faltam; as cotas são salvas pelo
 * servidor com a régua de `normalizeTiers`.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/modules/tournament/hooks/useTournament', () => ({ useModalities: () => ({ data: [] }) }));

const { default: PartnerDialog } = await import('./PartnerDialog');
const { default: TiersDialog } = await import('./TiersDialog');

const TIERS = [{ id: 't1', name: 'Master', amount_cents: 300000, counterparts: ['Nome no evento', 'Logo na camiseta'] }];
const mutate = vi.fn();
let container, root;
beforeEach(() => { mutate.mockClear(); container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); });
afterEach(() => { act(() => root.unmount()); container.remove(); });
const botao = (texto) => [...document.querySelectorAll('button')].find((b) => b.textContent.includes(texto));
const digitar = (el, v) => {
  const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set;
  set.call(el, v);
  el.dispatchEvent(new Event('input', { bubbles: true }));
};

describe('cotas de patrocínio', () => {
  it('a cota escolhida copia as contrapartidas que faltam, sem repetir', async () => {
    const parceiro = { id: 'p1', name: 'Banco', type: 'sponsor', status: 'talking', money: 'receive', tier: 'master', installments: [], counterparts: [{ id: 'c1', text: 'Logo na camiseta', due: '' }] };
    await act(async () => {
      root.render(<PartnerDialog parceiro={parceiro} responsaveis={[{ uid: 'org', name: 'Você' }]} acao={{ mutate, isPending: false }} fechadas={false} tiers={TIERS} onClose={() => {}} />);
    });
    await act(async () => { botao('Usar o valor e as contrapartidas da cota').click(); });
    const textos = [...document.querySelectorAll('input')].map((i) => i.value);
    expect(textos.filter((v) => v === 'Logo na camiseta')).toHaveLength(1);
    expect(textos).toContain('Nome no evento');
    expect(textos).toContain('3000,00');
  });

  it('o fornecedor tem categoria própria e não tem cota', async () => {
    await act(async () => {
      root.render(<PartnerDialog parceiro={{ id: 'p2', name: 'Gráfica', type: 'supplier', money: 'pay', installments: [], counterparts: [] }} responsaveis={[]} acao={{ mutate, isPending: false }} fechadas={false} tiers={TIERS} segmentos={['Camisetas']} onClose={() => {}} />);
    });
    expect(document.body.textContent).toContain('Categoria (opcional)');
    expect(botao('Usar o valor')).toBeUndefined();
    expect([...document.querySelectorAll('datalist option')].map((o) => o.value)).toContain('Camisetas');
  });

  it('salvar as cotas manda a lista ao servidor; nome repetido é recusado na tela', async () => {
    await act(async () => { root.render(<TiersDialog tiers={TIERS} partners={[{ id: 'a', tier: 'Master', status: 'closed', installments: [{ amount_cents: 300000 }] }]} acao={{ mutate, isPending: false }} onClose={() => {}} />); });
    expect(document.body.textContent).toContain('1 patrocinador(es) nesta cota');
    await act(async () => { botao('Cota').click(); });
    const nomes = [...document.querySelectorAll('input')].filter((i) => i.id.endsWith('n1'));
    await act(async () => { digitar(nomes[0], 'master'); });
    await act(async () => { botao('Salvar cotas').click(); });
    expect(mutate).not.toHaveBeenCalled();
    await act(async () => { digitar(nomes[0], 'Ouro'); });
    await act(async () => { botao('Salvar cotas').click(); });
    expect(mutate).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'partner_tiers_save', tiers: [expect.objectContaining({ id: 't1', name: 'Master', amount_cents: 300000 }), expect.objectContaining({ name: 'Ouro' })] }),
      expect.anything(),
    );
  });
});
