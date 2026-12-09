/**
 * Selo "Exceção à regra" de um JOGO (docs/61). O mesmo na lista de jogos, na
 * aba de sorteio, na página pública, no telão e na impressão — por isso não
 * depende do V2: as telas públicas V1 também o usam.
 */
import React from 'react';
import { describeAmericanoComplement, isComplementMatch } from '../domain/americanoExceptions.js';
import { t } from '@/core/i18n';

export default function ExceptionBadge({ match, className = '' }) {
  if (!isComplementMatch(match)) return null;
  const d = describeAmericanoComplement(match.exception);
  return (
    <span
      title={d ? d.lines.join(' ') : undefined}
      className={`inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-2xs font-bold text-amber-800 print:border-black print:bg-white print:text-black ${className}`}
    >
      {t('Exceção à regra · jogo de complemento')}
    </span>
  );
}

/**
 * O aviso da exceção na CLASSIFICAÇÃO da fase: o texto inteiro, porque é ali
 * que a pessoa pergunta "por que ele tem um jogo a menos contado?".
 */
export function ExceptionNote({ exception, className = '' }) {
  const d = describeAmericanoComplement(exception);
  if (!d) return null;
  return (
    <div className={`rounded-xl border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900 print:border-black print:bg-white print:text-black ${className}`}>
      <p className="font-bold">{t('Exceção à regra')} · {d.title}</p>
      <ul className="mt-1 list-disc space-y-0.5 pl-4">
        {d.lines.map((linha) => <li key={linha}>{linha}</li>)}
      </ul>
    </div>
  );
}
