/**
 * Montagem por etapas (docs/26 §32): o editor abre com grupos + mata-mata,
 * mostra os jogos com os lados ligados e a prévia da chave, e "Montar
 * eliminatória completa" devolve rodadas ligadas por `onChange`.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { toStageBuilt } from '@/modules/tournament/domain/stageBuilderEdit';

vi.mock('@/core/lib/FeatureFlagsContext', () => ({ useFeatureFlag: () => false }));

const { default: StageBuilderEditor } = await import('@/modules/tournament/components/StageBuilderEditor.jsx');

let root;
let el;
afterEach(() => {
  act(() => root?.unmount());
  el?.remove();
});

function montar(stages, onChange) {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  act(() => {
    root.render(
      <MemoryRouter>
        <StageBuilderEditor stages={stages} format="doubles" onChange={onChange} expected={8} />
      </MemoryRouter>,
    );
  });
}

const grupos = { type: 'groups', division_mode: 'group_count', group_count: 2, qualifiers_per_group: 2 };

describe('editor da montagem por etapas', () => {
  it('mostra as rodadas, os jogos e a prévia da chave', () => {
    montar(toStageBuilt([grupos, { type: 'knockout' }], { expected: 8 }), () => {});
    const txt = el.textContent;
    expect(txt).toContain('Montagem por etapas');
    expect(txt).toContain('Jogo 1');
    expect(txt).toContain('Como fica a chave');
    expect(el.querySelectorAll('select[aria-label^="Jogo 1, lado A"]').length).toBe(1);
  });

  it('"Montar eliminatória completa" devolve as rodadas ligadas', () => {
    const onChange = vi.fn();
    montar(toStageBuilt([grupos], { expected: 8 }), onChange);
    const botao = [...el.querySelectorAll('button')].find((b) => b.textContent.includes('Montar eliminatória completa'));
    act(() => botao.click());
    const novas = onChange.mock.calls.at(-1)[0];
    expect(novas.filter((s) => s.type === 'knockout_round').length).toBeGreaterThan(0);
    expect(novas.at(-1).slots.some((s) => s.final)).toBe(true);
  });
});
