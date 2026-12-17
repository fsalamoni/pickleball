import { describe, expect, it } from 'vitest';
import { Timestamp } from 'firebase/firestore';
import {
  REGISTRANTS_VISIBILITY as V,
  modalitySeats,
  registrantSituation,
  registrantsFor,
  registrantsVisibilityOf,
} from './registrantsView.js';

const reg = (id, status, extra = {}) => ({ id, status, created_at: Timestamp.fromMillis(Number(id.replace(/\D/g, '')) * 1000), ...extra });

const regs = [
  reg('r1', 'confirmed', { player_a_user_id: 'ana' }),
  reg('r2', 'pending_payment', { player_a_user_id: 'eu', player_b_user_id: 'dupla' }),
  reg('r3', 'pending_payment', { payment_declared_at: 123, player_a_user_id: 'bia' }),
  reg('r4', 'checked_in', { player_a_user_id: 'caio' }),
  reg('r6', 'waitlist', { player_a_user_id: 'dani' }),
  reg('r5', 'waitlist', { player_a_user_id: 'edu' }),
  reg('r7', 'cancelled', { player_a_user_id: 'fe' }),
  reg('r8', 'confirmed', { is_placeholder: true }),
];

describe('registrantsVisibilityOf', () => {
  it('sem escolha ou com a flag desligada vale o de sempre (confirmados)', () => {
    expect(registrantsVisibilityOf({})).toBe(V.CONFIRMED);
    expect(registrantsVisibilityOf({ registrants_visibility: 'count' }, false)).toBe(V.CONFIRMED);
    expect(registrantsVisibilityOf({ registrants_visibility: 'xyz' })).toBe(V.CONFIRMED);
    expect(registrantsVisibilityOf({ registrants_visibility: 'all' })).toBe(V.ALL);
  });
});

describe('modalitySeats', () => {
  it('aguardando pagamento ocupa vaga; espera e cancelada não', () => {
    expect(modalitySeats(regs, 8)).toEqual({
      occupied: 4, // r1 r2 r3 r4 (a vaga reservada r8 não conta)
      confirmed: 2,
      pending: 2,
      waitlist: 2,
      unlimited: false,
      max: 8,
      free: 4,
      full: false,
    });
  });
  it('sem limite: free e max nulos', () => {
    const s = modalitySeats(regs, null);
    expect(s.unlimited).toBe(true);
    expect(s.free).toBeNull();
    expect(s.full).toBe(false);
  });
  it('lotada', () => {
    expect(modalitySeats(regs, 4).full).toBe(true);
    expect(modalitySeats(regs, 4).free).toBe(0);
  });
});

describe('registrantSituation', () => {
  it('distingue pagamento informado de aguardando', () => {
    expect(registrantSituation(regs[1])).toBe('pending');
    expect(registrantSituation(regs[2])).toBe('declared');
    expect(registrantSituation(regs[3])).toBe('checked_in');
  });
});

describe('registrantsFor', () => {
  const ids = (r) => r.items.map((i) => i.registration.id);

  it('quem organiza vê todas as vivas, confirmadas primeiro', () => {
    const r = registrantsFor(regs, { visibility: V.COUNT, organizer: true });
    expect(ids(r)).toEqual(['r1', 'r4', 'r2', 'r3', 'r5', 'r6']);
    expect(r.hidden).toBe(0);
  });

  it('padrão: o público vê os confirmados; a pessoa vê a própria, pendente', () => {
    const r = registrantsFor(regs, { uid: 'eu' });
    expect(ids(r)).toEqual(['r1', 'r4', 'r2']);
    expect(r.items.find((i) => i.registration.id === 'r2').mine).toBe(true);
    expect(r.hidden).toBe(3);
  });

  it('a dupla também vê a inscrição', () => {
    expect(ids(registrantsFor(regs, { uid: 'dupla', visibility: V.COUNT }))).toEqual(['r2']);
  });

  it('todos: nomes e situação de todos', () => {
    const r = registrantsFor(regs, { visibility: V.ALL });
    expect(ids(r)).toEqual(['r1', 'r4', 'r2', 'r3', 'r5', 'r6']);
    expect(r.showsNames).toBe(true);
  });

  it('só números: ninguém de fora vê nome', () => {
    const r = registrantsFor(regs, { visibility: V.COUNT });
    expect(r.items).toEqual([]);
    expect(r.hidden).toBe(6);
    expect(r.showsNames).toBe(false);
  });

  it('posição na lista de espera pela ordem de chegada', () => {
    const r = registrantsFor(regs, { uid: 'dani', visibility: V.COUNT });
    expect(r.items[0].waitPosition).toBe(2);
    expect(registrantsFor(regs, { uid: 'edu', visibility: V.COUNT }).items[0].waitPosition).toBe(1);
  });
});
