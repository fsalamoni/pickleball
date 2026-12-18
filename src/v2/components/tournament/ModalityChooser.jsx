/**
 * ESCOLHER AS MODALIDADES (docs/26 §30, o desenho do Flavio de 2026-12-18):
 * cartões que se marcam com um toque e, embaixo, a barra com o que foi
 * escolhido e o total. A inscrição continua sendo UMA porta só — o diálogo de
 * sempre, uma modalidade por vez (a dupla ou a equipe é de cada uma); a barra
 * só abre a próxima da lista. O que não dá para marcar (já inscrito, lotada,
 * fora do prazo, não serve para você) abre o detalhe com o cartão completo.
 *
 * Só desenho: a página guarda a escolha e diz o que cada toque faz.
 */
import React from 'react';
import { Check, Plus, SlidersHorizontal, X } from 'lucide-react';
import { fmtData, fmtMoeda, t, tk } from '@/core/i18n';
import { cn } from '@/core/lib/utils';
import { FIT } from '@/modules/tournament/domain/modalityFinder';
import { choiceKind } from '@/modules/tournament/domain/pageLook';
import { LevelPill, levelStyleOf } from '@/v2/components/tournament/levelTone';

/** Os filtros rápidos, na ordem do desenho; só aparecem os tipos que existem. */
const TIPO_ROTULO = { duplas: tk('Duplas'), mistas: tk('Mistas'), simples: tk('Simples'), equipes: tk('Equipes') };
const TIPO_FRASE = { duplas: tk('Duplas'), mistas: tk('Duplas mistas'), simples: tk('Simples'), equipes: tk('Equipes') };

/** "sáb., 20 · 08:00" ou nada, se a organização não marcou o dia. */
function quandoJoga(m) {
  if (!m.play_date) return '';
  const d = new Date(`${m.play_date}T12:00:00`);
  if (Number.isNaN(d.getTime())) return '';
  const dia = fmtData(d, { weekday: 'short', day: '2-digit', month: 'short' });
  return m.play_start_time ? `${dia} · ${m.play_start_time}` : dia;
}

function textoDasVagas(stat) {
  if (!stat) return '';
  if (stat.full) return t('Lotada · lista de espera');
  if (stat.unlimited) return stat.occupied === 1 ? t('1 inscrição') : t('{n} inscrições', { n: stat.occupied || 0 });
  const livres = Math.max((stat.max || 0) - (stat.occupied || 0), 0);
  return livres === 1 ? t('1 vaga livre') : t('{n} vagas livres', { n: livres });
}

const FIT_TEXTO = {
  [FIT.FITS]: { texto: tk('Serve para você'), cor: 'text-green-700' },
  [FIT.WARN]: { texto: tk('Acima do seu nível'), cor: 'text-amber-700' },
  [FIT.BLOCKED]: { texto: tk('Não serve para você'), cor: 'text-gray-500' },
};

