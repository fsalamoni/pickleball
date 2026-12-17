/**
 * "Formato pelo número de inscritos" — os padrões que o organizador deixou
 * públicos (docs/26 §21, D8), na Visão geral do torneio, na página pública
 * `/p/:id` e na impressão. Zero banco: sai do documento do torneio e das
 * modalidades que a página já leu (`publicPatternsOf`). Sem nada público,
 * não desenha nada — "não público" só quer dizer que não aparece.
 */
import React from 'react';
import { publicPatternsOf } from '@/modules/tournament/domain/formatPatterns';
import { PatternSummary } from './PatternSummary';
import { t } from '@/core/i18n';

export default function TournamentFormatRules({ tournament, modalities, print = false, className = '' }) {
  const lista = publicPatternsOf(tournament, modalities);
  if (!lista.length) return null;
  const caixa = print
    ? 'break-inside-avoid border-t border-gray-300 pt-3'
    : 'rounded-3xl border border-gray-100 bg-white p-5 shadow-sm';
  return (
    <section id="torneio-formatos" data-dica="torneio-formatos" className={`${caixa} ${className}`.trim()}>
      <h2 className="font-display text-base font-bold text-ink">{t('Formato pelo número de inscritos')}</h2>
      <p className="mt-1 text-sm leading-6 text-gray-500">
        {t('Nestas modalidades o formato depende de quantas inscrições chegarem. Até o sorteio, o formato acompanha esse número; abaixo do mínimo, a organização segue o que está escrito aqui.')}
      </p>
      <div className="mt-4 space-y-4">
        {lista.map(({ key, pattern, modalities: nomes }) => (
          <div key={key} className={print ? '' : 'rounded-2xl border border-gray-100 p-4'}>
            <div className="font-display text-sm font-bold text-ink">{pattern.name}</div>
            {nomes.length > 0 && (
              <p className="mb-2 text-xs text-gray-500">{t('Vale para: {nomes}', { nomes: nomes.join(', ') })}</p>
            )}
            <PatternSummary pattern={pattern} showPublic={false} />
          </div>
        ))}
      </div>
    </section>
  );
}
