import { describe, it, expect } from 'vitest';
import { SPORT } from '@/core/domain/sports';
import { SPORT_LEVELS, sportLevelValue } from '@/core/domain/sportLevels';
import { sportPlayers } from './sportPlayers';

const NIVEIS = SPORT_LEVELS[SPORT.PADEL].map((n) => n.id);
const de = (id, nivel, over = {}) => ({
  id, platform_name: id, sports: [SPORT.PADEL], ...(nivel != null ? { sport_levels: { [SPORT.PADEL]: NIVEIS[nivel] } } : {}), ...over,
});
const meu = sportLevelValue(SPORT.PADEL, NIVEIS[3]);

describe('sportPlayers — quem joga o esporte, pelo nível declarado NELE', () => {
  const diretorio = [
    de('longe', 7), de('igual', 3), de('vizinho', 4), de('sem-nivel', null), de('eu', 3),
    { id: 'so-pickleball', platform_name: 'x' },
    { id: 'de-outro', platform_name: 'y', sports: [SPORT.TENNIS] },
    // Par largado: o nível ficou gravado, mas a pessoa tirou o esporte.
    { id: 'largou', platform_name: 'z', sports: [SPORT.TENNIS], sport_levels: { [SPORT.PADEL]: NIVEIS[3] } },
  ];

  it('lista só quem marcou o esporte, sem mim, do nível mais próximo ao mais distante; sem nível, no fim', () => {
    const lista = sportPlayers(diretorio, { sport: SPORT.PADEL, uid: 'eu', myLevel: meu });
    expect(lista.map((p) => p.id)).toEqual(['igual', 'vizinho', 'longe', 'sem-nivel']);
    expect(lista[0]).toMatchObject({ sport_level: NIVEIS[3], level_gap: 0 });
    expect(lista[3]).toMatchObject({ sport_level: null, level_gap: null });
  });

  it('"nível parecido": até um nível de diferença — e quem não declarou sai', () => {
    const lista = sportPlayers(diretorio, { sport: SPORT.PADEL, uid: 'eu', myLevel: meu, closeOnly: true });
    expect(lista.map((p) => p.id)).toEqual(['igual', 'vizinho']);
  });

  it('sem o MEU nível no esporte ninguém é barrado, mesmo pedindo nível parecido', () => {
    const lista = sportPlayers(diretorio, { sport: SPORT.PADEL, uid: 'eu', myLevel: null, closeOnly: true });
    expect(lista.map((p) => p.id)).toEqual(['igual', 'longe', 'sem-nivel', 'vizinho']);
  });

  it('diretório vazio ou ausente devolve lista vazia', () => {
    expect(sportPlayers(undefined, { sport: SPORT.PADEL })).toEqual([]);
  });
});
