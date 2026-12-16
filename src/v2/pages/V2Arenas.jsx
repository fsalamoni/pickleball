import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, Clock, LayoutGrid, MapPin, Search } from 'lucide-react';
import { useArenas } from '@/modules/arenas/hooks/useArenas';
import { useArenaPrefetch } from '@/modules/arenas/hooks/useArenaPrefetch';
import { formatPrice } from '@/modules/arenas/domain/pricing';
import { useRegionalList } from '@/core/lib/useMyRegion';
import { distanceLabel } from '@/core/domain/region';
import RegionBar, { RegionEmptyHint } from '@/v2/components/region/RegionBar';
import {
  V2Badge,
  V2Button,
  V2EmptyState,
  V2FilterChip,
  V2PageIntro,
  V2SearchInput,
  V2Skeleton,
  V2Surface, V2Page,
} from '@/v2/ui/primitives';
import { t } from '@/core/i18n';
import { sportsOf } from '@/core/domain/sports';
import { useSportFilter } from '@/core/lib/useActiveSport';
import { SportBadges, SportPicker } from '@/v2/components/sports/SportChips';

function arenaCover(arena) {
  if (arena.cover_url) return arena.cover_url;
  const first = (arena.photos || [])[0];
  if (!first) return null;
  return typeof first === 'string' ? first : first?.url || null;
}

function arenaHours(arena) {
  const h = arena.hours;
  if (!h) return null;
  if (typeof h === 'string') return h;
  if (h.open && h.close) return `${h.open}–${h.close}`;
  return null;
}

export default function V2Arenas() {
  return <V2ArenasContent />;
}

function V2ArenasContent() {
  // ⚠️ Consulta que falha devolve lista vazia — e lista vazia aqui dizia
  // "nenhuma arena encontrada. Cadastre uma arena", como se a plataforma
  // estivesse vazia. Falha é falha, e tem botão de tentar de novo.
  const { data: arenas = [], isLoading, isError, refetch } = useArenas();
  // Pré-busca por INTENÇÃO: quando o dedo ou o mouse encosta num cartão, o que
  // a página da arena vai pedir já começa a vir — em paralelo com o download
  // do pacote daquela tela. Ver `useArenaPrefetch`.
  const prefetchArena = useArenaPrefetch();
  const [search, setSearch] = useState('');
  const [city, setCity] = useState('');
  // Filtro por esporte (docs/62): só existe com mais de um esporte liberado e
  // abre no esporte ativo da pessoa. '' = todos. Com o seletor escondido o
  // valor fica '' e nada é filtrado.
  const [sport, setSport, meusEsportes] = useSportFilter();

  // Cidades disponíveis (para o filtro por chips), ordenadas em pt-BR.
  const cities = useMemo(() => {
    const set = new Set();
    arenas.forEach((a) => {
      const c = String(a.city || '').trim();
      if (c) set.add(c);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [arenas]);

  const porFiltro = useMemo(() => {
    const term = search.trim().toLowerCase();
    return arenas
      .filter((a) => (!city ? true : String(a.city || '').trim() === city))
      .filter((a) => (!sport ? true : sportsOf(a).includes(sport)))
      .filter((a) => (!term ? true : [a.name, a.city, a.state, a.address].filter(Boolean).join(' ').toLowerCase().includes(term)))
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR'));
  }, [arenas, search, city, sport]);
  // Minha região: por padrão, as arenas da região, da mais perto à mais longe.
  // Buscar pelo nome ou tocar numa cidade é procurar em TODO lugar — quem
  // digita o nome de uma arena quer achá-la onde ela estiver.
  const regional = useRegionalList(porFiltro, (a) => ({ city: a.city, state: a.state }), {
    ignorar: Boolean(search.trim()) || Boolean(city),
  });
  const filtered = useMemo(() => {
    if (!regional.ativa) return regional.itens;
    return [...regional.itens].sort((a, b) => (regional.infoDe(a)?.km ?? Infinity) - (regional.infoDe(b)?.km ?? Infinity));
  }, [regional]);

  return (
    <V2Page>
      <V2PageIntro
        title={t('Explorar Quadras')}
        subtitle={t('Encontre arenas, veja preços e horários e solicite sua reserva.')}
        action={<V2Button asChild variant="secondary" size="sm"><Link to="/arenas/criar" data-dica="arenas-cadastrar">{t('Cadastrar arena')}</Link></V2Button>}
      />

      <V2Surface className="mb-8" data-dica="arenas-busca">
        <V2SearchInput
          icon={Search}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('Buscar arena por nome, cidade ou endereço')}
        />
        <SportPicker
          multiple={false}
          mine={meusEsportes}
          value={sport}
          onChange={setSport}
          allLabel={t('Todos os esportes')}
          label={t('Filtrar por esporte')}
          className="mt-4"
        />
        {cities.length > 1 && (
          <div className="mt-4 flex flex-wrap gap-2">
            <V2FilterChip active={city === ''} onClick={() => setCity('')}>{t('Todas as cidades')}</V2FilterChip>
            {cities.map((c) => (
              <V2FilterChip key={c} active={city === c} onClick={() => setCity(c)}>{c}</V2FilterChip>
            ))}
          </div>
        )}
        <RegionBar regional={regional} className="mt-4" nomeItens={['arena', 'arenas']} />
        <p className="mt-4 border-t border-gray-100 pt-4 text-sm text-gray-500">
          <span className="font-bold text-ink">{filtered.length}</span> {t('arena(s)')}
          {city ? t(' em {city}', { city }) : (regional.limita && !regional.buscando && !regional.ampliado ? ` ${regional.frase}` : t(' disponíveis'))}.
        </p>
      </V2Surface>

      {isLoading ? (
        <div className="grid gap-8 sm:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3].map((i) => <V2Skeleton key={i} className="h-80 rounded-3xl" />)}
        </div>
      ) : isError ? (
        <V2Surface>
          <V2EmptyState
            icon={LayoutGrid}
            title={t('Não foi possível carregar as arenas')}
            description={t('Pode ser a conexão. Nada foi perdido — tente de novo.')}
            action={<V2Button onClick={() => refetch()}>{t('Tentar de novo')}</V2Button>}
          />
        </V2Surface>
      ) : filtered.length === 0 && regional.fora > 0 ? (
        <RegionEmptyHint regional={regional} oque={t('Nenhuma arena')} />
      ) : filtered.length === 0 ? (
        <V2Surface>
          <V2EmptyState
            icon={LayoutGrid}
            title={t('Nenhuma arena encontrada')}
            description={(search || city || sport)
              ? t('Nenhuma arena corresponde ao filtro atual. Limpe os filtros para ver todas.')
              : t('Cadastre uma arena para começar a receber reservas.')}
            action={(search || city || sport) ? (
              <V2Button onClick={() => { setSearch(''); setCity(''); setSport(''); }}>{t('Limpar filtros')}</V2Button>
            ) : (
              <V2Button asChild><Link to="/arenas/criar">{t('Cadastrar arena')}</Link></V2Button>
            )}
          />
        </V2Surface>
      ) : (
        <div data-dica="arenas-lista" className="grid gap-8 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((arena) => (
            <ArenaCard
              key={arena.id}
              arena={arena}
              onIntencao={prefetchArena}
              distancia={regional.ativa ? distanceLabel(regional.infoDe(arena)?.km) : null}
            />
          ))}
        </div>
      )}
    </V2Page>
  );
}

