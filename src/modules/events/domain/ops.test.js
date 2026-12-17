import { describe, it, expect } from 'vitest';
import { checkinSummary, EVENT_NOTICE_SEGMENTS, EVENT_NOTICE_SEGMENT_LABELS, noticeSegmentsFor, reminderKindsFor, TOURNAMENT_NOTICE_SEGMENT_LABELS } from './ops';

describe('operação do evento (tela)', () => {
  it('presença conta só quem confirmou, com os acompanhantes', () => {
    const invites = [
      { user_id: 'a', status: 'going', party: [{ kind: 'child' }] },
      { user_id: 'b', status: 'going' },
      { user_id: 'c', status: 'invited' },
    ];
    expect(checkinSummary(invites, { a: { ms: 1 }, c: { ms: 1 } })).toEqual({ people: 2, seats: 3, arrived: 1, arrivedSeats: 2 });
    expect(checkinSummary()).toEqual({ people: 0, seats: 0, arrived: 0, arrivedSeats: 0 });
  });

  it('todo grupo de aviso tem rótulo', () => {
    EVENT_NOTICE_SEGMENTS.forEach((s) => expect(EVENT_NOTICE_SEGMENT_LABELS[s]).toBeTruthy());
  });

  it('no torneio o aviso vai a inscritos: sem convidados nem "talvez"; quem deve só com a sacola', () => {
    expect(noticeSegmentsFor('tournament', false)).toEqual(['all', 'going', 'waitlist']);
    expect(noticeSegmentsFor('tournament', true)).toEqual(['all', 'going', 'waitlist', 'unpaid']);
    noticeSegmentsFor('tournament', true).forEach((s) => expect(TOURNAMENT_NOTICE_SEGMENT_LABELS[s]).toBeTruthy());
    expect(noticeSegmentsFor('club_event', true)).toEqual(EVENT_NOTICE_SEGMENTS);
    expect(noticeSegmentsFor('person_event', false)).toEqual(['all', 'going', 'invited']);
  });

  it('lembrete "responder" só no evento de clube', () => {
    expect(reminderKindsFor('club_event')).toContain('responder');
    expect(reminderKindsFor('tournament')).toEqual(['amanha', 'pagar']);
  });
});
