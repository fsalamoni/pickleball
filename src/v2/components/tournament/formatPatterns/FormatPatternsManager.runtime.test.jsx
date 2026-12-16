import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { FACTORY_PATTERNS } from '@/modules/tournament/domain/formatPatterns';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/core/lib/useSports', () => ({ useSports: () => ({ multi: false, enabled: ['pickleball'] }) }));
// As fases têm teste próprio; aqui interessa a lista e o editor.
vi.mock('@/modules/tournament/components/PhasesEditor', () => ({ default: () => null }));

import FormatPatternsManager from './FormatPatternsManager';

let container;
let root;
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const botao = (texto) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.trim() === texto);
const digitar = (el, valor) => {
  const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  set.call(el, valor);
  el.dispatchEvent(new Event('input', { bubbles: true }));
};

describe('FormatPatternsManager', () => {
  it('mostra cada padrão faixa a faixa', () => {
    act(() => root.render(<FormatPatternsManager patterns={[FACTORY_PATTERNS[0]]} onSave={vi.fn()} />));
    expect(container.textContent).toContain('Padrão PickleRush');
    expect(container.textContent).toContain('Menos de 4');
    expect(container.textContent).toContain('Faixa 7 a 10');
  });

  it('sem padrão diz que cada modalidade segue como sempre', () => {
    act(() => root.render(<FormatPatternsManager patterns={[]} onSave={vi.fn()} />));
    expect(container.textContent).toContain('Nenhum padrão ainda');
  });

  it('novo padrão: só salva com nome, e salva a lista inteira', async () => {
    const onSave = vi.fn(() => Promise.resolve());
    act(() => root.render(<FormatPatternsManager patterns={[FACTORY_PATTERNS[0]]} onSave={onSave} />));
    act(() => botao('Novo padrão').click());
    expect(botao('Usar este padrão').disabled).toBe(true);
    await act(async () => digitar(document.getElementById('padrao-nome'), 'Clube'));
    expect(botao('Usar este padrão').disabled).toBe(false);
    await act(async () => botao('Usar este padrão').click());
    expect(onSave).toHaveBeenCalledTimes(1);
    const lista = onSave.mock.calls[0][0];
    expect(lista.map((p) => p.name)).toEqual(['Padrão PickleRush', 'Clube']);
  });
});
