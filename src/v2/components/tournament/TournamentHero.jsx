/**
 * A CAPA do torneio (docs/26 §30, o desenho do Flavio de 2026-12-18): duas
 * colunas. À esquerda a situação, o nome grande, o texto e os cartões
 * "Quando" e "Onde"; à direita a quadra desenhada (ou a capa enviada) com a
 * credencial por cima da borda de baixo. No celular, uma coluna só, nessa
 * ordem. Só desenho: a página decide o que entra. A liga segue com a
 * `CompetitionHero` de sempre.
 */
import React from 'react';
import { Link } from 'react-router-dom';
import { t } from '@/core/i18n';
import { cn } from '@/core/lib/utils';

/** A cor do quadradinho do ícone de cada cartão. */
const TOM = {
  blue: 'bg-blue-100 text-blue-700',
  amber: 'bg-amber-100 text-amber-800',
  violet: 'bg-violet-100 text-violet-700',
  green: 'bg-green-100 text-green-800',
};

/**
 * A quadra vista de cima. Ilustração: as cores são fixas de propósito (a
 * quadra é verde e azul no claro e no escuro).
 */
export function Quadra({ small = false }) {
  // `small`: a miniatura (cabeçalho compacto, cartão da lista) — linhas finas.
  const w = small ? 2 : 4;
  const bola = small ? 10 : 22;
  const linha = { position: 'absolute', background: '#FFFFFF' };
  return (
    <div className="absolute inset-0" style={{ background: '#1F7A4D' }} aria-hidden="true">
      <div className={small ? 'absolute rounded-sm' : 'absolute rounded-md'} style={{ left: '12%', right: '12%', top: '14%', bottom: '14%', background: '#2B6CB0', border: `${w}px solid #FFFFFF` }} />
      {/* A cozinha (zona sem voleio) dos dois lados da rede. */}
      <div className="absolute" style={{ left: '38%', right: '38%', top: '14%', bottom: '14%', borderLeft: `${w}px solid #FFFFFF`, borderRight: `${w}px solid #FFFFFF`, background: '#2F7DC8' }} />
      <div style={{ ...linha, left: '12%', right: '62%', top: `calc(50% - ${w / 2}px)`, height: w }} />
      <div style={{ ...linha, left: '62%', right: '12%', top: `calc(50% - ${w / 2}px)`, height: w }} />
      <div style={{ ...linha, left: `calc(50% - ${w / 2}px)`, top: '10%', bottom: '10%', width: w, background: '#E2E8F0' }} />
      <div className="absolute rounded-full" style={{ left: '70%', top: '26%', width: bola, height: bola, background: '#D4F82E', boxShadow: '0 4px 10px rgba(0,0,0,.25)' }} />
    </div>
  );
}

/** Um cartão branco da capa ("Quando", "Onde"), com link quando há `to`. */
function Fato({ icon: Icon, tone, label, children, to }) {
  const corpo = (
    <>
      <span className={cn('hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl sm:flex', TOM[tone] || 'bg-gray-100 text-ink')} aria-hidden="true">
        <Icon className="h-5 w-5" />
      </span>
      <span className="min-w-0">
        <span className="block text-xs font-semibold text-gray-500">{label}</span>
        <span className="mt-0.5 block text-sm font-bold leading-snug text-ink sm:text-[0.9375rem]">{children}</span>
      </span>
    </>
  );
  const classe = 'flex min-w-0 items-center gap-3 rounded-[1.125rem] bg-paper-pure px-3 py-3 ring-1 ring-gray-100 sm:px-4';
  if (!to) return <div className={classe}>{corpo}</div>;
  const comLink = cn(classe, 'hover:ring-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink');
  // `#secao` é a própria página (o link público); o resto, rota do aplicativo.
  return to.startsWith('#') ? <a href={to} className={comLink}>{corpo}</a> : <Link to={to} className={comLink}>{corpo}</Link>;
}

/**
 * @param {{
 *   title: React.ReactNode,
 *   description?: React.ReactNode,
 *   moreTo?: string,
 *   pills?: React.ReactNode,
 *   facts?: Array<{ key: string, icon: React.ComponentType<any>, tone?: string, label: string, content: React.ReactNode, to?: string }>,
 *   note?: React.ReactNode,
 *   actions?: React.ReactNode,
 *   cover?: { url: string, alt?: string } | null,
 *   pass?: React.ReactNode,
 * }} props
 * `moreTo`: `#secao` vira âncora da própria página (o link público); o resto, rota.
 */
