/**
 * /eventos — os EVENTOS de qualquer pessoa (docs/65 §2; flag `events_for_all`).
 * Três abas: os abertos a todos (com a faixa de região), os que eu vou (ou
 * para os quais fui convidado) e os que eu organizo. `?aba=vou|meus` é
 * contrato de link. Criar só com a flag (ou o admin); o que já existe segue
 * no ar com ela desligada.
 */
import React, { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CalendarDays, Globe, Lock, PartyPopper, Plus, Users } from 'lucide-react';
import { fmtData, t } from '@/core/i18n';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { V2Badge, V2Button, V2EmptyState, V2ErrorState, V2Page, V2PageIntro, V2Skeleton, V2Surface } from '@/v2/ui/primitives';
import { useRegionalList } from '@/core/lib/useMyRegion';
import { distanceLabel } from '@/core/domain/region';
import RegionBar, { RegionEmptyHint } from '@/v2/components/region/RegionBar';
import CompetitionCard from '@/v2/components/competition/CompetitionCard';
import { CompetitionTabs } from '@/v2/components/competition/CompetitionNav';
import { usePersonEventList } from '@/modules/events/hooks/usePersonEvents';
import { PersonEventStatusBadge, organizerLine } from '@/v2/components/events/person/personEventUi';

const ABAS = { vou: 'going', meus: 'mine' };
const PARAM = { going: 'vou', mine: 'meus' };
const porData = (lista) => [...(lista || [])].sort((a, b) => (a.starts_ms || 0) - (b.starts_ms || 0));

export default function V2Events() {
  const { isPlatformAdmin } = useAuth();
  const podeCriar = useFeatureFlag(FEATURE_FLAG.EVENTS_FOR_ALL) || isPlatformAdmin;
  const [params, setParams] = useSearchParams();
  const aba = ABAS[params.get('aba')] || 'region';
  const setAba = (v) => setParams(PARAM[v] ? { aba: PARAM[v] } : {}, { replace: true });
  const q = usePersonEventList(aba);
  const ordenados = useMemo(() => porData(q.data), [q.data]);
  const regional = useRegionalList(aba === 'region' ? ordenados : [], (e) => ({ city: e.city, state: e.state }));
  const lista = aba === 'region' ? regional.itens : ordenados;
  const vazio = lista.length === 0 && !(aba === 'region' && regional.fora > 0);
  const criar = podeCriar ? <V2Button asChild><Link to="/eventos/criar" data-dica="eventos-criar"><Plus className="h-4 w-4" aria-hidden="true" /> {t('Criar evento')}</Link></V2Button> : null;

  return (
    <V2Page>
      <V2PageIntro
        title={t('Eventos')}
        subtitle={t('Encontros, confraternizações, clínicas, viagens: qualquer pessoa cria o seu e chama quem quiser.')}
        action={criar}
      />
      <CompetitionTabs
        tabs={[{ value: 'region', label: t('Abertos a todos') }, { value: 'going', label: t('Vou') }, { value: 'mine', label: t('Meus eventos') }]}
        active={aba}
        onSelect={setAba}
        ariaLabel={t('Eventos abertos, os que vou ou os meus')}
        dica="eventos-abas"
        className="mb-4"
      />
      {aba === 'region' && <RegionBar regional={regional} className="mb-6" nomeItens={['evento', 'eventos']} />}
      {!(aba === 'region' && regional.ativa) && <div className="mb-4" />}

      {q.isLoading || (aba === 'region' && regional.carregando) ? (
        <div className="grid gap-6 lg:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3].map((i) => <V2Skeleton key={i} className="h-56 rounded-4xl" />)}
        </div>
      ) : q.isError ? (
        <V2Surface>
          <V2ErrorState title={t('Não foi possível carregar os eventos')} description={t('A conexão falhou no meio do caminho. Nenhum evento foi perdido.')} onRetry={() => q.refetch()} />
        </V2Surface>
      ) : vazio ? (
        <V2Surface>
          <V2EmptyState
            icon={PartyPopper}
            title={{ region: t('Nenhum evento aberto por enquanto'), going: t('Você ainda não respondeu a nenhum evento'), mine: t('Você ainda não organizou nenhum evento') }[aba]}
            description={aba === 'mine' ? t('Crie o seu: começa em rascunho e só aparece quando você publicar.') : t('Quando alguém abrir um evento{v1}, ele aparece aqui.', { v1: aba === 'region' && regional.limita ? ` ${regional.frase}` : '' })}
            action={criar}
          />
        </V2Surface>
      ) : (
        <>
          <RegionEmptyHint regional={aba === 'region' ? regional : null} oque={t('Nenhum evento aberto por enquanto')} className="mb-6" />
          {lista.length > 0 && (
            <div data-dica="eventos-lista" className="grid gap-6 lg:grid-cols-2 xl:grid-cols-3">
              {lista.map((e) => (
                <PersonEventCard key={e.id} ev={e} distancia={aba === 'region' && regional.ativa ? distanceLabel(regional.infoDe(e)?.km) : null} />
              ))}
            </div>
          )}
        </>
      )}
    </V2Page>
  );
}

function PersonEventCard({ ev, distancia }) {
  const local = ev.city ? `${ev.city}${ev.state ? ` / ${ev.state}` : ''}` : (ev.venue || t('Local a definir'));
  return (
    <CompetitionCard
      to={`/eventos/${ev.id}`}
      icon={PartyPopper}
      title={ev.title}
      status={<PersonEventStatusBadge ev={ev} />}
      location={`${local}${distancia ? ` · ${distancia}` : ''}`}
      description={ev.description}
      badges={(
        <>
          {ev.starts_ms && <V2Badge tone="neutral"><CalendarDays className="h-3 w-3" aria-hidden="true" /> {fmtData(ev.starts_ms, { dateStyle: 'short', timeStyle: 'short' })}</V2Badge>}
          <V2Badge tone="neutral">
            {ev.visibility === 'invite' ? <Lock className="h-3 w-3" aria-hidden="true" /> : <Globe className="h-3 w-3" aria-hidden="true" />}
            {' '}{ev.visibility === 'invite' ? t('Só convidados') : t('Aberto a todos')}
          </V2Badge>
          <V2Badge tone="neutral"><Users className="h-3 w-3" aria-hidden="true" /> {ev.capacity ? t('{n} de {max} vão', { n: ev.going_count || 0, max: ev.capacity }) : t('{n} vão', { n: ev.going_count || 0 })}</V2Badge>
          <V2Badge tone="neutral">{organizerLine(ev)}</V2Badge>
          {ev.my_status === 'invited' && <V2Badge tone="blue">{t('Você foi convidado')}</V2Badge>}
        </>
      )}
      footer={ev.role === 'organizer' ? t('Abrir e gerir') : t('Ver evento')}
    />
  );
}
