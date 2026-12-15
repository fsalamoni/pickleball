/**
 * "Encontrar jogadores" por esporte (docs/62 §5E), na tela.
 *
 *  1. com as flags de esporte desligadas não há seletor e a tela é a de sempre;
 *  2. ⭐ noutro esporte aparece quem marcou o esporte, com o nível declarado
 *     NELE — nenhum rating de pickleball, e quem só joga pickleball não entra;
 *  3. sem o meu nível no esporte, aparece todo mundo e a tela diz por quê;
 *  4. diretório que falhou é erro, nunca "ninguém joga".
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const estado = { flags: {}, perfil: null, atletas: [], erro: false };

vi.mock('@/core/lib/FeatureFlagsContext', () => ({ useFeatureFlags: () => ({ flags: estado.flags }) }));
vi.mock('@/core/lib/FirebaseAuthContext', () => ({ useAuth: () => ({ user: { uid: 'eu' }, userProfile: estado.perfil }) }));
vi.mock('@/core/lib/useNavRotulos', () => ({ useNavRotulos: () => ({ pessoas: 'Encontrar jogadores' }) }));
vi.mock('@/modules/rating/hooks/useRating', () => ({ useNationalRanking: () => ({ data: [], isLoading: false, isError: false }) }));
vi.mock('@/modules/rating/hooks/useDuprMode', () => ({
  useDuprMode: () => ({ ownRatingOff: false }), useVerifiedDuprProfiles: () => ({ data: [] }),
}));
vi.mock('@/modules/rating/hooks/useMyUnifiedLevel', () => ({ useMyUnifiedLevel: () => ({ level: 4.5 }) }));
vi.mock('@/modules/athletes/hooks/useAthletes', () => ({
  useAthletes: () => (estado.erro
    ? { data: undefined, isLoading: false, isError: true, refetch: vi.fn() }
    : { data: estado.atletas, isLoading: false, isError: false }),
}));
vi.mock('@/core/lib/useMyRegion', () => ({
  useRegionalList: (itens) => ({ itens, fora: 0, infoDe: () => null }),
}));
vi.mock('@/v2/components/region/RegionBar', () => ({ default: () => null, RegionEmptyHint: () => null }));
vi.mock('@/v2/components/chat/V2ChatLauncherButton', () => ({ default: () => null }));

const { default: V2FindPlayers } = await import('./V2FindPlayers.jsx');
const { SPORT } = await import('@/core/domain/sports');
const { SPORT_LEVELS } = await import('@/core/domain/sportLevels');
const NIVEIS = SPORT_LEVELS[SPORT.PADEL];
const dePadel = (id, i) => ({
  id, platform_name: id, sports: [SPORT.PADEL], ...(i != null ? { sport_levels: { [SPORT.PADEL]: NIVEIS[i].id } } : {}),
});

let host;
let root;
beforeEach(() => {
  Object.assign(estado, {
    flags: {}, erro: false, perfil: { uid: 'eu' },
    atletas: [dePadel('Ana', 3), dePadel('Bia', 7), dePadel('Caio', null), { id: 'Duda', platform_name: 'Duda' }],
  });
  window.localStorage.clear();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  React.act(() => root.unmount());
  host.remove();
});
const render = async () => { await React.act(async () => { root.render(<MemoryRouter><V2FindPlayers /></MemoryRouter>); }); };
const texto = () => host.textContent || '';
const botao = (t) => [...host.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === t);
const irParaPadel = async () => {
  await React.act(async () => { botao('Padel').dispatchEvent(new MouseEvent('click', { bubbles: true })); });
};

describe('"Encontrar jogadores" por esporte', () => {
  it('com as flags de esporte desligadas não há seletor: a tela é a do pickleball', async () => {
    await render();
    expect(botao('Padel')).toBeUndefined();
    expect(texto()).toContain('Você ainda não tem rating');
  });

  it('⭐ noutro esporte: quem marcou o esporte, com o nível DELE e perto do meu — sem rating de pickleball', async () => {
    estado.flags = { sport_padel: true };
    estado.perfil = { uid: 'eu', sports: [SPORT.PICKLEBALL, SPORT.PADEL], sport_levels: { [SPORT.PADEL]: NIVEIS[3].id } };
    await render();
    await irParaPadel();
    expect(texto()).toContain('Seu nível em Padel');
    expect(texto()).toContain('Ana');
    // Bia está longe do meu nível, Caio não declarou: "nível parecido" começa ligado.
    expect(texto()).not.toContain('Bia');
    expect(texto()).not.toContain('Caio');
    expect(texto()).not.toContain('Duda');
    expect(texto()).not.toMatch(/Rating \d|4\.5/);
    await React.act(async () => {
      [...host.querySelectorAll('button')].find((b) => b.textContent.includes('Nível parecido')).click();
    });
    expect(texto()).toContain('Bia');
    expect(texto()).toContain('Nível não informado');
    expect(texto()).not.toContain('Duda');
  });

  it('sem o meu nível no esporte aparece todo mundo que joga, e a tela diz por quê', async () => {
    estado.flags = { sport_padel: true };
    await render();
    await irParaPadel();
    expect(texto()).toContain('Você ainda não disse o seu nível em Padel');
    expect(texto()).toContain('Ana');
    expect(texto()).toContain('Bia');
    expect(texto()).toContain('Caio');
    expect(host.querySelector('a[href="/perfil/editar#esportes"]')).toBeTruthy();
  });

  it('diretório que falhou é erro — nunca "ninguém joga"', async () => {
    estado.flags = { sport_padel: true };
    estado.erro = true;
    await render();
    await irParaPadel();
    expect(texto()).toContain('Não foi possível carregar os jogadores');
    expect(texto()).not.toContain('Ninguém marcou');
  });
});