/** Um cartão: marca com um toque quando dá; senão, abre o detalhe. */
function Cartao({ m, stat, fit, selected, selectable, mine, invite, onToggle, onOpen }) {
  const estilo = levelStyleOf(m);
  const pct = stat && !stat.unlimited && stat.max > 0 ? Math.min(100, Math.round(((stat.occupied || 0) / stat.max) * 100)) : 0;
  const quando = quandoJoga(m);
  const fitInfo = fit && !mine ? FIT_TEXTO[fit.status] : null;
  const principal = selectable ? onToggle : onOpen;
  return (
    <li className={cn(
      'relative flex flex-col gap-3.5 rounded-3xl border-2 bg-paper-pure p-5 transition-colors',
      selected ? 'border-ink' : 'border-transparent hover:border-gray-200',
      mine && 'border-green-200',
    )}>
      <div className="flex items-center justify-between gap-2">
        <LevelPill modality={m} className="px-3 py-1.5" />
        {mine ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2.5 py-1 text-xs font-bold text-green-800">
            <Check className="h-3.5 w-3.5" aria-hidden="true" /> {t('Inscrito')}
          </span>
        ) : selectable ? (
          <span className={cn('flex h-7 w-7 items-center justify-center rounded-full', selected ? 'bg-acid text-ink' : 'bg-gray-100 text-ink')} aria-hidden="true">
            {selected ? <Check className="h-4 w-4" strokeWidth={3} /> : <Plus className="h-4 w-4" strokeWidth={3} />}
          </span>
        ) : null}
      </div>
      <div>
        {/* O nome é o botão: o cartão inteiro responde ao toque (o "after" estica a área). */}
        <button type="button"
          onClick={principal}
          aria-pressed={selectable ? selected : undefined}
          className="text-left font-display text-xl font-bold leading-tight text-ink after:absolute after:inset-0 after:rounded-3xl after:content-[''] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ink"
        >
          {m.name}
          <span className="sr-only">
            {selectable ? (selected ? ` · ${t('escolhida')}` : ` · ${t('toque para escolher')}`) : ` · ${t('ver detalhes')}`}
          </span>
        </button>
        <p className="mt-1 text-sm text-gray-500">{[quando, t(TIPO_FRASE[choiceKind(m)])].filter(Boolean).join(' · ')}</p>
      </div>
      {invite && (
        <span className="w-fit rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-900">{t('Convite de dupla para você')}</span>
      )}
      {stat && (
        <div className="mt-auto flex flex-col gap-1.5">
          {!stat.unlimited && stat.max > 0 && (
            <div className="h-1.5 overflow-hidden rounded-full bg-gray-100" aria-hidden="true">
              <div className={cn('h-full rounded-full', stat.full ? 'bg-amber-500' : (estilo?.bar || 'bg-ink'))} style={{ width: `${pct}%` }} />
            </div>
          )}
          <div className="flex items-baseline justify-between gap-2 text-[0.8125rem]">
            <span className="text-gray-600">{textoDasVagas(stat)}</span>
            {fitInfo && <span className={cn('font-bold', fitInfo.cor)}>{t(fitInfo.texto)}</span>}
          </div>
        </div>
      )}
      {/* "Detalhes" fica por cima do cartão esticado, para abrir sem marcar. */}
      {selectable && (
        <button type="button" onClick={onOpen} className="relative z-10 -mb-1 w-fit text-sm font-semibold text-ink underline underline-offset-4 hover:no-underline coarse:min-h-11">
          {t('Detalhes')}
        </button>
      )}
    </li>
  );
}

/**
 * @param {{
 *   modalities: object[], stats: object, fits: Record<string, object|null>,
 *   selected: string[], isSelectable: (m: object) => boolean, invites: Set<string>,
 *   hasProfile: boolean, filter: string, onFilter: (f: string) => void,
 *   onToggle: (m: object) => void, onOpen: (m: object) => void,
 * }} props
 */
