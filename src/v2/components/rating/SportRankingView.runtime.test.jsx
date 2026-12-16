/**
 * Ranking de um esporte que não é pickleball (docs/62 §5M): a tela mostra o
 * que o servidor gravou, com o nível declarado NAQUELE esporte, e distingue
 * falha de vazio.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { SPORT } from '@/core/domain/sports';
import { sportLevelOptions } from '@/core/domain/sportLevels';

const consulta = { data: [], isLoading: false, isError: false };
const pedido = { sport: null };

vi.mock('@/modules/rating/hooks/useRating', () => ({
  useSportRanking: (sport) => { pedido.sport = sport; return { ...consulta, refetch: vi.fn() }; },
}));
vi.mock('@/core/lib/FirebaseAuthContext', () => ({ useAuth: () => ({ user: { uid: 'bia' } }) }));

const { default: SportRankingView } = await import('./SportRankingView.jsx');

let host; let root;
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

const montar = () => act(() => root.render(<MemoryRouter><SportRankingView sport={SPORT.TENNIS} /></MemoryRouter>));

describe('SportRankingView', () => {
  it('lista os atletas na ordem do servidor, com o nível do esporte e "(você)"', () => {
    const nivel = sportLevelOptions(SPORT.TENNIS)[0];
    consulta.data = [
      { id: 'a', uid: 'ana', position: 1, platform_name: 'Ana', rating: 1100, games: 3, wins: 3, losses: 0, points_balance: 8, sport_level: nivel.value },
      { id: 'b', uid: 'bia', position: 2, platform_name: 'Bia', rating: 950, games: 3, wins: 0, losses: 3, points_balance: -8 },
    ];
    consulta.isError = false;
    montar();
    expect(pedido.sport).toBe(SPORT.TENNIS);
    const texto = host.textContent;
    expect(texto.indexOf('Ana')).toBeLessThan(texto.indexOf('Bia'));
    expect(texto).toContain(nivel.label);
    expect(texto).toContain('(você)');
    expect(host.querySelector('a[href="/atleta/ana"]')).not.toBeNull();
  });

  it('falha não vira "ainda não há jogos"', () => {
    consulta.data = [];
    consulta.isError = true;
    montar();
    expect(host.textContent).toContain('Não foi possível carregar o ranking');
    expect(host.textContent).not.toContain('Ainda não há jogos');
  });
});
