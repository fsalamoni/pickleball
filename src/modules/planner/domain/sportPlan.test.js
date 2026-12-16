/**
 * O planejador nos outros esportes (docs/62 §5K): ritmo, níveis e simples do
 * esporte, e o que é criado nasce com ele. No pickleball, tudo como sempre.
 */
import { describe, it, expect } from 'vitest';
import { SPORT } from '@/core/domain/sports';
import { SPORT_LEVELS, sportLevelSteps } from '@/core/domain/sportLevels';
import { SKILL_LEVEL } from '@/modules/tournament/domain/constants';
import {
  CUSTOM_PACE, defaultPace, matchPaces, paceFor, paceMinutesFor, paceScoring,
  planBandCount, planBandId, planBandLevelId, planBandOfValue, planBandOptions, planBandText,
} from './sportPlan';
import { MATCH_PACES, PLAN_FORMAT, planFormatChoices, planFormatLabel, suggestScenarios } from './planner';
import { evaluateFormat } from './formats';
import { scenarioActions } from './implement';
import { peopleFromCounts } from './counts';
import { draftFromState, stateFromDraft } from './draft';

const turns = [{ id: 'noite', label: 'Noite', start: '19:00', end: '22:00', courts: 3 }];

describe('ritmo do esporte', () => {
  it('pickleball: os ritmos de sempre, sem placar gravado', () => {
    expect(matchPaces(SPORT.PICKLEBALL).map((p) => p.id)).toEqual(MATCH_PACES.map((p) => p.id));
    expect(defaultPace(SPORT.PICKLEBALL)).toBe(MATCH_PACES[0].id);
    expect(paceScoring(SPORT.PICKLEBALL, MATCH_PACES[0].id)).toBeNull();
  });

  it('outro esporte: os formatos de placar dele, com minutos plausíveis, e o formato vira placar', () => {
    [SPORT.TENNIS, SPORT.PADEL, SPORT.BEACH_TENNIS, SPORT.BADMINTON, SPORT.TABLE_TENNIS, SPORT.SQUASH].forEach((s) => {
      const lista = matchPaces(s);
      expect(lista.length).toBeGreaterThan(0);
      lista.forEach((p) => {
        expect(p.minutes).toBeGreaterThanOrEqual(10);
        expect(p.minutes).toBeLessThanOrEqual(180);
        expect(p.minutes % 5).toBe(0);
      });
      expect(paceScoring(s, defaultPace(s))).toEqual({ format: defaultPace(s) });
    });
    // Melhor de 3 sets dura mais que um set só.
    const tenis = Object.fromEntries(matchPaces(SPORT.TENNIS).map((p) => [p.id, p.minutes]));
    expect(tenis.sets3).toBeGreaterThan(tenis.set1);
    expect(tenis.sets3).toBeGreaterThan(tenis.sets3_mtb);
  });

  it('ritmo de outro esporte (ou vazio) cai no padrão; "Outro" vale em todos', () => {
    expect(paceFor(SPORT.TENNIS, MATCH_PACES[0].id)).toBe(defaultPace(SPORT.TENNIS));
    expect(paceFor(SPORT.TENNIS, '')).toBe(defaultPace(SPORT.TENNIS));
    expect(paceFor(SPORT.TENNIS, CUSTOM_PACE)).toBe(CUSTOM_PACE);
    expect(paceMinutesFor(SPORT.SQUASH, CUSTOM_PACE, '35')).toBe(35);
    expect(paceScoring(SPORT.SQUASH, CUSTOM_PACE)).toBeNull();
  });
});

describe('níveis do esporte', () => {
  it('pickleball não tem faixas próprias; os outros usam os níveis dele', () => {
    expect(planBandCount(SPORT.PICKLEBALL)).toBe(0);
    expect(planBandCount(SPORT.PADEL)).toBe(SPORT_LEVELS[SPORT.PADEL].length);
    expect(planBandOptions(SPORT.PADEL)[0].value).toBe('0');
  });

  it('do número do sorteio à posição e ao id gravado', () => {
    const steps = sportLevelSteps(SPORT.PADEL);
    expect(planBandOfValue(SPORT.PADEL, steps[3].value)).toBe(3);
    expect(planBandOfValue(SPORT.PADEL, null)).toBeNull();
    expect(planBandOfValue(SPORT.PICKLEBALL, 3.5)).toBeNull();
    expect(planBandId(SPORT.PADEL, 3)).toBe(SPORT_LEVELS[SPORT.PADEL][3].id);
  });

  it('o nome da faixa e a categoria da modalidade', () => {
    expect(planBandText(SPORT.PADEL, { bandFrom: 3, bandTo: 3 }, { pt: true })).toBe('5ª categoria');
    expect(planBandText(SPORT.PADEL, { bandFrom: 0, bandTo: 2 }, { pt: true })).toMatch(/^até /);
    expect(planBandText(SPORT.PICKLEBALL, { bandFrom: 0, bandTo: 1 })).toBe('');
    expect(planBandLevelId(SPORT.PADEL, { bandFrom: 3, bandTo: 3 })).toBe(SPORT_LEVELS[SPORT.PADEL][3].id);
    expect(planBandLevelId(SPORT.PADEL, { bandFrom: 2, bandTo: 3 })).toBeNull();
  });
});

