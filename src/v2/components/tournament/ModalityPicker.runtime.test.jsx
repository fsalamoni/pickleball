import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('@/modules/rating/hooks/useMyUnifiedLevel', () => ({ useMyUnifiedLevel: () => ({ level: null, platform: null }) }));
vi.mock('@/modules/athletes/hooks/useAthletes', () => ({ useAthlete: () => ({ data: undefined }) }));
import ModalityPicker from './ModalityPicker';

const M = Array.from({ length: 7 }, (_, i) => ({
  id: `m${i}`, name: `Modalidade ${i}`, format: 'doubles', gender_category: 'open', age_category: 'open',
}));

let container;
let root;
let search = '';
function Endereco() {
  search = useLocation().search;
  return null;
}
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

function montar(url = '/') {
  act(() => root.render(
    <MemoryRouter initialEntries={[url]}>
      <Endereco />
      <ModalityPicker modalities={M}>{(m) => <div data-testid="escolhida">{m.name}</div>}</ModalityPicker>
    </MemoryRouter>,
  ));
}
const escolhida = () => container.querySelector('[data-testid="escolhida"]');

describe('ModalityPicker', () => {
  it('escolher desenha só aquela modalidade e grava no endereço', () => {
    montar('/?q=modal');
    expect(escolhida()).toBeNull();
    act(() => container.querySelectorAll('li button')[2].click());
    expect(escolhida().textContent).toBe('Modalidade 2');
    expect(search).toContain('modalidade=m2');
    expect(search).toContain('q=modal');
  });

  it('o link com a modalidade abre nela, e "Todas as modalidades" volta à lista', () => {
    montar('/?modalidade=m5');
    expect(escolhida().textContent).toBe('Modalidade 5');
    const voltar = [...container.querySelectorAll('button')].find((b) => b.textContent.includes('Todas as modalidades'));
    act(() => voltar.click());
    expect(escolhida()).toBeNull();
    expect(search).not.toContain('modalidade=');
  });

  it('modalidade que não existe mais cai na lista', () => {
    montar('/?modalidade=apagada');
    expect(escolhida()).toBeNull();
    expect(container.querySelectorAll('li button')).toHaveLength(7);
  });
});
