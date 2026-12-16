import { describe, it, expect } from 'vitest';
import { SPORT, SPORT_IDS } from './sports.js';
import {
  SCORE_UNIT, addPieceLabel, deuceChoices, isMatchTiebreak, pieceLabel, scoringFormats, scoringOf,
  scoringPatch, scoringSummary, setIssue, tallyText, unitWord,
} from './sportScoring.js';

const dia = (sport, scoring) => ({ sport, scoring });
const aviso = (sc, a, b, i = 0) => setIssue(sc, { a, b }, i);

describe('catálogo', () => {
  it('⭐ pickleball (e documento sem esporte) não tem formato: o placar de sempre', () => {
    [scoringOf(null), scoringOf({}), scoringOf(dia(SPORT.PICKLEBALL, { format: 'sets3' }))].forEach((sc) => {
      expect(sc).toMatchObject({ custom: false, format: null, unit: SCORE_UNIT.POINTS, piece: 'set', startRows: 1, maxSets: 5 });
      expect(scoringSummary(sc)).toBeNull();
      expect(aviso(sc, 3, 99)).toBeNull();
    });
    expect(scoringFormats(SPORT.PICKLEBALL)).toEqual([]);
    expect(scoringPatch(SPORT.PICKLEBALL, { format: 'sets3' })).toBeNull();
  });

  it('⭐ todo outro esporte tem formatos, e o padrão do dia é um deles', () => {
    SPORT_IDS.filter((id) => id !== SPORT.PICKLEBALL).forEach((id) => {
      const formatos = scoringFormats(id);
      expect(formatos.length).toBeGreaterThan(1);
      expect(new Set(formatos.map((f) => f.id)).size).toBe(formatos.length);
      formatos.forEach((f) => expect(f.label).toBeTruthy());
      const sc = scoringOf(dia(id));
      expect(sc.custom).toBe(true);
      expect(formatos.map((f) => f.id)).toContain(sc.format);
    });
  });

  it('as duas famílias: games e sets no tênis, padel e beach tennis; pontos nos demais', () => {
    [SPORT.TENNIS, SPORT.PADEL, SPORT.BEACH_TENNIS].forEach((id) => {
      expect(scoringOf(dia(id))).toMatchObject({ format: 'set1', unit: SCORE_UNIT.GAMES, piece: 'set', to: 6 });
    });
    expect(scoringOf(dia(SPORT.BADMINTON))).toMatchObject({ format: '1x21', unit: SCORE_UNIT.POINTS, piece: 'game', cap: 30 });
    expect(scoringOf(dia(SPORT.TABLE_TENNIS))).toMatchObject({ format: '3x11', piece: 'set', bestOf: 3, startRows: 2 });
    expect(scoringOf(dia(SPORT.SQUASH))).toMatchObject({ format: '3x11', piece: 'game' });
    expect(scoringOf(dia(SPORT.TABLE_TENNIS, { format: '7x11' }))).toMatchObject({ bestOf: 7, startRows: 4, maxSets: 7 });
  });

  it('formato que não é do esporte (sobrou de uma troca) vale o padrão dele', () => {
    expect(scoringOf(dia(SPORT.BADMINTON, { format: 'sets3' })).format).toBe('1x21');
    expect(scoringOf(dia(SPORT.TENNIS, { format: '3x21', deuce: 'golden' }))).toMatchObject({ format: 'set1', deuce: 'ad' });
  });

  it('a regra do 40 a 40: vantagem no tênis, ponto de ouro no padel, sem vantagem no beach tennis', () => {
    expect(scoringOf(dia(SPORT.TENNIS)).deuce).toBe('ad');
    expect(scoringOf(dia(SPORT.PADEL)).deuce).toBe('golden');
    expect(scoringOf(dia(SPORT.PADEL, { deuce: 'star' })).deuce).toBe('star');
    expect(scoringOf(dia(SPORT.BEACH_TENNIS)).deuce).toBe('noad');
    expect(deuceChoices(SPORT.PADEL, 'sets3').map((d) => d.id)).toEqual(['golden', 'ad', 'star']);
    // Beach tennis tem regra única (some o seletor, a regra é dita); por pontos e nos esportes de pontos, nenhuma.
    expect(deuceChoices(SPORT.BEACH_TENNIS, 'set1')).toHaveLength(1);
    expect(deuceChoices(SPORT.PADEL, 'points')).toEqual([]);
    expect(scoringOf(dia(SPORT.PADEL, { format: 'points', deuce: 'star' }))).toMatchObject({ unit: SCORE_UNIT.POINTS, deuce: null });
    expect(deuceChoices(SPORT.BADMINTON)).toEqual([]);
  });

  it('scoringPatch guarda só ids do esporte', () => {
    expect(scoringPatch(SPORT.PADEL, { format: 'sets3_mtb', deuce: 'star', x: 1 })).toEqual({ format: 'sets3_mtb', deuce: 'star' });
    expect(scoringPatch(SPORT.TENNIS, { format: 'pro8', deuce: 'golden' })).toEqual({ format: 'pro8' });
    expect(scoringPatch(SPORT.PADEL, { format: 'points', deuce: 'ad' })).toEqual({ format: 'points' });
    expect(scoringPatch(SPORT.SQUASH, { format: '7x11' })).toBeNull();
    expect(scoringPatch(SPORT.SQUASH, null)).toBeNull();
  });

  it('⭐ o torneio tem o próprio padrão (base "tour"), e o do dia de jogo não muda', () => {
    SPORT_IDS.filter((s) => s !== SPORT.PICKLEBALL).forEach((sport) => {
      const ids = scoringFormats(sport).map((f) => f.id);
      expect(ids, sport).toContain(scoringOf(dia(sport), 'tour').format);
    });
    expect(scoringOf(dia(SPORT.TENNIS)).format).toBe('set1');
    expect(scoringOf(dia(SPORT.TENNIS), 'tour')).toMatchObject({ format: 'sets3', bestOf: 3 });
    expect(scoringOf(dia(SPORT.BEACH_TENNIS), 'tour')).toMatchObject({ format: 'sets3_mtb', mtb: 10 });
    expect(scoringOf(dia(SPORT.BADMINTON), 'tour').format).toBe('3x21');
    // O formato escolhido vence o padrão; o 40 a 40 é o do formato do torneio.
    expect(scoringOf(dia(SPORT.TENNIS, { format: 'pro8' }), 'tour').format).toBe('pro8');
    expect(deuceChoices(SPORT.PADEL, undefined, 'tour').map((d) => d.id)).toContain('golden');
    expect(scoringOf(dia(SPORT.PICKLEBALL), 'tour').custom).toBe(false);
  });
});