describe('jogo de simples', () => {
  it('só formatos de pontos corridos, grupos e chave; o dia de jogo só onde ele começa em simples', () => {
    expect(planFormatChoices({ singles: true, daySingles: false })).not.toContain(PLAN_FORMAT.PLAY);
    expect(planFormatChoices({ singles: true, daySingles: true })).toContain(PLAN_FORMAT.PLAY);
    expect(planFormatChoices({ singles: true })).not.toContain(PLAN_FORMAT.AMERICANO);
    expect(evaluateFormat(PLAN_FORMAT.AMERICANO, 8, { singles: true })).toBeNull();
    expect(planFormatLabel(PLAN_FORMAT.ROUND_ROBIN_PAIRS, true)).toBe('Simples em pontos corridos');
  });

  it('com 7 pessoas em simples todos jogam pontos corridos (nada de dupla)', () => {
    const op = evaluateFormat(PLAN_FORMAT.ROUND_ROBIN_PAIRS, 7, { singles: true });
    expect(op).toBeTruthy();
    expect(op.pairs ?? null).toBeNull();
  });
});

describe('do planejamento ao que é criado', () => {
  const pessoas = (n, bands) => Array.from({ length: n }, (_, i) => ({
    id: `u${i}`, gender: i % 2 ? 'male' : 'female', level: null, band: i % bands, turns: ['noite'],
  }));

  it('outro esporte em simples: modalidade com esporte, categoria do esporte e placar do ritmo', () => {
    const people = pessoas(16, 2);
    // Seis mesas por quatro horas: cabe um torneio de simples para 16.
    const mesas = [{ id: 'noite', label: 'Noite', start: '18:00', end: '22:00', courts: 6 }];
    const result = suggestScenarios({
      people, turns: mesas, matchMinutes: 20, singles: true, bands: planBandCount(SPORT.TABLE_TENNIS),
      formats: planFormatChoices({ singles: true }),
    });
    expect(result.scenarios.length).toBeGreaterThan(0);
    const mapa = new Map(people.map((p) => [p.id, { name: p.id, levelCode: null }]));
    const acoes = scenarioActions(result.scenarios[0], {
      turns: mesas, date: '2026-12-20', matchMinutes: 20, people: mapa, sport: SPORT.TABLE_TENNIS, pace: '3x11',
    });
    expect(acoes.length).toBeGreaterThan(0);
    acoes.forEach((a) => {
      expect(a.modality.sport).toBe(SPORT.TABLE_TENNIS);
      expect(a.modality.format).toBe('singles');
      expect(a.modality.stages.every((f) => f.scoring_override?.format === '3x11')).toBe(true);
      expect(a.modality.skill_level === SKILL_LEVEL.OPEN || SPORT_LEVELS[SPORT.TABLE_TENNIS].some((l) => l.id === a.modality.skill_level)).toBe(true);
    });
  });

  it('pickleball: nada de esporte nem placar gravado (como sempre)', () => {
    const people = pessoas(12, 1).map((p) => ({ ...p, band: null, level: 3.5 }));
    const result = suggestScenarios({ people, turns, matchMinutes: 20 });
    const mapa = new Map(people.map((p) => [p.id, { name: p.id }]));
    scenarioActions(result.scenarios[0], { turns, date: '2026-12-20', matchMinutes: 20, people: mapa, sport: SPORT.PICKLEBALL, pace: MATCH_PACES[0].id })
      .forEach((a) => {
        const doc = a.modality || a.gameDay;
        expect(doc.sport).toBeUndefined();
        expect(doc.scoring).toBeUndefined();
        (a.modality?.stages || []).forEach((f) => expect(f.scoring_override).toBeUndefined());
      });
  });

  it('as contagens do torneio avulso usam a posição do nível do esporte', () => {
    const rows = [{ gender: 'female', band: '2', count: 3 }, { gender: 'male', band: '', count: 2 }];
    const gente = peopleFromCounts(rows, { bands: planBandCount(SPORT.PADEL) });
    expect(gente.map((p) => p.band)).toEqual([2, 2, 2, null, null]);
    expect(gente.every((p) => p.level === null)).toBe(true);
  });

  it('o planejamento guardado leva o esporte e o simples, e volta com eles', () => {
    const draft = draftFromState({ turns, pace: '3x11', customMinutes: '20', sport: SPORT.TABLE_TENNIS, singles: true });
    expect(draft).toMatchObject({ sport: SPORT.TABLE_TENNIS, singles: true });
    expect(stateFromDraft(draft)).toMatchObject({ sport: SPORT.TABLE_TENNIS, singles: true });
    const pick = draftFromState({ turns, pace: '11', customMinutes: '20', sport: SPORT.PICKLEBALL });
    expect(pick.sport).toBeUndefined();
    expect(stateFromDraft({ ...pick, sport: 'xadrez' }).sport).toBe(SPORT.PICKLEBALL);
  });
});
