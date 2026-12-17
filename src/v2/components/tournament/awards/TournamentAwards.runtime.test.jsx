/**
 * Premiação e brindes (docs/65 §11): a aba lista por modalidade com o custo
 * do que falta comprar, monta a sugestão em um envio só, e a página do
 * torneio mostra só o marcado — sem custo.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const mutate = vi.fn();
const ITENS = [
  { id: 'a1', kind: 'medal', name: 'Medalha · 1º lugar', modality_id: 'm1', place: '1', qty: 2, unit_cents: 1500, source: 'buy', partner_id: '', status: 'todo', due: '', show_public: true, notes: '' },
  { id: 'a2', kind: 'kit', name: 'Kit do atleta', modality_id: '', place: 'all', qty: 30, unit_cents: 0, source: 'partner', partner_id: 'pa1', status: 'ready', due: '', show_public: false, notes: '' },
];
vi.mock('@/modules/tournament/hooks/useTournamentAwards', () => ({
  useTournamentAwards: () => ({ isLoading: false, isError: false, data: { awards: ITENS } }),
  useTournamentAwardsAction: () => ({ mutate, isPending: false }),
}));
vi.mock('@/modules/events/hooks/useEventPartners', () => ({ useEventSuppliers: () => ({ lista: [{ id: 'pa1', name: 'Loja Sol' }], nomes: { pa1: 'Loja Sol' } }) }));

const { default: TournamentAwardsPanel } = await import('./TournamentAwardsPanel');
const { default: TournamentAwardsShowcase } = await import('./TournamentAwardsShowcase');

const MODS = [{ id: 'm1', name: 'Mista 4.0', format: 'doubles', stages: [{ type: 'knockout' }] }];
let container, root;
beforeEach(() => { mutate.mockClear(); container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); });
afterEach(() => { act(() => root.unmount()); container.remove(); });
const botao = (texto) => [...document.querySelectorAll('button')].find((b) => b.textContent.includes(texto));

describe('premiação do torneio', () => {
  it('lista por modalidade, diz quem dá e soma o custo só do que a organização paga', async () => {
    await act(async () => { root.render(<TournamentAwardsPanel tournament={{ id: 't1' }} modalities={MODS} />); });
    const texto = document.body.textContent;
    expect(texto).toContain('Mista 4.0');
    expect(texto).toContain('Torneio todo');
    expect(texto).toContain('Vem de Loja Sol');
    expect(texto).toMatch(/R\$\s?30,00/);
  });

  it('a sugestão vai num envio só, com 1º, 2º e dois 3º', async () => {
    await act(async () => { root.render(<TournamentAwardsPanel tournament={{ id: 't1' }} modalities={MODS} />); });
    await act(async () => { botao('Montar sugestão').click(); });
    await act(async () => { botao('Acrescentar').click(); });
    expect(mutate).toHaveBeenCalledTimes(1);
    const [arg] = mutate.mock.calls[0];
    expect(arg.action).toBe('awards_add');
    expect(arg.awards.map((a) => [a.place, a.qty])).toEqual([['1', 2], ['2', 2], ['3', 4]]);
  });

  it('a página mostra o marcado, com o valor do prêmio em dinheiro e sem formato estranho', async () => {
    const tournament = { awards_public: [
      { id: 'x', kind: 'money', name: 'Prêmio', modality_id: 'm1', place: '1', prize_cents: 50000 },
      { id: 'y', kind: 'hack', name: '<b>x</b>', place: '1' },
    ] };
    await act(async () => { root.render(<TournamentAwardsShowcase tournament={tournament} modalities={MODS} />); });
    const texto = document.body.textContent;
    expect(texto).toContain('1º lugar');
    expect(texto).toMatch(/R\$\s?500,00/);
    expect(texto).not.toContain('<b>');
    await act(async () => { root.render(<TournamentAwardsShowcase tournament={{}} />); });
    expect(document.body.textContent).toBe('');
  });
});
