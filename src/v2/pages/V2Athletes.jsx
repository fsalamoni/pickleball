import React, { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Award, Building2, GraduationCap, Hash, MapPin, Search, Users } from 'lucide-react';
import { useAthletes } from '@/modules/athletes/hooks/useAthletes';
import { genderLabel } from '@/modules/athletes/domain/constants';
import {
  V2Avatar,
  V2Badge,
  V2EmptyState,
  V2ErrorState,
  V2PageIntro,
  V2SearchInput,
  V2Skeleton,
  V2Surface, V2Page,
} from '@/v2/ui/primitives';
import { sportLabel, sportsOf } from '@/core/domain/sports';
import { useSportFilter } from '@/core/lib/useActiveSport';
import { SportPicker } from '@/v2/components/sports/SportChips';
import AthleteSports from '@/v2/components/sports/AthleteSports';
import { t, tn } from '@/core/i18n';

function clubNames(athlete) {
  return (athlete.clubs || []).map((c) => (typeof c === 'string' ? c : c?.name)).filter(Boolean);
}

export default function V2Athletes() {
  const { data: athletes = [], isLoading, isError, refetch } = useAthletes();
  const profilePageOn = true;
  const coachDirectoryOn = true;
  const [params, setParams] = useSearchParams();
  const q = params.get('q') || '';
  // Filtro por esporte (docs/62): só existe com mais de um esporte liberado;
  // abre no esporte ativo da pessoa. '' = todos.
  const [sport, setSport, meusEsportes] = useSportFilter();

  const setQ = (value) => {
    const next = new URLSearchParams(params);
    if (value) next.set('q', value);
    else next.delete('q');
    setParams(next, { replace: true });
  };

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return athletes
      // Quem busca pelo nome acha a pessoa, seja qual for o esporte (a mesma
      // regra da região): o filtro abre sozinho no esporte ativo, e esconder
      // alguém procurado pelo nome pareceria "não está na plataforma".
      .filter((a) => (!sport || term ? true : sportsOf(a).includes(sport)))
      .filter((a) => {
        if (!term) return true;
        return [a.platform_name, a.city, a.state, a.level, a.dupr_id, ...clubNames(a), ...sportsOf(a).map(sportLabel)]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(term);
      })
      .sort((a, b) => String(a.platform_name || '').localeCompare(String(b.platform_name || ''), 'pt-BR'));
  }, [athletes, q, sport]);

  return (
    <V2Page>
      <V2PageIntro title={t('Atletas')} subtitle={t('Encontre parceiros de jogo por nível, cidade e clube.')} />

      <V2Surface className="mb-8">
        <V2SearchInput
          icon={Search}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('Buscar por nome, cidade, nível ou clube')}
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
            {tn(filtered.length, '{n} atleta na comunidade.', '{n} atletas na comunidade.')}
          </p>
        )}
      </V2Surface>

      {isLoading ? (
        <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((i) => <V2Skeleton key={i} className="h-52 rounded-4xl" />)}
        </div>
      ) : isError ? (
        <V2Surface>
          <V2ErrorState
            title={t('Não foi possível carregar os atletas')}
            description={t('A comunidade continua lá — só não conseguimos buscá-la agora.')}
            onRetry={() => refetch()}
          />
        </V2Surface>
      ) : filtered.length === 0 ? (
        <V2Surface>
          <V2EmptyState
            icon={Users}
            title={t('Nenhum atleta encontrado')}
            description={t('Ajuste a busca ou volte mais tarde para descobrir novos perfis na comunidade.')}
          />
        </V2Surface>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((athlete) => (
            <AthleteCard key={athlete.id} athlete={athlete} profilePageOn={profilePageOn} coachOn={coachDirectoryOn} />
          ))}
        </div>
      )}
    </V2Page>
  );
}

function AthleteCard({ athlete, profilePageOn, coachOn }) {
  const location = [athlete.city, athlete.state].filter(Boolean).join(' / ');
  const clubs = clubNames(athlete);
  const isCoach = coachOn && athlete.is_coach === true;
  const Wrapper = profilePageOn ? Link : 'div';
  const wrapperProps = profilePageOn ? { to: `/atleta/${athlete.id}` } : {};

  return (
    <Wrapper
      {...wrapperProps}
      className="group flex h-full flex-col rounded-4xl border border-gray-100 bg-paper-pure p-6 shadow-organic-sm transition-all hover:shadow-organic"
    >
      <div className="flex items-start gap-4">
        <V2Avatar name={athlete.platform_name} photoUrl={athlete.photo_url} size="lg" />
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-display text-lg font-bold text-ink">{athlete.platform_name}</h3>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-gray-500">
            {Number.isFinite(athlete.age) && <span>{tn(athlete.age, '{n} ano', '{n} anos')}</span>}
            {genderLabel(athlete.gender) && <span>· {genderLabel(athlete.gender)}</span>}
          </div>
          {isCoach && (
            <V2Badge tone="green" className="mt-2">
              <GraduationCap className="h-3 w-3" /> {t('Professor')}
            </V2Badge>
          )}
        </div>
      </div>

      <div className="mt-4 space-y-2 text-sm text-gray-500">
        {location && (
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 shrink-0 text-gray-400" /> <span className="truncate">{location}</span>
          </div>
        )}
        {athlete.level && (
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 shrink-0 text-gray-400" /> <span className="truncate">{athlete.level}</span>
          </div>
        )}
        {athlete.dupr_id && (
          <div className="flex items-center gap-2">
            <Hash className="h-4 w-4 shrink-0 text-gray-400" /> <span className="truncate">{t('DUPR:')} <span className="font-semibold text-ink">{athlete.dupr_id}</span></span>
          </div>
        )}
      </div>

      <AthleteSports athlete={athlete} className="mt-4" />

      {clubs.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-1.5">
          {clubs.slice(0, 3).map((name) => (
            <V2Badge key={name} tone="neutral">
              <Building2 className="h-3 w-3" /> {name}
            </V2Badge>
          ))}
        </div>
      )}

      {profilePageOn && (
        <div className="mt-auto flex items-center justify-between pt-5 text-sm font-bold text-ink">
          <span>{t('Ver perfil')}</span>
          <span className="transition-transform group-hover:translate-x-1">→</span>
        </div>
      )}
    </Wrapper>
  );
}
