import { describe, it, expect } from 'vitest';
import {
  normalizeGameDayInput, computeMemberUids, canViewGameDay, isGameDayOwner,
  isPublicGameDay, gameDayWhenText, GAME_DAY_VISIBILITY, gameDayCreationDate, normalizeGameDayCourts,
} from './gameDay.js';
import { GAME_DAY_FORMAT } from '@/modules/clubs/domain/gameDayFormats.js';

describe('normalizeGameDayInput', () => {
  it('exige um título', () => {
    const { valid, errors } = normalizeGameDayInput({ title: '   ' });
    expect(valid).toBe(false);
    expect(errors.title).toBeTruthy();
  });

  it('exige o horário de início; sem data, vale a data padrão (o dia da criação)', () => {
    const semHora = normalizeGameDayInput({ title: 'X', date: '2026-11-03' });
    expect(semHora.valid).toBe(false);
    expect(semHora.errors.time).toBeTruthy();
    const semData = normalizeGameDayInput({ title: 'X', time: '19:00' }, { defaultDate: '2026-11-03' });
    expect(semData.valid).toBe(true);
    expect(semData.value.date).toBe('2026-11-03');
    // A data escolhida vence a padrão.
    expect(normalizeGameDayInput({ title: 'X', date: '2026-12-01', time: '19:00' }, { defaultDate: '2026-11-03' }).value.date).toBe('2026-12-01');
    // Sem data nenhuma, é erro.
    expect(normalizeGameDayInput({ title: 'X', time: '19:00' }).errors.date).toBeTruthy();
    expect(normalizeGameDayInput({ title: 'X', date: '2026-02-31', time: '19:00' }).errors.date).toBeTruthy();
    expect(normalizeGameDayInput({ title: 'X', date: '2026-11-03', time: '25:00' }).errors.time).toBeTruthy();
  });

  it('gameDayCreationDate: o dia LOCAL de created_at_ms', () => {
    const ms = new Date(2026, 10, 3, 22, 30).getTime(); // 22h30 locais: ainda é dia 3
    expect(gameDayCreationDate({ created_at_ms: ms })).toBe('2026-11-03');
    expect(gameDayCreationDate({}, new Date(2026, 0, 5, 10).getTime())).toBe('2026-01-05');
  });

  it('normaliza campos e usa privado como padrão', () => {
    const { valid, value } = normalizeGameDayInput({ title: '  Sábado  ', state: 'sp', date: '2026-11-03', time: '19:00' });
    expect(valid).toBe(true);
    expect(value.title).toBe('Sábado');
    expect(value.visibility).toBe(GAME_DAY_VISIBILITY.PRIVATE);
    expect(value.state).toBe('SP');
    expect(value.format).toBe(GAME_DAY_FORMAT.AMERICANO);
  });

  it('aceita visibilidade pública e formato válido', () => {
    const { value } = normalizeGameDayInput({
      title: 'X', visibility: 'public', format: GAME_DAY_FORMAT.MEXICANO,
    });
    expect(value.visibility).toBe(GAME_DAY_VISIBILITY.PUBLIC);
    expect(value.format).toBe(GAME_DAY_FORMAT.MEXICANO);
  });

  it('descarta formato inválido para americano', () => {
    const { value } = normalizeGameDayInput({ title: 'X', format: 'invalido' });
    expect(value.format).toBe(GAME_DAY_FORMAT.AMERICANO);
  });
});

describe('computeMemberUids', () => {
  it('inclui criador, convidados e participantes com user_id, deduplicando', () => {
    const uids = computeMemberUids({
      createdBy: 'owner',
      invitedUids: ['a', 'b', 'owner'],
      participants: [{ user_id: 'b' }, { user_id: 'c' }, { name: 'Guest' }],
    });
    expect(uids.sort()).toEqual(['a', 'b', 'c', 'owner']);
  });

  it('funciona só com o criador', () => {
    expect(computeMemberUids({ createdBy: 'x' })).toEqual(['x']);
  });
});

describe('visibilidade e acesso', () => {
  const gd = { created_by: 'owner', member_uids: ['owner', 'a'], visibility: 'public' };

  it('isGameDayOwner', () => {
    expect(isGameDayOwner(gd, 'owner')).toBe(true);
    expect(isGameDayOwner(gd, 'a')).toBe(false);
  });

  it('isPublicGameDay trata ausência como privado', () => {
    expect(isPublicGameDay(gd)).toBe(true);
    expect(isPublicGameDay({})).toBe(false);
  });

  it('canViewGameDay: criador e membros veem; estranhos não', () => {
    expect(canViewGameDay(gd, 'owner')).toBe(true);
    expect(canViewGameDay(gd, 'a')).toBe(true);
    expect(canViewGameDay(gd, 'z')).toBe(false);
  });
});

describe('gameDayWhenText', () => {
  it('monta data/hora/local', () => {
    const t = gameDayWhenText({ date: '2026-08-01', time: '19:00', location: 'Arena X', city: 'São Paulo', state: 'SP' });
    // ⭐ Data em pt-BR, nunca a ISO crua.
    expect(t).toContain('01/08');
    expect(t).not.toContain('2026-08-01');
    expect(t).toContain('19:00');
    expect(t).toContain('Arena X');
    expect(t).toContain('São Paulo/SP');
  });
});

describe('quadras do local no dia de jogo (docs/25 §17)', () => {
  it('a lista manda na contagem; sem lista, vale a contagem de sempre', () => {
    expect(normalizeGameDayCourts({ court_numbers: [3, 4], play_courts: 1 })).toEqual({ court_numbers: [3, 4], play_courts: 2 });
    expect(normalizeGameDayCourts({ play_courts: 3 })).toEqual({ court_numbers: null, play_courts: 3 });
    expect(normalizeGameDayCourts({ court_numbers: [], play_courts: 2 })).toEqual({ court_numbers: null, play_courts: 2 });
  });
});
