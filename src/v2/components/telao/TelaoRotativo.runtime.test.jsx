/**
 * O tocador do telão (docs/14 §6): troca sozinho no tempo escolhido, a pausa
 * guarda o que faltava, ← → andam, e sem tela mostra a frase de quem chama.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import TelaoRotativo from './TelaoRotativo';

vi.mock('@/core/lib/useWakeLock', () => ({ useWakeLock: () => ({ suportado: false, ativo: false }) }));
vi.mock('@/core/lib/useClipboard', () => ({ useClipboard: () => ({ copiar: vi.fn(), copiado: false }) }));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const SLIDES = [
  { key: 'andamento:1', kind: 'andamento' },
  { key: 'proximos:1', kind: 'proximos' },
  { key: 'resultados:1', kind: 'resultados' },
];

let el;
let root;
function montar(props = {}) {
  act(() => {
    root.render(
      <TelaoRotativo
        titulo="Evento"
        slides={SLIDES}
        settings={{ on: true, seconds: 10, kinds: null }}
        onChangeSettings={() => {}}
        onStop={() => {}}
        labelOf={(s) => s.kind}
        renderSlide={(s) => <p data-tela={s.key}>{s.key}</p>}
        {...props}
      />,
    );
  });
}
const tela = () => el.querySelector('[data-tela]')?.getAttribute('data-tela') ?? null;
const tecla = (key) => act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key })); });

describe('TelaoRotativo', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    el = document.createElement('div');
    document.body.appendChild(el);
    root = createRoot(el);
  });
  afterEach(() => {
    act(() => root.unmount());
    el.remove();
    vi.useRealTimers();
  });

  it('troca sozinho no tempo escolhido e volta ao começo', () => {
    montar();
    expect(tela()).toBe('andamento:1');
    act(() => { vi.advanceTimersByTime(9_900); });
    expect(tela()).toBe('andamento:1');
    act(() => { vi.advanceTimersByTime(200); });
    expect(tela()).toBe('proximos:1');
    act(() => { vi.advanceTimersByTime(10_000); });
    expect(tela()).toBe('resultados:1');
    act(() => { vi.advanceTimersByTime(10_000); });
    expect(tela()).toBe('andamento:1');
  });

  it('a pausa (espaço) segura a tela e guarda o que faltava', () => {
    montar();
    act(() => { vi.advanceTimersByTime(6_000); });
    tecla(' ');
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(tela()).toBe('andamento:1');
    tecla(' ');
    act(() => { vi.advanceTimersByTime(3_900); });
    expect(tela()).toBe('andamento:1');
    act(() => { vi.advanceTimersByTime(200); });
    expect(tela()).toBe('proximos:1');
  });

  it('← e → andam pelas telas', () => {
    montar();
    tecla('ArrowLeft');
    expect(tela()).toBe('resultados:1');
    tecla('ArrowRight');
    tecla('ArrowRight');
    expect(tela()).toBe('proximos:1');
  });

  it('a tela que sumiu da lista cede o lugar à seguinte', () => {
    montar();
    tecla('ArrowRight');
    montar({ slides: SLIDES.filter((s) => s.key !== 'proximos:1') });
    expect(tela()).toBe('resultados:1');
  });

  it('sem tela, mostra a frase de quem chama', () => {
    montar({ slides: [], vazioTexto: 'Ainda não há jogos.' });
    expect(tela()).toBeNull();
    expect(el.textContent).toContain('Ainda não há jogos.');
  });
});
