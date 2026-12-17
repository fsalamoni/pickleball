/**
 * A FAIXA DE PATROCÍNIO (docs/65 §5.3): os patrocinadores que o evento
 * divulga, lidos SÓ por `sponsorsOf` (núcleo). Quem apresenta o evento vem
 * primeiro e maior; os outros em grade. Sem nenhum, não desenha nada.
 *
 * `variant="telao"`: uma linha só, sem links (ninguém clica numa TV).
 */
import React from 'react';
import { t } from '@/core/i18n';
import { sponsorsOf } from '@/core/domain/sponsors';
import { cn } from '@/core/lib/utils';

function Marca({ s, grande, telao }) {
  const corpo = s.logo_url ? (
    <img
      src={s.logo_url}
      alt={s.name}
      loading="lazy"
      className={cn('object-contain', grande ? 'h-16 max-w-[12rem]' : telao ? 'h-10 max-w-[8rem]' : 'h-10 max-w-[7rem]')}
    />
  ) : (
    <span className={cn('font-bold text-ink', grande ? 'text-lg' : 'text-sm')}>{s.name}</span>
  );
  // No telão (fundo escuro) a marca vai num cartão branco, para a logo aparecer.
  if (telao) return <span className="inline-flex items-center rounded-lg bg-white px-3 py-1.5" title={s.name}>{corpo}</span>;
  if (!s.link) return <span className="inline-flex items-center" title={s.name}>{corpo}</span>;
  return (
    <a href={s.link} target="_blank" rel="noopener noreferrer sponsored" className="inline-flex items-center rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-ink" title={s.name}>
      {corpo}
    </a>
  );
}

export default function SponsorsStrip({ doc, variant = 'page', className }) {
  const lista = sponsorsOf(doc);
  if (!lista.length) return null;
  const telao = variant === 'telao';
  const apresenta = lista.filter((s) => s.presents === 'event');
  const outros = lista.filter((s) => s.presents !== 'event');

  if (telao) {
    return (
      <div className={cn('flex flex-wrap items-center justify-center gap-x-8 gap-y-2', className)} aria-label={t('Patrocínio')}>
        {lista.map((s) => <Marca key={s.id || s.name} s={s} telao />)}
      </div>
    );
  }

  return (
    <section className={cn('rounded-xl border border-gray-100 bg-white p-4', className)} aria-label={t('Patrocínio')}>
      {apresenta.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-4">
          <span className="text-2xs font-bold uppercase tracking-widest text-gray-500">{t('Apresentado por')}</span>
          {apresenta.map((s) => <Marca key={s.id || s.name} s={s} grande />)}
        </div>
      )}
      {outros.length > 0 && (
        <>
          <p className="mb-2 text-2xs font-bold uppercase tracking-widest text-gray-500">{t('Patrocínio e apoio')}</p>
          <ul className="flex flex-wrap items-center gap-x-6 gap-y-3">
            {outros.map((s) => (
              <li key={s.id || s.name} className="flex flex-col items-start gap-0.5">
                <Marca s={s} />
                {(s.tier || s.presents === 'court') && (
                  <span className="text-2xs text-gray-500">
                    {[s.tier, s.presents === 'court' ? s.court : ''].filter(Boolean).join(' · ')}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
