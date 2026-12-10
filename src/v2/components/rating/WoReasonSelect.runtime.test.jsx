// @vitest-environment jsdom
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { WO_PRESETS } from '@/modules/rating/domain/walkoverPolicy';

const politica = { current: null };
vi.mock('@/modules/rating/hooks/useWalkoverPolicy', () => ({
  useWalkoverPolicy: () => ({ data: politica.current }),
}));

import WoReasonSelect from './WoReasonSelect';

let host; let root;
const pintar = (value) => act(() => { root.render(<WoReasonSelect value={value} onChange={() => {}} />); });
const consequencia = () => host.querySelector('[data-wo-consequence]')?.getAttribute('data-wo-consequence') ?? null;

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

describe('WoReasonSelect — a consequência do motivo na hora', () => {
  it('diz o que a regra de hoje faz com o motivo escolhido', () => {
    politica.current = WO_PRESETS.recommended;
    pintar('no_show');
    expect(consequencia()).toBe('half:count');
    pintar('injury');
    expect(consequencia()).toBe('none:none');
  });

  it('sem valor, vem marcado "Não compareceu"', () => {
    politica.current = WO_PRESETS.recommended;
    pintar(undefined);
    expect(host.querySelector('select').value).toBe('no_show');
  });

  it('sem a regra carregada não afirma consequência', () => {
    politica.current = null;
    pintar('other');
    expect(consequencia()).toBeNull();
    expect(host.textContent).toMatch(/regra do admin/);
  });
});
