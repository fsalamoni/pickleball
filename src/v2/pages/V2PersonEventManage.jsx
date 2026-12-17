/**
 * /eventos/:id/gerir — a gestão do EVENTO DE PESSOA (docs/65 §2), fora da
 * página pública. Abas `?aba=geral|programacao|participantes|presenca|avisos|equipe|tarefas|administradores|competicoes|financeiro|pagina` (contrato de link;
 * `programacao` = as atividades, `competicoes` = o torneio do evento com o
 * console dele e os dias de jogo do evento, docs/65 §3):
 * dados e situação (publicar, voltar a rascunho, cancelar, excluir), quem foi
 * convidado e quem respondeu (convidar, tirar da lista) e o jeito da página
 * (cor, mostrar quem vai). "O que este evento usa" liga o mural e o financeiro, e o
 * convite por link mora em Participantes (docs/65 §2.4). Quem pode gerir decide o
 * servidor (`pe_get` → `role.organizer`); cada ação é conferida de novo lá.
 * Quem é da EQUIPE (docs/65 §4, `role.staff`) entra só em Equipe e Tarefas;
 * o convidado, só em Equipe, onde aceita ou recusa. Presença, avisos e
 * lembretes, administradores e duplicar (docs/65 §4.3) são os da operação do
 * evento de clube, com o alvo `person_event`; só quem criou troca os
 * administradores e exclui o evento (`role.owner`).
 */
import React, { Suspense, lazy, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Bell, CalendarDays, Copy, Eye, Handshake, LayoutDashboard, ListChecks, MapPin, Palette, Settings, ShieldCheck, Trophy, UserCheck, Users, UsersRound, Wallet } from 'lucide-react';
import { t, tk } from '@/core/i18n';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { V2SubTabs } from '@/v2/ui/V2SectionNav';
import {
  V2Avatar, V2BackLink, V2Badge, V2Button, V2EmptyState, V2ErrorState, V2Field, V2Input, V2Page, V2PageIntro, V2Skeleton, V2Surface, V2Toggle,
} from '@/v2/ui/primitives';
import PersonPicker from '@/v2/components/people/PersonPicker';
import { usePersonEvent, usePersonEventAction, usePersonEventPeople } from '@/modules/events/hooks/usePersonEvents';
import PersonEventForm from '@/v2/components/events/person/PersonEventForm';
import { PersonEventStatusBadge } from '@/v2/components/events/person/personEventUi';
import { useEventOps } from '@/modules/events/hooks/useEventManage';
import { tabsShown } from '@/modules/events/domain/eventPanel';

// As ferramentas do evento (docs/65 §2.4): as mesmas do evento de clube, só com a flag de cada uma.
const EventPanel = lazy(() => import('@/v2/components/events/panel/EventPanel'));
const EventToolsCard = lazy(() => import('@/v2/components/events/EventToolsCard'));
const EventInviteLinkPanel = lazy(() => import('@/v2/components/events/EventInviteLinkPanel'));
const EventFinancePanel = lazy(() => import('@/v2/components/events/finance/EventFinancePanel'));
// O torneio do evento (docs/65 §3): o MESMO console do torneio, dentro da aba.
const PersonEventCompetitions = lazy(() => import('@/v2/components/events/person/PersonEventCompetitions'));
// A programação (atividades) e os dias de jogo do evento (docs/65 §3.4–3.5).
const PersonEventProgram = lazy(() => import('@/v2/components/events/person/PersonEventProgram'));
const PersonEventGameDays = lazy(() => import('@/v2/components/events/person/PersonEventGameDays'));
// A equipe e o quadro de tarefas (docs/65 §4).
const EventTeamPanel = lazy(() => import('@/v2/components/events/team/EventTeamPanel'));
const EventTasksBoard = lazy(() => import('@/v2/components/events/team/EventTasksBoard'));
// A operação do dia, os administradores e duplicar (docs/65 §4.3).
const EventCheckinPanel = lazy(() => import('@/v2/components/events/ops/EventCheckinPanel'));
const EventNoticesPanel = lazy(() => import('@/v2/components/events/ops/EventNoticesPanel'));
const EventPartnersPanel = lazy(() => import('@/v2/components/events/partners/EventPartnersPanel'));
const EventVenuePanel = lazy(() => import('@/v2/components/events/venue/EventVenuePanel'));
const PersonEventAdmins = lazy(() => import('@/v2/components/events/person/PersonEventAdmins'));
const PersonEventDuplicateDialog = lazy(() => import('@/v2/components/events/person/PersonEventDuplicateDialog'));
const EventTabsChoice = lazy(() => import('@/v2/components/events/panel/EventTabsChoice'));

