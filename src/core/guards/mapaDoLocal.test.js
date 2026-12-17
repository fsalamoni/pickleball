/**
 * MAPA DO LOCAL (docs/66): um lugar só monta link e mapa do Google Maps,
 * `core/domain/maps.js`, e um componente só desenha o mapa, `PlaceMap`.
 *
 * A incorporação sem chave não é documentada pelo Google: se um dia parar, a
 * troca (pela Maps Embed API, com chave) tem de ser num arquivo, não numa
 * caça a links espalhados. E o `<iframe>` do mapa tem de seguir carregando só
 * perto da tela e sem dizer de qual página veio.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const RAIZ = path.resolve(__dirname, '../..');
const DONO = path.join('core', 'domain', 'maps.js');

function listar(dir, saida = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) listar(p, saida);
    else if (/\.(js|jsx)$/.test(e.name) && !/\.test\./.test(e.name) && !/[\\/]i18n[\\/]/.test(p)) saida.push(p);
  }
  return saida;
}

describe('⭐ mapa do local', () => {
  it('só core/domain/maps.js monta endereço do Google Maps', () => {
    const fora = listar(RAIZ)
      .filter((p) => path.relative(RAIZ, p) !== DONO)
      .filter((p) => /(www\.)?google\.[a-z.]+\/maps|maps\.google\./.test(fs.readFileSync(p, 'utf8')))
      .map((p) => path.relative(RAIZ, p));
    expect(fora).toEqual([]);
  });

  it('só o PlaceMap desenha o iframe do mapa, preguiçoso e sem referer', () => {
    const src = fs.readFileSync(path.join(RAIZ, 'v2/components/maps/PlaceMap.jsx'), 'utf8');
    expect(src).toMatch(/loading="lazy"/);
    expect(src).toMatch(/referrerPolicy="no-referrer"/);
    expect(src).toMatch(/mapEmbedUrl\(/);
    const outros = listar(RAIZ).filter((p) => /mapEmbedUrl\(/.test(fs.readFileSync(p, 'utf8')))
      .map((p) => path.relative(RAIZ, p)).filter((p) => p !== DONO);
    expect(outros).toEqual([path.join('v2', 'components', 'maps', 'PlaceMap.jsx')]);
  });
});
