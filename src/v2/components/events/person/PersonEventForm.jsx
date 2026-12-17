/**
 * O formulário do EVENTO DE PESSOA (docs/65 §2): o mesmo para criar
 * (`/eventos/criar`) e editar (Gerir evento → Geral). "Organizado por" nasce
 * em "Você" — evento não precisa de clube, arena nem professor; quem também
 * responde por um deles pode marcar em nome dele (a mesma conta das ligas,
 * conferida de novo pelo servidor).
 */
import React, { useMemo, useState } from 'react';
import { t } from '@/core/i18n';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { BR_UFS } from '@/core/domain/ufs';
import { V2Button, V2Field, V2Input, V2Select } from '@/v2/ui/primitives';
import { CompetitionTextField } from '@/v2/components/competition/CompetitionText';
import PlaceMap from '@/v2/components/maps/PlaceMap';
import { placeOf, placeQuery } from '@/core/domain/maps';
import { useMyClubs } from '@/modules/clubs/hooks/useClubs';
import { useMyManagedArenas } from '@/modules/arenas/hooks/useArenas';
import { useCoach } from '@/modules/coaches/hooks/useCoaches';
import { useMyFederationRoles } from '@/modules/federations/hooks/useFederations';
import { LEAGUE_FLAG_BY_ORGANIZER, leagueOrganizerOptions } from '@/modules/leagues/domain/leagueAccess';
import {
  PERSON_EVENT_LIMITS, PERSON_EVENT_ORGANIZER_LABELS, PERSON_EVENT_VISIBILITY_LABELS,
  fromLocalInput, normalizePersonEventInput, toLocalInput,
} from '@/modules/events/domain/personEvent';

// Todo grupo pode organizar evento: as flags das ligas não valem aqui.
const TODOS = Object.fromEntries(Object.values(LEAGUE_FLAG_BY_ORGANIZER).map((k) => [k, true]));

/** Em nome de quem a pessoa pode marcar o evento. A primeira é sempre "Você". */
export function usePersonEventOrganizers() {
  const { user, profile } = useAuth();
  const clubs = useMyClubs();
  const arenas = useMyManagedArenas();
  const coach = useCoach(user?.uid || null);
  const papeis = useMyFederationRoles();
  const opcoes = useMemo(() => leagueOrganizerOptions({
    flags: TODOS,
    user: { uid: user?.uid, name: profile?.platform_name || profile?.full_name || user?.displayName || '' },
    clubs: clubs.data || [],
    arenas: arenas.data || [],
    isCoach: Boolean(coach.data),
    federationRoles: papeis.data || [],
  }), [user, profile, clubs.data, arenas.data, coach.data, papeis.data]);
  return { opcoes, carregando: clubs.isLoading || arenas.isLoading || coach.isLoading || papeis.isLoading };
}

const chaveOrg = (o) => (o ? `${o.type}:${o.id || ''}` : 'athlete:');

/**
 * @param {{ inicial?: object, onSubmit: (dados: object) => void, enviando?: boolean, rotulo: string }} props
 */
