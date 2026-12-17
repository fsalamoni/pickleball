import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { SPONSOR_LOGO_RE, courtSponsor, modalitySponsor, sponsorsOf } from './sponsors';
import { PARTNER_LOGO_RE } from '@/modules/events/domain/partners';

const require = createRequire(import.meta.url);
const SERVIDOR = require('../../../functions/eventPartnersPolicy.js');
const LOGO = 'https://firebasestorage.googleapis.com/v0/b/x.appspot.com/o/uploads%2Fu1%2Fpatrocinio%2Fa.png?alt=media';

describe('vitrine de patrocínio', () => {
  it('a régua da logo é a mesma do servidor e do cadastro', () => {
    expect(String(SPONSOR_LOGO_RE)).toBe(String(PARTNER_LOGO_RE));
    expect(SERVIDOR.publicSponsors([{ name: 'A', type: 'sponsor', status: 'closed', show_public: true, logo_url: LOGO }])[0].logo_url).toBe(LOGO);
  });

  it('confere de novo o que vem do documento (o evento de clube é gravável por quem participa)', () => {
    const doc = { sponsors: [
      { name: 'Loja', logo_url: LOGO, link: 'https://loja.com', presents: 'event' },
      { name: 'Fora', logo_url: 'https://exemplo.com/x.png', link: 'javascript:alert(1)', presents: 'qualquer' },
      { name: '' }, null, 'texto',
    ] };
    const s = sponsorsOf(doc);
    expect(s).toHaveLength(2);
    expect(s[1]).toMatchObject({ name: 'Fora', logo_url: '', link: '', presents: '' });
    expect(sponsorsOf({})).toEqual([]);
  });

  it('acha quem apresenta a modalidade e quem dá nome à quadra', () => {
    const doc = { sponsors: [
      { name: 'Rede', presents: 'modality', modality_id: 'm1' },
      { name: 'Rádio', presents: 'court', court: 'Quadra  1' },
    ] };
    expect(modalitySponsor(doc, 'm1').name).toBe('Rede');
    expect(modalitySponsor(doc, 'm2')).toBeNull();
    expect(courtSponsor(doc, 'quadra 1').name).toBe('Rádio');
    expect(courtSponsor(doc, 1).name).toBe('Rádio');
    expect(courtSponsor(doc, 'Court 1').name).toBe('Rádio');
    expect(courtSponsor(doc, 2)).toBeNull();
    expect(courtSponsor(doc, '')).toBeNull();
  });
});
