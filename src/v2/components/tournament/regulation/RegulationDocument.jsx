import React from 'react';
import { t } from '@/core/i18n';
import { rolarAte } from '@/v2/ui/rolarAte';

/**
 * O regulamento na tela (e na folha impressa): título, índice e as seções
 * numeradas, cada bloco no desenho dele — parágrafo, lista ou tabela. É o
 * MESMO desenho na gestão e, depois, na página pública (docs/26 §28).
 * `semIndice`: a cópia da folha impressa não leva os botões do índice.
 */
export default function RegulationDocument({ title, subtitle, sections, idPrefix = 'reg', semIndice = false }) {
  return (
    <article className="space-y-6 text-sm leading-relaxed text-gray-700">
      <header className="space-y-1">
        <p className="text-xs font-bold uppercase tracking-wide text-gray-500">{t('Regulamento')}</p>
        <h2 className="text-xl font-black text-ink">{title}</h2>
        {subtitle && <p className="text-gray-500">{subtitle}</p>}
      </header>

      {!semIndice && sections.length > 1 && (
        <nav aria-label={t('Índice do regulamento')} className="rounded-2xl border border-gray-100 bg-gray-50 p-4 print:hidden">
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-500">{t('Índice')}</p>
          <ol className="grid gap-1 sm:grid-cols-2">
            {sections.map((s, i) => (
              <li key={s.id}>
                <button type="button"
                  className="text-left font-semibold text-ink underline-offset-2 hover:underline coarse:min-h-11"
                  onClick={() => rolarAte(document.getElementById(`${idPrefix}-${s.id}`))}
                >
                  {i + 1}. {s.title}
                </button>
              </li>
            ))}
          </ol>
        </nav>
      )}

      {sections.map((s, i) => (
        <section key={s.id} id={`${idPrefix}-${s.id}`} className="scroll-mt-4 space-y-3 break-inside-avoid-page">
          <h3 className="text-base font-black text-ink">{i + 1}. {s.title}</h3>
          {s.blocks.map((b, j) => <Bloco key={j} bloco={b} />)}
        </section>
      ))}
    </article>
  );
}

function Bloco({ bloco }) {
  if (bloco.kind === 'list') {
    return (
      <ul className="list-disc space-y-1 pl-5">
        {bloco.items.map((x, i) => <li key={i}>{x}</li>)}
      </ul>
    );
  }
  if (bloco.kind === 'table') {
    return (
      <div className="overflow-x-auto">
        <table className="w-full min-w-[28rem] border-collapse text-left text-xs">
          <thead>
            <tr>{bloco.head.map((h, i) => <th key={i} scope="col" className="border-b border-gray-200 px-2 py-1.5 font-bold text-ink">{h}</th>)}</tr>
          </thead>
          <tbody>
            {bloco.rows.map((r, i) => (
              <tr key={i} className="border-b border-gray-100">
                {r.map((c, j) => <td key={j} className="px-2 py-1.5 align-top">{c}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  return <p>{bloco.text}</p>;
}
