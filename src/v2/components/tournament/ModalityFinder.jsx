/**
 * ⭐ O EXPLORADOR DE MODALIDADES do torneio (flag `tournament_modality_finder`,
 * docs/63). A tela só desenha: busca, filtros, contagens, grupos, ordem e o
 * selo "serve para você" saem de `tournament/domain/modalityFinder.js`.
 *
 * O cartão da modalidade (inscrição, pagamento, check-in, convite de dupla)
 * NÃO é refeito aqui: tocar numa linha abre o MESMO cartão da Visão geral
 * (`renderDetail`), para existir uma porta de inscrição só.
 *
 * Busca, filtros e "para você" moram no endereço (link compartilhável);
 * agrupar e ordenar são do navegador, por pessoa (`viewPreference`).
 */
import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle, CheckCircle2, CircleHelp, Mars, Search, SearchX, Share2, SlidersHorizontal, Users, Venus, VenusAndMars, X, XCircle,
} from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { V2Badge, V2Button, V2ErrorState, V2FilterChip, V2SearchInput, V2Select, V2Surface } from '@/v2/ui/primitives';
import { LevelPill, levelStyleOf } from '@/v2/components/tournament/levelTone';
import PersonPicker from '@/v2/components/people/PersonPicker';
import { useAthlete } from '@/modules/athletes/hooks/useAthletes';
import { useMyUnifiedLevel } from '@/modules/rating/hooks/useMyUnifiedLevel';
import { useClipboard } from '@/core/lib/useClipboard';
import { cn } from '@/core/lib/utils';
import { t, fmtMoeda } from '@/core/i18n';
import { readViewPreference, writeViewPreference } from '@/core/lib/viewPreference';
import { sportOf } from '@/core/domain/sports';
import {
  FIT, FINDER_GROUPS, FINDER_GROUP_LABEL, FINDER_SORTS, FINDER_SORT_LABEL,
  activeFilterCount, applyFinder, buildFacets, facetValues, finderStateFromParams, finderStateToParams,
  groupModalities, modalityCategory, modalityFit, pairFit, profileFromPublic, sortModalities, FINDER_MIN_MODALITIES,
} from '@/modules/tournament/domain/modalityFinder';
import { modalityPriceView } from '@/modules/tournament/domain/bag';
import { useTournamentBag } from '@/modules/tournament/hooks/useTournamentBag';

/** Com poucas modalidades, filtro e agrupamento atrapalham mais que ajudam. */
const POUCAS = FINDER_MIN_MODALITIES;
const PREF = 'torneio:modalidades';

/** Uma cor e um ícone por categoria: dá para achar "as femininas" de relance. */
const CATEGORIA_VISUAL = {
  male: { faixa: 'bg-purple-500', icone: Mars, chip: 'text-purple-700' },
  female: { faixa: 'bg-amber-400', icone: Venus, chip: 'text-amber-700' },
  mixed: { faixa: 'bg-acid', icone: VenusAndMars, chip: 'text-ink' },
  open: { faixa: 'bg-gray-300', icone: Users, chip: 'text-gray-600' },
};
const visualDe = (m) => CATEGORIA_VISUAL[modalityCategory(m)] || CATEGORIA_VISUAL.open;

const FIT_VISUAL = {
  [FIT.FITS]: { tone: 'green', icone: CheckCircle2, texto: 'Serve para você' },
  [FIT.WARN]: { tone: 'amber', icone: AlertTriangle, texto: 'Serve, com aviso de nível' },
  [FIT.BLOCKED]: { tone: 'red', icone: XCircle, texto: 'Não serve para você' },
  [FIT.UNKNOWN]: { tone: 'neutral', icone: CircleHelp, texto: 'Complete o perfil para saber' },
};

function lerPreferencias(uid) {
  try {
    const v = JSON.parse(readViewPreference(uid, PREF) || '{}');
    return {
      group: FINDER_GROUPS.includes(v.group) ? v.group : 'categoria',
      sort: FINDER_SORTS.includes(v.sort) ? v.sort : 'organizacao',
    };
  } catch {
    return { group: 'categoria', sort: 'organizacao' };
  }
}

