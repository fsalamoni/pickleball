import { describe, it, expect } from 'vitest';
import { findCourtConflicts } from '@/core/domain/courtNumbers';
import {
  normalizeSchedulingConfig,
  normalizeTimeString,
  normalizeDateString,
  buildStartAtISO,
  computeWindowSlots,
  buildCourts,
  modalityCourtWindow,
  remapMatchCourts,
  assignSchedule,
  DEFAULT_COURT_COUNT,
  DEFAULT_MATCH_DURATION_MINUTES,
  MAX_COURT_COUNT,
} from './scheduling.js';

describe('normalizeSchedulingConfig', () => {
  it('aplica defaults quando vazio', () => {
    const cfg = normalizeSchedulingConfig({});
    expect(cfg.court_count).toBe(DEFAULT_COURT_COUNT);
    expect(cfg.match_duration_minutes).toBe(DEFAULT_MATCH_DURATION_MINUTES);
    expect(cfg.play_date).toBeNull();
    expect(cfg.play_start_time).toBeNull();
    expect(cfg.play_end_time).toBeNull();
  });

  it('limita quadras e duração aos intervalos válidos', () => {
    expect(normalizeSchedulingConfig({ court_count: 0 }).court_count).toBe(1);
    expect(normalizeSchedulingConfig({ court_count: 9999 }).court_count).toBe(MAX_COURT_COUNT);
    expect(normalizeSchedulingConfig({ match_duration_minutes: 1 }).match_duration_minutes).toBe(5);
    expect(normalizeSchedulingConfig({ match_duration_minutes: 99999 }).match_duration_minutes).toBe(600);
  });

  it('aceita horários/datas válidos e rejeita inválidos', () => {
    const ok = normalizeSchedulingConfig({
      court_count: 2,
      match_duration_minutes: 40,
      play_date: '2026-06-20',
      play_start_time: '14:00',
      play_end_time: '18:30',
    });
    expect(ok).toEqual({
      court_count: 2,
      court_numbers: null,
      match_duration_minutes: 40,
      play_date: '2026-06-20',
      play_start_time: '14:00',
      play_end_time: '18:30',
    });
    const bad = normalizeSchedulingConfig({
      play_date: '20/06/2026',
      play_start_time: '25:00',
      play_end_time: 'abc',
    });
    expect(bad.play_date).toBeNull();
    expect(bad.play_start_time).toBeNull();
    expect(bad.play_end_time).toBeNull();
  });
});

describe('normalizeTimeString / normalizeDateString', () => {
  it('valida horários', () => {
    expect(normalizeTimeString('09:05')).toBe('09:05');
    expect(normalizeTimeString('23:59')).toBe('23:59');
    expect(normalizeTimeString('24:00')).toBeNull();
    expect(normalizeTimeString('9:5')).toBeNull();
    expect(normalizeTimeString(null)).toBeNull();
  });
  it('valida datas', () => {
    expect(normalizeDateString('2026-01-31')).toBe('2026-01-31');
    expect(normalizeDateString('2026-13-01')).toBeNull();
    expect(normalizeDateString('not-a-date')).toBeNull();
  });
});

describe('buildStartAtISO', () => {
  it('data base AAAA-MM-DD é o dia LOCAL, não o UTC', () => {
    const iso = buildStartAtISO(null, '14:00', '2026-06-20');
    expect(iso).toBe(new Date('2026-06-20T14:00:00').toISOString());
  });

  it('combina data e horário', () => {
    const iso = buildStartAtISO('2026-06-20', '14:00');
    expect(iso).toBe(new Date('2026-06-20T14:00:00').toISOString());
  });
  it('usa fallback de data quando ausente', () => {
    const iso = buildStartAtISO(null, '08:00', '2026-06-20T00:00:00.000Z');
    expect(iso).not.toBeNull();
    expect(new Date(iso).getHours()).toBe(8);
  });
  it('retorna null sem horário', () => {
    expect(buildStartAtISO('2026-06-20', null)).toBeNull();
  });
});

describe('computeWindowSlots', () => {
  it('calcula quantos jogos cabem na janela', () => {
    expect(computeWindowSlots('14:00', '18:00', 30)).toBe(8);
    expect(computeWindowSlots('14:00', '15:00', 45)).toBe(1);
    expect(computeWindowSlots('14:00', '14:20', 30)).toBe(0);
  });
  it('retorna null quando faltam dados ou janela inválida', () => {
    expect(computeWindowSlots(null, '18:00', 30)).toBeNull();
    expect(computeWindowSlots('18:00', '14:00', 30)).toBeNull();
  });
});

describe('buildCourts', () => {
  it('gera N quadras nomeadas', () => {
    const courts = buildCourts(3);
    expect(courts).toHaveLength(3);
    expect(courts[0]).toEqual({ id: 'court-1', name: 'Quadra 1', index: 1 });
    expect(courts[2].name).toBe('Quadra 3');
  });

  it('com os números do local, as quadras são as do local (e a contagem segue a lista)', () => {
    expect(buildCourts(1, [3, 5])).toEqual([
      { id: 'court-3', name: 'Quadra 3', index: 3 },
      { id: 'court-5', name: 'Quadra 5', index: 5 },
    ]);
    const cfg = normalizeSchedulingConfig({ court_count: 1, court_numbers: '2, 4' });
    expect(cfg.court_count).toBe(2);
    expect(cfg.court_numbers).toEqual([2, 4]);
  });
});

