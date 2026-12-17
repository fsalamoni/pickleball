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
import { safeHttpUrl } from './externalUrl';

/**
 * A logo só pode ser uma imagem enviada à pasta `uploads/{uid}/patrocinio/` (paridade com o servidor).
 * No build dos testes de navegador (`VITE_FIREBASE_USE_EMULATORS`, nunca o de produção) o link do
 * Storage é o do emulador — sem isso nenhum teste consegue subir a imagem e salvar o parceiro.
 */
export const STORAGE_HOST = import.meta.env?.VITE_FIREBASE_USE_EMULATORS === 'true'
  ? String.raw`(?:https:\/\/firebasestorage\.googleapis\.com|http:\/\/(?:localhost|127\.0\.0\.1):9199)`
  : String.raw`https:\/\/firebasestorage\.googleapis\.com`;
export const SPONSOR_LOGO_RE = new RegExp(String.raw`^${STORAGE_HOST}\/v0\/b\/[^/?#]+\/o\/uploads%2F[A-Za-z0-9_-]+%2Fpatrocinio%2F[^\s]+$`);

const PRESENTS = ['', 'event', 'modality', 'court'];
/** O tamanho da marca na página, decidido pela COTA (docs/65 §5.5): do maior ao menor. */
export const SPONSOR_SIZES = Object.freeze(['xl', 'lg', 'md', 'sm']);
const str = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
const img = (v) => (SPONSOR_LOGO_RE.test(String(v || '')) ? v : '');
// Link: só https, e ainda conferido pelo `safeHttpUrl` (sem usuário/senha, sem controle).
const https = (v) => (/^https:\/\/[^\s]+$/.test(String(v || '')) && safeHttpUrl(v, { maxLength: 300 }) ? v : '');
// Descrição: parágrafos mantidos (no máximo uma linha em branco), sem marcação.
const para = (v, max) => String(v == null ? '' : v).replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);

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
      logo_url: img(s.logo_url),
      link: https(s.link),
      link_label: https(s.link) ? str(s.link_label, 30) : '',
      presents: PRESENTS.includes(s.presents) ? s.presents : '',
      modality_id: s.presents === 'modality' ? str(s.modality_id, 60) : '',
      court: s.presents === 'court' ? str(s.court, 30) : '',
      // Vitrine antiga (antes de docs/65 §5.5) não tem tamanho: vale o médio, e quem apresenta o evento, o maior.
      size: SPONSOR_SIZES.includes(s.size) ? s.size : s.presents === 'event' ? 'xl' : 'md',
      card: s.card === true,
      banner_url: img(s.banner_url),
      banner_alt: img(s.banner_url) ? str(s.banner_alt, 200) : '',
      screen_url: img(s.screen_url),
      screen_alt: img(s.screen_url) ? str(s.screen_alt, 200) : '',
      description: para(s.description, 400),
    }));
}

/**
 * As cotas À VENDA ("Seja patrocinador", docs/65 §5.5), já conferidas. O
 * servidor só copia as que a organização marcou para divulgar; `left` é
 * `null` quando a cota não tem número de vagas.
 */
export function sponsorOffersOf(doc) {
  const lista = doc && Array.isArray(doc.sponsor_offers) ? doc.sponsor_offers : [];
  return lista
    .filter((x) => x && typeof x === 'object' && str(x.name, 40))
    .slice(0, 10)
    .map((x) => {
      const slots = Math.max(0, Math.min(99, Math.trunc(Number(x.slots) || 0)));
      const left = slots && x.left != null && Number.isFinite(Number(x.left)) ? Math.max(0, Math.min(slots, Math.trunc(Number(x.left)))) : null;
      const preco = Math.trunc(Number(x.price_cents));
      return {
        id: str(x.id, 30),
        name: str(x.name, 40),
        description: para(x.description, 400),
        image_url: img(x.image_url),
        link: https(x.link),
        price_cents: Number.isFinite(preco) && preco > 0 ? preco : 0,
        counterparts: (Array.isArray(x.counterparts) ? x.counterparts : []).map((c) => str(c, 200)).filter(Boolean).slice(0, 10),
        slots,
        left,
      };
    });
}

/**
 * As marcas do CARTÃO de campeões (docs/43): quem apresenta a modalidade,
 * quem apresenta o evento e as cotas marcadas "Logo nos cartões" — só quem
 * tem logo, sem repetir, no máximo 4 (o cartão é pequeno).
 */
export function cardSponsors(doc, modalityId) {
  const lista = sponsorsOf(doc).filter((s) => s.logo_url);
  const daModalidade = modalityId ? lista.filter((s) => s.presents === 'modality' && s.modality_id === String(modalityId)) : [];
  const escolhidos = [...daModalidade, ...lista.filter((s) => s.presents === 'event'), ...lista.filter((s) => s.card)];
  const vistos = new Set();
  return escolhidos
    .filter((s) => { const k = s.id || s.name; if (vistos.has(k)) return false; vistos.add(k); return true; })
    .slice(0, 4)
    .map((s) => ({ name: s.name, logo: s.logo_url }));
}

/**
 * Quem ganha uma tela própria no TELÃO (docs/14): quem mandou a imagem do
 * telão (16:9) e, sem ela, quem apresenta o evento com logo ou banner. Na
 * ordem da vitrine (a cota decide), no máximo 6.
 */
export function telaoSponsors(doc) {
  return sponsorsOf(doc).filter((s) => s.screen_url || (s.presents === 'event' && (s.logo_url || s.banner_url))).slice(0, 6);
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
