/**
 * O que levar ao duplicar (docs/65 §7.1): só o que está ligado aparece, nasce
 * tudo marcado e desmarcar tira do que vai ao servidor.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const estado = { flags: {} };
vi.mock('@/core/lib/FeatureFlagsContext', () => ({ useFeatureFlag: (k) => estado.flags[k] === true }));

const { useDuplicateChoices } = await import('./DuplicateChoices');

let container, root, ultimo;
function Teste({ semData }) {
  const r = useDuplicateChoices({ semData });
  ultimo = r.include;
  return r.campos;
}
beforeEach(() => { container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); });
afterEach(() => { act(() => root.unmount()); container.remove(); });

describe('DuplicateChoices', () => {
  it('sem parceiros nem local: equipe e quadro, marcados; desmarcar tira', async () => {
    estado.flags = {};
    await act(async () => { root.render(<Teste semData />); });
    expect(container.querySelectorAll('input[type="checkbox"]')).toHaveLength(2);
    expect(container.textContent).toContain('prazos ficam em branco');
    expect(ultimo).toEqual(['team', 'board']);
    await act(async () => { container.querySelector('input').click(); });
    expect(ultimo).toEqual(['board']);
  });

  it('com parceiros e local ligados, os quatro', async () => {
    estado.flags = { event_partners: true, event_venue: true };
    await act(async () => { root.render(<Teste />); });
    expect(ultimo).toEqual(['team', 'board', 'partners', 'venue']);
    expect(container.textContent).toContain('prazos andando com a data');
  });
});
