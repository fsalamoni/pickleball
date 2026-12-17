/**
 * As linhas da SACOLA do torneio (docs/64), iguais para o atleta e para a
 * organização: cada inscrição com a posição na contagem ("2ª inscrição"), a
 * dupla e o valor. A inscrição paga à parte (confirmada direto na inscrição)
 * aparece, ocupa a posição e não soma. Com `covered` (o `coveredRegs` da
 * régua), cada linha diz se já está paga: o pagamento cobre as inscrições
 * mais antigas primeiro, uma a uma.
 */
import React from 'react';
import { tierLabel } from '@/modules/tournament/domain/bag';
import { formatBrlCents } from '@/modules/tournament/domain/payment.js';
import { t } from '@/core/i18n';

export default function BagLines({ lines = [], compact = false, covered = null }) {
  if (!lines.length) return null;
  return (
    <ul className={compact ? 'space-y-0.5 text-sm text-gray-600' : 'divide-y divide-gray-100 text-sm'}>
      {lines.map((l) => (
        <li key={l.cat} className={compact ? '' : 'flex items-start justify-between gap-3 py-2'}>
          <span className="min-w-0">
            {l.tier ? <span className="font-semibold text-ink">{`${tierLabel(l.tier)} · `}</span> : null}
            <span className="text-ink">{l.name}</span>
            {l.with ? <span className="text-gray-500">{` · ${t('com {nome}', { nome: l.with })}`}</span> : null}
            {l.outside ? <span className="text-gray-500">{` · ${t('paga à parte')}`}</span> : null}
            {covered && !compact && !l.outside && l.price_cents > 0 ? (
              <span className={covered.has(l.cat) ? 'ml-2 inline-flex rounded-full bg-green-50 px-2 py-0.5 text-2xs font-semibold text-green-700' : 'ml-2 inline-flex rounded-full bg-amber-50 px-2 py-0.5 text-2xs font-semibold text-amber-700'}>
                {covered.has(l.cat) ? t('Paga') : t('A pagar')}
              </span>
            ) : null}
            {compact ? <span className="text-gray-500">{` ·${l.price_cents ? formatBrlCents(l.price_cents) : t('sem custo')}`}</span> : null}
          </span>
          {!compact && (
            <span className={l.outside ? 'shrink-0 text-gray-500 line-through' : 'shrink-0 font-semibold text-ink'}>
              {l.price_cents ? formatBrlCents(l.price_cents) : t('sem custo')}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