export function ModalityChooser({ modalities, stats, fits, selected, isSelectable, invites, hasProfile, filter, onFilter, onToggle, onOpen }) {
  const tipos = ['duplas', 'mistas', 'simples', 'equipes'].filter((k) => modalities.some((m) => choiceKind(m) === k));
  const servem = (m) => [FIT.FITS, FIT.WARN].includes(fits[m.id]?.status) || stats[m.id]?.mine;
  const temParaMim = hasProfile && modalities.some(servem);
  const filtros = [
    ...(temParaMim ? [{ id: 'eu', rotulo: t('Para mim') }] : []),
    { id: 'todas', rotulo: t('Todas') },
    ...(tipos.length > 1 ? tipos.map((k) => ({ id: k, rotulo: t(TIPO_ROTULO[k]) })) : []),
  ];
  const ativo = filtros.some((f) => f.id === filter) ? filter : 'todas';
  const lista = modalities.filter((m) => (ativo === 'todas' ? true : ativo === 'eu' ? servem(m) : choiceKind(m) === ativo));
  return (
    <div className="space-y-4">
      {filtros.length > 1 && (
        <div role="group" aria-label={t('Filtrar modalidades')} className="flex flex-wrap gap-2">
          {filtros.map((f) => (
            <button type="button"
              key={f.id}
              onClick={() => onFilter(f.id)}
              aria-pressed={ativo === f.id}
              className={cn(
                'min-h-10 rounded-full border-[1.5px] px-4 text-sm font-semibold text-ink transition-colors sm:min-h-11',
                ativo === f.id ? 'border-ink bg-acid' : 'border-gray-200 bg-paper-pure hover:border-ink',
              )}
            >
              {f.rotulo}
            </button>
          ))}
        </div>
      )}
      <ul className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(16.25rem,1fr))]">
        {lista.map((m) => (
          <Cartao
            key={m.id}
            m={m}
            stat={stats[m.id]}
            fit={fits[m.id]}
            mine={Boolean(stats[m.id]?.mine)}
            invite={invites.has(m.id)}
            selected={selected.includes(m.id)}
            selectable={isSelectable(m)}
            onToggle={() => onToggle(m)}
            onOpen={() => onOpen(m)}
          />
        ))}
      </ul>
    </div>
  );
}

/** O botão que troca os cartões pela busca completa (o explorador, docs/63). */
export function ChooserSearchToggle({ on, onClick }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on}
      className="inline-flex min-h-10 items-center gap-2 rounded-full border-[1.5px] border-gray-200 bg-paper-pure px-4 text-sm font-semibold text-ink hover:border-ink sm:min-h-11">
      <SlidersHorizontal className="h-4 w-4" aria-hidden="true" /> {on ? t('Voltar aos cartões') : t('Busca e filtros')}
    </button>
  );
}

/**
 * A barra do que foi escolhido, presa embaixo enquanto a pessoa rola. O botão
 * abre a inscrição da primeira escolhida; inscrita, ela sai da lista sozinha.
 * @param {{ chosen: object[], totalCents: number|null, onRegister: () => void, onClear: () => void }} props
 */
export function ChooserCart({ chosen, totalCents, onRegister, onClear }) {
  if (chosen.length === 0) return null;
  const nomes = chosen.map((m) => m.name).join(' + ');
  const valor = totalCents > 0 ? fmtMoeda(totalCents / 100) : '';
  return (
    <div className="pointer-events-none sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 mt-6 flex justify-center lg:bottom-4">
      <div
        role="region"
        aria-label={t('Modalidades escolhidas')}
        className="pointer-events-auto flex w-full max-w-3xl items-center gap-2 rounded-full bg-ink py-2.5 pl-4 pr-2.5 text-white shadow-organic sm:gap-4 sm:pl-6"
      >
        <button type="button" onClick={onClear} aria-label={t('Limpar a escolha')} className="-ml-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white/70 hover:bg-white/10 hover:text-white">
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
        <div className="min-w-0 flex-1" aria-live="polite">
          <p className="truncate text-sm font-bold">
            {chosen.length === 1 ? t('1 modalidade escolhida') : t('{n} modalidades escolhidas', { n: chosen.length })}
          </p>
          {/* No celular o valor sobe para esta linha e o botão fica curto. */}
          <p className="truncate text-xs text-white/70">
            {valor && <span className="font-bold text-white sm:hidden">{valor} · </span>}
            {nomes}
          </p>
        </div>
        <button type="button" onClick={onRegister} className="btn-press inline-flex min-h-12 shrink-0 items-center rounded-full bg-acid px-5 text-sm font-bold text-ink hover:brightness-95">
          <span className="sm:hidden">{t('Inscrever')}</span>
          <span className="hidden sm:inline">{valor ? t('Inscrever · {valor}', { valor }) : t('Inscrever')}</span>
        </button>
      </div>
    </div>
  );
}
