import { describe, it, expect } from 'vitest';
import { PASS_MOMENT, countdown, daysUntilStart, passAction, passCountdown, passMoment, passSeats } from './tournamentPass';

const AGORA = new Date(2027, 2, 1, 10, 0).getTime(); // 1º de março, 10h local
const H = 3600000;
const D = 24 * H;

describe('credencial do torneio', () => {
  it('o momento segue a janela das inscrições e o status', () => {
    expect(passMoment({ status: 'draft' }, AGORA)).toBe(PASS_MOMENT.DRAFT);
    expect(passMoment({ status: 'published', registration_opens_ms: AGORA + D }, AGORA)).toBe(PASS_MOMENT.SOON);
    expect(passMoment({ status: 'registrations_open' }, AGORA)).toBe(PASS_MOMENT.OPEN);
    // Encerramento vencido entre uma passada do servidor e outra: já encerrado.
    expect(passMoment({ status: 'registrations_open', registration_closes_ms: AGORA - 1 }, AGORA)).toBe(PASS_MOMENT.CLOSED);
    expect(passMoment({ status: 'in_progress' }, AGORA)).toBe(PASS_MOMENT.LIVE);
    expect(passMoment({ status: 'finished' }, AGORA)).toBe(PASS_MOMENT.FINISHED);
    expect(passMoment({ status: 'cancelled' }, AGORA)).toBe(PASS_MOMENT.CANCELLED);
  });

  it('contador: dias, depois horas, depois minutos — nunca zero nem negativo', () => {
    expect(countdown(AGORA + 12 * D + 5 * H, AGORA)).toEqual({ value: 12, unit: 'days' });
    expect(countdown(AGORA + 23 * H, AGORA)).toEqual({ value: 23, unit: 'hours' });
    expect(countdown(AGORA + 90 * 1000, AGORA)).toEqual({ value: 2, unit: 'minutes' });
    expect(countdown(AGORA, AGORA)).toBeNull();
    expect(countdown(null, AGORA)).toBeNull();
    expect(countdown('2027-03-05', AGORA)).toBeNull(); // só instante gravado em ms
  });

  it('dias até o início contam o calendário, não as 24 h', () => {
    expect(daysUntilStart({ starts_at: '2027-03-01' }, AGORA)).toBe(0);
    expect(daysUntilStart({ starts_at: '2027-03-03' }, new Date(2027, 2, 1, 23, 0).getTime())).toBe(2);
    expect(daysUntilStart({ starts_at: '2027-02-27' }, AGORA)).toBeNull();
    expect(daysUntilStart({}, AGORA)).toBeNull();
  });

  it('o contador fala do que vem a seguir em cada momento', () => {
    const t = { status: 'registrations_open', registration_closes_ms: AGORA + 3 * D, starts_at: '2027-03-12' };
    expect(passCountdown(t, PASS_MOMENT.OPEN, AGORA)).toMatchObject({ kind: 'closes', value: 3, unit: 'days' });
    expect(passCountdown({ registration_opens_ms: AGORA + 2 * H }, PASS_MOMENT.SOON, AGORA)).toMatchObject({ kind: 'opens', value: 2, unit: 'hours' });
    expect(passCountdown(t, PASS_MOMENT.CLOSED, AGORA)).toMatchObject({ kind: 'starts', value: 11 });
    expect(passCountdown({ status: 'registrations_open' }, PASS_MOMENT.OPEN, AGORA)).toBeNull();
    expect(passCountdown(t, PASS_MOMENT.LIVE, AGORA)).toBeNull();
  });

  it('vagas: soma o que sobra; sem números não afirma nada', () => {
    const ms = [{ id: 'a' }, { id: 'b' }];
    expect(passSeats(ms, {
      a: { occupied: 6, max: 8, full: false },
      b: { occupied: 9, max: 8, full: true },
    })).toEqual({ unlimited: false, occupied: 15, max: 16, free: 2, fullCount: 1, allFull: false });
    expect(passSeats(ms, { a: { occupied: 2, max: 0, unlimited: true }, b: { occupied: 1, max: 8 } }))
      .toEqual({ unlimited: true, occupied: 3, fullCount: 0 });
    expect(passSeats(ms, {})).toBeNull(); // inscrições não carregaram
    expect(passSeats([], {})).toBeNull();
  });

  it('um próximo passo só, e quem está inscrito vê a própria participação', () => {
    expect(passAction(PASS_MOMENT.OPEN, { registered: true, hasModalities: true })).toBe('participation');
    expect(passAction(PASS_MOMENT.OPEN, { hasModalities: true })).toBe('register');
    expect(passAction(PASS_MOMENT.OPEN, { hasModalities: false })).toBeNull();
    expect(passAction(PASS_MOMENT.LIVE, { hasModalities: true })).toBe('games');
    expect(passAction(PASS_MOMENT.FINISHED, { hasModalities: true })).toBe('standings');
    expect(passAction(PASS_MOMENT.SOON, { hasModalities: true })).toBe('modalities');
  });
});
