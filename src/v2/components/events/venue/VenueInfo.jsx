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

const txt = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

/** O local público de um evento, já conferido; `null` sem nada para mostrar. */
function venuePublicOf(doc) {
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

export default function VenueInfo({ doc, className = '' }) {
  const v = venuePublicOf(doc);
  if (!v) return null;
  const onde = [v.address, v.city].filter(Boolean).join(' · ');
  return (
    <V2Surface className={className}>
      <h2 className="mb-3 flex items-center gap-2 text-lg font-black text-ink">
        <MapPin className="h-5 w-5 text-gray-500" aria-hidden />{t('Local')}
      </h2>
      {v.name && (
        <p className="font-semibold text-ink">
          {v.arena_id ? <Link className="underline underline-offset-2" to={`/arenas/${encodeURIComponent(v.arena_id)}`}>{v.name}</Link> : v.name}
        </p>
      )}
      {onde && <p className="text-sm text-gray-500">{onde}</p>}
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
