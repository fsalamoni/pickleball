/**
 * O texto do torneio e da liga respeita linha, parágrafo e marcação — o texto
 * antigo (sem Markdown) também, sem migrar nada.
 */
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, afterEach } from 'vitest';
import { CompetitionText, ExpandableCompetitionText } from './CompetitionText';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root = null;
let container = null;
async function montar(el) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => { root.render(el); });
}
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
});

describe('CompetitionText', () => {
  it('texto antigo: cada Enter vira quebra de linha e a linha em branco, parágrafo', async () => {
    await montar(<CompetitionText text={'Linha 1\nLinha 2\n\nOutro parágrafo'} />);
    expect(container.querySelectorAll('p')).toHaveLength(2);
    expect(container.querySelectorAll('br')).toHaveLength(1);
  });

  it('Markdown vira título, negrito e lista; HTML cru não é desenhado', async () => {
    await montar(<CompetitionText text={'## Premiação\n\n**R$ 500**\n\n- item\n\n<b>x</b>'} />);
    expect(container.querySelector('h2')?.textContent).toBe('Premiação');
    expect(container.querySelector('strong')?.textContent).toBe('R$ 500');
    expect(container.querySelector('li')?.textContent).toBe('item');
    expect(container.querySelector('b')).toBeNull();
  });
});

describe('ExpandableCompetitionText', () => {
  it('mostra o primeiro parágrafo e abre o texto inteiro', async () => {
    await montar(<ExpandableCompetitionText text={'Resumo curto\n\n## Regras\n\nDetalhes'} />);
    expect(container.textContent).toContain('Resumo curto');
    expect(container.textContent).not.toContain('Detalhes');
    const botao = container.querySelector('button[aria-expanded="false"]');
    await act(async () => { botao.click(); });
    expect(container.querySelector('h2')?.textContent).toBe('Regras');
    expect(container.textContent).toContain('Detalhes');
  });

  it('texto curto não tem botão', async () => {
    await montar(<ExpandableCompetitionText text="Só isto" />);
    expect(container.querySelector('button')).toBeNull();
  });
});
