/**
 * Os números de uma pessoa nos outros esportes (docs/62 §5M): com as flags
 * desligadas e a pessoa só no pickleball, não consulta; falha é dita, vazio
 * não aparece.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { SPORT } from '@/core/domain/sports';

const consulta = { data: [], isError: false };
const pedido = { uid: null, enabled: null };
const esportes = { multi: false };

vi.mock('@/modules/rating/hooks/useRating', () => ({
  useSportRankingsOf: (uid, { enabled }) => { pedido.uid = uid; pedido.enabled = enabled; return { ...consulta, refetch: vi.fn() }; },
}));
vi.mock('@/core/lib/useSports', () => ({ useSports: () => esportes }));

const { default: SportStatsCard } = await import('./SportStatsCard.jsx');

let host; let root;
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

const montar = (sports) => act(() => root.render(<MemoryRouter><SportStatsCard uid="ana" sports={sports} /></MemoryRouter>));

describe('SportStatsCard', () => {
  it('flags desligadas e só pickleball: não consulta nem mostra nada', () => {
    esportes.multi = false;
    consulta.data = []; consulta.isError = false;
    montar([SPORT.PICKLEBALL]);
    expect(pedido.enabled).toBe(false);
    expect(host.textContent).toBe('');
  });

  it('mostra uma linha por esporte, com posição, rating e vitórias', () => {
    esportes.multi = true;
    consulta.data = [{ sport: SPORT.TENNIS, uid: 'ana', position: 2, rating: 1040, games: 5, wins: 3, losses: 2 }];
    consulta.isError = false;
    montar(undefined);
    expect(pedido).toEqual({ uid: 'ana', enabled: true });
    expect(host.textContent).toContain('Outros esportes');
    expect(host.textContent).toContain('2º no ranking');
    expect(host.textContent).toContain('3V – 2D');
  });

  it('quem marcou outro esporte consulta mesmo com as flags desligadas; falha é dita', () => {
    esportes.multi = false;
    consulta.data = []; consulta.isError = true;
    montar([SPORT.TENNIS]);
    expect(pedido.enabled).toBe(true);
    expect(host.textContent).toContain('não carregaram');
  });
});
