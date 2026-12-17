/**
 * Os comprovantes da sacola (docs/64 §8): quem pagou tira só o que ninguém
 * conferiu; a organização aceita com o valor que caiu na conta ou recusa com
 * o motivo, um comprovante por vez.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const financeAction = vi.fn(async () => ({ ok: true }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/modules/events/services/eventFinanceService', () => ({ financeAction: (...a) => financeAction(...a), uploadProof: vi.fn() }));

const { default: DueProofs } = await import('./DueProofs');

const ALVO = { kind: 'tournament', id: 't1' };
const DUE = {
  id: 'tournament_t1__ana', payer_name: 'ANA',
  proofs: [
    { id: 'c1', name: 'pix.pdf', amount_cents: 8000, sent_ms: Date.UTC(2026, 11, 17, 15), status: 'pending' },
    { id: 'c2', name: 'outro.png', amount_cents: 2000, sent_ms: Date.UTC(2026, 11, 16, 15), status: 'rejected', reason: 'Não caiu na conta', reviewed_by_name: 'Org', reviewed_ms: Date.UTC(2026, 11, 16, 18) },
  ],
};

let container, root;
beforeEach(() => {
  financeAction.mockClear();
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });
const montar = async (props) => {
  await act(async () => {
    root.render(<QueryClientProvider client={new QueryClient()}><DueProofs alvo={ALVO} due={DUE} {...props} /></QueryClientProvider>);
  });
};
const botoes = (texto) => [...container.querySelectorAll('button')].filter((b) => b.textContent.trim() === texto);
const clicar = async (el) => { await act(async () => { el.click(); }); };
const digitar = async (el, v) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
};
const enviar = async () => { await act(async () => { container.querySelector('form').requestSubmit(); }); };

describe('DueProofs', () => {
  it('quem pagou vê a situação e tira só o comprovante que ainda não foi conferido', async () => {
    await montar({ mode: 'owner' });
    expect(container.textContent).toContain('A verificar');
    expect(container.textContent).toContain('Recusado: Não caiu na conta');
    expect(botoes('Retirar')).toHaveLength(1);
    expect(botoes('Conferir')).toHaveLength(0);
    await clicar(botoes('Retirar')[0]);
    expect(financeAction).toHaveBeenCalledWith('proof_remove', expect.objectContaining({ proofId: 'c1' }));
  });

  it('a organização aceita com o valor corrigido', async () => {
    await montar({ mode: 'staff' });
    expect(botoes('Retirar')).toHaveLength(0);
    await clicar(botoes('Conferir')[0]);
    await digitar(container.querySelector('#cf-c1-v'), '75,50');
    await enviar();
    expect(financeAction).toHaveBeenCalledWith('proof_review', expect.objectContaining({ dueId: DUE.id, proofId: 'c1', decision: 'accept', amount_cents: 7550 }));
  });

  it('a organização recusa com o motivo', async () => {
    await montar({ mode: 'staff' });
    await clicar(botoes('Conferir')[0]);
    await clicar(botoes('Recusar')[0]);
    await digitar(container.querySelector('#cf-c1-m'), 'Ilegível');
    await enviar();
    expect(financeAction).toHaveBeenCalledWith('proof_review', expect.objectContaining({ proofId: 'c1', decision: 'reject', reason: 'Ilegível' }));
  });

  it('com as contas fechadas, ninguém confere', async () => {
    await montar({ mode: 'staff', podeConferir: false });
    expect(botoes('Conferir')).toHaveLength(0);
  });
});