const ABAS = {
  painel: { label: tk('Painel'), icon: LayoutDashboard, dica: 'evento-gerir-painel' },
  geral: { label: tk('Geral'), icon: Settings, dica: 'evento-gerir-geral' },
  programacao: { label: tk('Programação'), icon: CalendarDays, dica: 'evento-gerir-programacao' },
  participantes: { label: tk('Participantes'), icon: Users, dica: 'evento-gerir-participantes' },
  presenca: { label: tk('Presença'), icon: UserCheck, dica: 'evento-gerir-presenca' },
  avisos: { label: tk('Avisos'), icon: Bell, dica: 'evento-gerir-avisos' },
  equipe: { label: tk('Equipe'), icon: UsersRound, dica: 'evento-gerir-equipe' },
  tarefas: { label: tk('Tarefas'), icon: ListChecks, dica: 'evento-gerir-tarefas' },
  administradores: { label: tk('Administradores'), icon: ShieldCheck, dica: 'evento-gerir-administradores' },
  competicoes: { label: tk('Competições'), icon: Trophy, dica: 'evento-gerir-competicoes' },
  financeiro: { label: tk('Financeiro'), icon: Wallet, dica: 'evento-gerir-financeiro' },
  parceiros: { label: tk('Parceiros'), icon: Handshake, dica: 'evento-gerir-parceiros' },
  local: { label: tk('Local'), icon: MapPin, dica: 'evento-gerir-local' },
  pagina: { label: tk('Página'), icon: Palette, dica: 'evento-gerir-pagina' },
};
const SITUACAO = { going: tk('Vai'), not_going: tk('Não vai'), invited: tk('Convidado, sem resposta') };
const MAX_CONVITE = 50;
/** As abas que vivem atrás de `events_for_all` (o servidor confere de novo). */
const SO_COM_FLAG = ['painel', 'presenca', 'avisos', 'equipe', 'tarefas', 'administradores', 'parceiros', 'local'];

const erro = (e, padrao) => toast.error(e?.message || padrao);

/**
 * Quem é da equipe e não organiza: a ativa vê Equipe e Tarefas, e o que a
 * função dela libera (presença, financeiro; docs/65 §8.4); a convidada, só Equipe.
 */
const staffTabs = (staff, on, grants = [], financeOn = false) => {
  if (!on) return [];
  if (staff === 'invited') return ['equipe'];
  if (staff !== 'active') return [];
  return ['equipe', 'tarefas', ...(grants.includes('checkin') ? ['presenca'] : []), ...(grants.includes('finance') && financeOn ? ['financeiro'] : [])];
};

