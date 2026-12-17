/**
 * /eventos/:id — a página do EVENTO DE PESSOA (docs/65 §2): quem organiza,
 * quando, onde, quantas vagas, a descrição, "Vou"/"Não vou", quem vai (se a
 * organização deixou a lista à mostra), copiar o link e denunciar. Quem
 * organiza ganha o atalho "Gerir evento". Tudo pela função `eventManage`:
 * a coleção não tem regra, então o servidor decide quem vê.
 */
import React, { Suspense, lazy, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { CalendarDays, Flag, Link2, MapPin, Settings, Trophy, Users } from 'lucide-react';
import { TOURNAMENT_STATUS_LABELS } from '@/modules/tournament/domain/constants';
import { fmtData, t } from '@/core/i18n';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { useClipboard } from '@/core/lib/useClipboard';
import { PAGE_TITLE } from '@/v2/ui/pageFrame';
import { V2Avatar, V2BackLink, V2Badge, V2Button, V2EmptyState, V2ErrorState, V2Field, V2Page, V2Select, V2Skeleton, V2Surface, V2Textarea } from '@/v2/ui/primitives';
import { CompetitionText } from '@/v2/components/competition/CompetitionText';
import SponsorsStrip from '@/v2/components/sponsors/SponsorsStrip';
import VenueInfo from '@/v2/components/events/venue/VenueInfo';
import { placeOf } from '@/core/domain/maps';
import { usePersonEvent, usePersonEventAction } from '@/modules/events/hooks/usePersonEvents';
import { PERSON_EVENT_REPORT_LABELS, attendState } from '@/modules/events/domain/personEvent';
import { activityKindLabel } from '@/modules/events/domain/eventSchedule';
import { gameDayWhenText } from '@/modules/games/domain/gameDay';
import { PersonEventStatusBadge, organizerLine } from '@/v2/components/events/person/personEventUi';

// As ferramentas que o evento liga (docs/65 §2.4), só com a flag de cada uma.
const EventWall = lazy(() => import('@/v2/components/events/EventWall'));
const EventFinancePanel = lazy(() => import('@/v2/components/events/finance/EventFinancePanel'));

export default function V2PersonEvent() {
  const { id } = useParams();
  const q = usePersonEvent(id);
  const code = String(q.error?.code || '');

  if (q.isLoading) return <V2Page className="space-y-4"><V2Skeleton className="h-40 rounded-4xl" /><V2Skeleton className="h-64 rounded-4xl" /></V2Page>;
  if (q.isError) {
    // Fechado ou inexistente é uma RESPOSTA do servidor, não uma falha de rede.
    const fechado = /permission-denied|not-found/.test(code);
    return (
      <V2Page className="space-y-4">
        <V2BackLink to="/eventos">{t('Eventos')}</V2BackLink>
        <V2Surface>
          {fechado
            ? <V2EmptyState icon={Users} title={t('Evento indisponível')} description={t('Ele pode ser só para convidados, ainda estar em rascunho ou ter sido removido.')} action={<V2Button asChild><Link to="/eventos">{t('Ver eventos')}</Link></V2Button>} />
            : <V2ErrorState title={t('Não foi possível abrir o evento')} description={t('A conexão falhou no meio do caminho.')} onRetry={() => q.refetch()} />}
        </V2Surface>
      </V2Page>
    );
  }
  return <Pagina dados={q.data} />;
}

function Pagina({ dados }) {
  const { event: ev, role, me, people, reported, tournament } = dados;
  const atividades = ev.schedule || [];
  const dias = (dados.game_days || []).filter((d) => !d.missing);
  const acao = usePersonEventAction();
  const { copy } = useClipboard();
  const muralOn = useFeatureFlag(FEATURE_FLAG.EVENT_WALL);
  const financeOn = useFeatureFlag(FEATURE_FLAG.EVENT_FINANCE);
  const estado = attendState(ev, me);
  const alvo = { kind: 'person_event', id: ev.id };
  const cor = ev.page?.color || '';
  const quando = ev.starts_ms ? fmtData(ev.starts_ms, { dateStyle: 'full', timeStyle: 'short' }) : '';
  const ate = ev.ends_ms ? fmtData(ev.ends_ms, { dateStyle: 'short', timeStyle: 'short' }) : '';
  const onde = [ev.venue, ev.city && `${ev.city}${ev.state ? ` / ${ev.state}` : ''}`].filter(Boolean).join(' · ');

  const responder = (going) => acao.mutate({ action: 'pe_attend', id: ev.id, going }, {
    onSuccess: () => toast.success(going ? t('Você confirmou presença.') : t('Resposta registrada.')),
    onError: (e) => toast.error(e?.message || t('Não foi possível responder.')),
  });

  return (
    <V2Page className="space-y-6">
      <V2BackLink to="/eventos">{t('Eventos')}</V2BackLink>
      <V2Surface className="overflow-hidden p-0">
        <div className="h-3 bg-acid" style={cor ? { backgroundColor: cor } : undefined} aria-hidden="true" />
        <div className="space-y-4 p-6 sm:p-8">
          <div className="flex flex-wrap items-center gap-2">
            <PersonEventStatusBadge ev={ev} />
            {ev.visibility === 'invite' && <V2Badge tone="neutral">{t('Só convidados')}</V2Badge>}
          </div>
          <h1 className={PAGE_TITLE}>{ev.title}</h1>
          <p className="text-sm font-semibold text-gray-500">{organizerLine(ev)}</p>
          <ul className="space-y-2 text-sm text-gray-600">
            {quando && <li className="flex items-start gap-2"><CalendarDays className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> {quando}{ate ? ` — ${ate}` : ''}</li>}
            {onde && <li className="flex items-start gap-2"><MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> {onde}</li>}
            <li className="flex items-start gap-2"><Users className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> {ev.capacity ? t('{n} de {max} vagas preenchidas', { n: ev.going_count, max: ev.capacity }) : t('{n} confirmados', { n: ev.going_count })}</li>
          </ul>
          {ev.status === 'cancelled' && <p role="status" className="rounded-2xl bg-red-50 p-4 text-sm font-semibold text-red-700">{t('Evento cancelado: {motivo}', { motivo: ev.cancel_reason || '—' })}</p>}
          {ev.hidden && role.organizer && <p role="status" className="rounded-2xl bg-red-50 p-4 text-sm font-semibold text-red-700">{t('A moderação ocultou este evento: {motivo}', { motivo: ev.hidden_reason || '—' })}</p>}
          {ev.status === 'draft' && <p role="status" className="rounded-2xl bg-amber-50 p-4 text-sm font-semibold text-amber-800">{t('Rascunho: só a organização vê. Publique em "Gerir evento".')}</p>}
          <div className="flex flex-wrap gap-2" data-dica="evento-responder">
            {estado && (estado.going
              ? <V2Button type="button" variant="secondary" onClick={() => responder(false)} disabled={acao.isPending}>{t('Não vou mais')}</V2Button>
              : estado.canGo
                ? <V2Button type="button" onClick={() => responder(true)} disabled={acao.isPending}>{t('Vou')}</V2Button>
                : <V2Badge tone="amber">{t('Vagas esgotadas')}</V2Badge>)}
            {estado && !estado.going && me?.status === 'invited' && (
              <V2Button type="button" variant="ghost" onClick={() => responder(false)} disabled={acao.isPending}>{t('Não vou')}</V2Button>
            )}
            {estado?.going && <V2Badge tone="green">{t('Você vai')}</V2Badge>}
            <V2Button type="button" variant="ghost" onClick={() => copy(`${window.location.origin}/eventos/${ev.id}`, t('Link copiado.'))}>
              <Link2 className="h-4 w-4" aria-hidden="true" /> {t('Copiar link')}
            </V2Button>
            {role.organizer && (
              <V2Button asChild variant="secondary">
                <Link to={`/eventos/${ev.id}/gerir`} data-dica="evento-gerir"><Settings className="h-4 w-4" aria-hidden="true" /> {t('Gerir evento')}</Link>
              </V2Button>
            )}
            {!role.organizer && role.staff && (
              <V2Button asChild variant="secondary">
                <Link to={`/eventos/${ev.id}/gerir?aba=${role.staff === 'active' ? 'tarefas' : 'equipe'}`}>
                  <Settings className="h-4 w-4" aria-hidden="true" /> {role.staff === 'active' ? t('Equipe e tarefas') : t('Convite para a equipe')}
                </Link>
              </V2Button>
            )}
          </div>
        </div>
      </V2Surface>

      {ev.description && (
        <V2Surface>
          <h2 className="mb-3 text-lg font-black text-ink">{t('Sobre o evento')}</h2>
          <CompetitionText text={ev.description} />
        </V2Surface>
      )}

      <SponsorsStrip doc={ev} />

      <VenueInfo doc={ev} fallback={placeOf(ev.venue, ev.city, ev.state)} />

      {tournament && (
        <V2Surface data-dica="evento-torneio">
          <h2 className="mb-3 text-lg font-black text-ink">{t('Torneio do evento')}</h2>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex flex-wrap items-center gap-2 font-bold text-ink">
              <Trophy className="h-4 w-4 shrink-0 text-gray-500" aria-hidden="true" /> {tournament.name}
              <V2Badge tone={tournament.status === 'draft' ? 'neutral' : 'green'}>{TOURNAMENT_STATUS_LABELS[tournament.status] || tournament.status}</V2Badge>
            </p>
            <V2Button asChild variant="secondary"><Link to={`/torneios/${tournament.id}`}>{t('Modalidades, inscrições e jogos')}</Link></V2Button>
          </div>
        </V2Surface>
      )}

      {dias.length > 0 && (
        <V2Surface data-dica="evento-dias">
          <h2 className="mb-3 text-lg font-black text-ink">{t('Dias de jogo do evento')}</h2>
          <ul className="divide-y divide-gray-100">
            {dias.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="font-bold text-ink">{d.title || t('Dia de jogo')}</p>
                  <p className="text-xs text-gray-500">{gameDayWhenText(d)}</p>
                </div>
                <V2Button asChild variant="secondary" size="sm"><Link to={`/dia-de-jogo/${d.id}`}>{t('Abrir')}</Link></V2Button>
              </li>
            ))}
          </ul>
        </V2Surface>
      )}

      {atividades.length > 0 && (
        <V2Surface data-dica="evento-programacao-publica">
          <h2 className="mb-3 text-lg font-black text-ink">{t('Programação')}</h2>
          <ol className="space-y-3">
            {atividades.map((a) => (
              <li key={a.id} className="flex gap-3">
                <span className="w-28 shrink-0 text-xs font-semibold text-gray-500">
                  {fmtData(a.starts_ms, { dateStyle: 'short', timeStyle: 'short' })}
                  {a.ends_ms ? ` – ${fmtData(a.ends_ms, { timeStyle: 'short' })}` : ''}
                </span>
                <div className="min-w-0">
                  <p className="font-bold text-ink">{a.title} <span className="text-xs font-semibold text-gray-500">· {activityKindLabel(a)}</span></p>
                  {a.place && <p className="text-xs text-gray-500">{a.place}</p>}
                  {a.notes && <p className="text-sm text-gray-600">{a.notes}</p>}
                  {role.organizer && !a.public && <p className="text-xs text-gray-500">{t('Só a organização vê')}</p>}
                </div>
              </li>
            ))}
          </ol>
        </V2Surface>
      )}

      {Array.isArray(people) && (
        <V2Surface>
          <h2 className="mb-3 text-lg font-black text-ink">{t('Quem vai ({n})', { n: people.length })}</h2>
          {people.length === 0
            ? <p className="text-sm text-gray-500">{t('Ninguém confirmou ainda.')}</p>
            : (
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {people.map((p) => (
                  <li key={p.uid} className="flex items-center gap-3">
                    <V2Avatar name={p.name} photoUrl={p.photo} size="sm" />
                    <Link to={`/atleta/${p.uid}`} className="truncate text-sm font-semibold text-ink hover:underline">{p.name}</Link>
                  </li>
                ))}
              </ul>
            )}
        </V2Surface>
      )}

      {financeOn && ev.finance_on && (estado?.going || role.organizer) && (
        <V2Surface data-dica="evento-financeiro">
          <h2 className="mb-3 text-lg font-black text-ink">{t('Financeiro')}</h2>
          <Suspense fallback={<V2Skeleton className="h-32 rounded-3xl" />}>
            <EventFinancePanel alvo={alvo} title={ev.title} view="participant" />
          </Suspense>
        </V2Surface>
      )}

      {muralOn && ev.wall_on && (
        <V2Surface data-dica="evento-mural">
          <h2 className="mb-3 text-lg font-black text-ink">{t('Mural')}</h2>
          <Suspense fallback={<V2Skeleton className="h-40 rounded-3xl" />}>
            <EventWall alvo={alvo} />
          </Suspense>
        </V2Surface>
      )}

      {!role.organizer && <Denuncia id={ev.id} jaDenunciou={reported} />}
    </V2Page>
  );
}

