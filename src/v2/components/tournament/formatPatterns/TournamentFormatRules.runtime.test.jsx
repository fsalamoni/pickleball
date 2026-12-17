import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import TournamentFormatRules from './TournamentFormatRules';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const faixa = { from: 4, to: 5, stages: [{ type: 'round_robin', division_mode: 'single' }] };
let el;
let root;

beforeEach(() => { el = document.createElement('div'); document.body.appendChild(el); root = createRoot(el); });
afterEach(() => { act(() => root.unmount()); el.remove(); });

describe('TournamentFormatRules', () => {
  it('mostra só o padrão público e as modalidades que o seguem', () => {
    const pub = { id: 'a', name: 'Padrão do clube', public: true, minimum: { count: 4 }, bands: [faixa] };
    const priv = { id: 'b', name: 'Interno', public: false, minimum: { count: 4 }, bands: [faixa] };
    act(() => root.render(
      <TournamentFormatRules
        tournament={{ format_patterns: [pub, priv] }}
        modalities={[{ name: 'Duplas 4.0', format_rule: { origin: 'tournament', pattern_id: 'a', snapshot: pub } }]}
      />,
    ));
    const txt = el.textContent;
    expect(txt).toContain('Formato pelo número de inscritos');
    expect(txt).toContain('Padrão do clube');
    expect(txt).toContain('Vale para: Duplas 4.0');
    expect(txt).not.toContain('Interno');
  });

  it('sem padrão público não desenha nada', () => {
    act(() => root.render(<TournamentFormatRules tournament={{}} modalities={[]} />));
    expect(el.innerHTML).toBe('');
  });
});