export default function V2PersonEventManage() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const financeOn = useFeatureFlag(FEATURE_FLAG.EVENT_FINANCE);
  const eventosOn = useFeatureFlag(FEATURE_FLAG.EVENTS_FOR_ALL);
  const partnersOn = useFeatureFlag(FEATURE_FLAG.EVENT_PARTNERS);
  const venueOn = useFeatureFlag(FEATURE_FLAG.EVENT_VENUE);
  const q = usePersonEvent(id);
  // Competições: com a flag (para criar) ou quando o evento já tem torneio ou
  // dia de jogo — a flag barra criar, nunca esconde o que já existe.
  const temTorneio = Boolean(q.data?.event?.tournament_id);
  const temDia = (q.data?.event?.game_day_count || 0) > 0;
  const papel = q.data?.role || {};
  // A equipe do evento de pessoa vive atrás de `events_for_all` (o servidor confere de novo).
  const todas = papel.organizer
    ? Object.keys(ABAS).filter((a) => (a !== 'financeiro' || financeOn) && (a !== 'parceiros' || partnersOn) && (a !== 'local' || venueOn) && (a !== 'competicoes' || eventosOn || temTorneio || temDia) && (!SO_COM_FLAG.includes(a) || eventosOn))
    : [];
  // As abas que quem organiza desligou neste evento (docs/65 §7.4); o torneio
  // e os dias de jogo do evento nunca somem da gestão.
  const opsQ = useEventOps(id, { kind: 'person_event', enabled: Boolean(papel.organizer) && eventosOn });
  const desligadas = opsQ.data?.tabs_off || [];
  const manter = temTorneio || temDia ? ['competicoes'] : [];
  const abas = papel.organizer ? tabsShown(todas, desligadas, { keep: manter }) : staffTabs(papel.staff, eventosOn, papel.grants || [], financeOn);
  const aba = abas.includes(params.get('aba')) ? params.get('aba') : abas[0];

  if (q.isLoading) return <V2Page className="space-y-4"><V2Skeleton className="h-24" /><V2Skeleton className="h-64" /></V2Page>;
  if (q.isError) {
    return (
      <V2Page className="space-y-4">
        <V2BackLink to="/eventos?aba=meus">{t('Eventos')}</V2BackLink>
        <V2Surface><V2ErrorState title={t('Não foi possível abrir o evento')} description={t('A conexão falhou no meio do caminho.')} onRetry={() => q.refetch()} /></V2Surface>
      </V2Page>
    );
  }
  if (abas.length === 0) return <Navigate to={`/eventos/${id}`} replace />;
  const ev = q.data.event;

  return (
    <V2Page className="space-y-6">
      <V2BackLink to={`/eventos/${id}`}>{t('Página do evento')}</V2BackLink>
      <V2PageIntro
        title={ev.title}
        subtitle={t('Gerir evento')}
        action={<div className="flex items-center gap-2"><PersonEventStatusBadge ev={ev} /><V2Button asChild variant="ghost"><Link to={`/eventos/${id}`}><Eye className="h-4 w-4" aria-hidden="true" /> {t('Ver como visitante')}</Link></V2Button></div>}
        className="mb-0"
      />
      <V2SubTabs
        tabs={abas.map((v) => ({ value: v, label: t(ABAS[v].label), icon: ABAS[v].icon, dica: ABAS[v].dica }))}
        activeValue={aba}
        onSelect={(x) => setParams(x.value === abas[0] ? {} : { aba: x.value }, { replace: true })}
      />
      {aba === 'painel' && (
        <Suspense fallback={<V2Skeleton className="h-40 rounded-4xl" />}>
          <EventPanel alvo={{ kind: 'person_event', id: ev.id }} event={ev} abas={abas} financeOn={financeOn} onGo={(a) => setParams({ aba: a }, { replace: true })} />
        </Suspense>
      )}
      {['equipe', 'tarefas'].includes(aba) && (
        <Suspense fallback={<V2Skeleton className="h-40 rounded-4xl" />}>
          {aba === 'equipe' && <EventTeamPanel alvo={{ kind: 'person_event', id: ev.id }} />}
          {aba === 'tarefas' && <EventTasksBoard alvo={{ kind: 'person_event', id: ev.id }} />}
        </Suspense>
      )}
      {['presenca', 'avisos', 'administradores'].includes(aba) && (
        <Suspense fallback={<V2Skeleton className="h-40 rounded-4xl" />}>
          {aba === 'presenca' && <EventCheckinPanel event={ev} kind="person_event" staff={!papel.organizer} financeOn={financeOn && ev.finance_on === true && abas.includes('financeiro')} />}
          {aba === 'avisos' && <EventNoticesPanel event={ev} kind="person_event" financeOn={financeOn && ev.finance_on === true} />}
          {aba === 'administradores' && <PersonEventAdmins ev={ev} admins={papel.admins || []} owner={papel.owner === true} />}
        </Suspense>
      )}
      {aba === 'geral' && (
        <Geral
          ev={ev} abas={abas} owner={papel.owner === true} podeDuplicar={eventosOn} onGo={(a) => setParams({ aba: a }, { replace: true })}
          escolhaDeAbas={eventosOn && opsQ.isSuccess ? { todas, off: desligadas, keep: manter } : null}
        />
      )}
      {aba === 'participantes' && <Participantes ev={ev} />}
      {aba === 'programacao' && (
        <Suspense fallback={<V2Skeleton className="h-40 rounded-4xl" />}>
          <PersonEventProgram ev={ev} />
        </Suspense>
      )}
      {aba === 'competicoes' && (
        <Suspense fallback={<V2Skeleton className="h-40 rounded-4xl" />}>
          <div className="space-y-6">
            {(eventosOn || temTorneio) && <PersonEventCompetitions ev={ev} />}
            <PersonEventGameDays ev={ev} dias={q.data.game_days || []} />
          </div>
        </Suspense>
      )}
      {aba === 'financeiro' && (
        <Suspense fallback={<V2Skeleton className="h-40 rounded-4xl" />}>
          <EventFinancePanel alvo={{ kind: 'person_event', id: ev.id }} title={ev.title} view="staff" />
        </Suspense>
      )}
      {aba === 'parceiros' && (
        <Suspense fallback={<V2Skeleton className="h-40 rounded-4xl" />}>
          <EventPartnersPanel alvo={{ kind: 'person_event', id: ev.id }} title={ev.title} financeOn={financeOn} onGo={(a) => setParams({ aba: a }, { replace: true })} />
        </Suspense>
      )}
      {aba === 'local' && (
        <Suspense fallback={<V2Skeleton className="h-40 rounded-4xl" />}>
          <EventVenuePanel alvo={{ kind: 'person_event', id: ev.id }} partnersOn={partnersOn} onGo={(a) => setParams({ aba: a }, { replace: true })} />
        </Suspense>
      )}
      {aba === 'pagina' && <Pagina ev={ev} />}
    </V2Page>
  );
}

