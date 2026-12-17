/**
 * Domínio puro da busca global federada (flag global_search).
 *
 * Recebe listas já carregadas de atletas, torneios, arenas e clubes e devolve
 * resultados unificados, filtrados por um termo e agrupados por tipo. Sem I/O.
 */
import { t } from '@/core/i18n';
import { DEFAULT_SPORT, sportLabel, sportsOf } from '@/core/domain/sports';

/** Normaliza texto para busca (minúsculas, sem acentos). */
export function normalizeText(value) {
  return String(value ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function matches(term, ...fields) {
  const busca = normalizeText(term);
  if (!busca) return false;
  const hay = normalizeText(fields.filter(Boolean).flat().join(' '));
  return hay.includes(busca);
}

/**
 * Os OUTROS esportes gravados (docs/62 §5O): "tênis" acha a arena e o clube de
 * tênis. O pickleball fica de fora de propósito — sem esporte gravado é
 * pickleball, e buscar "pickleball" acharia todo mundo.
 */
function outrosEsportes(x) {
  return sportsOf(x).filter((s) => s !== DEFAULT_SPORT).map(sportLabel);
}

const linha = (x) => [x.city, x.state].filter(Boolean).join(' / ');
const comEsportes = (x) => [linha(x), outrosEsportes(x).join(', ')].filter(Boolean).join(' · ');

/**
 * Executa a busca federada.
 * @param {string} term
 * @param {{ athletes?, tournaments?, arenas?, clubs? }} sources
 * @param {{ perGroup?: number }} [opts]
 * @returns {{ groups: Array<{type,label,items}>, total: number }}
 */
export function searchAll(term, sources = {}, opts = {}) {
  const perGroup = Number.isFinite(opts.perGroup) ? opts.perGroup : 8;
  const termo = normalizeText(term);
  if (termo.length < 2) return { groups: [], total: 0 };

  const {
    athletes = [], tournaments = [], arenas = [], clubs = [], events = [],
  } = sources;

  const athleteItems = athletes
    .filter((a) => matches(term, a.platform_name, a.full_name, a.city, a.state, outrosEsportes(a)))
    .slice(0, perGroup)
    .map((a) => ({ id: a.id, type: 'athlete', title: a.platform_name || a.full_name || t('Atleta'), subtitle: comEsportes(a), to: `/atletas/${a.id}`, photo: a.photo_url || '' }));

  const tournamentItems = tournaments
    .filter((x) => matches(term, x.name, x.city, x.state))
    .slice(0, perGroup)
    .map((x) => ({ id: x.id, type: 'tournament', title: x.name || t('Torneio'), subtitle: [x.city, x.state].filter(Boolean).join(' / '), to: `/torneios/${x.id}` }));

  const arenaItems = arenas
    .filter((x) => matches(term, x.name, x.city, x.state, x.neighborhood, outrosEsportes(x)))
    .slice(0, perGroup)
    .map((x) => ({ id: x.id, type: 'arena', title: x.name || t('Arena'), subtitle: comEsportes(x), to: `/arenas/${x.id}` }));

  const clubItems = clubs
    .filter((x) => matches(term, x.name, x.city, x.state, outrosEsportes(x)))
    .slice(0, perGroup)
    .map((x) => ({ id: x.id, type: 'club', title: x.name || t('Clube'), subtitle: comEsportes(x), to: `/clubes/${x.id}` }));

  // Os eventos abertos de pessoas (flag `events_for_all`, docs/65 §2): só os que a lista pública já devolve.
  const eventItems = events
    .filter((x) => matches(term, x.title, x.venue, x.city, x.state))
    .slice(0, perGroup)
    .map((x) => ({ id: x.id, type: 'event', title: x.title || t('Evento'), subtitle: [x.city, x.state].filter(Boolean).join(' / '), to: `/eventos/${x.id}` }));

  const groups = [
    { type: 'athlete', label: t('Atletas'), items: athleteItems },
    { type: 'tournament', label: t('Torneios'), items: tournamentItems },
    { type: 'arena', label: t('Arenas'), items: arenaItems },
    { type: 'club', label: t('Clubes'), items: clubItems },
    { type: 'event', label: t('Eventos'), items: eventItems },
  ].filter((g) => g.items.length > 0);

  const total = groups.reduce((s, g) => s + g.items.length, 0);
  return { groups, total };
}
