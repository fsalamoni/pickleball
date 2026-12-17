import { describe, it, expect } from 'vitest';
import { focusRegistrations, focusCounts, regFocusOf } from './registrationFocus';

const regs = [
  { id: 'a', status: 'confirmed' },
  { id: 'b', status: 'pending_payment' },
  { id: 'c', status: 'waitlist' },
  { id: 'd', status: 'pending_payment' },
  { id: 'e', status: 'confirmed', bag_provisional: true },
  // O selo só vale enquanto confirmada (cancelada com a marca velha não pede ação).
  { id: 'f', status: 'cancelled', bag_provisional: true },
];

describe('foco da aba Inscrições', () => {
  it('filtra pelo que pede ação', () => {
    expect(focusRegistrations(regs, 'pagamento').map((r) => r.id)).toEqual(['b', 'd']);
    expect(focusRegistrations(regs, 'espera').map((r) => r.id)).toEqual(['c']);
    expect(focusRegistrations(regs, 'comprovante').map((r) => r.id)).toEqual(['e']);
  });
  it('sem foco, ou foco desconhecido, mostra todas', () => {
    expect(focusRegistrations(regs, null)).toHaveLength(6);
    expect(focusRegistrations(regs, 'constructor')).toHaveLength(6);
    expect(regFocusOf('toString')).toBeNull();
  });
  it('conta cada foco', () => {
    expect(focusCounts(regs)).toEqual({ pagamento: 2, espera: 1, comprovante: 1 });
  });
});