/** O texto do selo diz DE QUEM se fala: eu, outra pessoa ou eu com a dupla. */
function textoDoSelo(status, quem) {
  if (!quem) return t(FIT_VISUAL[status].texto);
  if (quem.kind === 'pair') {
    return {
      [FIT.FITS]: t('Serve para a dupla'),
      [FIT.WARN]: t('Serve, com aviso de nível'),
      [FIT.BLOCKED]: t('Não serve para a dupla'),
      [FIT.UNKNOWN]: t('Falta dado no perfil para saber'),
    }[status];
  }
  return {
    [FIT.FITS]: t('Serve para {nome}', { nome: quem.nome }),
    [FIT.WARN]: t('Serve, com aviso de nível'),
    [FIT.BLOCKED]: t('Não serve para {nome}', { nome: quem.nome }),
    [FIT.UNKNOWN]: t('Falta dado no perfil para saber'),
  }[status];
}

function FitBadge({ fit, quem = null }) {
  if (!fit) return null;
  const v = FIT_VISUAL[fit.status];
  const Icone = v.icone;
  return (
    <V2Badge tone={v.tone} className="gap-1" title={quem ? undefined : fit.reasons.join(' ')}>
      <Icone className="h-3.5 w-3.5" aria-hidden="true" /> {textoDoSelo(fit.status, quem)}
    </V2Badge>
  );
}

function Vagas({ stat }) {
  if (!stat) return null;
  if (stat.full) return <span className="text-xs font-bold text-red-600">{t('Lotada')}</span>;
  if (stat.unlimited) return <span className="text-xs text-gray-500">{t('{n} inscritos', { n: stat.occupied || 0 })}</span>;
  const livres = Math.max((stat.max || 0) - (stat.occupied || 0), 0);
  return (
    <span className={cn('text-xs', livres <= 2 ? 'font-bold text-amber-700' : 'text-gray-500')}>
      {livres === 1 ? t('1 vaga') : t('{n} vagas', { n: livres })}
    </span>
  );
}

function ModalityRow({ modality, stat, fit, quem, ctx, onOpen }) {
  const vis = visualDe(modality);
  const Icone = vis.icone;
  // A faixa da borda é a cor da CATEGORIA (docs/26 §28); o ícone segue dizendo o gênero.
  const estilo = levelStyleOf(modality);
  const preco = modalityPriceView(ctx.sacola, modality);
  // O nível vai na etiqueta colorida (`LevelPill`), não repetido no texto.
  const chips = ['idade', 'tipo', 'dia']
    .flatMap((f) => facetValues(f, modality, ctx))
    .filter((v) => v.key !== 'open' && v.key !== 'sem' && v.key !== 'sem-data')
    .map((v) => v.label);
  return (
    <li>
      <V2Surface
        as="button"
        variant="compacto"
        type="button"
        onClick={onOpen}
        className={cn(
          'group flex w-full items-stretch overflow-hidden p-0 text-left transition-colors',
          'hover:border-ink focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-acid/40 coarse:min-h-11',
          stat?.mine && 'border-acid/50 bg-acid/5',
        )}
      >
        <span className={cn('w-1.5 shrink-0', estilo?.stripe || vis.faixa)} aria-hidden="true" />
        {/* Nome e valor na primeira linha, o que a modalidade é na segunda, e
            embaixo o que decide: serve para mim? tem vaga? */}
        <span className="flex min-w-0 flex-1 items-start gap-3 p-4">
          <span className={cn('mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-gray-50', vis.chip)}>
            <Icone className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-start justify-between gap-3">
              <span className="min-w-0 font-display text-base font-bold leading-snug text-ink group-hover:underline">{modality.name}</span>
              {preco.kind !== 'bag' && (
                <span className="shrink-0 pt-0.5 text-sm font-bold tabular-nums text-ink">{preco.kind === 'fee' ? fmtMoeda(preco.cents / 100) : t('Gratuita')}</span>
              )}
            </span>
            <span className="mt-0.5 block text-xs leading-5 text-gray-500">
              {[facetValues('categoria', modality, ctx)[0]?.label, ...chips].filter(Boolean).join(' · ')}
            </span>
            <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <LevelPill modality={modality} />
              {stat?.mine && <V2Badge tone="green">{t('Você está inscrito')}</V2Badge>}
              <FitBadge fit={fit} quem={quem} />
              <Vagas stat={stat} />
            </span>
          </span>
        </span>
      </V2Surface>
    </li>
  );
}

