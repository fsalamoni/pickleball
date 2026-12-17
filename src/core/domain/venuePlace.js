/**
 * O LOCAL de um torneio ou evento, numa conta só (docs/66 §5).
 *
 * Há duas fontes: a aba Local da gestão (`venue_public`, gravado pelo
 * servidor quando quem organiza marca "Mostrar na página") e os campos soltos
 * do próprio documento (`venue`, `city`, `state` — a aba Geral do torneio).
 * A aba Local é a mais completa (endereço, arena, instruções) e é ela que
 * vale; os campos soltos só valem enquanto ela não estiver publicada. 🐞 Antes
 * a capa lia a cidade da aba Geral, a visão geral repetia o "Local" da aba
 * Geral e o cartão do mapa mostrava a aba Local: três lugares, dois locais.
 *
 * `club_events` é gravável por quem participa: a leitura confere os tipos e
 * corta os tamanhos de novo.
 */
import { normalizeLocality } from './locality';

const txt = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

/** O local publicado pela aba Local, já conferido; `null` sem nada para mostrar. */
export function venuePublicOf(doc) {
  const v = doc?.venue_public;
  if (!v || typeof v !== 'object') return null;
  const out = {
    arena_id: v.kind === 'arena' ? txt(v.arena_id, 60) : '',
    name: txt(v.name, 120), address: txt(v.address, 200), city: txt(v.city, 80),
    instructions: txt(v.instructions, 1000),
    areas: (Array.isArray(v.areas) ? v.areas : []).slice(0, 20)
      .map((a) => ({ name: txt(a?.name, 60), note: txt(a?.note, 200) })).filter((a) => a.name),
  };
  return out.name || out.address || out.instructions || out.areas.length ? out : null;
}

/**
 * O local que vale: o da aba Local, quando publicado; senão `venue`, `city` e
 * `state` do próprio documento. A UF só acompanha a cidade da aba Local quando
 * é a MESMA cidade do documento (a aba Local não pergunta a UF).
 * `source`: 'local' | 'doc' | null.
 */
export function resolvedPlace(doc) {
  const d = doc && typeof doc === 'object' ? doc : {};
  const city = txt(d.city, 80);
  const state = txt(d.state, 2).toUpperCase();
  const pub = venuePublicOf(d);
  if (pub && (pub.name || pub.address || pub.city)) {
    const mesmaCidade = !pub.city || normalizeLocality(pub.city) === normalizeLocality(city);
    return { ...pub, city: pub.city || city, state: mesmaCidade ? state : '', source: 'local' };
  }
  const name = txt(d.venue, 120);
  if (!name && !city) return { arena_id: '', name: '', address: '', city: '', state: '', instructions: '', areas: [], source: null };
  return { arena_id: '', name, address: '', city, state, instructions: '', areas: [], source: 'doc' };
}

/** "Cidade / UF" de um local resolvido (vazio sem cidade). */
export const placeCityText = (p) => [txt(p?.city, 80), txt(p?.state, 2).toUpperCase()].filter(Boolean).join(' / ');

/**
 * Uma linha curta do local: "Nome · Cidade / UF" (o que existir). Para a capa,
 * as listas, o calendário (.ics) e a impressão; vazio sem nada.
 */
export function placeLine(p) {
  const cidade = placeCityText(p);
  const nome = txt(p?.name, 120);
  if (nome && normalizeLocality(nome) === normalizeLocality(txt(p?.city, 80))) return cidade;
  return [nome, cidade].filter(Boolean).join(' · ');
}

/** A linha completa para o calendário: nome, endereço e cidade. */
export function placeFullLine(p) {
  const partes = [txt(p?.name, 120), txt(p?.address, 200), placeCityText(p)].filter(Boolean);
  return partes.filter((x, i) => !partes.slice(0, i).some((o) => normalizeLocality(o).includes(normalizeLocality(x)))).join(', ');
}
