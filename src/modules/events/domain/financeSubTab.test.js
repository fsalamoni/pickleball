import { describe, expect, it } from 'vitest';
import { financeSubTab } from './finance';

describe('financeSubTab', () => {
  it('com a cobrança ligada abre no Caixa', () => {
    expect(financeSubTab({ enabled: true, organizer: true, ledger: [{}] })).toBe('caixa');
  });
  it('sem cobrança, quem organiza vê as contas quando já há lançamento', () => {
    expect(financeSubTab({ enabled: false, organizer: true, ledger: [{ auto: 'partner' }] })).toBe('lancamentos');
    expect(financeSubTab({ enabled: false, organizer: true, ledger: [] })).toBe('configurar');
  });
  it('tesoureiro fica no Caixa', () => {
    expect(financeSubTab({ enabled: false, organizer: false })).toBe('caixa');
  });
});