function Geral({ ev, abas, owner, podeDuplicar, onGo, escolhaDeAbas }) {
  const acao = usePersonEventAction();
  const navigate = useNavigate();
  const [motivo, setMotivo] = useState('');
  const [cancelando, setCancelando] = useState(false);
  const [excluindo, setExcluindo] = useState(false);
  const [duplicando, setDuplicando] = useState(false);
  const fazer = (action, extra, ok, depois) => acao.mutate({ action, id: ev.id, ...extra }, {
    onSuccess: (r) => { toast.success(ok(r)); depois?.(); },
    onError: (e) => erro(e, t('Não foi possível concluir.')),
  });
  const temGente = (ev.going_count || 0) > 0;

  return (
    <div className="space-y-6">
      <V2Surface className="space-y-4" data-dica="evento-situacao">
        <h2 className="text-lg font-black text-ink">{t('Situação')}</h2>
        {ev.status === 'draft' && (
          <>
            <p className="text-sm text-gray-600">{t('Em rascunho só você vê. Ao publicar, quem já foi convidado recebe o aviso e o evento aberto a todos entra na lista de eventos.')}</p>
            <V2Button type="button" disabled={acao.isPending} onClick={() => fazer('pe_publish', {}, (r) => (r.notified ? t('Publicado. {n} convidados avisados.', { n: r.notified }) : t('Evento publicado.')))}>{t('Publicar evento')}</V2Button>
          </>
        )}
        {ev.status === 'published' && (
          <div className="flex flex-wrap gap-2">
            <V2Button type="button" variant="secondary" disabled={acao.isPending || temGente} onClick={() => fazer('pe_unpublish', {}, () => t('Voltou para rascunho.'))}>{t('Voltar para rascunho')}</V2Button>
            {!cancelando && <V2Button type="button" variant="ghost" onClick={() => setCancelando(true)}>{t('Cancelar evento')}</V2Button>}
          </div>
        )}
        {ev.status === 'published' && temGente && <p className="text-xs text-gray-500">{t('Com gente confirmada, o evento não volta para rascunho: cancele dizendo o motivo, e quem ia é avisado.')}</p>}
        {cancelando && (
          <div className="space-y-3 rounded-2xl border border-gray-100 p-4">
            <V2Field label={t('Motivo do cancelamento')} htmlFor="pe-cancel" hint={t('Quem ia e quem foi convidado recebe este motivo.')}>
              <V2Input id="pe-cancel" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} />
            </V2Field>
            <div className="flex justify-end gap-2">
              <V2Button type="button" variant="ghost" onClick={() => setCancelando(false)}>{t('Voltar')}</V2Button>
              <V2Button type="button" disabled={motivo.trim().length < 5 || acao.isPending} onClick={() => fazer('pe_cancel', { reason: motivo }, () => t('Evento cancelado.'), () => setCancelando(false))}>{t('Confirmar cancelamento')}</V2Button>
            </div>
          </div>
        )}
        {ev.status === 'cancelled' && <p className="text-sm text-gray-600">{t('Evento cancelado: {motivo}', { motivo: ev.cancel_reason || '—' })}</p>}
        {owner && !temGente && (
          excluindo ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-red-700">{t('Excluir apaga o evento e a lista de convidados. Não tem volta.')}</span>
              <V2Button type="button" variant="ghost" onClick={() => setExcluindo(false)}>{t('Voltar')}</V2Button>
              <V2Button type="button" disabled={acao.isPending} onClick={() => fazer('pe_delete', {}, () => t('Evento excluído.'), () => navigate('/eventos?aba=meus'))}>{t('Excluir de vez')}</V2Button>
            </div>
          ) : <V2Button type="button" variant="ghost" size="sm" onClick={() => setExcluindo(true)}>{t('Excluir evento')}</V2Button>
        )}
        {podeDuplicar && (
          <div className="border-t border-gray-100 pt-4">
            <V2Button type="button" variant="secondary" size="sm" onClick={() => setDuplicando(true)}><Copy className="h-4 w-4" aria-hidden="true" /> {t('Duplicar evento')}</V2Button>
            <p className="mt-1 text-xs text-gray-500">{t('Para a próxima edição: leva os ajustes, não a lista nem os pagamentos.')}</p>
          </div>
        )}
      </V2Surface>
      {duplicando && (
        <Suspense fallback={null}>
          <PersonEventDuplicateDialog ev={ev} open={duplicando} onClose={() => setDuplicando(false)} />
        </Suspense>
      )}
      <Suspense fallback={null}>
        <EventToolsCard event={ev} kind="person_event" abas={abas} onGo={onGo} />
      </Suspense>
      {escolhaDeAbas && (
        <Suspense fallback={null}>
          <EventTabsChoice
            alvo={{ kind: 'person_event', id: ev.id }} abas={escolhaDeAbas.todas} off={escolhaDeAbas.off} keep={escolhaDeAbas.keep}
            rotuloDe={(a) => t(ABAS[a].label)}
          />
        </Suspense>
      )}
      <V2Surface>
        <h2 className="mb-4 text-lg font-black text-ink">{t('Dados do evento')}</h2>
        <PersonEventForm
          key={ev.updated_ms || ev.id}
          inicial={ev}
          enviando={acao.isPending}
          rotulo={t('Salvar')}
          onSubmit={(d) => acao.mutate({ action: 'pe_update', id: ev.id, ...d }, { onSuccess: () => toast.success(t('Evento salvo.')), onError: (e) => erro(e, t('Não foi possível salvar.')) })}
        />
      </V2Surface>
    </div>
  );
}

