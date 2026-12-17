/**
 * MAPA DO LOCAL (docs/66): os endereços do Google Maps montados num lugar só.
 *
 * Sem chave e sem custo: o mapa na tela é a incorporação do Google Maps por
 * busca (`/maps?q=…&output=embed`) e os botões usam as "Maps URLs" oficiais
 * (`/maps/search/?api=1`, `/maps/dir/?api=1`), que abrem o aplicativo do
 * Google Maps no celular. Nada é gravado: o mapa sai do texto que já existe
 * (nome do lugar, endereço, cidade).
 *
 * ⚠️ A incorporação sem chave não é documentada pelo Google. Se um dia ela
 * parar, os dois botões continuam funcionando (são a API oficial) e a troca é
 * só aqui: `mapEmbedUrl` passa a usar a Maps Embed API (`/maps/embed/v1/place`,
 * gratuita e sem limite, mas com chave). Nenhuma tela monta link do Google
 * Maps à mão (guarda `src/core/guards/mapaDoLocal.test.js`).
 */

const MAX = 300;
const limpo = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
// Comparação por PALAVRAS inteiras: "RS" não está dentro de "Universitária".
const chave = (s) => ` ${s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;
const dentro = (a, b) => chave(b).includes(chave(a));

/**
 * O texto que o mapa procura, a partir das partes do lugar (nome, endereço,
 * bairro, cidade, UF…), na ordem dada. Parte vazia sai; parte que já está
 * dentro de outra ("Porto Alegre" com o endereço "… Porto Alegre - RS") não
 * se repete. Só as partes de `onlyCity` (cidade, UF) não bastam: um mapa da
 * cidade inteira não leva ninguém ao local — devolve ''.
 */
export function mapQuery(parts, { onlyCity = [] } = {}) {
  const lista = (Array.isArray(parts) ? parts : [parts]).map(limpo).filter(Boolean);
  const out = [];
  for (const p of lista) {
    if (out.some((o) => dentro(p, o))) continue;
    for (let i = out.length - 1; i >= 0; i -= 1) if (dentro(out[i], p)) out.splice(i, 1);
    out.push(p);
  }
  const fracas = new Set((Array.isArray(onlyCity) ? onlyCity : [onlyCity]).map(limpo).filter(Boolean).map(chave));
  if (!out.some((o) => !fracas.has(chave(o)))) return '';
  return out.join(', ').slice(0, MAX);
}

/**
 * A busca de um lugar `{ name, address, city }`: com endereço, o mapa procura
 * o ENDEREÇO (o nome de um ginásio ou de uma arena pode casar com outro lugar
 * de mesmo nome); sem ele, o nome + a cidade.
 */
export function placeQuery(place) {
  const p = place && typeof place === 'object' ? place : {};
  const extras = Array.isArray(p.extra) ? p.extra : [];
  return limpo(p.address)
    ? mapQuery([p.address, ...extras, p.city], { onlyCity: [p.city] })
    : mapQuery([p.name, p.city], { onlyCity: [p.city] });
}

/** O lugar de um documento que guarda nome, cidade e UF soltos (torneio, evento, dia de jogo). */
export const placeOf = (name, city, state) => ({
  name: limpo(name),
  city: [limpo(city), limpo(state).toUpperCase()].filter(Boolean).join(' / '),
});

/** Abrir o lugar no Google Maps (app no celular). */
export const mapSearchUrl = (q) => (limpo(q) ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(limpo(q))}` : '');

/** "Como chegar": a rota até o lugar, partindo de onde a pessoa está. */
export const mapDirectionsUrl = (q) => (limpo(q) ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(limpo(q))}` : '');

/** O mapa para o `<iframe>`, no idioma da tela. */
export function mapEmbedUrl(q, lang = 'pt-BR') {
  const s = limpo(q);
  if (!s) return '';
  const hl = /^[a-z]{2}(-[A-Za-z0-9]{2,3})?$/.test(lang || '') ? lang : 'pt-BR';
  return `https://www.google.com/maps?q=${encodeURIComponent(s)}&hl=${hl}&output=embed`;
}
