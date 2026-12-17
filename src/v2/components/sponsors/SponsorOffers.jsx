/**
 * "SEJA PATROCINADOR" (docs/65 §5.5): as cotas que a organização escolheu
 * divulgar, lidas por `sponsorOffersOf`. Mostra o que a cota entrega, as
 * vagas que sobram e, se a organização quis, o valor. Cota esgotada aparece
 * como esgotada (some a chamada, fica a informação).
 */
import React from 'react';
import { ExternalLink } from 'lucide-react';
import { t } from '@/core/i18n';
import { formatBrlCents } from '@/modules/tournament/domain/payment.js';

export default function SponsorOffers({ ofertas }) {
  return (
    <div className="border-t border-gray-100 pt-4">
      <p className="font-display text-base font-bold text-ink">{t('Seja patrocinador')}</p>
      <ul className="mt-2 grid gap-3 sm:grid-cols-2">
        {ofertas.map((o) => {
          const esgotada = o.left === 0;
          return (
            <li key={o.id || o.name} className="flex flex-col gap-2 rounded-xl border border-gray-100 p-3">
              {o.image_url && <img src={o.image_url} alt="" loading="lazy" className="aspect-video w-full rounded-lg bg-paper object-cover" />}
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-bold text-ink">{t('Cota {nome}', { nome: o.name })}</p>
                {o.price_cents > 0 && <p className="text-sm font-semibold text-ink">{formatBrlCents(o.price_cents)}</p>}
              </div>
              {o.description && <p className="whitespace-pre-line text-sm text-gray-700">{o.description}</p>}
              {o.counterparts.length > 0 && (
                <ul className="list-disc space-y-0.5 pl-5 text-sm text-gray-700">
                  {o.counterparts.map((c) => <li key={c}>{c}</li>)}
                </ul>
              )}
              <p className="text-xs text-gray-500">
                {esgotada ? t('Esgotada') : o.left != null ? t('{n} de {total} vaga(s) disponível(is)', { n: o.left, total: o.slots }) : t('Vagas sem limite')}
              </p>
              {!esgotada && (o.link ? (
                <a href={o.link} target="_blank" rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center gap-2 self-start rounded-full border border-ink px-4 text-sm font-bold text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-ink">
                  {t('Quero patrocinar')} <ExternalLink className="h-4 w-4" aria-hidden="true" />
                </a>
              ) : (
                <p className="text-xs text-gray-500">{t('Para patrocinar, fale com a organização.')}</p>
              ))}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
