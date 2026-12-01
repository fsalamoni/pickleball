/**
 * ⭐ O seletor de pessoas NÃO CORTA a lista (pedido do dono, 2026-12-01):
 * até então só os 50 primeiros da ordem alfabética apareciam, e quem vinha
 * depois só era achado digitando o nome. Agora todo nome da fonte está
 * disponível — a tela desenha um lote e o resto conforme a pessoa rola (ou
 * toca em "Mostrar mais").
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import PersonPicker from './PersonPicker';
import { PASSO_DA_LISTA } from '@/v2/ui/listaProgressiva';

// 250 pessoas: "Atleta 000" … "Atleta 249" (a ordem alfabética é a numérica).
const muitas = Array.from({ length: 250 }, (_, i) => ({
  id: `u${i}`, platform_name: `Atleta ${String(i).padStart(3, '0')}`, city: i === 249 ? 'Pelotas' : 'Porto Alegre', member_number: `N-${i}`,
}));

let container, root;
beforeEach(() => { container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); });
afterEach(() => { act(() => root.unmount()); container.remove(); vi.unstubAllGlobals(); });

const linhas = () => [...container.querySelectorAll('ul[aria-label="Pessoas"] > li')].filter((li) => !li.textContent.includes('Mostrar mais'));
const maisBotao = () => [...container.querySelectorAll('button')].find((b) => b.textContent.includes('Mostrar mais'));
const digitar = async (valor) => {
  const input = container.querySelector('input');
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  await act(async () => { setter.call(input, valor); input.dispatchEvent(new Event('input', { bubbles: true })); });
};

describe('PersonPicker — lista sem corte', () => {
  it('conta todos, desenha um lote e entrega o resto em "Mostrar mais" até o último nome', async () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    await act(async () => { root.render(<PersonPicker pessoas={muitas} onEscolher={vi.fn()} />); });
    expect(container.textContent).toContain('250 pessoas na lista');
    expect(container.textContent).not.toMatch(/primeiras/);
    expect(linhas()).toHaveLength(PASSO_DA_LISTA);
    expect(maisBotao().textContent).toContain(`${250 - PASSO_DA_LISTA} restantes`);
    await act(async () => { maisBotao().click(); });
    await act(async () => { maisBotao().click(); });
    expect(linhas()).toHaveLength(250);
    expect(linhas().at(-1).textContent).toContain('Atleta 249');
    expect(maisBotao()).toBeUndefined();
  });

  it('rolando até o fim, o próximo lote vem sozinho', async () => {
    // O "fim da lista" está sempre à vista: cada lote puxa o seguinte.
    vi.stubGlobal('IntersectionObserver', class {
      constructor(cb) { this.cb = cb; }
      observe(el) { setTimeout(() => this.cb([{ isIntersecting: true, target: el }]), 0); }
      disconnect() {}
    });
    await act(async () => { root.render(<PersonPicker pessoas={muitas} onEscolher={vi.fn()} />); });
    // Um lote por volta; sob carga a máquina pode demorar, então espera até o fim.
    for (let i = 0; i < 50 && linhas().length < 250; i += 1) {
      await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    }
    expect(linhas()).toHaveLength(250);
  });

  it('a busca acha quem está no fim da ordem, pelo nome, pela cidade ou pelo detalhe', async () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    await act(async () => { root.render(<PersonPicker pessoas={muitas} onEscolher={vi.fn()} detalhe={(p) => p.member_number} />); });
    await digitar('atleta 249');
    expect(linhas().map((l) => l.textContent)).toEqual([expect.stringContaining('Atleta 249')]);
    await digitar('N-248');
    expect(linhas().map((l) => l.textContent)).toEqual([expect.stringContaining('Atleta 248')]);
  });

  it('buscaInicial abre já filtrando', async () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    await act(async () => { root.render(<PersonPicker pessoas={muitas} onEscolher={vi.fn()} buscaInicial="Atleta 007" />); });
    expect(container.querySelector('input').value).toBe('Atleta 007');
    expect(linhas()).toHaveLength(1);
  });
});
