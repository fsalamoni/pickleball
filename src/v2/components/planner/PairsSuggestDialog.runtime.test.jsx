/**
 * "Sugerir duplas" (docs/61 §13): escolhe quem entra, sugere, deixa trocar à
 * mão e só grava depois de confirmar, com a lista que vai valer.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { default: PairsSuggestDialog } = await import('./PairsSuggestDialog');

const PESSOAS = [
  { id: 'a', name: 'Ana', level: 4.5, gender: 'female' },
  { id: 'b', name: 'Bruno', level: 4, gender: 'male' },
  { id: 'c', name: 'Caio', level: 3, gender: 'male' },
  { id: 'd', name: 'Dora', level: 2.5, gender: 'female' },
  { id: 'e', name: 'Edu', level: null, gender: null },
];

let container, root;
beforeEach(() => { container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); });
afterEach(() => { act(() => root.unmount()); container.remove(); document.body.innerHTML = ''; });
const botao = (texto) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.includes(texto));

function abrir(props = {}) {
  return act(async () => {
    root.render(
      <PairsSuggestDialog
        open
        onOpenChange={() => {}}
        people={PESSOAS}
        initialSelected={PESSOAS.map((p) => p.id)}
        implementLabel="Inscrever estas duplas"
        confirmText={(n) => `Inscrever ${n} dupla(s)?`}
        onImplement={vi.fn()}
        {...props}
      />,
    );
  });
}

describe('PairsSuggestDialog', () => {
  it('sugere, mostra quem sobrou e grava só depois de confirmar', async () => {
    const onImplement = vi.fn(async () => {});
    await abrir({ onImplement });
    expect(document.body.textContent).toContain('5 pessoa(s)');
    await act(async () => { botao('Ver sugestão').click(); });
    expect(document.body.textContent).toContain('2 dupla(s)');
    expect(document.body.textContent).toContain('Ficaram de fora');
    expect(onImplement).not.toHaveBeenCalled();

    await act(async () => { botao('Inscrever estas duplas').click(); });
    expect(document.body.textContent).toContain('Inscrever 2 dupla(s)?');
    await act(async () => { botao('Confirmar').click(); });
    expect(onImplement).toHaveBeenCalledTimes(1);
    const pares = onImplement.mock.calls[0][0];
    expect(pares).toHaveLength(2);
    expect(new Set(pares.flat()).size).toBe(4);
  });

  it('na mista, quem não informou o sexo sai com o motivo; trocar à mão acusa o problema', async () => {
    await abrir({ initialKind: 'mixed' });
    await act(async () => { botao('Ver sugestão').click(); });
    expect(document.body.textContent).toContain('sexo de jogo não informado');
    const nomes = () => [...document.body.querySelectorAll('ol li button')];
    const ana = nomes().find((b) => b.textContent.includes('Ana'));
    const dupla = ana.closest('li');
    const outra = [...document.body.querySelectorAll('ol li')].find((li) => li !== dupla);
    const homem = [...outra.querySelectorAll('button')].find((b) => !b.textContent.includes('Dora'));
    await act(async () => { ana.click(); });
    expect(ana.getAttribute('aria-pressed')).toBe('true');
    await act(async () => { homem.click(); });
    expect(document.body.textContent).toContain('não cabe no tipo');
  });
});
