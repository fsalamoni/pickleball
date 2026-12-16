import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, MapPin, Plus, Search, Users } from 'lucide-react';
import { useClubs, useMyClubs } from '@/modules/clubs/hooks/useClubs';
import { useRegionalList } from '@/core/lib/useMyRegion';
import { distanceLabel } from '@/core/domain/region';
import RegionBar, { RegionEmptyHint } from '@/v2/components/region/RegionBar';
import {
  V2Avatar,
  V2Badge,
  V2Button,
  V2EmptyState,
  V2ErrorState,
  V2PageIntro,
  V2SearchInput,
  V2SectionHeader,
  V2Skeleton,
  V2Surface, V2Page,
} from '@/v2/ui/primitives';
import { sportsOf } from '@/core/domain/sports';
import { SportBadges, SportPicker } from '@/v2/components/sports/SportChips';
import { useSportFilter } from '@/core/lib/useActiveSport';
import { t, tn } from '@/core/i18n';

function locationText(club) {
  return [club.city, club.state].filter(Boolean).join(' / ') || null;
}

export default function V2Clubs() {
  const { data: clubs = [], isLoading, isError, refetch } = useClubs();
  const { data: myClubs = [] } = useMyClubs();
  const [search, setSearch] = useState('');
  // Filtro por esporte (docs/62 §5N): só existe com mais de um esporte liberado; '' = todos.
  const [sport, setSport, meusEsportes] = useSportFilter();

  const myClubIds = useMemo(() => new Set(myClubs.map((c) => c.id)), [myClubs]);

  const porBusca = useMemo(() => {
    const term = search.trim().toLowerCase();
    return clubs
      .filter((c) => (!sport ? true : sportsOf(c).includes(sport)))
      .filter((c) => (!term ? true : [c.name, c.city, c.state, c.description].filter(Boolean).join(' ').toLowerCase().includes(term)))
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR'));
  }, [clubs, search, sport]);
  // Minha região: os clubes da região, do mais perto ao mais longe. Buscar
  // pelo nome é procurar em todo lugar.
  const regional = useRegionalList(porBusca, (c) => ({ city: c.city, state: c.state }), { ignorar: Boolean(search.trim()) });
  const filtered = useMemo(() => {
    if (!regional.ativa) return regional.itens;
    return [...regional.itens].sort((a, b) => (regional.infoDe(a)?.km ?? Infinity) - (regional.infoDe(b)?.km ?? Infinity));
  }, [regional]);

  return (
    <V2Page>
      <V2PageIntro
        title={t('Clubes')}
        subtitle={t('Descubra clubes, crie o seu e organize sua turma.')}
        action={<V2Button asChild><Link to="/clubes/criar" data-dica="clubes-criar"><Plus className="h-4 w-4" /> {t('Criar clube')}</Link></V2Button>}
      />

      {myClubs.length > 0 && (
        <div className="mb-8">
          <V2SectionHeader eyebrow={t('Meus clubes')} title={t('Clubes em que você participa')} className="mb-4" />
          <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
            {myClubs.map((club) => <ClubCard key={club.id} club={club} mine />)}
          </div>
        </div>
      )}

      <V2Surface collapsible collapseId="clubs-busca" title={t('Buscar clubes')} className="mb-8" data-dica="clubes-busca">
        <V2SearchInput
          icon={Search}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('Buscar clube por nome, cidade ou descrição')}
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
        {/* A contagem só é afirmada com a lista na mão: carregando ou com a
            consulta falhando, "0" seria mentira. */}
        {!isLoading && !isError && (
          <p className="mt-4 border-t border-gray-100 pt-4 text-sm text-gray-500">
            <span className="font-bold text-ink">{filtered.length}</span> {t('clube(s)')}
            {regional.limita && !regional.buscando && !regional.ampliado ? ` ${regional.frase}` : ` ${t('na plataforma')}`}.
          </p>
        )}
      </V2Surface>

      {/* Fora da busca (que pode estar recolhida): a região vale para a lista. */}
      <RegionBar regional={regional} className="-mt-4 mb-6" nomeItens={['clube', 'clubes']} />

      {isLoading ? (
        <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3].map((i) => <V2Skeleton key={i} className="h-52 rounded-4xl" />)}
        </div>
      ) : isError ? (
        // Sem a lista, "Nenhum clube — crie o primeiro" convidaria a DUPLICAR
        // um clube que existe (docs/27-FALHA-NAO-E-VAZIO.md).
        <V2Surface>
          <V2ErrorState
            title={t('Não foi possível carregar os clubes')}
            description={t('Os clubes continuam lá — só não conseguimos buscá-los agora.')}
            onRetry={() => refetch()}
          />
        </V2Surface>
      ) : filtered.length === 0 && regional.fora > 0 ? (
        <RegionEmptyHint regional={regional} oque={t('Nenhum clube')} />
      ) : filtered.length === 0 ? (
        <V2Surface>
          <V2EmptyState
            icon={Building2}
            title={t('Nenhum clube encontrado')}
            description={t('Ajuste a busca ou crie o primeiro clube e convide sua turma.')}
            action={<V2Button asChild><Link to="/clubes/criar">{t('Criar clube')}</Link></V2Button>}
          />
        </V2Surface>
      ) : (
        <div data-dica="clubes-lista" className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((club) => (
            <ClubCard
              key={club.id}
              club={club}
              mine={myClubIds.has(club.id)}
              distancia={regional.ativa ? distanceLabel(regional.infoDe(club)?.km) : null}
            />
          ))}
        </div>
      )}
    </V2Page>
  );
}

function ClubCard({ club, mine, distancia = null }) {
  const location = locationText(club);
  return (
    <Link
      to={`/clubes/${club.id}`}
      className="group flex h-full flex-col rounded-4xl border border-gray-100 bg-paper-pure p-6 shadow-organic-sm transition-all hover:shadow-organic"
    >
      {/* O nome quebra em até duas linhas e o selo fica embaixo dele: com o
          selo ao lado, um nome comum ("Clube Pickle Norte") virava "Clube Pickl…". */}
      <div className="flex min-w-0 items-start gap-3">
        {club.logo_url
          ? <V2Avatar name={club.name} photoUrl={club.logo_url} size="lg" className="shrink-0 rounded-2xl" />
          : <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-ink text-white"><Building2 className="h-6 w-6" /></span>}
        <div className="min-w-0 space-y-1.5">
          <h3 className="line-clamp-2 break-words font-display text-lg font-bold leading-snug text-ink" title={club.name}>{club.name}</h3>
          <SportBadges sports={sportsOf(club)} tone="acid" />
          {mine && <V2Badge tone={club.my_role === 'admin' ? 'amber' : 'green'}>{club.my_role === 'admin' ? t('Admin') : t('Membro')}</V2Badge>}
        </div>
      </div>

      <div className="mt-4 space-y-2 text-sm text-gray-500">
        <div className="flex items-center gap-2"><MapPin className="h-4 w-4 shrink-0 text-gray-400" /> {location || t('Cidade não informada')}{location && distancia ? ` · ${distancia}` : ''}</div>
        <div className="flex items-center gap-2"><Users className="h-4 w-4 shrink-0 text-gray-400" /> {tn(club.member_count || 0, '{n} membro', '{n} membros')}</div>
      </div>

      {club.description && <p className="mt-4 line-clamp-3 text-sm leading-6 text-gray-500">{club.description}</p>}

      <div className="mt-auto flex items-center justify-between pt-6 text-sm font-bold text-ink">
        <span>{t('Abrir clube')}</span>
        <span className="transition-transform group-hover:translate-x-1">→</span>
      </div>
    </Link>
  );
}
