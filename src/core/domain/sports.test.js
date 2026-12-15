import { describe, it, expect } from 'vitest';
import { DEFAULT_FEATURE_FLAGS, FEATURE_FLAG } from '@/core/featureFlags';
import {
  SPORT, SPORT_IDS, SPORT_META, DEFAULT_SPORT, isSport, sportLabel, sportOf, sportsOf,
  normalizeSports, enabledSports, sportChoices, showsSports,
} from './sports.js';

const com = (...flags) => ({ ...DEFAULT_FEATURE_FLAGS, ...Object.fromEntries(flags.map((f) => [f, true])) });

describe('catálogo de esportes', () => {
  it('os ids são gravados: a lista e a ordem não mudam', () => {
    expect(SPORT_IDS).toEqual(['pickleball', 'beach_tennis', 'tennis', 'padel', 'badminton', 'table_tennis', 'squash']);
    expect(Object.values(SPORT)).toEqual(SPORT_IDS);
    expect(DEFAULT_SPORT).toBe('pickleball');
  });

  it('todo esporte tem nome; só o tênis de mesa joga em mesa', () => {
    SPORT_IDS.forEach((id) => expect(sportLabel(id)).toBeTruthy());
    expect(SPORT_IDS.filter((id) => SPORT_META[id].venue === 'table')).toEqual(['table_tennis']);
  });

  it('⭐ sem esporte gravado = pickleball (nada é migrado)', () => {
    expect(sportOf({})).toBe('pickleball');
    expect(sportOf(null)).toBe('pickleball');
    expect(sportOf({ sport: '' })).toBe('pickleball');
    expect(sportOf({ sport: 'padel' })).toBe('padel');
    expect(sportsOf({})).toEqual(['pickleball']);
    expect(sportsOf({ sports: [] })).toEqual(['pickleball']);
    expect(sportsOf(undefined)).toEqual(['pickleball']);
  });

  it('a lista de um documento sai sem repetição e na ordem do catálogo', () => {
    expect(sportsOf({ sports: ['squash', 'tennis', 'squash', 'pickleball'] })).toEqual(['pickleball', 'tennis', 'squash']);
  });

  it('id que este código não conhece continua na lista (o gravado não some) e não vira pickleball', () => {
    expect(sportsOf({ sports: ['frescobol'] })).toEqual(['frescobol']);
    expect(sportOf({ sport: 'frescobol' })).toBe('frescobol');
    expect(isSport('frescobol')).toBe(false);
    expect(isSport('constructor')).toBe(false);
    expect(sportLabel('frescobol')).toBe('frescobol');
  });

  it('para gravar, só os conhecidos', () => {
    expect(normalizeSports(['padel', 'frescobol', 'padel', 7, null])).toEqual(['padel']);
    expect(normalizeSports(undefined)).toEqual([]);
  });
});

describe('flag por esporte', () => {
  it('o pickleball não tem flag; cada um dos outros tem a sua, e ela existe', () => {
    expect(SPORT_META.pickleball.flag).toBeNull();
    const flags = SPORT_IDS.filter((id) => id !== 'pickleball').map((id) => SPORT_META[id].flag);
    expect(new Set(flags).size).toBe(6);
    flags.forEach((f) => expect(Object.values(FEATURE_FLAG)).toContain(f));
  });

  it('⭐ com todas desligadas: só pickleball, sem seletor e sem selo', () => {
    expect(enabledSports(DEFAULT_FEATURE_FLAGS)).toEqual(['pickleball']);
    expect(enabledSports(undefined)).toEqual(['pickleball']);
    expect(sportChoices(DEFAULT_FEATURE_FLAGS, ['pickleball'])).toEqual(['pickleball']);
    expect(showsSports(DEFAULT_FEATURE_FLAGS, ['pickleball'])).toBe(false);
    expect(showsSports(DEFAULT_FEATURE_FLAGS, [])).toBe(false);
  });

  it('ligar um esporte libera só ele', () => {
    const flags = com(FEATURE_FLAG.SPORT_PADEL);
    expect(enabledSports(flags)).toEqual(['pickleball', 'padel']);
    expect(showsSports(flags, ['pickleball'])).toBe(true);
  });

  it('⭐ a flag tira a opção de escolher, nunca esconde o que está gravado', () => {
    // A quadra já é de beach tennis e a flag foi desligada depois.
    expect(sportChoices(DEFAULT_FEATURE_FLAGS, ['beach_tennis'])).toEqual(['pickleball', 'beach_tennis']);
    expect(showsSports(DEFAULT_FEATURE_FLAGS, ['beach_tennis'])).toBe(true);
    expect(sportChoices(com(FEATURE_FLAG.SPORT_TENNIS), ['squash'])).toEqual(['pickleball', 'tennis', 'squash']);
  });
});