describe('as palavras de cada esporte', () => {
  it('set ou game, pontos ou games, e o match tie-break na linha dele', () => {
    const tenis = scoringOf(dia(SPORT.TENNIS, { format: 'sets3_mtb' }));
    expect([0, 1, 2].map((i) => isMatchTiebreak(tenis, i))).toEqual([false, false, true]);
    expect(pieceLabel(tenis, 1)).toBe('Set 2');
    expect(pieceLabel(tenis, 2)).toBe('Match tie-break');
    expect(unitWord(tenis)).toBe('games');
    expect(tallyText(tenis, { score_a: 2, score_b: 1, points_a: 10, points_b: 10 })).toMatch(/Por sets: 2 × 1 .*em games/);
    expect(scoringSummary(tenis)).toMatch(/Melhor de 3 sets.*match tie-break.*Com vantagem/);

    const bad = scoringOf(dia(SPORT.BADMINTON, { format: '3x21' }));
    expect(pieceLabel(bad, 0)).toBe('Game 1');
    expect(addPieceLabel(bad)).toBe('Adicionar game');
    expect(unitWord(bad)).toBe('pontos');
    expect(tallyText(bad, { score_a: 2, score_b: 0, points_a: 42, points_b: 30 })).toMatch(/Por games: 2 × 0/);
    expect(scoringSummary(bad)).toBe('Melhor de 3 games de 21 pontos');
    expect(scoringSummary(scoringOf(dia(SPORT.TABLE_TENNIS, { format: '1x11' })))).toBe('1 set de 11 pontos');
  });
});

