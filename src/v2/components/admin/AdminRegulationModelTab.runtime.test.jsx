/**
 * Painel admin → Modelo do regulamento (docs/26 §28.3): mostra o texto gerado
 * como base, grava só o que o admin escreveu, e leitura que falha não oferece
 * salvar (gravaria por cima um modelo que ninguém viu).
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const mutateAsync = vi.fn(() => Promise.resolve({}));
let q;
vi.mock('@/modules/tournament/hooks/useTournamentRegulation', () => ({
  useRegulationModel: () => q,
  useSaveRegulationModel: () => ({ mutateAsync, isPending: false }),
}));
const { default: AdminRegulationModelTab } = await import('./AdminRegulationModelTab');

let container, root;
beforeEach(() => { mutateAsync.mockClear(); container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); });
afterEach(() => { act(() => root.unmount()); container.remove(); });
const botao = (texto) => [...container.querySelectorAll('button')].find((b) => b.textContent.trim() === texto);

describe('modelo do regulamento no Painel admin', () => {
  it('começa do texto gerado e grava o que o admin escreveu', async () => {
    q = { isError: false, data: { day_rules: {}, edits: {} }, refetch: vi.fn() };
    await act(async () => { root.render(<AdminRegulationModelTab />); });
    expect(container.textContent).toContain('Valendo agora: o texto gerado pela plataforma.');
    expect(botao('Salvar o modelo').disabled).toBe(true);
    const comecar = [...container.querySelectorAll('button')].filter((b) => b.textContent.trim() === 'Começar do texto gerado');
    expect(comecar.length).toBe(3);
    await act(async () => { comecar[0].click(); });
    await act(async () => { botao('Salvar o modelo').click(); });
    const salvo = mutateAsync.mock.calls[0][0];
    expect(Object.keys(salvo.edits)).toEqual(['conduta']);
    expect(salvo.edits.conduta.length).toBeGreaterThan(20);
  });

  it('leitura que falha não oferece salvar', async () => {
    q = { isError: true, data: undefined, refetch: vi.fn() };
    await act(async () => { root.render(<AdminRegulationModelTab />); });
    expect(container.textContent).toContain('O modelo do regulamento não carregou');
    expect(botao('Salvar o modelo')).toBeUndefined();
  });
});
