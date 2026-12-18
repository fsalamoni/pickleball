/**
 * As peças de MOLDURA que o torneio e a liga dividem (pedido do Flavio,
 * 2026-11-14: "as duas funcionalidades o mais semelhantes possível, com as
 * mesmas ferramentas"). Cada uma é só desenho: quem decide o que entra é a
 * tela de cada módulo, que segue sem importar nada do outro.
 *
 * - `CompetitionHero`: a capa (ícone, nome, descrição, selos, três fatos, a
 *   linha de prazos e as ações).
 * - `CompetitionAdminHeader` + `CompetitionAdminHub`: o topo da página de
 *   gestão (`/torneios/:id/gerenciar` e `/ligas/:id/gerenciar`).
 * - `HERO_CHIP`, `HERO_ACTION`, `HERO_ACTION_PRIMARY`: as classes dos selos e
 *   dos botões em cima da capa escura.
 */
import React from 'react';
import { MapPin, ShieldAlert, ShieldCheck, Sparkles } from 'lucide-react';
import { t } from '@/core/i18n';
import { cn } from '@/core/lib/utils';
import { Link } from 'react-router-dom';
import { HERO_TITLE, V2Badge } from '@/v2/ui/primitives';
import { textSummary } from '@/core/domain/richText';

export const HERO_CHIP = 'rounded-full border border-white/10 bg-white/10 px-3 py-1 text-xs font-bold text-white';
export const HERO_CHIP_ACID = 'rounded-full bg-acid px-3 py-1 text-xs font-bold text-ink';
export const HERO_ACTION = 'btn-press inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-4 py-2 text-sm font-semibold text-white coarse:min-h-11';
export const HERO_ACTION_PRIMARY = 'btn-press inline-flex items-center gap-2 rounded-full bg-acid px-4 py-2 text-sm font-bold text-ink coarse:min-h-11';

/** O selo "Admin" da capa, para quem organiza. */
export function HeroAdminChip() {
  return <span className={HERO_CHIP_ACID}><ShieldCheck className="mr-1 inline h-3 w-3" aria-hidden="true" /> {t('Admin')}</span>;
}

export function HeroFact({ icon: Icon, label, value }) {
  return (
    <div className="rounded-2.5xl border border-white/10 bg-white/10 p-4 backdrop-blur-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="text-2xs font-bold uppercase tracking-widest text-white/60">{label}</span>
        <Icon className="h-4 w-4 text-white/70" aria-hidden="true" />
      </div>
      <p className="mt-2 text-sm font-medium text-white">{value}</p>
    </div>
  );
}

/**
 * @param {{
 *   icon: React.ComponentType<any>,
 *   title: React.ReactNode,
 *   description?: React.ReactNode,
 *   moreTo?: string,
 *   chips?: React.ReactNode,
 *   facts?: Array<{ icon: React.ComponentType<any>, label: string, value: React.ReactNode }>,
 *   note?: React.ReactNode,
 *   actions?: React.ReactNode,
 *   cover?: { url: string, alt?: string } | null,
 *   meta?: Array<{ icon: React.ComponentType<any>, key: string, content: React.ReactNode }>,
 *   aside?: React.ReactNode,
 * }} props
 * `cover`: a imagem do topo (a capa do torneio). Sem ela, a capa é a de sempre.
 * `meta`: uma linha de fatos curtos com ícone (data, local) no lugar dos
 * quadros de `facts` — o torneio usa; a liga segue com os quadros.
 * `aside`: a coluna da direita no computador (a credencial do torneio), que
 * sobe por cima da imagem; no celular ela vem logo abaixo do nome.
 */
