import { describe, it, expect } from 'vitest';
import { PLAN_ACTION, actionsSummary, scenarioActions, segmentNamePt, stagesFor } from './implement';
import { suggestScenarios } from './planner';
import { PLAN_EXCEPTION, PLAN_FORMAT } from './formats';
import { normalizePhases } from '@/modules/tournament/domain/phases';
import { etapaGroupSizes } from '@/modules/tournament/domain/americanoEtapas';

const turns = [{ id: 'noite', label: 'Noite', start: '19:00', end: '22:00', courts: 3 }];
const gente = (n, extra = 0) => {
  const people = new Map();
  for (let i = 0; i < n; i += 1) people.set(`u${i}`, { name: `P${i}`, level: 3 + (i % 10) / 10, gender: i % 2 ? 'male' : 'female' });
  for (let i = 0; i < extra; i += 1) people.set(`sim-${i}`, { name: `Sim${i}`, extra: true });
  return people;
};

describe('implementar um cenário', () => {
  it('Americano vira modalidade de simples com todos inscritos; quem é só da simulação fica de fora', () => {
    const people = gente(7, 1);
    const scenario = { turns: [{ turnId: 'noite', segments: [{ format: PLAN_FORMAT.AMERICANO, gender: null, people: [...people.keys()], courts: 2, exception: null }] }] };
    const [a] = scenarioActions(scenario, { turns, date: '2026-12-20', matchMinutes: 20, people });
    expect(a.kind).toBe(PLAN_ACTION.MODALITY);
    expect(a.modality.format).toBe('singles');
    expect(a.modality.max_entries).toBe(8);
    expect(a.modality.play_date).toBe('2026-12-20');
    expect(a.modality.play_start_time).toBe('19:00');
    expect(a.people).toHaveLength(7);
    expect(a.skipped).toEqual(['Sim0']);
    expect(a.modality.name).toBe('Todos · Americano');
  });

  it('no torneio avulso (register: false) a modalidade nasce vazia e ninguém fica de fora', () => {
    const people = gente(0, 8);
    const scenario = { turns: [{ turnId: 'noite', segments: [{ format: PLAN_FORMAT.AMERICANO, gender: null, people: [...people.keys()], courts: 2, exception: null }] }] };
    const [a] = scenarioActions(scenario, { turns, date: '2026-12-20', matchMinutes: 20, people, register: false });
    expect(a.people).toEqual([]);
    expect(a.skipped).toEqual([]);
    expect(a.modality.max_entries).toBe(8);
  });

  it('o complemento do Americano e a consolação viram exceções das fases', () => {
    const americano = normalizePhases(stagesFor({ format: PLAN_FORMAT.AMERICANO, exception: PLAN_EXCEPTION.COMPLEMENT }));
    expect(americano[0].exceptions.map((e) => e.kind)).toEqual(['americano_complement']);
    const chave = normalizePhases(stagesFor({ format: PLAN_FORMAT.KNOCKOUT_CONSOLATION, exception: PLAN_EXCEPTION.CONSOLATION }));
    expect(chave[0].exceptions.map((e) => e.kind)).toEqual(['consolation']);
  });

  it('grupos e chave levam os tamanhos sugeridos; etapas levam a quantidade de etapas', () => {
    const g = normalizePhases(stagesFor({ format: PLAN_FORMAT.GROUPS_KNOCKOUT, groups: [4, 4, 3] }));
    expect(g.map((s) => s.type)).toEqual(['groups', 'knockout']);
    expect(g[0].custom_group_sizes).toEqual([4, 4, 3]);
    const e = normalizePhases(stagesFor({ format: PLAN_FORMAT.AMERICANO_ETAPAS, etapas: 3 }));
    expect(e[0].etapa_count).toBe(3);
    expect(e[0].max_per_group).toBe(4);
  });

  it('dupla nasce vazia (pairsLater); dia de jogo leva data, hora e as pessoas', () => {
    const people = gente(8);
    const ids = [...people.keys()];
    const scenario = { turns: [{ turnId: 'noite', segments: [
      { format: PLAN_FORMAT.ROUND_ROBIN_PAIRS, gender: 'female', people: ids.slice(0, 4), pairs: 2, courts: 1 },
      { format: PLAN_FORMAT.PLAY, gender: null, people: ids.slice(4), courts: 2 },
    ] }] };
    const acoes = scenarioActions(scenario, { turns, date: '2026-12-20', matchMinutes: 20, people });
    expect(acoes[0].pairsLater).toBe(true);
    expect(acoes[0].people).toEqual([]);
    expect(acoes[0].modality.gender_category).toBe('female');
    expect(acoes[1].kind).toBe(PLAN_ACTION.GAME_DAY);
    expect(acoes[1].gameDay).toMatchObject({ date_time: '2026-12-20T19:00', format: 'americano_live', play_courts: 2 });
    // ao mesmo tempo, cada parte nas suas quadras do local (docs/26 §17)
    expect(acoes[0].modality.court_numbers).toEqual([1]);
    expect(acoes[1].gameDay.court_numbers).toEqual([2, 3]);
    expect(acoes[1].people).toHaveLength(4);
    expect(actionsSummary(acoes)).toMatchObject({ modalities: 1, gameDays: 1, registrations: 0, pairsLater: 1 });
  });

  it('nome em português com a faixa; faixa exata vira a categoria oficial', () => {
    expect(segmentNamePt({ gender: 'male', levelMin: 3.5, levelMax: 3.999 })).toBe('Masculina · 3,500 a 3,999');
    const people = gente(4);
    const scenario = { turns: [{ turnId: 'noite', segments: [{ format: PLAN_FORMAT.AMERICANO, gender: null, levelMin: 3.5, levelMax: 3.999, people: [...people.keys()], courts: 1 }] }] };
    expect(scenarioActions(scenario, { turns, date: '2026-12-20', matchMinutes: 20, people })[0].modality.skill_level).toBe('3.500-3.999');
  });

  it('todo cenário sugerido vira fases válidas, e as etapas sorteiam os mesmos grupos', () => {
    const people = gente(22);
    const r = suggestScenarios({
      people: [...people.entries()].map(([id, p]) => ({ id, gender: p.gender, level: p.level, turns: ['dia'] })),
      turns: [{ ...turns[0], start: '08:00', end: '18:00', courts: 4 }],
      matchMinutes: 20, allowExceptions: true,
    });
    expect(r.scenarios.length).toBeGreaterThan(0);
    r.scenarios.forEach((s) => {
      scenarioActions(s, { turns, date: '2026-12-20', matchMinutes: 20, people }).forEach((a) => {
        if (a.kind !== PLAN_ACTION.MODALITY) return;
        const fases = normalizePhases(a.modality.stages);
        expect(fases.length).toBeGreaterThan(0);
        if (a.format === PLAN_FORMAT.AMERICANO_ETAPAS) {
          const seg = s.turns.flatMap((t) => t.segments).find((g) => g.format === a.format);
          expect(etapaGroupSizes(a.people.length, 4, { complement: Boolean(a.exception) })).toEqual(seg.groups);
        }
      });
    });
  });
});