export default function TournamentHero({ title, description, moreTo, pills, facts = [], note, actions, cover, pass, compact = false }) {
  const comCapa = Boolean(cover?.url);
  if (compact) {
    // Nas outras abas (Jogos, Classificação…) a capa vira uma faixa: o torneio
    // continua reconhecível e o conteúdo da aba começa logo abaixo.
    return (
      <section className="flex flex-wrap items-center gap-3 rounded-[1.75rem] bg-paper-pure p-3 ring-1 ring-gray-100 sm:flex-nowrap sm:gap-5 sm:p-4" aria-label={t('Capa do torneio')}>
        <div className="relative h-16 w-20 shrink-0 overflow-hidden rounded-2xl sm:h-24 sm:w-36" aria-hidden="true">
          {comCapa
            ? <img src={cover.url} alt="" className="absolute inset-0 h-full w-full object-cover" loading="eager" decoding="async" />
            : <Quadra small />}
        </div>
        <div className="min-w-0 flex-1 space-y-1.5">
          {pills && <div className="flex flex-wrap items-center gap-1.5 empty:hidden">{pills}</div>}
          <h1 className="break-words font-display text-xl font-extrabold leading-tight tracking-tight text-ink sm:text-3xl">{title}</h1>
          {facts.length > 0 && (
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-600">
              {facts.map(({ key, icon: Icon, label, content, to }) => {
                const corpo = (
                  <>
                    <Icon className="h-4 w-4 shrink-0 text-gray-500" aria-hidden="true" />
                    <span className="sr-only">{label}: </span>
                    <span className="min-w-0 truncate">{content}</span>
                  </>
                );
                const classe = 'inline-flex max-w-full items-center gap-1.5';
                return (
                  <li key={key} className="min-w-0 max-w-full">
                    {!to
                      ? <span className={classe}>{corpo}</span>
                      : to.startsWith('#')
                        ? <a href={to} className={cn(classe, 'hover:text-ink hover:underline')}>{corpo}</a>
                        : <Link to={to} className={cn(classe, 'hover:text-ink hover:underline')}>{corpo}</Link>}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        {actions && <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:shrink-0 sm:justify-end">{actions}</div>}
      </section>
    );
  }
  return (
    <section className="flex flex-wrap items-stretch gap-5 lg:gap-7" aria-label={t('Capa do torneio')}>
      <div className="flex min-w-0 flex-[999_1_32rem] flex-col justify-center gap-4 lg:gap-5 lg:py-6">
        {pills && <div className="flex flex-wrap items-center gap-2 empty:hidden">{pills}</div>}
        <h1 className="break-words font-display text-4xl font-extrabold leading-[1.04] tracking-tight text-ink sm:text-5xl lg:text-6xl lg:leading-[1.02]">
          {title}
        </h1>
        {(description || moreTo) && (
          <div>
            {description && <p className="max-w-xl whitespace-pre-line break-words text-base leading-relaxed text-gray-600 sm:text-lg">{description}</p>}
            {moreTo && React.createElement(
              moreTo.startsWith('#') ? 'a' : Link,
              {
                ...(moreTo.startsWith('#') ? { href: moreTo } : { to: moreTo }),
                className: 'mt-1 inline-flex min-h-9 items-center text-sm font-semibold text-ink underline underline-offset-4 hover:no-underline coarse:min-h-11',
              },
              t('Ler a descrição completa'),
            )}
          </div>
        )}
        {facts.length > 0 && (
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:gap-3">
            {facts.map(({ key, content, ...f }) => <Fato key={key} {...f}>{content}</Fato>)}
          </div>
        )}
        {note}
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>

      {/* A quadra (ou a capa enviada) e a credencial por cima da borda de baixo. */}
      <div className="flex min-w-0 flex-[1_1_25rem] flex-col">
        <div className="relative min-h-[11rem] flex-1 overflow-hidden rounded-[1.75rem] sm:min-h-[15rem] lg:min-h-[17rem] lg:rounded-[2rem]">
          {comCapa
            ? <img src={cover.url} alt={cover.alt || ''} className="absolute inset-0 h-full w-full object-cover" loading="eager" decoding="async" />
            : <Quadra />}
        </div>
        {pass && <div className="relative z-10 mx-3 -mt-24 sm:mx-6 sm:-mt-28">{pass}</div>}
      </div>
    </section>
  );
}
