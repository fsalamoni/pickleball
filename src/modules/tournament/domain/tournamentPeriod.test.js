import { describe, it, expect } from 'vitest';
import { tournamentPeriodLabel } from './tournamentPeriod.js';

describe('período do torneio', () => {
  it('dois dias viram "início a fim", no dia local', () => {
    const r = tournamentPeriodLabel({ starts_at: '2027-03-10', ends_at: '2027-03-11' });
    expect(r).toMatch(/10/);
    expect(r).toMatch(/11/);
    expect(r).toContain(' a ');
  });
  it('um dia só (ou fim igual ao início) é uma data', () => {
    expect(tournamentPeriodLabel({ starts_at: '2027-03-10', ends_at: '2027-03-10' })).not.toContain(' a ');
    expect(tournamentPeriodLabel({ starts_at: '2027-03-10' })).toMatch(/10/);
  });
  it('sem data, nada', () => {
    expect(tournamentPeriodLabel({})).toBeNull();
    expect(tournamentPeriodLabel(null)).toBeNull();
  });
});
