import { describe, it, expect } from 'vitest';
import { tournamentPeriodLabel } from './tournamentPeriod.js';

describe('período do torneio', () => {
  it('dois dias do mesmo mês: o mês e o ano aparecem uma vez só, no dia local', () => {
    const r = tournamentPeriodLabel({ starts_at: '2027-03-10', ends_at: '2027-03-11' });
    expect(r).toMatch(/10/);
    expect(r).toMatch(/11/);
    expect(r.match(/2027/g)).toHaveLength(1);
    expect(r.match(/mar/g)).toHaveLength(1);
  });
  it('meses diferentes mostram os dois meses', () => {
    const r = tournamentPeriodLabel({ starts_at: '2027-02-28', ends_at: '2027-03-02' });
    expect(r).toMatch(/fev/);
    expect(r).toMatch(/mar/);
  });
  it('um dia só (ou fim igual ao início) é uma data', () => {
    const r = tournamentPeriodLabel({ starts_at: '2027-03-10', ends_at: '2027-03-10' });
    expect(r).toMatch(/10/);
    expect(r).not.toMatch(/[–-]/);
    expect(tournamentPeriodLabel({ starts_at: '2027-03-10' })).toMatch(/10/);
  });
  it('sem data, nada', () => {
    expect(tournamentPeriodLabel({})).toBeNull();
    expect(tournamentPeriodLabel(null)).toBeNull();
  });
});
