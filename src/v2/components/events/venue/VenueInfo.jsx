/**
 * O local na página do evento (docs/65 §6): onde é, como chegar e as áreas,
 * só quando quem organiza marcou "Mostrar na página" (`venue_public`, gravado
 * pelo servidor). Materiais e custos nunca chegam aqui.
 *
 * `club_events` é gravável por quem participa: a leitura confere os tipos e
 * corta os tamanhos de novo, e o React escapa o texto.
 */
import React from 'react';
import { Link } from 'react-router-dom';
import { MapPin } from 'lucide-react';
import { t } from '@/core/i18n';
import { V2Surface } from '@/v2/ui/primitives';
import { placeQuery } from '@/core/domain/maps';
import PlaceMap from '@/v2/components/maps/PlaceMap';
import { placeCityText, resolvedPlace, venuePublicOf } from '@/core/domain/venuePlace';

const txt = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

/**
 * Sem o local da aba Local, o lugar que o próprio documento já diz
 * (`fallback`: o "Local (quadra/clube)" e a cidade do torneio, o lugar do
 * evento…). Só a cidade não vira cartão: um mapa da cidade inteira não leva
 * ninguém ao local.
 */
function fallbackOf(f) {
  if (!f || typeof f !== 'object') return null;
  const out = { arena_id: '', name: txt(f.name, 120), address: txt(f.address, 200), city: txt(f.city, 80), state: txt(f.state, 2), instructions: '', areas: [] };
  return out.name || out.address ? out : null;
}

export default function VenueInfo({ id, doc, fallback = null, className = '' }) {
  // A aba Local vale (docs/66 §5); publicada só com instruções ou áreas, o
  // lugar segue sendo o do documento, com as instruções dela.
  const pub = venuePublicOf(doc);
  // A aba Local não pergunta a UF: vem do documento quando a cidade é a mesma.
  const lugar = pub && (pub.name || pub.address || pub.city) ? { ...pub, state: resolvedPlace(doc).state } : fallbackOf(fallback);
  if (!lugar && !pub) return null;
  const v = { ...(lugar || { arena_id: '', name: '', address: '', city: '' }), instructions: pub?.instructions || '', areas: pub?.areas || [] };
  const onde = [v.address, placeCityText(v)].filter(Boolean).join(' · ');
  return (
    <V2Surface id={id} className={`scroll-mt-4 ${className}`.trim()}>
      <h2 className="mb-3 flex items-center gap-2 text-lg font-black text-ink">
        <MapPin className="h-5 w-5 text-gray-500" aria-hidden />{t('Local')}
      </h2>
      {v.name && (
        <p className="font-semibold text-ink">
          {v.arena_id ? <Link className="underline underline-offset-2" to={`/arenas/${encodeURIComponent(v.arena_id)}`}>{v.name}</Link> : v.name}
        </p>
      )}
      {onde && <p className="text-sm text-gray-500">{onde}</p>}
      {/* O mapa do Google a partir do que já está escrito (docs/66). */}
      <PlaceMap className="mt-3" title={v.name} query={placeQuery({ ...v, city: placeCityText(v) })} />
      {v.instructions && <p className="mt-2 whitespace-pre-line text-sm text-gray-700">{v.instructions}</p>}
      {v.areas.length > 0 && (
        <ul className="mt-3 space-y-1 text-sm">
          {v.areas.map((a, i) => (
            <li key={i}><span className="font-semibold text-ink">{a.name}</span>{a.note ? <span className="text-gray-500"> — {a.note}</span> : null}</li>
          ))}
        </ul>
      )}
    </V2Surface>
  );
}