describe('quadras do local: janela, conflito e troca dos jogos já marcados', () => {
  it('a modalidade dá janela e quadras; sem horário, fica fora da conta', () => {
    const w = modalityCourtWindow({ id: 'm', name: 'Mista', court_count: 1, play_date: '2026-12-12', play_start_time: '09:00', play_end_time: '12:00' });
    expect(w.courts).toEqual([1]);
    expect(w.explicit).toBe(false);
    expect(w.end - w.start).toBe(3 * 3600_000);
    expect(Number.isNaN(modalityCourtWindow({ id: 'x' }).start)).toBe(true);
  });

  it('sem hora de fim, conta só a primeira rodada: manhã e tarde não conflitam', () => {
    const manha = modalityCourtWindow({ id: 'a', name: 'A', play_date: '2026-12-12', play_start_time: '09:00', match_duration_minutes: 30 });
    const tarde = modalityCourtWindow({ id: 'b', name: 'B', play_date: '2026-12-12', play_start_time: '14:00' });
    const junto = modalityCourtWindow({ id: 'c', name: 'C', play_date: '2026-12-12', play_start_time: '09:00' });
    expect(manha.end - manha.start).toBe(30 * 60000);
    expect(findCourtConflicts([manha, tarde])).toEqual([]);
    expect(findCourtConflicts([manha, junto])).toHaveLength(1);
  });

  it('troca a k-ésima quadra pela k-ésima nova, sem mexer no que acabou', () => {
    const jogos = [
      { id: 'a', status: 'scheduled', court_index: 1 },
      { id: 'b', status: 'finished', court_index: 1 },
      { id: 'c', status: 'in_progress', court_index: 2 },
    ];
    expect(remapMatchCourts(jogos, { court_count: 2 }, { court_numbers: [3, 4] })).toEqual([
      { id: 'a', court: 'Quadra 3', court_index: 3 },
      { id: 'c', court: 'Quadra 4', court_index: 4 },
    ]);
    // Outra contagem: não há correspondência honesta.
    expect(remapMatchCourts(jogos, { court_count: 2 }, { court_numbers: [3] })).toBeNull();
  });
});

describe('assignSchedule', () => {
  const makeMatches = () => [
    { id: 'm1', round: 1, position: 1, side_a_ids: ['a'], side_b_ids: ['b'] },
    { id: 'm2', round: 1, position: 2, side_a_ids: ['c'], side_b_ids: ['d'] },
    { id: 'm3', round: 1, position: 3, side_a_ids: ['a'], side_b_ids: ['c'] },
  ];

  it('marca quadra, slot e horário sem conflito de jogadores', () => {
    const cfg = {
      court_count: 2,
      match_duration_minutes: 30,
      play_date: '2026-06-20',
      play_start_time: '14:00',
      play_end_time: null,
    };
    const { byMatchId, warnings } = assignSchedule(makeMatches(), cfg);
    expect(warnings).toEqual([]);
    expect(byMatchId.size).toBe(3);

    const m1 = byMatchId.get('m1');
    const m3 = byMatchId.get('m3');
    // m1 e m3 compartilham o jogador "a" → horários diferentes
    expect(m1.scheduled_at).not.toBe(m3.scheduled_at);
    expect(m1.court).toMatch(/Quadra/);
    // a grade começa no horário configurado (14:00); o agendador de equilíbrio
    // pode escolher qualquer jogo para o 1º horário, mas algum começa às 14h.
    const startHours = ['m1', 'm2', 'm3'].map((id) => new Date(byMatchId.get(id).scheduled_at).getHours());
    expect(Math.min(...startHours)).toBe(14);
  });

  it('agenda TODOS os jogos e apenas avisa os que passam da janela de término', () => {
    const cfg = {
      court_count: 1,
      match_duration_minutes: 60,
      play_date: '2026-06-20',
      play_start_time: '14:00',
      play_end_time: '15:00', // janela curta: só o 1º jogo cabe dentro dela
    };
    const { byMatchId, warnings } = assignSchedule(makeMatches(), cfg);
    // nenhum jogo fica sem horário — todos são agendados
    expect(byMatchId.size).toBe(3);
    expect([...byMatchId.values()].every((v) => v.scheduled_at)).toBe(true);
    // os que estouraram a janela geram aviso
    expect(warnings.length).toBeGreaterThan(0);
  });

  it('janela menor que a duração: ainda agenda todos, avisando todos', () => {
    const cfg = {
      court_count: 2,
      match_duration_minutes: 60,
      play_date: '2026-06-20',
      play_start_time: '14:00',
      play_end_time: '14:30', // 0 slots dentro da janela
    };
    const { byMatchId, warnings } = assignSchedule(makeMatches(), cfg);
    expect(byMatchId.size).toBe(3);
    expect(warnings.length).toBe(3);
  });

  it('funciona sem horário definido (apenas quadras/slots)', () => {
    const cfg = { court_count: 2, match_duration_minutes: 30 };
    const { byMatchId } = assignSchedule(makeMatches(), cfg);
    expect(byMatchId.get('m1').court).toMatch(/Quadra/);
    expect(byMatchId.get('m1').scheduled_at).toBeNull();
  });
});
