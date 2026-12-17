/**
 * A faixa de patrocínio (docs/65 §5.5): cotas na ordem do servidor, banner
 * que abre a ficha, "Seja patrocinador" e nada quando não há o que mostrar.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import SponsorsStrip from './SponsorsStrip';

const LOGO = 'https://firebasestorage.googleapis.com/v0/b/x.appspot.com/o/uploads%2Fu1%2Fpatrocinio%2Fa.png?alt=media';
let container, root;
beforeEach(() => { container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); });
afterEach(() => { act(() => root.unmount()); container.remove(); });

describe('faixa de patrocínio', () => {
  it('agrupa por cota, mostra o banner e as cotas à venda', async () => {
    const doc = {
      sponsors: [
        { id: 'a', name: 'Alfa', tier: 'Master', size: 'xl', logo_url: LOGO, banner_url: LOGO, banner_alt: 'Faixa Alfa', description: 'Loja' },
        { id: 'b', name: 'Beta', tier: 'Master', size: 'xl' },
        { id: 'c', name: 'Gama', tier: 'Ouro', size: 'md', link: 'https://gama.com' },
      ],
      sponsor_offers: [{ id: 't', name: 'Prata', slots: 2, left: 0, counterparts: ['Faixa'] }],
    };
    await act(async () => { root.render(<SponsorsStrip doc={doc} />); });
    const texto = container.textContent;
    expect(texto.indexOf('Master')).toBeLessThan(texto.indexOf('Ouro'));
    expect(container.querySelector('img[alt="Faixa Alfa"]')).not.toBeNull();
    expect(container.querySelector('a[href="https://gama.com"]')).not.toBeNull();
    expect(texto).toContain('Seja patrocinador');
    expect(texto).toContain('Esgotada');
    expect(texto).not.toContain('Quero patrocinar');
    expect(container.querySelectorAll('button[aria-label="Sobre Alfa"]').length).toBeGreaterThan(0);
  });

  it('sem patrocinador nem cota à venda, não desenha nada; no telão, sem ofertas', async () => {
    await act(async () => { root.render(<SponsorsStrip doc={{}} />); });
    expect(container.innerHTML).toBe('');
    await act(async () => { root.render(<SponsorsStrip doc={{ sponsor_offers: [{ name: 'Prata' }] }} variant="telao" />); });
    expect(container.innerHTML).toBe('');
  });
});
