import { describe, it, expect } from 'vitest';
import { mapQuery, placeQuery, placeOf, mapSearchUrl, mapDirectionsUrl, mapEmbedUrl } from './maps';

describe('placeQuery / placeOf', () => {
  it('com endereço, usa o endereço e a cidade; sem, o nome e a cidade', () => {
    expect(placeQuery({ name: 'Arena Sul', address: 'Rua A, 10', city: 'Porto Alegre / RS' })).toBe('Rua A, 10, Porto Alegre / RS');
    expect(placeQuery(placeOf('Arena Sul', 'Porto Alegre', 'rs'))).toBe('Arena Sul, Porto Alegre / RS');
  });

  it('só a cidade não vira mapa (o pino cairia no meio dela)', () => {
    expect(placeQuery(placeOf('', 'Porto Alegre', 'RS'))).toBe('');
    expect(placeQuery(null)).toBe('');
  });
});

describe('mapQuery', () => {
  it('junta as partes na ordem, sem as vazias', () => {
    expect(mapQuery(['Arena Sul', '', 'Rua A, 10', null, 'Porto Alegre', 'RS'])).toBe('Arena Sul, Rua A, 10, Porto Alegre, RS');
  });

  it('não repete a cidade que já está no endereço (sem acento, por palavra)', () => {
    expect(mapQuery(['Av. Ipiranga 6681 - Porto Alegre / RS', 'porto alegre', 'RS'])).toBe('Av. Ipiranga 6681 - Porto Alegre / RS');
    expect(mapQuery(['Rua Universitária 5', 'RS'])).toBe('Rua Universitária 5, RS');
  });

  it('a parte maior engole a menor que veio antes', () => {
    expect(mapQuery(['Curitiba', 'Rua XV, Curitiba'])).toBe('Rua XV, Curitiba');
  });

  it('só a cidade ou a UF não vira mapa', () => {
    expect(mapQuery(['', 'Porto Alegre', 'RS'], { onlyCity: ['Porto Alegre', 'RS'] })).toBe('');
    expect(mapQuery(['Clube X', 'Porto Alegre'], { onlyCity: ['Porto Alegre'] })).toBe('Clube X, Porto Alegre');
    expect(mapQuery([])).toBe('');
    expect(mapQuery([42, {}])).toBe('');
  });

  it('corta textos enormes', () => {
    expect(mapQuery(['x'.repeat(500)]).length).toBe(300);
  });
});

describe('links do Google Maps', () => {
  it('usam as Maps URLs oficiais e escapam o texto', () => {
    expect(mapSearchUrl('Rua A & B')).toBe('https://www.google.com/maps/search/?api=1&query=Rua%20A%20%26%20B');
    expect(mapDirectionsUrl('Rua A')).toBe('https://www.google.com/maps/dir/?api=1&destination=Rua%20A');
  });

  it('a incorporação leva o idioma e recusa idioma estranho', () => {
    expect(mapEmbedUrl('Rua A', 'en-US')).toBe('https://www.google.com/maps?q=Rua%20A&hl=en-US&output=embed');
    expect(mapEmbedUrl('Rua A', 'es-419')).toContain('hl=es-419');
    expect(mapEmbedUrl('Rua A', '"><x')).toContain('hl=pt-BR');
  });

  it('sem lugar, nenhum link', () => {
    expect(mapSearchUrl('  ')).toBe('');
    expect(mapDirectionsUrl(undefined)).toBe('');
    expect(mapEmbedUrl('')).toBe('');
  });
});
