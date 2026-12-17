import { describe, it, expect } from 'vitest';
import { venuePublicOf, resolvedPlace, placeLine, placeFullLine, placeCityText } from './venuePlace';

const torneio = { venue: 'SAPT', city: 'Torres', state: 'rs' };
const comLocal = {
  ...torneio,
  venue_public: { kind: 'outside', name: 'Sociedade Amigos da Praia', address: 'Av. Beira Mar, 100', city: 'Torres', instructions: 'Portão 2', areas: [{ name: 'Quadras 1-6' }] },
};

describe('local do torneio (aba Local x aba Geral)', () => {
  it('a aba Local publicada vale, com a UF da mesma cidade', () => {
    const p = resolvedPlace(comLocal);
    expect(p.source).toBe('local');
    expect(p.name).toBe('Sociedade Amigos da Praia');
    expect(placeLine(p)).toBe('Sociedade Amigos da Praia · Torres / RS');
    expect(placeFullLine(p)).toBe('Sociedade Amigos da Praia, Av. Beira Mar, 100, Torres / RS');
  });

  it('cidade diferente na aba Local não herda a UF do torneio', () => {
    const p = resolvedPlace({ ...torneio, venue_public: { name: 'Arena X', city: 'Florianópolis' } });
    expect(placeCityText(p)).toBe('Florianópolis');
  });

  it('aba Local sem cidade usa a do torneio', () => {
    const p = resolvedPlace({ ...torneio, venue_public: { name: 'Arena X' } });
    expect(placeLine(p)).toBe('Arena X · Torres / RS');
  });

  it('sem a aba Local, os campos da aba Geral', () => {
    const p = resolvedPlace(torneio);
    expect(p.source).toBe('doc');
    expect(placeLine(p)).toBe('SAPT · Torres / RS');
  });

  it('nada informado', () => {
    const p = resolvedPlace({});
    expect(p.source).toBeNull();
    expect(placeLine(p)).toBe('');
    expect(placeFullLine(p)).toBe('');
  });

  it('local só com instruções não substitui o lugar', () => {
    expect(venuePublicOf({ venue_public: { instructions: 'x' } })).not.toBeNull();
    expect(resolvedPlace({ ...torneio, venue_public: { instructions: 'x' } }).source).toBe('doc');
  });

  it('nome igual à cidade não se repete', () => {
    expect(placeLine({ name: 'Torres', city: 'Torres', state: 'RS' })).toBe('Torres / RS');
  });
});
