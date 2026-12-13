/**
 * "Por que fulano ficou à frente?" — embaixo de uma tabela de classificação,
 * uma linha para cada fronteira entre EMPATADOS no critério principal (mesmas
 * vitórias), dizendo o critério que decidiu. É a resposta à pergunta da
 * quadra: "mas o meu saldo é melhor".
 *
 * Peça compartilhada (torneio e liga). O motivo sai da MESMA conta que
 * ordenou a tabela (`rankWithTiebreakReasons`, campo `tiebreak_next` de cada
 * linha); aqui só se traduz em texto (`explainTiebreaks`).
 */
import React from 'react';
import { Scale } from 'lucide-react';
import { explainTiebreaks, normalizeTiebreakOrder } from '@/core/domain/tiebreak';
import { cn } from '@/core/lib/utils';
import { t } from '@/core/i18n';

/**
 * @param {{
 *   rows: Array<{ key?: string, label?: string, name?: string, tiebreak_next?: string|null }>,
 *   order?: string[]|null,
 *   primary?: string|null,
 *   className?: string,
 * }} props `order`: a ordem que valeu (o 1º critério não precisa de explicação);
 *   `primary`: o critério principal quando não é o 1º da ordem (a liga: pontos)
 */
export default function TiebreakNotes({ rows, order = null, primary = null, className = '' }) {
  const notas = explainTiebreaks(rows, { order, primary });
  if (notas.length === 0) return null;
  const nome = (r) => r?.label || r?.name || '—';
  return (
    <div className={cn('mt-2 rounded-2xl border border-gray-100 bg-paper px-3 py-2 text-xs text-gray-600', className)}>
      <div className="mb-1 flex items-center gap-1.5 font-semibold text-ink">
        <Scale className="h-3.5 w-3.5" aria-hidden="true" />
        {t('Como os empates foram decididos')}
      </div>
      <ul className="space-y-0.5">
        {notas.map((n) => (
          <li key={`${n.above?.key ?? nome(n.above)}>${n.below?.key ?? nome(n.below)}`}>
            {n.key === 'tie'
              ? t('{a} e {b} seguem empatados em todos os critérios.', { a: nome(n.above), b: nome(n.below) })
              : t('{a} à frente de {b} — {criterio}.', { a: nome(n.above), b: nome(n.below), criterio: n.label })}
          </li>
        ))}
      </ul>
      {normalizeTiebreakOrder(order).includes('head_to_head') && (
        <p className="mt-1 text-gray-500">
          {t('O confronto direto só conta quando todos os empatados já jogaram entre si.')}
        </p>
      )}
    </div>
  );
}
