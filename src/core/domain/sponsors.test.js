import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { SPONSOR_LOGO_RE, cardSponsors, courtSponsor, modalitySponsor, sponsorOffersOf, sponsorsOf, telaoSponsors } from './sponsors';
import { PARTNER_LOGO_RE } from '@/modules/events/domain/partners';

const require = createRequire(import.meta.url);
const SERVIDOR = require('../../../functions/eventPartnersPolicy.js');
const LOGO = 'https://firebasestorage.googleapis.com/v0/b/x.appspot.com/o/uploads%2Fu1%2Fpatrocinio%2Fa.png?alt=media';

describe('vitrine de patrocínio', () => {
  it('a régua da logo é a mesma do servidor e do cadastro', () => {
    expect(String(SPONSOR_LOGO_RE)).toBe(String(PARTNER_LOGO_RE));
    expect(SERVIDOR.publicSponsors([{ name: 'A', type: 'sponsor', status: 'closed', show_public: true, logo_url: LOGO }])[0].logo_url).toBe(LOGO);
    // O link do emulador do Storage só vale no build dos testes de navegador, nunca aqui.
    const EMULADOR = 'http://localhost:9199/v0/b/x.appspot.com/o/uploads%2Fu1%2Fpatrocinio%2Fa.png?alt=media';
    expect(SPONSOR_LOGO_RE.test(EMULADOR)).toBe(false);
    expect(SERVIDOR.publicSponsors([{ name: 'A', type: 'sponsor', status: 'closed', show_public: true, logo_url: EMULADOR }])[0].logo_url).toBe('');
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

  it('o que o servidor copia (banner, telão, descrição, cota) chega inteiro e conferido (docs/65 §5.5)', () => {
    const partners = [
      { id: 'a', name: 'Alfa', type: 'sponsor', status: 'closed', show_public: true, tier: 'ouro', logo_url: LOGO,
        banner_url: LOGO, banner_alt: 'Faixa da Alfa', screen_url: LOGO, screen_alt: 'Tela', description: 'Linha 1\n\n\n\nLinha 2',
        link_url: 'https://alfa.com/promo', link_label: 'Ver promoção', contact: { site: 'https://alfa.com' } },
      { id: 'b', name: 'Beta', type: 'supporter', status: 'delivered', show_public: true, presents: 'event', logo_url: LOGO },
    ];
    const tiers = [{ name: 'Ouro', size: 'lg', card: true }];
    const doc = { sponsors: SERVIDOR.publicSponsors(partners, tiers) };
    const [beta, alfa] = sponsorsOf(doc);
    expect(beta).toMatchObject({ name: 'Beta', size: 'xl', card: false });
    expect(alfa).toMatchObject({ tier: 'Ouro', size: 'lg', card: true, banner_url: LOGO, banner_alt: 'Faixa da Alfa', screen_url: LOGO,
      description: 'Linha 1\n\nLinha 2', link: 'https://alfa.com/promo', link_label: 'Ver promoção' });
    // Imagem de fora não passa; vitrine antiga sem tamanho vale o médio.
    expect(sponsorsOf({ sponsors: [{ name: 'X', banner_url: 'https://exemplo.com/b.png', size: 'gigante' }] })[0])
      .toMatchObject({ banner_url: '', banner_alt: '', size: 'md' });
    expect(cardSponsors(doc, 'm1').map((s) => s.name)).toEqual(['Beta', 'Alfa']);
    expect(telaoSponsors(doc).map((s) => s.name)).toEqual(['Beta', 'Alfa']);
  });

  it('as cotas à venda vêm conferidas e sem o que a organização não quis mostrar', () => {
    const tiers = [
      { id: 't1', name: 'Master', amount_cents: 500000, offer: true, slots: 2, show_price: true, counterparts: ['Faixa'], image_url: LOGO, link_url: 'https://kit.com' },
      { id: 't2', name: 'Prata', amount_cents: 10000, offer: true },
      { id: 't3', name: 'Oculta', offer: false },
    ];
    const partners = [{ id: 'p', name: 'P', type: 'sponsor', status: 'closed', tier: 'master' }];
    const ofertas = sponsorOffersOf({ sponsor_offers: SERVIDOR.publicTierOffers(tiers, partners) });
    expect(ofertas).toEqual([
      { id: 't1', name: 'Master', description: '', image_url: LOGO, link: 'https://kit.com', price_cents: 500000, counterparts: ['Faixa'], slots: 2, left: 1 },
      { id: 't2', name: 'Prata', description: '', image_url: '', link: '', price_cents: 0, counterparts: [], slots: 0, left: null },
    ]);
    expect(sponsorOffersOf({ sponsor_offers: [{ name: 'X', image_url: 'https://x.com/a.png', link: 'http://x.com', left: 9, slots: 3 }] })[0])
      .toMatchObject({ image_url: '', link: '', left: 3 });
    expect(sponsorOffersOf(null)).toEqual([]);
  });
});