function Participantes({ ev }) {
  const q = usePersonEventPeople(ev.id);
  const acao = usePersonEventAction();
  const [escolhidos, setEscolhidos] = useState([]);
  const lista = useMemo(() => [...(q.data || [])].sort((a, b) => String(a.name).localeCompare(String(b.name))), [q.data]);
  const jaNaLista = useMemo(() => new Map(lista.map((p) => [p.uid, t('Já está na lista')])), [lista]);

  const convidar = () => acao.mutate({ action: 'pe_invite', id: ev.id, uids: escolhidos.map((p) => p.user_id || p.uid || p.id) }, {
    onSuccess: (r) => { toast.success(t('{n} convidados.', { n: r.invited })); setEscolhidos([]); },
    onError: (e) => erro(e, t('Não foi possível convidar.')),
  });
  const tirar = (uid) => acao.mutate({ action: 'pe_remove', id: ev.id, uid }, { onError: (e) => erro(e, t('Não foi possível tirar da lista.')) });
  const linkOn = useFeatureFlag(FEATURE_FLAG.EVENT_INVITE_LINKS);

  return (
    <div className="space-y-6">
      {linkOn && (
        <V2Surface className="space-y-3" data-dica="evento-link-convite">
          <h2 className="text-lg font-black text-ink">{t('Convite por link')}</h2>
          {ev.status === 'published' && !ev.hidden
            ? <Suspense fallback={<V2Skeleton className="h-20 rounded-3xl" />}><EventInviteLinkPanel alvo={{ kind: 'person_event', id: ev.id }} title={ev.title} /></Suspense>
            : <p className="text-sm text-gray-600">{t('O link fica disponível depois que o evento é publicado.')}</p>}
        </V2Surface>
      )}
      <V2Surface className="space-y-4">
        <h2 className="text-lg font-black text-ink">{t('Convidar pessoas')}</h2>
        <p className="text-sm text-gray-600">
          {ev.status === 'draft' ? t('O convite fica guardado e o aviso sai quando você publicar.') : t('Cada pessoa convidada recebe um aviso com o link do evento.')}
          {ev.visibility === 'invite' && ` ${t('Este evento é só para convidados: quem não está na lista não vê.')}`}
        </p>
        <PersonPicker multiple selecionados={escolhidos} onChange={setEscolhidos} excluir={jaNaLista} max={MAX_CONVITE} diretorio="todos" />
        <div className="flex justify-end">
          <V2Button type="button" disabled={!escolhidos.length || acao.isPending || ev.status === 'cancelled'} onClick={convidar}>{t('Convidar {n}', { n: escolhidos.length })}</V2Button>
        </div>
      </V2Surface>
      <V2Surface>
        <h2 className="mb-3 text-lg font-black text-ink">{t('Lista ({n})', { n: lista.length })}</h2>
        {q.isLoading ? <V2Skeleton className="h-32" />
          : q.isError ? <V2ErrorState inline title={t('Não foi possível carregar a lista')} onRetry={() => q.refetch()} />
            : lista.length === 0 ? <V2EmptyState icon={Users} title={t('Ninguém na lista ainda')} description={t('Convide pessoas ou publique o evento para as pessoas responderem.')} />
              : (
                <ul className="divide-y divide-gray-100">
                  {lista.map((p) => (
                    <li key={p.uid} className="flex items-center justify-between gap-3 py-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <V2Avatar name={p.name} photoUrl={p.photo} size="sm" />
                        <span className="truncate text-sm font-semibold text-ink">{p.name}</span>
                        <V2Badge tone={p.status === 'going' ? 'green' : 'neutral'}>{t(SITUACAO[p.status] || '')}</V2Badge>
                      </div>
                      <V2Button type="button" variant="ghost" size="sm" disabled={acao.isPending} onClick={() => tirar(p.uid)}>{t('Tirar da lista')}</V2Button>
                    </li>
                  ))}
                </ul>
              )}
      </V2Surface>
    </div>
  );
}