describe('setIssue — a regra oficial é AVISADA, nunca imposta', () => {
  it('set de tênis até 6: 6-0 a 6-4, 7-5 e 7-6', () => {
    const sc = scoringOf(dia(SPORT.TENNIS));
    [[6, 0], [6, 4], [4, 6], [7, 5], [7, 6], [6, 7]].forEach(([a, b]) => expect(aviso(sc, a, b)).toBeNull());
    [[6, 5], [5, 3], [8, 6], [7, 4], [61, 0]].forEach(([a, b]) => expect(aviso(sc, a, b)).toMatch(/termina em 6/));
  });

  it('set curto (4) e pro set (8)', () => {
    const curto = scoringOf(dia(SPORT.BEACH_TENNIS, { format: 'short4' }));
    [[4, 2], [5, 3], [5, 4]].forEach(([a, b]) => expect(aviso(curto, a, b)).toBeNull());
    expect(aviso(curto, 6, 4)).toMatch(/até 4 games/);
    const pro = scoringOf(dia(SPORT.PADEL, { format: 'pro8' }));
    [[8, 6], [9, 7], [9, 8]].forEach(([a, b]) => expect(aviso(pro, a, b)).toBeNull());
    expect(aviso(pro, 8, 7)).toBeTruthy();
  });

  it('⭐ match tie-break: até 10 com 2 de diferença, só na linha decisiva', () => {
    const sc = scoringOf(dia(SPORT.BEACH_TENNIS, { format: 'sets3_mtb' }));
    [[10, 8], [10, 0], [12, 10], [9, 11]].forEach(([a, b]) => expect(aviso(sc, a, b, 2)).toBeNull());
    [[10, 9], [7, 5], [13, 10]].forEach(([a, b]) => expect(aviso(sc, a, b, 2)).toMatch(/match tie-break/));
    // Nas duas primeiras linhas é set normal.
    expect(aviso(sc, 10, 8, 0)).toMatch(/termina em 6/);
  });

  it('pontos com teto (badminton 21→30 e 15→21) e sem teto (tênis de mesa, squash)', () => {
    const b21 = scoringOf(dia(SPORT.BADMINTON));
    [[21, 19], [21, 0], [22, 20], [29, 27], [30, 29], [30, 28]].forEach(([a, b]) => expect(aviso(b21, a, b)).toBeNull());
    [[21, 20], [25, 20], [31, 29], [15, 10]].forEach(([a, b]) => expect(aviso(b21, a, b)).toMatch(/até 21 pontos.*no máximo 30/));
    const b15 = scoringOf(dia(SPORT.BADMINTON, { format: '3x15' }));
    [[15, 13], [16, 14], [21, 20]].forEach(([a, b]) => expect(aviso(b15, a, b)).toBeNull());
    expect(aviso(b15, 22, 20)).toBeTruthy();
    const mesa = scoringOf(dia(SPORT.TABLE_TENNIS));
    [[11, 9], [12, 10], [18, 16]].forEach(([a, b]) => expect(aviso(mesa, a, b)).toBeNull());
    expect(aviso(mesa, 11, 10)).toMatch(/até 11 pontos, com 2 de diferença\./);
  });

  it('não opina em branco, empatado, nem no formato por pontos', () => {
    const sc = scoringOf(dia(SPORT.TENNIS));
    expect(aviso(sc, '', 6)).toBeNull();
    expect(aviso(sc, 5, 5)).toBeNull();
    expect(aviso(scoringOf(dia(SPORT.PADEL, { format: 'points' })), 14, 10)).toBeNull();
  });
});