export function CompetitionHero({ icon: Icon, title, description, moreTo, chips, facts = [], meta = [], note, actions, cover, aside }) {
  const comCapa = Boolean(cover?.url);
  const descricao = (description || moreTo) ? (
    <>
      {description && <p className={cn('max-w-2xl whitespace-pre-line break-words text-sm leading-7 text-gray-300', aside ? 'mt-6 lg:mt-4' : 'mt-3')}>{description}</p>}
      {/* `#secao` é uma âncora da própria página (o link público, que rola no
          documento): o navegador rola sozinho; o Link do roteador não rola. */}
      {moreTo && React.createElement(
        moreTo.startsWith('#') ? 'a' : Link,
        {
          ...(moreTo.startsWith('#') ? { href: moreTo } : { to: moreTo }),
          className: 'mt-2 inline-flex min-h-9 items-center text-sm font-semibold text-acid underline underline-offset-4 hover:no-underline coarse:min-h-11',
        },
        t('Ler a descrição completa'),
      )}
    </>
  ) : null;
  return (
    <div className="relative rounded-4xl bg-mesh shadow-organic">
      {comCapa && (
        <div className="relative aspect-[16/9] w-full overflow-hidden rounded-t-4xl sm:aspect-[3/1]">
          <img src={cover.url} alt={cover.alt || ''} className="h-full w-full object-cover" loading="eager" decoding="async" />
          {/* A imagem desce para o escuro da capa: o nome fica legível sem texto por cima da foto. */}
          <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-ink to-transparent" aria-hidden="true" />
        </div>
      )}
      {!comCapa && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-4xl" aria-hidden="true">
          <div className="absolute -right-10 -top-10 h-64 w-64 rounded-full bg-acid opacity-20 blur-[80px]" />
        </div>
      )}
      {/* Com `aside`, três partes: o nome (com data e local), a credencial e o
          resto. No celular nessa ordem — a credencial logo abaixo do nome, antes
          do texto; no computador ela vai para a coluna da direita. */}
      <div className={cn('relative z-10 p-6 sm:p-8', aside && 'lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-x-10')}>
        <div className={cn('flex min-w-0 flex-wrap items-start gap-4', aside && 'lg:col-start-1 lg:row-start-1')}>
          {/* Com a imagem da capa, o ícone sobra: a foto já diz o que é. */}
          {!(comCapa && aside) && (
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/10 text-white backdrop-blur-sm"><Icon className="h-6 w-6" aria-hidden="true" /></div>
          )}
          <div className="min-w-0 flex-1">
            <h1 className={HERO_TITLE}>{title}</h1>
            {meta.length > 0 && (
              <ul className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-medium text-white/85">
                {meta.map(({ icon: MetaIcon, key, content }) => (
                  <li key={key} className="inline-flex min-w-0 items-center gap-2">
                    <MetaIcon className="h-4 w-4 shrink-0 text-acid" aria-hidden="true" />
                    <span className="min-w-0">{content}</span>
                  </li>
                ))}
              </ul>
            )}
            {!aside && descricao}
          </div>
        </div>

        {/* No computador a credencial sobe por cima da foto da capa. */}
        {aside && (
          <div className={cn('mt-6 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:mt-0', comCapa && 'lg:-mt-40')}>{aside}</div>
        )}

        <div className={cn('min-w-0', aside && 'lg:col-start-1 lg:row-start-2')}>
          {aside && descricao}
          {chips && <div className="mt-6 flex flex-wrap items-center gap-2">{chips}</div>}

          {facts.length > 0 && (
            <div className={cn('mt-6 grid gap-3', facts.length >= 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2')}>
              {facts.map((f) => <HeroFact key={f.label} {...f} />)}
            </div>
          )}
          {note}

          {actions && <div className="mt-6 flex flex-wrap gap-2">{actions}</div>}
        </div>
      </div>
    </div>
  );
}

function PreviewFact({ icon: Icon, label, value }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/5 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-2xs font-bold uppercase tracking-widest text-white/50">{label}</span>
        <Icon className="h-3.5 w-3.5 text-white/60" aria-hidden="true" />
      </div>
      <p className="mt-1.5 truncate text-xs font-semibold text-white">{value}</p>
    </div>
  );
}