/**
 * @param {(id: string, arena: object) => void} [onIntencao] chamado quando a
 *   pessoa demonstra que vai abrir esta arena. Pré-busca o que a página pede,
 *   enquanto o pacote da tela baixa — ver `useArenaPrefetch`.
 */
function ArenaCard({ arena, onIntencao, distancia = null }) {
  const cover = arenaCover(arena);
  const hours = arenaHours(arena);
  const location = [arena.city, arena.state].filter(Boolean).join(' / ');
  const price = arena.base_price != null ? formatPrice(arena.base_price) : null;

  return (
    <Link
      to={`/arenas/${arena.id}`}
      onMouseEnter={() => onIntencao?.(arena.id, arena)}
      onFocus={() => onIntencao?.(arena.id, arena)}
      onTouchStart={() => onIntencao?.(arena.id, arena)}
      className="group flex flex-col overflow-hidden rounded-3xl border border-gray-100 bg-paper-pure shadow-organic-sm transition-all hover:shadow-organic"
    >
      <div className="relative h-48 overflow-hidden bg-ink">
        {cover ? (
          <img src={cover} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-white/30"><Building2 className="h-12 w-12" /></div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-ink/70 to-transparent" />
        {price && (
          <div className="absolute bottom-4 right-4 rounded-xl border border-white/20 bg-ink/80 px-3 py-1 font-bold text-white backdrop-blur-md">
            {price}
          </div>
        )}
        <div className="absolute bottom-4 left-4 right-24 text-white">
          <p className="font-display text-xl font-bold leading-tight">{arena.name}</p>
          {location && <p className="mt-1 truncate text-sm text-white/80"><MapPin className="mr-1 inline h-3.5 w-3.5" />{location}{distancia ? ` · ${distancia}` : ''}</p>}
        </div>
      </div>

      <div className="flex flex-1 flex-col p-6">
        <div className="flex flex-wrap gap-2">
          {Number.isFinite(arena.court_count) && arena.court_count > 0 && (
            <V2Badge tone="neutral">{t('{n} quadra(s)', { n: arena.court_count })}</V2Badge>
          )}
          {hours && <V2Badge tone="neutral"><Clock className="h-3 w-3" /> {hours}</V2Badge>}
          <SportBadges sports={sportsOf(arena)} tone="acid" />
        </div>
        {arena.description && <p className="mt-4 line-clamp-2 text-sm leading-6 text-gray-500">{arena.description}</p>}
        <div className="mt-auto pt-6">
          <span className="btn-press block w-full rounded-full bg-ink py-3.5 text-center text-sm font-bold text-white transition-colors group-hover:bg-acid group-hover:text-ink">
            {t('Ver arena e reservar')}
          </span>
        </div>
      </div>
    </Link>
  );
}
