import { describe, it, expect } from 'vitest';
import {
  TELAO_SLIDE_KINDS, DEFAULT_ROTATION_SECONDS, resolveRotation, rotationParams,
  slidesOfKinds, slideIndex, stepSlide, isDistantSlide, rotationPlaylist,
} from './telaoRotation.js';

const S = [{ key: 'a', kind: 'andamento' }, { key: 'b', kind: 'chave' }, { key: 'c', kind: 'dia_de_jogo' }];

describe('resolveRotation', () => {
  it('sem nada: parado, 20 s e todas as telas', () => {
    expect(resolveRotation()).toEqual({
      on: false, seconds: DEFAULT_ROTATION_SECONDS, kinds: [...TELAO_SLIDE_KINDS], window: 60, distantEvery: 10,
    });
  });
  it('a URL vence o que foi guardado', () => {
    const r = resolveRotation({ rodar: '1', tempo: '45', telas: 'chave,andamento' }, { on: false, seconds: 10, kinds: ['resultados'] });
    expect(r).toMatchObject({ on: true, seconds: 45, kinds: ['andamento', 'chave'] });
  });
  it('rodar=0 na URL desliga mesmo com o guardado ligado', () => {
    expect(resolveRotation({ rodar: '0' }, { on: true }).on).toBe(false);
  });
  it('valores inválidos caem no guardado e depois no padrão', () => {
    const r = resolveRotation({ tempo: '7', telas: 'xyz' }, { seconds: 30, kinds: ['resultados', 'nada'] });
    expect(r.seconds).toBe(30);
    expect(r.kinds).toEqual(['resultados']);
    expect(resolveRotation({ tempo: 'abc', telas: '' }).kinds).toEqual([...TELAO_SLIDE_KINDS]);
  });
});

describe('rotationParams', () => {
  it('leva só o que difere do padrão', () => {
    expect(rotationParams({ on: true, seconds: 20, kinds: [...TELAO_SLIDE_KINDS] })).toEqual({ rodar: '1' });
    expect(rotationParams({ on: true, seconds: 30, kinds: ['chave', 'andamento'] }))
      .toEqual({ rodar: '1', tempo: '30', telas: 'andamento,chave' });
  });
  it('ida e volta pela URL dá o mesmo', () => {
    const s = { on: true, seconds: 15, kinds: ['proximos', 'classificacao'], window: 30, distantEvery: 0 };
    expect(resolveRotation(rotationParams(s))).toEqual(s);
  });
});

describe('navegação', () => {
  it('filtra pelos tipos escolhidos', () => {
    expect(slidesOfKinds(S, ['chave']).map((s) => s.key)).toEqual(['b']);
  });
  it('segue a tela pela chave e dá a volta', () => {
    expect(slideIndex(S, 'b')).toBe(1);
    expect(stepSlide(S, 'c', 1)).toBe('a');
    expect(stepSlide(S, 'a', -1)).toBe('c');
  });
  it('a tela que sumiu cede o lugar à que está na posição dela', () => {
    const semB = S.filter((s) => s.key !== 'b');
    expect(slideIndex(semB, 'b', 1)).toBe(1);
    expect(stepSlide(semB, 'b', 1, 1)).toBe('c');
    expect(stepSlide(semB, 'b', -1, 1)).toBe('a');
    expect(slideIndex(semB, 'b', 9)).toBe(1);
  });
  it('sem telas', () => {
    expect(slideIndex([], 'a')).toBe(-1);
    expect(stepSlide([], 'a')).toBeNull();
  });
});

describe('janela e partes distantes (docs/14 §6.2–6.3)', () => {
  const agora = Date.parse('2026-12-12T09:00:00-03:00');
  const tarde = Date.parse('2026-12-12T14:00:00-03:00');
  const lista = [
    { key: 'a', kind: 'andamento' },
    { key: 'g', kind: 'dia_de_jogo', at: tarde },
    { key: 'c', kind: 'chave', startsAt: agora + 20 * 60000 },
  ];
  it('janela e frequência pela URL, com padrão 60 min e 10 min', () => {
    expect(resolveRotation({ janela: '90', distantes: '5' })).toMatchObject({ window: 90, distantEvery: 5 });
    expect(resolveRotation({ janela: '7' })).toMatchObject({ window: 60 });
    expect(rotationParams({ on: true, seconds: 20, kinds: [...TELAO_SLIDE_KINDS], window: 0, distantEvery: 30 }))
      .toEqual({ rodar: '1', janela: '0', distantes: '30' });
  });
  it('distante = começa depois da janela; já começada nunca é distante', () => {
    expect(isDistantSlide(lista[1], { now: agora, windowMinutes: 60 })).toBe(true);
    expect(isDistantSlide(lista[2], { now: agora, windowMinutes: 60 })).toBe(false);
    expect(isDistantSlide(lista[0], { now: agora, windowMinutes: 60 })).toBe(false);
    // Perto da hora, vira tela comum.
    expect(isDistantSlide(lista[1], { now: tarde - 30 * 60000, windowMinutes: 60 })).toBe(false);
  });
  it('a distante só roda quando é a vez dela; 0 = sempre; só distantes = sempre', () => {
    expect(rotationPlaylist(lista, { now: agora, windowMinutes: 60, distantEvery: 10, due: false }).list.map((s) => s.key))
      .toEqual(['a', 'c']);
    const vez = rotationPlaylist(lista, { now: agora, windowMinutes: 60, distantEvery: 10, due: true });
    expect(vez.list.map((s) => s.key)).toEqual(['a', 'g', 'c']);
    expect(vez.distant).toEqual(['g']);
    expect(rotationPlaylist(lista, { now: agora, windowMinutes: 60, distantEvery: 0, due: false }).list).toHaveLength(3);
    expect(rotationPlaylist([lista[1]], { now: agora, windowMinutes: 60, distantEvery: 10, due: false }).list).toHaveLength(1);
  });
});
