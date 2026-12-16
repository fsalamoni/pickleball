/**
 * O hook da escolha dos cards — o que protege:
 *
 *  1. ⭐ dois consumidores (a tela inicial e o seletor aberto sobre ela) veem
 *     a MESMA escolha, e mudar num atualiza o outro na hora;
 *  2. o padrão vale até a pessoa escolher; restaurar volta a ele;
 *  3. a escolha é da CONTA: trocar de usuário relê;
 *  4. o início sob medida só vale com as DUAS flags.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const estado = { uid: 'ana', flags: {} };
vi.mock('@/core/lib/FirebaseAuthContext', () => ({ useAuth: () => ({ user: { uid: estado.uid } }) }));
vi.mock('@/core/lib/FeatureFlagsContext', () => ({ useFeatureFlag: (k) => Boolean(estado.flags[k]) }));
vi.mock('@/modules/arenas/hooks/useArenas', () => ({ useMyManagedArenas: () => ({ data: estado.arenas || [] }) }));
vi.mock('@/modules/coaches/hooks/useCoaches', () => ({ useCoach: () => ({ data: estado.professor ? { id: 'ana' } : null }) }));

import { useHomeCards, useHomeCardsContext, useHomeCardsOn } from './useHomeCards';

let container; let root;
const vistos = {};
function Sonda({ nome }) {
  vistos[nome] = useHomeCards();
  return null;
}
function Flags() {
  vistos.on = useHomeCardsOn();
  vistos.ctx = useHomeCardsContext();
  return null;
}
const montar = (el) => act(() => { root.render(el); });

beforeEach(() => {
  window.localStorage.clear();
  estado.uid = 'ana';
  estado.flags = {};
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });

describe('useHomeCards', () => {
  it('padrão até escolher', () => {
    montar(<Sonda nome="a" />);
    expect(vistos.a.escolhidos).toEqual(['jogar', 'reservar', 'ranking']);
    expect(vistos.a).toMatchObject({ personalizado: false, padrao: true });
  });

  it('⭐ dois consumidores andam juntos', () => {
    montar(<><Sonda nome="tela" /><Sonda nome="seletor" /></>);
    act(() => vistos.seletor.alternar('agenda'));
    expect(vistos.tela.escolhidos).toEqual(['jogar', 'reservar', 'ranking', 'agenda']);
    act(() => vistos.tela.mover('agenda', -3));
    expect(vistos.seletor.escolhidos).toEqual(['agenda', 'jogar', 'reservar', 'ranking']);
    expect(vistos.seletor).toMatchObject({ personalizado: true, padrao: false });
    act(() => vistos.seletor.restaurar());
    expect(vistos.tela).toMatchObject({ escolhidos: ['jogar', 'reservar', 'ranking'], personalizado: false });
  });

  it('quem gere arena ou dá aula começa com o card do trabalho; escolha salva não muda', () => {
    estado.arenas = [{ id: 'a1' }];
    estado.professor = true;
    montar(<Sonda nome="a" />);
    expect(vistos.a.escolhidos).toEqual(['arena', 'professor', 'jogar', 'reservar', 'ranking']);
    expect(vistos.a.padrao).toBe(true);
    act(() => vistos.a.definir(['ranking']));
    expect(vistos.a.escolhidos).toEqual(['ranking']);
    estado.arenas = [];
    estado.professor = false;
  });

  it('desligar tudo é uma escolha (não volta ao padrão)', () => {
    montar(<Sonda nome="a" />);
    act(() => vistos.a.definir([]));
    expect(vistos.a.escolhidos).toEqual([]);
    expect(vistos.a.personalizado).toBe(true);
  });

  it('a escolha é da conta: trocar de usuário relê', () => {
    montar(<Sonda nome="a" />);
    act(() => vistos.a.definir(['ranking']));
    estado.uid = 'bia';
    montar(<Sonda nome="a" />);
    expect(vistos.a.escolhidos).toEqual(['jogar', 'reservar', 'ranking']);
    estado.uid = 'ana';
    montar(<Sonda nome="a" />);
    expect(vistos.a.escolhidos).toEqual(['ranking']);
  });
});

describe('flags', () => {
  it('o início sob medida vale sempre, e o contexto oferece todos os cards (funcionalidades permanentes)', () => {
    montar(<Flags />);
    expect(vistos.on).toBe(true);
    expect(vistos.ctx).toEqual({ evolucao: true, treino: true, mercado: false, federacao: false, associacaoClube: false, carreira: false, ligas: false });
    estado.flags = { marketplace: true };
    montar(<Flags />);
    expect(vistos.ctx.mercado).toBe(true);
    estado.flags = { federations: true };
    montar(<Flags />);
    expect(vistos.ctx.federacao).toBe(true);
    estado.flags = { club_association: true };
    montar(<Flags />);
    expect(vistos.ctx.associacaoClube).toBe(true);
    // Ligas: qualquer uma das cinco flags `leagues_*`.
    estado.flags = { leagues_clubs: true };
    montar(<Flags />);
    expect(vistos.ctx.ligas).toBe(true);
    estado.flags = {};
  });
});