function Denuncia({ id, jaDenunciou }) {
  const acao = usePersonEventAction();
  const [aberto, setAberto] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [nota, setNota] = useState('');
  if (jaDenunciou) return <p className="text-xs text-gray-500">{t('Você já denunciou este evento. A moderação vai olhar.')}</p>;
  if (!aberto) {
    return (
      <V2Button type="button" variant="ghost" size="sm" onClick={() => setAberto(true)}>
        <Flag className="h-4 w-4" aria-hidden="true" /> {t('Denunciar evento')}
      </V2Button>
    );
  }
  const enviar = (e) => {
    e.preventDefault();
    acao.mutate({ action: 'pe_report', id, reason: motivo, note: nota }, {
      onSuccess: () => { toast.success(t('Denúncia enviada à moderação.')); setAberto(false); },
      onError: (err) => toast.error(err?.message || t('Não foi possível enviar a denúncia.')),
    });
  };
  return (
    <V2Surface>
      <form onSubmit={enviar} className="space-y-4">
        <h2 className="text-lg font-black text-ink">{t('Denunciar evento')}</h2>
        <V2Field label={t('Motivo')} htmlFor="pe-rep" required>
          <V2Select id="pe-rep" value={motivo} onChange={(e) => setMotivo(e.target.value)}>
            <option value="">{t('Escolha')}</option>
            {Object.entries(PERSON_EVENT_REPORT_LABELS).map(([v, l]) => <option key={v} value={v}>{t(l)}</option>)}
          </V2Select>
        </V2Field>
        <V2Field label={t('Detalhes (opcional)')} htmlFor="pe-rep-nota">
          <V2Textarea id="pe-rep-nota" value={nota} onChange={(e) => setNota(e.target.value)} maxLength={300} rows={3} />
        </V2Field>
        <div className="flex justify-end gap-2">
          <V2Button type="button" variant="ghost" onClick={() => setAberto(false)}>{t('Cancelar')}</V2Button>
          <V2Button type="submit" disabled={!motivo || acao.isPending}>{t('Enviar denúncia')}</V2Button>
        </div>
      </form>
    </V2Surface>
  );
}
