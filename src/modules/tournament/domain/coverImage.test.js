import { describe, it, expect } from 'vitest';
import { COVER_ALT_MAX, coverGuide, coverOf } from './coverImage.js';

const boa = 'https://firebasestorage.googleapis.com/v0/b/proj.appspot.com/o/uploads%2Fabc123%2Fcapa-torneio%2Fcapa.jpg?alt=media&token=x';

describe('coverOf — a capa da página do torneio (docs/26 §25)', () => {
  it('sem imagem: nada', () => {
    expect(coverOf({})).toBeNull();
    expect(coverOf(null)).toBeNull();
  });
  it('imagem enviada à pasta da capa: vale, com a descrição', () => {
    expect(coverOf({ cover_image_url: boa, cover_image_alt: ' Quadras do clube ' })).toEqual({ url: boa, alt: 'Quadras do clube' });
  });
  it('link de fora ou de outra pasta: não vira imagem na página de todo mundo', () => {
    expect(coverOf({ cover_image_url: 'https://exemplo.com/capa.jpg' })).toBeNull();
    expect(coverOf({ cover_image_url: boa.replace('capa-torneio', 'patrocinio') })).toBeNull();
    expect(coverOf({ cover_image_url: `javascript:alert(1)//${boa}` })).toBeNull();
  });
  it('a descrição é cortada no limite', () => {
    expect(coverOf({ cover_image_url: boa, cover_image_alt: 'x'.repeat(500) }).alt).toHaveLength(COVER_ALT_MAX);
  });
  it('o guia de envio diz tamanho, proporção e o recorte do celular', () => {
    const linhas = coverGuide().map((l) => l.value).join(' ');
    expect(linhas).toContain('1800 × 600 px');
    expect(linhas).toContain('3:1');
    expect(linhas).toContain('meio da imagem');
  });
});
