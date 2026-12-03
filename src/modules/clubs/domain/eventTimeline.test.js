import { describe, expect, it } from 'vitest';
import { Timestamp } from 'firebase/firestore';
import { RECURRING_GRACE_DAYS, clubEventState, needsEventDates, splitClubEvents } from './eventTimeline.js';

// 3 de dezembro de 2026, 20h (hora local).
const NOW = new Date(2026, 11, 3, 20, 0).getTime();

describe('clubEventState', () => {
  it('data futura no cadastro ⇒ próximo, com a data', () => {
    const r = clubEventState({ starts_at: '2026-12-10T19:00' }, [], NOW);
    expect(r.state).toBe('proximo');
    expect(r.next).toBe(new Date(2026, 11, 10, 19, 0).getTime());
  });

  it('o evento das 10h de hoje continua "hoje" às 20h', () => {
    expect(clubEventState({ starts_at: '2026-12-03T10:00' }, [], NOW).state).toBe('hoje');
  });

  it('data sem hora vale o dia LOCAL (não meia-noite UTC)', () => {
    expect(clubEventState({ starts_at: '2026-12-03' }, [], NOW).state).toBe('hoje');
    expect(clubEventState({ starts_at: '2026-12-02' }, [], NOW).state).toBe('encerrado');
  });

  it('a primeira data passou, mas há data futura na subcoleção ⇒ em aberto, pela próxima', () => {
    const r = clubEventState(
      { starts_at: '2026-06-18T19:00' },
      [{ date_time: '2026-06-18T19:00' }, { date_time: '2026-12-17T19:00' }, { date_time: '2026-12-10T19:00' }],
      NOW,
    );
    expect(r.state).toBe('proximo');
    expect(r.next).toBe(new Date(2026, 11, 10, 19, 0).getTime());
  });

  it('todas as datas passaram ⇒ encerrado, com a última', () => {
    const r = clubEventState({ starts_at: '2026-06-28T10:00' }, [{ date_time: '2026-07-05T10:00' }], NOW);
    expect(r).toEqual({ state: 'encerrado', next: null, last: new Date(2026, 6, 5, 10, 0).getTime() });
  });

  it('datas desconhecidas (falha) com o cadastro no passado NÃO afirmam encerrado', () => {
    expect(clubEventState({ starts_at: '2026-06-28T10:00' }, undefined, NOW).state).toBe('desconhecido');
    expect(clubEventState({}, undefined, NOW).state).toBe('desconhecido');
  });

  it('sem data nenhuma, com as datas lidas ⇒ data a definir', () => {
    expect(clubEventState({ starts_at: null }, [], NOW).state).toBe('sem_data');
  });

  it(`recorrente sem próxima data fica em aberto até ${RECURRING_GRACE_DAYS} dias depois da última`, () => {
    const recente = { recurring: true, starts_at: '2026-11-20T19:00' };
    expect(clubEventState(recente, [], NOW).state).toBe('recorrente');
    const antigo = { recurring: true, starts_at: '2026-06-18T19:00' };
    expect(clubEventState(antigo, [], NOW).state).toBe('encerrado');
  });

  it('lê Timestamp do banco', () => {
    const ts = Timestamp.fromDate(new Date(2026, 11, 20, 9, 0));
    expect(clubEventState({ starts_at: ts }, [], NOW).state).toBe('proximo');
  });
});

describe('needsEventDates', () => {
  it('só pede as datas quando o cadastro já passou ou não tem data', () => {
    expect(needsEventDates({ starts_at: '2026-12-10T19:00' }, NOW)).toBe(false);
    expect(needsEventDates({ starts_at: '2026-12-03T08:00' }, NOW)).toBe(false);
    expect(needsEventDates({ starts_at: '2026-12-02T08:00' }, NOW)).toBe(true);
    expect(needsEventDates({}, NOW)).toBe(true);
  });
});

describe('splitClubEvents', () => {
  const events = [
    { id: 'quinta', recurring: true, starts_at: '2026-06-18T19:00' },
    { id: 'churrasco', starts_at: '2026-06-28T10:00' },
    { id: 'treino', starts_at: '2026-07-20T15:00' },
    { id: 'sabado', starts_at: '2026-12-12T15:00' },
    { id: 'hoje', starts_at: '2026-12-03T18:00' },
    { id: 'semdata' },
    { id: 'falhou', starts_at: '2026-05-01T10:00' },
  ];
  const dates = {
    quinta: [{ date_time: '2026-12-10T19:00' }],
    churrasco: [],
    treino: [{ date_time: '2026-08-01T15:00' }],
    semdata: [],
    falhou: undefined,
  };

  it('em aberto: o mais próximo primeiro; encerrados: o mais recente primeiro', () => {
    const { open, closed } = splitClubEvents(events, (id) => dates[id], NOW);
    expect(open.map((x) => x.event.id)).toEqual(['hoje', 'quinta', 'sabado', 'semdata', 'falhou']);
    expect(closed.map((x) => x.event.id)).toEqual(['treino', 'churrasco']);
  });

  it('nada de eventos ⇒ duas listas vazias', () => {
    expect(splitClubEvents(undefined, () => [], NOW)).toEqual({ open: [], closed: [] });
  });
});
