/**
 * A FAIXA DE PATROCÍNIO (docs/65 §5.3 e §5.5): os patrocinadores que o
 * evento divulga, lidos SÓ por `sponsorsOf` (núcleo). Quem apresenta o evento
 * vem primeiro e maior; os banners enviados passam numa faixa que rola para o
 * lado; os outros vêm agrupados por COTA, na ordem e no tamanho que a cota
 * decide. Tocar numa marca com descrição ou banner abre a ficha dela. As
 * cotas que a organização divulga ("Seja patrocinador") vêm no fim. Sem
 * nenhum patrocinador nem cota à venda, não desenha nada.
 *
 * `variant="telao"`: uma linha só, sem links (ninguém clica numa TV).
 */
import React, { lazy, Suspense, useState } from 'react';
import { t } from '@/core/i18n';
import { sponsorOffersOf, sponsorsOf } from '@/core/domain/sponsors';
import { cn } from '@/core/lib/utils';
import SponsorOffers from './SponsorOffers';

const SponsorDetailDialog = lazy(() => import('./SponsorDetailDialog'));

const ALTURA = { xl: 'h-20 max-w-[14rem]', lg: 'h-14 max-w-[10rem]', md: 'h-10 max-w-[7rem]', sm: 'h-8 max-w-[5.5rem]' };
const TEXTO = { xl: 'text-xl', lg: 'text-base', md: 'text-sm', sm: 'text-xs' };
const temFicha = (s) => Boolean(s.description || s.banner_url);

function Marca({ s, size = 'md', telao, onOpen }) {
  const corpo = s.logo_url ? (
    <img src={s.logo_url} alt={s.name} loading="lazy" className={cn('object-contain', telao ? 'h-10 max-w-[8rem]' : ALTURA[size])} />
  ) : (
    <span className={cn('font-bold text-ink', TEXTO[size])}>{s.name}</span>
  );
  // No telão (fundo escuro) a marca vai num cartão branco, para a logo aparecer.
  if (telao) return <span className="inline-flex items-center rounded-lg bg-white px-3 py-1.5" title={s.name}>{corpo}</span>;
  const foco = 'inline-flex items-center rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-ink';
  if (onOpen && temFicha(s)) {
    return (
      <button type="button" className={foco} title={s.name} aria-label={t('Sobre {nome}', { nome: s.name })} onClick={() => onOpen(s)}>
        {corpo}
      </button>
    );
  }
  if (!s.link) return <span className="inline-flex items-center" title={s.name}>{corpo}</span>;
  return <a href={s.link} target="_blank" rel="noopener noreferrer sponsored" className={foco} title={s.name}>{corpo}</a>;
}

/** Os grupos por cota, na ordem que o servidor já gravou (a cota decide). */
function porCota(lista) {
  const grupos = [];
  for (const s of lista) {
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.tier === s.tier) ultimo.itens.push(s);
    else grupos.push({ tier: s.tier, itens: [s] });
  }
  return grupos;
}

export default function SponsorsStrip({ doc, variant = 'page', className }) {
  const [aberto, setAberto] = useState(null);
  const lista = sponsorsOf(doc);
  const telao = variant === 'telao';
  const ofertas = telao ? [] : sponsorOffersOf(doc);
  if (!lista.length && !ofertas.length) return null;

  if (telao) {
    return (
      <div className={cn('flex flex-wrap items-center justify-center gap-x-8 gap-y-2', className)} aria-label={t('Patrocínio')}>
        {lista.map((s) => <Marca key={s.id || s.name} s={s} telao />)}
      </div>
    );
  }

  const apresenta = lista.filter((s) => s.presents === 'event');
  const outros = lista.filter((s) => s.presents !== 'event');
  const banners = lista.filter((s) => s.banner_url);

  return (
    <section className={cn('space-y-4 rounded-xl border border-gray-100 bg-white p-4', className)} aria-label={t('Patrocínio')}>
      {apresenta.length > 0 && (
        <div className="flex flex-wrap items-center gap-4">
          <span className="text-2xs font-bold uppercase tracking-widest text-gray-500">{t('Apresentado por')}</span>
          {apresenta.map((s) => <Marca key={s.id || s.name} s={s} size="xl" onOpen={setAberto} />)}
        </div>
      )}

      {banners.length > 0 && (
        <ul className="-mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-1" aria-label={t('Banners dos patrocinadores')}>
          {banners.map((s) => (
            <li key={s.id || s.name} className={cn('shrink-0 snap-start', banners.length > 1 ? 'w-[88%] sm:w-[calc(50%-0.375rem)]' : 'w-full')}>
              <button type="button" onClick={() => setAberto(s)} aria-label={t('Sobre {nome}', { nome: s.name })}
                className="block w-full overflow-hidden rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-ink">
                <img src={s.banner_url} alt={s.banner_alt || s.name} loading="lazy" className="aspect-[4/1] w-full bg-paper object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {porCota(outros).map((g, i) => (
        <div key={`${g.tier}-${i}`}>
          <p className="mb-2 text-2xs font-bold uppercase tracking-widest text-gray-500">{g.tier || t('Patrocínio e apoio')}</p>
          <ul className="flex flex-wrap items-center gap-x-6 gap-y-3">
            {g.itens.map((s) => (
              <li key={s.id || s.name} className="flex flex-col items-start gap-0.5">
                <Marca s={s} size={s.size} onOpen={setAberto} />
                {s.presents === 'court' && s.court && <span className="text-2xs text-gray-500">{s.court}</span>}
              </li>
            ))}
          </ul>
        </div>
      ))}

      {ofertas.length > 0 && <SponsorOffers ofertas={ofertas} />}

      {aberto && (
        <Suspense fallback={null}>
          <SponsorDetailDialog sponsor={aberto} onClose={() => setAberto(null)} />
        </Suspense>
      )}
    </section>
  );
}