function FiltersDialog({ open, onClose, facets, state, setFilters, total, prefs, salvarPref }) {
  const toggle = (facet, key) => {
    const atual = state.filters?.[facet] || [];
    const prox = atual.includes(key) ? atual.filter((k) => k !== key) : [...atual, key];
    setFilters({ ...state.filters, [facet]: prox });
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('Filtrar modalidades')}</DialogTitle>
          <DialogDescription>
            {t('Marque quantas opções quiser. Dentro de um filtro vale qualquer uma; entre filtros, todos ao mesmo tempo.')}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-5" data-dica="torneio-modalidades-filtros">
          {facets.map((f) => (
            <fieldset key={f.id}>
              <legend className="mb-2 text-sm font-semibold text-ink">{f.label}</legend>
              <div className="flex flex-wrap gap-2">
                {f.options.map((o) => (
                  <V2FilterChip
                    key={o.key}
                    active={o.selected}
                    onClick={() => toggle(f.id, o.key)}
                    className={cn('px-4 py-1.5', !o.selected && o.count === 0 && 'opacity-50')}
                  >
                    {o.label} <span className="text-xs font-normal">({o.count})</span>
                  </V2FilterChip>
                ))}
              </div>
            </fieldset>
          ))}
          {/* Como a lista aparece: fica guardado para a pessoa, neste aparelho. */}
          <fieldset>
            <legend className="mb-2 text-sm font-semibold text-ink">{t('Organizar a lista')}</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              <V2Select
                aria-label={t('Agrupar por')}
                value={prefs.group}
                onChange={(e) => salvarPref({ group: e.target.value })}
                options={FINDER_GROUPS.map((g) => ({ value: g, label: t('Agrupar: {v}', { v: t(FINDER_GROUP_LABEL[g]) }) }))}
              />
              <V2Select
                aria-label={t('Ordenar por')}
                value={prefs.sort}
                onChange={(e) => salvarPref({ sort: e.target.value })}
                options={FINDER_SORTS.map((s) => ({ value: s, label: t('Ordem: {v}', { v: t(FINDER_SORT_LABEL[s]) }) }))}
              />
            </div>
          </fieldset>
        </div>
        <div className="sticky bottom-0 -mx-6 -mb-6 flex items-center justify-between gap-3 border-t border-gray-100 bg-paper-pure px-6 py-4">
          <V2Button type="button" variant="ghost" onClick={() => setFilters({})}>{t('Limpar filtros')}</V2Button>
          <V2Button type="button" onClick={onClose}>
            {total === 1 ? t('Mostrar 1 modalidade') : t('Mostrar {n} modalidades', { n: total })}
          </V2Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * @param {{ modalities: object[], stats: object, profile?: object|null, uid?: string|null,
 *   tournament?: object, renderDetail?: (m: object, close: () => void) => React.ReactNode,
 *   onSelect?: (m: object) => void }} props
 *   Com `onSelect` (abas Jogos e Ranking, página pública), tocar na modalidade
 *   a ESCOLHE em vez de abrir o detalhe.
 */
export default function ModalityFinder({ modalities, stats = {}, profile: perfil, uid, tournament, renderDetail, onSelect }) {
  // O nível 2–8 medido pela plataforma entra na régua (tabela de padronização).
  const { platform } = useMyUnifiedLevel();
  const profile = useMemo(() => (perfil ? { ...perfil, platform_rating: platform } : perfil), [perfil, platform]);
  const [params, setParams] = useSearchParams();
  const state = useMemo(() => finderStateFromParams(params), [params]);
  const [prefs, setPrefs] = useState(() => lerPreferencias(uid));
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const [abertaId, setAbertaId] = useState(null);
  const [escolhendo, setEscolhendo] = useState(null); // 'other' | 'pair' | null
  const { copy } = useClipboard();

  // Para outra pessoa ou "com minha dupla": só com conta (o diretório é de quem
  // entrou) e só o perfil PÚBLICO dela (idade, categoria, níveis).
  const pessoa = uid && state.person && (state.person.kind === 'other' || profile) ? state.person : null;
  const outro = useAthlete(pessoa?.uid || null);
  const perfilOutro = useMemo(() => profileFromPublic(outro.data), [outro.data]);
  const nomeOutro = String(outro.data?.platform_name || outro.data?.full_name || '').trim().split(/\s+/)[0] || t('a pessoa');
  const quem = pessoa ? { kind: pessoa.kind, nome: nomeOutro } : null;

  const multiSport = useMemo(() => new Set(modalities.map(sportOf)).size > 1, [modalities]);
  const fits = useMemo(() => {
    const um = (fn) => Object.fromEntries(modalities.map((m) => [m.id, fn(m)]));
    if (pessoa) {
      if (!perfilOutro) return {};
      return pessoa.kind === 'pair'
        ? um((m) => pairFit(m, profile, perfilOutro, { tournament }))
        : um((m) => modalityFit(m, perfilOutro, { tournament }));
    }
    if (!profile) return {};
    return um((m) => modalityFit(m, profile, { tournament }));
  }, [modalities, profile, tournament, pessoa, perfilOutro]);
  const sacola = useTournamentBag(tournament);
  const ctx = useMemo(() => ({ stats, multiSport, sacola, fitOf: (m) => fits[m.id] || null }), [stats, multiSport, sacola, fits]);

  const poucas = modalities.length < POUCAS;
  const visiveis = useMemo(() => applyFinder(modalities, state, ctx), [modalities, state, ctx]);
  const facets = useMemo(() => buildFacets(modalities, state, ctx), [modalities, state, ctx]);
  const grupos = useMemo(
    () => groupModalities(sortModalities(visiveis, prefs.sort, ctx), poucas ? 'nenhum' : prefs.group, ctx),
    [visiveis, prefs, ctx, poucas],
  );
  const minhas = modalities.filter((m) => stats[m.id]?.mine);
  const nFiltros = activeFilterCount(state.filters);
  const aberta = modalities.find((m) => m.id === abertaId) || null;
  const abrir = (m) => (onSelect ? onSelect(m) : setAbertaId(m.id));

  const mudar = (next) => setParams(finderStateToParams({ ...state, ...next }, params), { replace: true });
  const setFilters = (filters) => mudar({ filters });
  const salvarPref = (next) => {
    const p = { ...prefs, ...next };
    setPrefs(p);
    writeViewPreference(uid, PREF, JSON.stringify(p));
  };
  const limparTudo = () => mudar({ q: '', filters: {}, forPerson: false, person: null });
  const escolherPessoa = (p) => {
    const id = p?.user_id || p?.uid || p?.id;
    if (id && escolhendo) mudar({ forPerson: true, person: { kind: escolhendo, uid: id } });
    setEscolhendo(null);
  };
  const compartilhar = async () => {
    const url = window.location.href;
    if (navigator.share) {
      try { await navigator.share({ title: tournament?.name || t('Modalidades'), url }); return; } catch (e) {
        if (e?.name === 'AbortError') return;
      }
    }
    copy(url, t('Link copiado: quem abrir vê esta mesma lista.'));
  };

  // As opções ligadas, com o nome, para o "×" de cada uma.
  const aplicados = facets.flatMap((f) => f.options.filter((o) => o.selected).map((o) => ({ facet: f.id, ...o })));
  const categoria = facets.find((f) => f.id === 'categoria');

  return (
    <div className="space-y-4" data-dica="torneio-modalidades-explorador">
      {minhas.length > 0 && (
        <div className="rounded-3xl border border-acid/40 bg-acid/5 p-4">
          <div className="text-xs font-bold uppercase tracking-widest text-gray-500">{t('Suas modalidades')}</div>
          <div className="mt-2 flex flex-wrap gap-2">
            {minhas.map((m) => (
              <V2FilterChip key={m.id} className="px-4 py-1.5" onClick={() => abrir(m)}>{m.name}</V2FilterChip>
            ))}
          </div>
        </div>
      )}

      {/* Uma linha para procurar (busca e filtros) e uma para dizer PARA QUEM.
          Agrupar e ordenar ficam dentro de "Filtros": quem chega quer achar a
          modalidade, não arrumar a lista. */}
      <div className="flex items-center gap-2">
        <V2SearchInput
          icon={Search}
          type="search"
          value={state.q}
          onChange={(e) => mudar({ q: e.target.value })}
          placeholder={t('Buscar modalidade (ex.: mista 50+, iniciante)')}
          aria-label={t('Buscar modalidade')}
          wrapperClassName="min-w-0 flex-1"
        />
        {!poucas && facets.length > 0 && (
          <V2Button type="button" variant={nFiltros > 0 ? 'secondary' : 'ghost'} onClick={() => setFiltrosAbertos(true)} className="shrink-0">
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            {nFiltros > 0 ? t('Filtros ({n})', { n: nFiltros }) : t('Filtros')}
          </V2Button>
        )}
      </div>
      {(profile || uid) && (
        <div role="group" aria-label={t('Para quem')} className="flex flex-wrap gap-2" data-dica="torneio-modalidades-para-voce">
          <V2FilterChip active={!state.forPerson} className="px-4 py-2" onClick={() => mudar({ forPerson: false, person: null })}>{t('Todas')}</V2FilterChip>
          {profile && (
            <V2FilterChip active={state.forPerson && !pessoa} className="px-4 py-2" onClick={() => mudar({ forPerson: true, person: null })}>{t('Para você')}</V2FilterChip>
          )}
          {uid && (
            <V2FilterChip active={pessoa?.kind === 'other'} className="px-4 py-2" onClick={() => setEscolhendo('other')}>
              {pessoa?.kind === 'other' ? t('Para {nome}', { nome: nomeOutro }) : t('Para outra pessoa')}
            </V2FilterChip>
          )}
          {uid && profile && (
            <V2FilterChip active={pessoa?.kind === 'pair'} className="px-4 py-2" onClick={() => setEscolhendo('pair')}>
              {pessoa?.kind === 'pair' ? t('Você e {nome}', { nome: nomeOutro }) : t('Com minha dupla')}
            </V2FilterChip>
          )}
        </div>
      )}

      {pessoa && outro.isLoading && (
        <p className="text-sm text-gray-500" aria-live="polite">{t('Lendo o perfil público da pessoa escolhida…')}</p>
      )}
      {pessoa && outro.isError && (
        <V2ErrorState inline title={t('Não deu para ler o perfil da pessoa escolhida.')} onRetry={() => outro.refetch()} />
      )}
      {pessoa && outro.isSuccess && !outro.data && (
        <p className="rounded-3xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          {t('Essa conta não aparece no diretório público, então a lista mostra todas as modalidades, sem o selo.')}
        </p>
      )}
      {pessoa && perfilOutro && (
        <p className="text-sm text-gray-500">
          {pessoa.kind === 'pair'
            ? t('O selo confere você e {nome} jogando juntos: idade e categoria de cada um, e no misto um homem e uma mulher.', { nome: nomeOutro })
            : t('O selo usa o perfil público de {nome}: idade, categoria em que joga e nível.', { nome: nomeOutro })}
        </p>
      )}

      {!poucas && categoria && (
        <div className="flex flex-wrap gap-2" aria-label={categoria.label} role="group">
          {categoria.options.map((o) => {
            const Icone = (CATEGORIA_VISUAL[o.key] || CATEGORIA_VISUAL.open).icone;
            return (
              <V2FilterChip
                key={o.key}
                active={o.selected}
                className={cn('px-4 py-1.5', !o.selected && o.count === 0 && 'opacity-50')}
                onClick={() => setFilters({
                  ...state.filters,
                  categoria: o.selected ? state.filters.categoria.filter((k) => k !== o.key) : [...(state.filters.categoria || []), o.key],
                })}
              >
                <Icone className="h-3.5 w-3.5" aria-hidden="true" /> {o.label} <span className="text-xs font-normal">({o.count})</span>
              </V2FilterChip>
            );
          })}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm text-gray-500" aria-live="polite">
          <span>
            {visiveis.length === modalities.length
              ? (modalities.length === 1 ? t('1 modalidade') : t('{n} modalidades', { n: modalities.length }))
              : t('Mostrando {v} de {n} modalidades', { v: visiveis.length, n: modalities.length })}
          </span>
          {aplicados.map((a) => (
            <button type="button"
              key={`${a.facet}:${a.key}`}
              onClick={() => setFilters({ ...state.filters, [a.facet]: state.filters[a.facet].filter((k) => k !== a.key) })}
              className="inline-flex items-center gap-1 rounded-full bg-ink px-3 py-1 text-xs font-semibold text-white coarse:min-h-11"
              aria-label={t('Tirar o filtro {v}', { v: a.label })}
            >
              {a.label} <X className="h-3 w-3" aria-hidden="true" />
            </button>
          ))}
          {(nFiltros > 0 || state.q || state.forPerson) && (
            <button type="button" onClick={limparTudo} className="text-xs font-semibold text-ink underline coarse:min-h-11">
              {t('Limpar tudo')}
            </button>
          )}
        </div>
        <button type="button" onClick={compartilhar} aria-label={t('Compartilhar esta lista')}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-1 text-sm font-semibold text-ink hover:bg-gray-100 coarse:min-h-11">
          <Share2 className="h-4 w-4" aria-hidden="true" /> {t('Compartilhar')}
        </button>
      </div>

      {visiveis.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-gray-200 p-8 text-center">
          <SearchX className="mx-auto h-6 w-6 text-gray-500" aria-hidden="true" />
          <p className="mt-2 text-sm text-gray-500">
            {state.forPerson && nFiltros === 0 && !state.q
              ? (pessoa?.kind === 'pair'
                ? t('As modalidades deste torneio não aceitam você e {nome} jogando juntos.', { nome: nomeOutro })
                : pessoa
                  ? t('As modalidades deste torneio não aceitam o perfil de {nome}.', { nome: nomeOutro })
                  : t('As modalidades deste torneio não aceitam o seu perfil. Veja todas para indicar a alguém.'))
              : t('Os filtros escolhidos escondem todas as modalidades.')}
          </p>
          <V2Button type="button" variant="ghost" className="mt-3" onClick={limparTudo}>{t('Ver todas')}</V2Button>
        </div>
      ) : (
        <div className="space-y-5">
          {grupos.map((g) => (
            <section key={g.key} aria-label={g.label || undefined}>
              {g.label && (
                <h4 className="mb-2 font-display text-sm font-bold text-ink">
                  {g.label} <span className="font-normal text-gray-500">({g.items.length})</span>
                </h4>
              )}
              <ul className="grid gap-2 lg:grid-cols-2">
                {g.items.map((m) => (
                  <ModalityRow key={m.id} modality={m} stat={stats[m.id]} fit={fits[m.id] || null} quem={quem} ctx={ctx} onOpen={() => abrir(m)} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      <FiltersDialog
        open={filtrosAbertos}
        onClose={() => setFiltrosAbertos(false)}
        facets={facets}
        state={state}
        setFilters={setFilters}
        total={visiveis.length}
        prefs={prefs}
        salvarPref={salvarPref}
      />

      <Dialog open={Boolean(aberta)} onOpenChange={(o) => !o && setAbertaId(null)}>
        <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto p-0">
          <DialogHeader className="sr-only">
            <DialogTitle>{aberta?.name}</DialogTitle>
            <DialogDescription>{t('Detalhes e inscrição da modalidade')}</DialogDescription>
          </DialogHeader>
          {aberta && (
            <div className="space-y-3 p-2">
              {!quem && fits[aberta.id] && fits[aberta.id].reasons.length > 0 && (
                <div className={cn(
                  'rounded-3xl border p-4 text-sm leading-6',
                  fits[aberta.id].status === FIT.BLOCKED ? 'border-red-200 bg-red-50 text-red-900' : 'border-amber-200 bg-amber-50 text-amber-900',
                )}>
                  <FitBadge fit={fits[aberta.id]} />
                  <ul className="mt-2 list-disc pl-5">{fits[aberta.id].reasons.map((r) => <li key={r}>{r}</li>)}</ul>
                </div>
              )}
              {quem && fits[aberta.id] && (
                <div className="px-2"><FitBadge fit={fits[aberta.id]} quem={quem} /></div>
              )}
              {renderDetail?.(aberta, () => setAbertaId(null))}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(escolhendo)} onOpenChange={(o) => !o && setEscolhendo(null)}>
        <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{escolhendo === 'pair' ? t('Com quem você vai jogar?') : t('Para quem você procura?')}</DialogTitle>
            <DialogDescription>
              {escolhendo === 'pair'
                ? t('A lista passa a mostrar onde vocês dois podem jogar juntos.')
                : t('A lista passa a mostrar onde essa pessoa pode se inscrever. Depois, "Compartilhar" manda o link para ela.')}
            </DialogDescription>
          </DialogHeader>
          {escolhendo && (
            <PersonPicker
              diretorio="listados"
              onEscolher={escolherPessoa}
              rotuloAcao={t('Escolher')}
              ocultar={uid ? [uid] : []}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