function Pagina({ ev }) {
  const acao = usePersonEventAction();
  const [cor, setCor] = useState(ev.page?.color || '');
  const [mostrar, setMostrar] = useState(ev.page?.show_people !== false);
  const salvar = () => acao.mutate({ action: 'pe_update', id: ev.id, event: { page: { color: cor, show_people: mostrar } } }, {
    onSuccess: () => toast.success(t('Página salva.')),
    onError: (e) => erro(e, t('Não foi possível salvar.')),
  });
  return (
    <V2Surface className="space-y-5" data-dica="evento-pagina">
      <h2 className="text-lg font-black text-ink">{t('Como a página aparece')}</h2>
      <V2Field label={t('Cor do evento')} htmlFor="pe-cor" hint={t('A faixa no topo da página.')}>
        <div className="flex items-center gap-3">
          <input id="pe-cor" type="color" value={cor || '#c8ff00'} onChange={(e) => setCor(e.target.value)} className="h-11 w-16 cursor-pointer rounded-xl border border-gray-100" />
          {cor && <V2Button type="button" variant="ghost" size="sm" onClick={() => setCor('')}>{t('Usar a cor padrão')}</V2Button>}
        </div>
      </V2Field>
      <V2Toggle id="pe-mostrar" checked={mostrar} onChange={setMostrar} label={t('Mostrar quem vai')} hint={t('Desligado, só a organização vê a lista; a página mostra só o número.')} />
      <div className="flex justify-end">
        <V2Button type="button" disabled={acao.isPending} onClick={salvar}>{t('Salvar')}</V2Button>
      </div>
    </V2Surface>
  );
}
