import { describe, it, expect } from 'vitest';
import { eventDateParts, inviteLinkPath, inviteLinkState, inviteLinkUrl, inviteWhatsappUrl } from './invite.js';

describe('convite por link (tela)', () => {
  it('monta o endereço e o WhatsApp sem número', () => {
    expect(inviteLinkPath('abc')).toBe('/convite/evento/abc');
    expect(inviteLinkUrl('abc', 'https://x.app')).toBe('https://x.app/convite/evento/abc');
    expect(inviteWhatsappUrl('Oi & tchau')).toBe('https://wa.me/?text=Oi%20%26%20tchau');
  });

  it('separa a data e a hora da data do evento', () => {
    expect(eventDateParts('2026-12-05T09:00')).toEqual({ date: '2026-12-05', time: '09:00' });
    expect(eventDateParts('2026-12-05')).toEqual({ date: '2026-12-05', time: '' });
    expect(eventDateParts('')).toBeNull();
  });

  it('diz se o link vale, até quando e quantos responderam', () => {
    const now = 1_000_000;
    expect(inviteLinkState(null, now)).toEqual({ active: false });
    expect(inviteLinkState({ token: 't', expires_ms: now + 86400000 * 2 + 1, uses: 3 }, now)).toEqual({ active: true, expires: now + 86400000 * 2 + 1, uses: 3, daysLeft: 3 });
    expect(inviteLinkState({ token: 't', expires_ms: now - 1 }, now)).toMatchObject({ active: false, uses: 0, daysLeft: 0 });
  });
});
