/**
 * A VITRINE DE PATROCÍNIO (docs/65 §5.3): a lista `sponsors` que o servidor
 * copia para o evento (`club_events`, `person_events`) e para o torneio dele
 * (`eventPartners.syncSponsors`). Fica no núcleo porque o torneio, o evento e
 * o telão a leem e um módulo não importa do outro.
 *
 * Toda leitura passa por `sponsorsOf`: o `club_events` é gravável por quem
 * participa do evento, então a tela confere de novo — logo só da pasta de
 * patrocínio deste projeto, link só `https`, campos de uma lista fechada.
 */

/** A logo só pode ser uma imagem enviada à pasta `uploads/{uid}/patrocinio/` (paridade com o servidor). */
export const SPONSOR_LOGO_RE = /^https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/[^/?#]+\/o\/uploads%2F[A-Za-z0-9_-]+%2Fpatrocinio%2F[^\s]+$/;

const PRESENTS = ['', 'event', 'modality', 'court'];
const str = (v, max) => String(v == null ? '' : v).trim().slice(0, max);

/** Os patrocinadores do documento, já conferidos (no máximo 40). */
export function sponsorsOf(doc) {
  const lista = doc && Array.isArray(doc.sponsors) ? doc.sponsors : [];
  return lista
    .filter((s) => s && typeof s === 'object' && str(s.name, 80))
    .slice(0, 40)
    .map((s) => ({
      id: str(s.id, 30),
      name: str(s.name, 80),
      tier: str(s.tier, 40),
      logo_url: SPONSOR_LOGO_RE.test(String(s.logo_url || '')) ? s.logo_url : '',
      link: /^https:\/\/[^\s]+$/.test(String(s.link || '')) ? s.link : '',
      presents: PRESENTS.includes(s.presents) ? s.presents : '',
      modality_id: s.presents === 'modality' ? str(s.modality_id, 60) : '',
      court: s.presents === 'court' ? str(s.court, 30) : '',
    }));
}

/** Quem apresenta a modalidade (o primeiro, se houver mais de um), ou `null`. */
export function modalitySponsor(doc, modalityId) {
  if (!modalityId) return null;
  return sponsorsOf(doc).find((s) => s.presents === 'modality' && s.modality_id === String(modalityId)) || null;
}

// "Quadra 1", "Court 1" e 1 são a mesma quadra: com número, vale o número; sem, o nome.
const chaveDaQuadra = (v) => {
  const s = str(v, 30).toLowerCase().replace(/\s+/g, ' ');
  const n = s.match(/\d+/);
  return n ? `#${Number(n[0])}` : s;
};

/** Quem dá nome à quadra, ou `null`. */
export function courtSponsor(doc, court) {
  const k = chaveDaQuadra(court);
  if (!k) return null;
  return sponsorsOf(doc).find((s) => s.presents === 'court' && chaveDaQuadra(s.court) === k) || null;
}
