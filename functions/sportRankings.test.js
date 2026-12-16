import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { esportesDosJogos, linhasDoEsporte, idDaLinha } = require('./sportRankings.js');

const jogo = (a, b, winner, at) => ({ side_a: [a], side_b: [b], winner, points_a: 6, points_b: 3, at });

describe('ranking de cada esporte (docs/62 §5M)', () => {
  it('os esportes vêm dos jogos e das ligas; pickleball (sem esporte) e id inválido ficam de fora', () => {
    expect(esportesDosJogos({
      tournamentMatches: [{ sport: 'tennis' }, {}, { sport: 'X!' }],
      clubEventMatches: [{ sport: 'padel' }],
      leagueBySport: { badminton: [], 'Nao Vale': [] },
    })).toEqual(['badminton', 'padel', 'tennis']);
  });

  it('linhas em ordem de rating, com o nível declarado NO esporte e sem os níveis do pickleball', () => {
    const profileById = new Map([
      ['u1', { platform_name: 'Ana', level: 'avancado', sport_levels: { tennis: 'c3', padel: 'p1' } }],
      ['u2', { platform_name: 'Bia' }],
    ]);
    const resumo = (p) => ({ platform_name: p.platform_name || 'Atleta', level: p.level || null });
    const linhas = linhasDoEsporte('tennis', [jogo('u1', 'u2', 'a', 1), jogo('u1', 'u2', 'a', 2)], { profileById, resumo });
    expect(linhas.map((l) => [l.uid, l.position, l.wins])).toEqual([['u1', 1, 2], ['u2', 2, 0]]);
    expect(linhas[0]).toMatchObject({ sport: 'tennis', platform_name: 'Ana', level: null, sport_level: 'c3' });
    expect(linhas[1].sport_level).toBeNull();
    expect(idDaLinha(linhas[0])).toBe('tennis_u1');
  });

  it('conta excluída não ocupa posição, e a numeração fecha', () => {
    const linhas = linhasDoEsporte('padel', [jogo('u1', 'u2', 'a', 1), jogo('u3', 'u1', 'a', 2)], { excluidas: new Set(['u3']) });
    expect(linhas.map((l) => l.uid)).not.toContain('u3');
    expect(linhas.map((l) => l.position)).toEqual([1, 2]);
  });
});