/**
 * A capa da CRIAÇÃO (a coluna da esquerda do assistente): selo, frase, texto,
 * o que vier em `children` (o tutorial, um atalho) e a prévia que se atualiza
 * enquanto a pessoa preenche.
 * @param {{
 *   eyebrow: string, title: string, description: React.ReactNode, children?: React.ReactNode,
 *   preview: { name: string, description: string, location: string, facts: Array<{ icon: React.ComponentType<any>, label: string, value: string }> },
 * }} props
 */
export function CompetitionCreateHero({ eyebrow, title, description, children, preview }) {
  return (
    <div className="relative overflow-hidden rounded-4xl bg-mesh p-6 shadow-organic sm:p-8">
      <div className="absolute -right-10 -top-10 h-56 w-56 rounded-full bg-acid opacity-20 blur-[80px]" />
      <div className="relative z-10">
        <span className="rounded-full border border-white/10 bg-white/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-acid">{eyebrow}</span>
        <h1 className={`mt-4 ${HERO_TITLE}`}>{title}</h1>
        <p className="mt-3 max-w-xl text-sm leading-7 text-gray-300">{description}</p>
        {children && <div className="mt-5">{children}</div>}

        <div className="mt-6 rounded-3xl border border-white/10 bg-white/5 p-5 backdrop-blur-lg">
          <div className="text-2xs font-bold uppercase tracking-widest text-acid">{t('Prévia do evento')}</div>
          <div className="mt-2 font-display text-2xl font-bold text-white">{preview.name}</div>
          <p className="mt-2 whitespace-pre-line break-words text-sm leading-6 text-gray-300">{textSummary(preview.description).summary}</p>
          <div className="mt-4 flex items-center gap-2 text-sm text-gray-300"><MapPin className="h-4 w-4 text-acid" aria-hidden="true" /> {preview.location}</div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            {preview.facts.map((f) => <PreviewFact key={f.label} {...f} />)}
          </div>
        </div>
      </div>
    </div>
  );
}

/** O cabeçalho compacto da página de gestão: o que é, o nome, a situação e as saídas. */
export function CompetitionAdminHeader({ kicker, title, status, children }) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gray-200 bg-paper-pure p-4">
      <div className="min-w-0">
        <div className="flex items-center gap-2 text-2xs font-bold uppercase tracking-widest text-gray-500">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> {kicker}
        </div>
        <h1 className="mt-0.5 truncate font-display text-xl font-bold text-ink">{title}</h1>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {status && <V2Badge tone="neutral">{status}</V2Badge>}
        {children}
      </div>
    </div>
  );
}

/**
 * A faixa escura do topo da gestão ("Hub administrativo · Somente admins").
 * No celular ela encolhe para título e frase: o cabeçalho da página já diz o
 * que é, e a faixa inteira empurrava as abas para a segunda tela.
 */
export function CompetitionAdminHub({ title, description }) {
  return (
    <div className="relative overflow-hidden rounded-4xl bg-ink px-5 py-4 shadow-organic sm:p-8">
      <div className="absolute -right-10 -top-10 h-56 w-56 rounded-full bg-acid opacity-20 blur-[80px]" />
      <div className="relative z-10 max-w-3xl">
        <div className="hidden flex-wrap items-center gap-2 sm:flex">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/10 px-3 py-1 font-display text-xs font-bold uppercase tracking-widest text-acid">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" /> {t('Hub administrativo')}
          </span>
          <V2Badge tone="amber">{t('Somente admins')}</V2Badge>
        </div>

        <div className="flex items-start gap-4 sm:mt-5">
          <div className="hidden h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/10 text-white backdrop-blur-sm sm:flex">
            <ShieldAlert className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-display text-lg font-bold leading-tight text-white sm:text-3xl">{title}</h2>
            <p className="mt-1 text-sm leading-6 text-white/60 sm:mt-3 sm:text-base sm:leading-7">{description}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
