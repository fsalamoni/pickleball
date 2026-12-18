/**
 * O cartão da LISTA, o mesmo para torneio e liga: situação, nome, local,
 * descrição, selos e a chamada do rodapé. `media` (opcional) é a faixa de
 * cima — o torneio põe ali a capa enviada ou a quadra desenhada (docs/26 §31);
 * sem ela, o ícone fica ao lado do nome.
 */
import React from 'react';
import { Link } from 'react-router-dom';
import { MapPin } from 'lucide-react';
import { plainTextExcerpt } from '@/core/domain/richText';

/**
 * @param {{
 *   to: string,
 *   icon: React.ComponentType<any>,
 *   title: string,
 *   status?: React.ReactNode,
 *   location: string,
 *   description?: string,
 *   badges?: React.ReactNode,
 *   footer: React.ReactNode,
 *   media?: React.ReactNode,
 * }} props
 */
export default function CompetitionCard({ to, icon: Icon, title, status, location, description, badges, footer, media }) {
  return (
    <Link
      to={to}
      className="group flex h-full flex-col overflow-hidden rounded-4xl border border-gray-100 bg-paper-pure p-6 shadow-organic-sm transition-all hover:shadow-organic sm:p-7"
    >
      {media && <div className="relative -mx-6 -mt-6 mb-5 h-28 overflow-hidden sm:-mx-7 sm:-mt-7 sm:h-32" aria-hidden="true">{media}</div>}

      {status && <div className="mb-3 flex flex-wrap items-center gap-1.5">{status}</div>}

      {/* O nome inteiro (até duas linhas): cortado em "Abert…" ninguém acha o torneio. */}
      <div className="flex items-start gap-3">
        {!media && (
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-ink text-white transition-colors group-hover:bg-acid group-hover:text-ink">
            <Icon className="h-5 w-5" aria-hidden="true" />
          </span>
        )}
        <h3 className="line-clamp-2 min-w-0 break-words font-display text-lg font-bold leading-snug text-ink">{title}</h3>
      </div>

      <div className="mt-3 flex items-center gap-2 text-sm text-gray-500">
        <MapPin className="h-4 w-4 shrink-0 text-gray-500" aria-hidden="true" /> <span className="truncate">{location}</span>
      </div>

      {/* Resumo sem a marcação do texto formatado (nunca "**" cru numa lista). */}
      {description && <p className="mt-3 line-clamp-2 text-sm leading-6 text-gray-500">{plainTextExcerpt(description, 240)}</p>}

      {badges && <div className="mt-4 flex flex-wrap gap-2 text-xs">{badges}</div>}

      <div className="mt-auto flex items-center justify-between pt-6 text-sm font-bold text-ink">
        <span>{footer}</span>
        <span className="transition-transform group-hover:translate-x-1" aria-hidden="true">→</span>
      </div>
    </Link>
  );
}