export default function PersonEventForm({ inicial = null, onSubmit, enviando = false, rotulo }) {
  const { profile } = useAuth();
  const { opcoes, carregando } = usePersonEventOrganizers();
  const [d, setD] = useState(() => ({
    title: inicial?.title || '',
    description: inicial?.description || '',
    starts: toLocalInput(inicial?.starts_ms),
    ends: toLocalInput(inicial?.ends_ms),
    venue: inicial?.venue || '',
    city: inicial?.city ?? (profile?.city || ''),
    state: inicial?.state ?? (profile?.state || ''),
    visibility: inicial?.visibility || 'public',
    capacity: inicial?.capacity ? String(inicial.capacity) : '',
    org: chaveOrg(inicial?.organizer),
  }));
  const [erro, setErro] = useState('');
  const set = (k) => (e) => setD((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));

  // O organizador gravado continua na lista mesmo se a pessoa já não responde por ele.
  const lista = useMemo(() => {
    const l = opcoes.map((o) => ({ key: chaveOrg(o), o }));
    if (inicial?.organizer && !l.some((x) => x.key === chaveOrg(inicial.organizer))) l.push({ key: chaveOrg(inicial.organizer), o: inicial.organizer });
    return l;
  }, [opcoes, inicial]);

  const enviar = (e) => {
    e.preventDefault();
    const dados = {
      title: d.title, description: d.description, starts_ms: fromLocalInput(d.starts), ends_ms: fromLocalInput(d.ends),
      venue: d.venue, city: d.city, state: d.state, visibility: d.visibility, capacity: d.capacity,
    };
    const v = normalizePersonEventInput(dados);
    if (v.error) { setErro(t(v.error)); return; }
    setErro('');
    const escolhido = lista.find((x) => x.key === d.org)?.o || { type: 'athlete' };
    onSubmit({ event: v.value, organizer: { type: escolhido.type, id: escolhido.id } });
  };

  return (
    <form onSubmit={enviar} className="space-y-5" data-dica="evento-formulario">
      <V2Field label={t('Nome do evento')} htmlFor="pe-title" required>
        <V2Input id="pe-title" value={d.title} onChange={set('title')} maxLength={PERSON_EVENT_LIMITS.title} placeholder={t('Ex.: Confraternização de fim de ano')} />
      </V2Field>
      <V2Field label={t('Organizado por')} htmlFor="pe-org" hint={t('Você não precisa de clube, arena ou professor: o evento pode ser só seu.')}>
        <V2Select id="pe-org" value={d.org} onChange={set('org')} disabled={carregando && lista.length < 2}>
          {lista.map(({ key, o }) => (
            <option key={key} value={key}>
              {o.type === 'athlete' ? t('Você') : `${t(PERSON_EVENT_ORGANIZER_LABELS[o.type] || '')} · ${o.name || ''}`}
            </option>
          ))}
        </V2Select>
      </V2Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <V2Field label={t('Começa')} htmlFor="pe-starts" required>
          <V2Input id="pe-starts" type="datetime-local" value={d.starts} onChange={set('starts')} />
        </V2Field>
        <V2Field label={t('Termina')} htmlFor="pe-ends" hint={t('Opcional')}>
          <V2Input id="pe-ends" type="datetime-local" value={d.ends} onChange={set('ends')} min={d.starts || undefined} />
        </V2Field>
      </div>
      <V2Field label={t('Local')} htmlFor="pe-venue">
        <V2Input id="pe-venue" value={d.venue} onChange={set('venue')} maxLength={PERSON_EVENT_LIMITS.venue} placeholder={t('Nome do lugar e endereço')} />
      </V2Field>
      <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
        <V2Field label={t('Cidade')} htmlFor="pe-city">
          <V2Input id="pe-city" value={d.city} onChange={set('city')} maxLength={PERSON_EVENT_LIMITS.city} />
        </V2Field>
        <V2Field label={t('UF')} htmlFor="pe-state">
          <V2Select id="pe-state" value={d.state} onChange={set('state')}>
            <option value="">—</option>
            {BR_UFS.map((uf) => <option key={uf} value={uf}>{uf}</option>)}
          </V2Select>
        </V2Field>
      </div>
      {/* Prévia do mapa que vai à página do evento (docs/66). */}
      {d.venue.trim() && <PlaceMap preview title={d.venue} query={placeQuery(placeOf(d.venue, d.city, d.state))} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <V2Field label={t('Quem pode ver')} htmlFor="pe-vis">
          <V2Select id="pe-vis" value={d.visibility} onChange={set('visibility')}>
            {Object.entries(PERSON_EVENT_VISIBILITY_LABELS).map(([v, l]) => <option key={v} value={v}>{t(l)}</option>)}
          </V2Select>
        </V2Field>
        <V2Field label={t('Vagas')} htmlFor="pe-cap" hint={t('Em branco: sem limite')}>
          <V2Input id="pe-cap" type="number" min={0} max={PERSON_EVENT_LIMITS.capacity} value={d.capacity} onChange={set('capacity')} />
        </V2Field>
      </div>
      <V2Field label={t('Descrição')} htmlFor="pe-desc">
        <CompetitionTextField id="pe-desc" value={d.description} onChange={set('description')} maxLength={PERSON_EVENT_LIMITS.description} placeholder={t('Programação, o que levar, valores, regras…')} />
      </V2Field>
      {erro && <p role="alert" className="text-sm font-semibold text-red-600">{erro}</p>}
      <div className="flex justify-end">
        <V2Button type="submit" disabled={enviando}>{rotulo}</V2Button>
      </div>
    </form>
  );
}
