import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import ModalityFinder from './ModalityFinder';

// O perfil PÚBLICO da pessoa escolhida (athlete_profiles): idade já calculada.
const PUBLICOS = { ana: { platform_name: 'Ana Souza', age: 55, competition_gender: 'female' } };
vi.mock('@/modules/rating/hooks/useMyUnifiedLevel', () => ({ useMyUnifiedLevel: () => ({ level: null, platform: null }) }));
vi.mock('@/modules/athletes/hooks/useAthletes', () => ({
  useAthlete: (uid) => ({ data: uid ? PUBLICOS[uid] ?? null : undefined, isLoading: false, isError: false, isSuccess: Boolean(uid) }),
}));
vi.mock('@/v2/components/people/PersonPicker', () => ({ default: () => null }));

const M = Array.from({ length: 8 }, (_, i) => ({
  id: `m${i}`,
  name: i % 2 ? `Feminino ${i}` : `Masculino ${i}`,
  format: 'doubles',
  gender_category: i % 2 ? 'female' : 'male',
  age_category: i < 4 ? 'open' : '50plus',
  entry_fee_cents: 0,
}));
const STATS = Object.fromEntries(M.map((m) => [m.id, { occupied: 1, max: 8, full: false, mine: m.id === 'm0' }]));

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
  document.body.innerHTML = '';
});

function montar({ profile = null, url = '/' } = {}) {
  act(() => root.render(
    <MemoryRouter initialEntries={[url]}>
      <ModalityFinder
        modalities={M}
        stats={STATS}
        profile={profile}
        uid="u1"
        renderDetail={(m) => <div data-testid="detalhe">{m.name}</div>}
      />
    </MemoryRouter>,
  ));
}
const linhas = () => [...container.querySelectorAll('li button')].map((b) => b.textContent);

describe('ModalityFinder', () => {
  it('lista tudo agrupado por categoria, com as suas modalidades no topo', () => {
    montar();
    expect(linhas()).toHaveLength(8);
    expect(container.textContent).toContain('Suas modalidades');
    expect([...container.querySelectorAll('h4')].map((h) => h.textContent)).toEqual(['Masculino (4)', 'Feminino (4)']);
  });

  it('filtros do endereço valem ao abrir (link compartilhado)', () => {
    montar({ url: '/?categoria=female&idade=50plus' });
    expect(linhas()).toHaveLength(2);
    expect(container.textContent).toContain('Mostrando 2 de 8 modalidades');
  });

  it('"Para você" esconde o que a inscrição recusaria', () => {
    montar({ profile: { birth_date: '1990-01-01', competition_gender: 'female' }, url: '/?para=eu' });
    // Feminino e sem faixa etária: só m1 e m3.
    expect(linhas()).toHaveLength(2);
  });

  it('tocar abre o cartão da modalidade', () => {
    montar();
    act(() => container.querySelector('li button').click());
    expect(document.body.querySelector('[data-testid="detalhe"]')?.textContent).toBe('Masculino 0');
  });

  it('para outra pessoa: o selo e o filtro usam o perfil público dela', () => {
    montar({ url: '/?para=ana' });
    // Feminino: as quatro (aberta e 50+, ela tem 55).
    expect(linhas()).toHaveLength(4);
    expect(container.textContent).toContain('Para Ana');
    expect(container.textContent).toContain('Serve para Ana');
  });

  it('com a minha dupla: só onde os dois jogam juntos', () => {
    montar({ profile: { birth_date: '1990-01-01', competition_gender: 'male' }, url: '/?para=dupla-ana' });
    // Só masculino e feminino neste torneio: nenhuma aceita um homem e uma mulher juntos.
    expect(linhas()).toHaveLength(0);
    expect(container.textContent).toContain('não aceitam você e Ana jogando juntos');
  });
});
