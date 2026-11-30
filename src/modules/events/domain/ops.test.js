import { describe, it, expect } from 'vitest';
import { checkinSummary, EVENT_NOTICE_SEGMENTS, EVENT_NOTICE_SEGMENT_LABELS } from './ops';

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
});
