/**
 * `/convite/evento/:token` — o LINK DE CONVITE do evento (flag
 * `event_invite_links`, docs/59 §4), que chega pelo WhatsApp.
 *
 * Duas portas, um arquivo (carregado só nesta rota):
 *  - sem conta: mostra o evento (o servidor devolve o que o link mostra, sem
 *    login) e leva a criar a conta ou entrar, com `?next=` de volta a este
 *    link;
 *  - com conta: responde "vou / talvez / não vou" e, nas datas com dia de
 *    jogo, "vou jogar"; põe a data na agenda do celular (.ics) e abre o
 *    evento (a resposta faz da pessoa convidada, e as regras de sempre deixam
 *    ler o evento).
 *
 * Link vencido, desligado, trocado ou de evento apagado recebe a MESMA
 * mensagem: a resposta não serve de sonda.
 */
import React, { Suspense, lazy } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { CalendarDays, CalendarPlus, MapPin, PartyPopper, Swords } from 'lucide-react';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { useInviteAnswer, useInvitePeek } from '@/modules/events/hooks/useEventInvite';
import { eventDateParts } from '@/modules/events/domain/invite';
import EventAttendanceCard from '@/v2/components/events/EventAttendanceCard';
import { useLeaveGameDay } from '@/modules/games/hooks/useGameDays';
import { buildICS, brtDateTime, icsFilename } from '@/modules/tournament/domain/ics';
import { V2Badge, V2Button, V2ErrorState, V2Page, V2PageIntro, V2Skeleton, V2Surface } from '@/v2/ui/primitives';
import BrandMark from '@/v2/ui/BrandMark';
import { fmtData, t } from '@/core/i18n';
import PlaceMap from '@/v2/components/maps/PlaceMap';
import { placeOf, placeQuery } from '@/core/domain/maps';

// "Em que turno você joga?" — só quando a organização perguntou (docs/61 §12.5).
const EventTurnQuestion = lazy(() => import('@/v2/components/events/planner/EventTurnQuestion'));

const NEUTRO = () => t('Este convite não vale mais. Peça um link novo a quem convidou.');

function Icone() {
  return (
    <div className="flex h-14 w-14 items-center justify-center rounded-3xl bg-paper text-ink">
      <PartyPopper className="h-7 w-7" aria-hidden="true" />
    </div>
  );
}

/** Moldura de quem chega SEM login: a rota é desenhada fora do V2Layout. */
function ConviteMoldura({ children }) {
  return (
    <div className="v2-root min-h-screen bg-paper font-inter text-ink">
      <div className="mx-auto max-w-2xl px-4 py-10">
        <Link to="/" className="mb-8 inline-flex items-center gap-2.5 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-ink">
          <BrandMark className="h-8 w-auto" alt="" />
          <span className="font-display text-xl font-bold tracking-tight text-ink">PickleRush</span>
        </Link>
        {children}
      </div>
    </div>
  );
}

/** A data de um evento (`date` + `time`) por extenso; `null` sem data. */
function rotuloData(date, time) {
  const inicio = brtDateTime(date, time || '00:00');
  if (!inicio) return null;
  // O horário é o de Brasília, onde o evento acontece — não o do aparelho de quem abre
  // (com o celular em outro fuso, o "19:00" marcado aparecia como "22:00").
  const fuso = { timeZone: 'America/Sao_Paulo' };
  return time
    ? fmtData(inicio, { ...fuso, weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
    : fmtData(inicio, { ...fuso, weekday: 'short', day: '2-digit', month: 'short' });
}

/** Baixa o .ics de uma data (o celular oferece pôr na agenda). */
function baixarAgenda({ uid, title, date, time, location }) {
  const inicio = brtDateTime(date, time || '09:00');
  if (!inicio) return;
  const conteudo = buildICS({
    uid, start: inicio, end: new Date(inicio.getTime() + 3 * 60 * 60 * 1000), title, location, url: window.location.href,
  });
  if (!conteudo) return;
  const url = URL.createObjectURL(new Blob([conteudo], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = icsFilename(title);
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** O que o evento é: título, clube, quem convidou, local. */
function Cabecalho({ p }) {
  return (
    <div className="space-y-2 text-center">
      <p className="text-sm text-gray-600">
        {p.invited_by ? t('{nome} convidou você para', { nome: p.invited_by }) : t('Você foi convidado para')}
      </p>
      <h2 className="font-display text-2xl font-bold text-ink">{p.title}</h2>
      {p.club_name && <p className="text-sm font-semibold text-gray-600">{p.club_name}</p>}
      {p.kind === 'game_day' && rotuloData(p.date, p.time) && (
        <p className="inline-flex items-center gap-1.5 text-sm text-gray-600"><CalendarDays className="h-4 w-4" aria-hidden="true" /> {rotuloData(p.date, p.time)}</p>
      )}
      {p.kind === 'person_event' && p.starts_ms && (
        <p className="inline-flex items-center gap-1.5 text-sm text-gray-600"><CalendarDays className="h-4 w-4" aria-hidden="true" /> {fmtData(p.starts_ms, { timeZone: 'America/Sao_Paulo', weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</p>
      )}
      {p.location && <p className="flex items-center justify-center gap-1.5 text-sm text-gray-600"><MapPin className="h-4 w-4" aria-hidden="true" /> {p.location}</p>}
      {/* "Como chegar" para quem recebeu o convite, mesmo sem conta (docs/66). */}
      {p.location && <PlaceMap compact className="justify-center text-sm" query={placeQuery(placeOf(p.location))} />}
    </div>
  );
}

/** Quem ainda não entrou: vê o evento e vai ao login, voltando a este link. */
function SemConta({ token }) {
  const { pathname } = useLocation();
  const peek = useInvitePeek(token, '');
  const login = `/login?next=${encodeURIComponent(pathname)}`;
  let corpo;
  if (peek.isError) corpo = <V2ErrorState inline title={t('Não deu para abrir o convite')} description={peek.error?.message} onRetry={() => peek.refetch()} />;
  else if (!peek.isSuccess) corpo = <V2Skeleton lines={3} />;
  else if (!peek.data?.valid) {
    corpo = (
      <div className="flex flex-col items-center gap-4 text-center">
        <Icone />
        <p className="text-sm text-gray-600">{peek.data?.off ? t('Este link não está disponível agora.') : NEUTRO()}</p>
        <V2Button asChild variant="secondary"><Link to="/">{t('Ir para o PickleRush')}</Link></V2Button>
      </div>
    );
  } else {
    corpo = (
      <div className="flex flex-col items-center gap-4 text-center">
        <Icone />
        <Cabecalho p={peek.data} />
        <p className="text-sm text-gray-600">{t('Crie a sua conta (ou entre, se já tem) para responder se vai. Você volta direto para este convite.')}</p>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
          <V2Button asChild className="w-full sm:w-auto"><Link to={`${login}&modo=criar`}>{t('Criar conta')}</Link></V2Button>
          <V2Button asChild variant="secondary" className="w-full sm:w-auto"><Link to={login}>{t('Já tenho conta, entrar')}</Link></V2Button>
        </div>
        <p className="text-xs text-gray-500">{t('O PickleRush é a plataforma onde o evento é organizado. Criar a conta é grátis.')}</p>
      </div>
    );
  }
  return <ConviteMoldura><V2Surface>{corpo}</V2Surface></ConviteMoldura>;
}

/** Uma data do evento: "vou" / "não vou" (ou "vou jogar"), agenda e o dia de jogo. */
function DataDoEvento({ d, minha, titulo, token, onDone }) {
  const responder = useInviteAnswer(token);
  const sair = useLeaveGameDay();
  const partes = eventDateParts(d.date_time);
  const rotulo = partes ? rotuloData(partes.date, partes.time) : null;
  const ocupado = responder.isPending || sair.isPending;

  async function vou() {
    try {
      await responder.mutateAsync({ action: 'date_join', dateId: d.id, join: true });
      toast.success(d.game_day ? t('Você está no dia de jogo.') : t('Presença confirmada.'));
      onDone?.();
    } catch (err) {
      toast.error(err?.message || t('Não foi possível concluir. Tente de novo.'));
    }
  }
  async function naoVou() {
    try {
      // Quem já está no dia de jogo sai pelo caminho de sempre (os jogos dele seguem valendo).
      if (minha?.joined && d.game_day_id) await sair.mutateAsync(d.game_day_id);
      await responder.mutateAsync({ action: 'date_join', dateId: d.id, join: false });
      toast.success(t('Resposta registrada.'));
      onDone?.();
    } catch (err) {
      toast.error(err?.message || t('Não foi possível concluir. Tente de novo.'));
    }
  }

  const vai = minha?.rsvp === 'going';
  const naoVai = minha?.rsvp === 'not_going';
  return (
    <li className="space-y-3 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold text-ink">{rotulo || t('Data a definir')}</p>
          {d.location && <p className="text-xs text-gray-500">{d.location}</p>}
        </div>
        {d.game_day && <V2Badge tone="acid"><Swords className="h-3 w-3" aria-hidden="true" /> {t('Dia de jogo')}</V2Badge>}
      </div>
      <div className="flex flex-wrap gap-2">
        <V2Button type="button" size="sm" variant={vai ? 'primary' : 'ghost'} aria-pressed={vai} disabled={ocupado} onClick={vou}>
          {d.game_day ? t('Vou jogar') : t('Vou')}
        </V2Button>
        <V2Button type="button" size="sm" variant={naoVai ? 'primary' : 'ghost'} aria-pressed={naoVai} disabled={ocupado} onClick={naoVou}>
          {d.game_day ? t('Não vou jogar') : t('Não vou')}
        </V2Button>
        {partes && (
          <V2Button type="button" size="sm" variant="ghost" onClick={() => baixarAgenda({ uid: `evento-${d.id}@picklerush`, title: titulo, date: partes.date, time: partes.time, location: d.location })}>
            <CalendarPlus className="h-4 w-4" aria-hidden="true" /> {t('Pôr na agenda')}
          </V2Button>
        )}
        {minha?.joined && d.game_day_id && (
          <V2Button asChild size="sm" variant="secondary"><Link to={`/dia-de-jogo/${d.game_day_id}`}>{t('Abrir o dia de jogo')}</Link></V2Button>
        )}
      </div>
    </li>
  );
}

function ComConta({ token }) {
  const { user } = useAuth();
  const peek = useInvitePeek(token, user?.uid);
  const responder = useInviteAnswer(token);

  async function responderEvento(answer, party, selfCat) {
    try {
      const r = await responder.mutateAsync({ action: 'respond', answer, party, self_cat: selfCat });
      toast.success(r?.status === 'waitlist' ? t('Evento lotado: você entrou na lista de espera.')
        : answer === 'not_going' ? t('Resposta registrada. Obrigado por avisar.') : t('Resposta registrada.'));
    } catch (err) {
      toast.error(t(err?.message || 'Não foi possível concluir. Tente de novo.'));
    }
  }

  let corpo;
  if (peek.isError) {
    corpo = <V2ErrorState inline title={t('Não deu para abrir o convite')} description={peek.error?.message} onRetry={() => peek.refetch()} />;
  } else if (!peek.isSuccess) {
    corpo = <V2Skeleton lines={4} />;
  } else if (!peek.data?.valid) {
    corpo = (
      <div className="flex flex-col items-center gap-4 text-center">
        <Icone />
        <p className="text-sm text-gray-600">{peek.data?.off ? t('Este link não está disponível agora.') : NEUTRO()}</p>
        <V2Button asChild variant="secondary"><Link to="/">{t('Ir para o início')}</Link></V2Button>
      </div>
    );
  } else if (peek.data.kind === 'game_day') {
    const p = peek.data;
    const entrou = p.my?.joined;
    corpo = (
      <div className="flex flex-col items-center gap-4 text-center">
        <Icone />
        <Cabecalho p={p} />
        {p.my?.organizer && <p className="text-xs text-gray-500">{t('Este é o link do dia de jogo que você organiza.')}</p>}
        <div className="flex flex-wrap justify-center gap-2">
          {entrou ? (
            <V2Button asChild><Link to={`/dia-de-jogo/${p.game_day_id}`}>{t('Abrir o dia de jogo')}</Link></V2Button>
          ) : (
            <>
              <V2Button type="button" disabled={responder.isPending} onClick={() => responderEvento('going')}>
                {responder.isPending ? t('Entrando…') : t('Vou jogar')}
              </V2Button>
              {/* O link já deu a passagem: dá para olhar o dia antes de entrar. */}
              <V2Button asChild variant="secondary"><Link to={`/dia-de-jogo/${p.game_day_id}`}>{t('Ver o dia de jogo')}</Link></V2Button>
            </>
          )}
          {p.date && (
            <V2Button type="button" variant="ghost" onClick={() => baixarAgenda({ uid: `dia-${p.game_day_id}@picklerush`, title: p.title, date: p.date, time: p.time, location: p.location })}>
              <CalendarPlus className="h-4 w-4" aria-hidden="true" /> {t('Pôr na agenda')}
            </V2Button>
          )}
        </div>
        {entrou && <p className="text-sm text-gray-600">{t('Você está no dia de jogo. Para sair, abra o dia de jogo e toque em "Sair".')}</p>}
      </div>
    );
  } else if (peek.data.kind === 'person_event') {
    // O evento de qualquer pessoa (docs/65 §2.4): "Vou" ou "Não vou", sem datas nem acompanhantes.
    const p = peek.data;
    const status = p.my?.status;
    const link = `/eventos/${p.event_id}`;
    corpo = (
      <div className="flex flex-col items-center gap-4 text-center">
        <Icone />
        <Cabecalho p={p} />
        {p.my?.organizer ? (
          <p className="text-xs text-gray-500">{t('Este é o link do evento que você organiza.')}</p>
        ) : (
          <>
            {status === 'going' && <V2Badge tone="green">{t('Você vai')}</V2Badge>}
            {status !== 'going' && p.full && <p role="status" className="text-sm font-semibold text-amber-800">{t('As vagas acabaram.')}</p>}
            <div className="flex flex-wrap justify-center gap-2">
              {status !== 'going' && !p.full && (
                <V2Button type="button" disabled={responder.isPending} onClick={() => responderEvento('going')}>{t('Vou')}</V2Button>
              )}
              {status !== 'not_going' && (
                <V2Button type="button" variant="secondary" disabled={responder.isPending} onClick={() => responderEvento('not_going')}>{t('Não vou')}</V2Button>
              )}
            </div>
          </>
        )}
        {/* O link já deu a passagem: o evento abre mesmo antes de responder. */}
        <V2Button asChild variant="ghost"><Link to={link}>{t('Abrir o evento')}</Link></V2Button>
      </div>
    );
  } else {
    const p = peek.data;
    const status = p.my?.status;
    const vai = status === 'going' || status === 'maybe';
    corpo = (
      <div className="space-y-5">
        <div className="flex flex-col items-center gap-4">
          <Icone />
          <Cabecalho p={p} />
        </div>
        <section className="space-y-2" aria-labelledby="convite-pergunta">
          <h3 id="convite-pergunta" className="font-display text-base font-bold text-ink">{t('Você vai?')}</h3>
          <EventAttendanceCard seats={p.seats} myStatus={status} myParty={p.my?.party} mySelfCat={p.my?.self_cat} pending={responder.isPending} onAnswer={responderEvento}
            ocultar={user?.uid ? [user.uid] : []} />
        </section>
        {vai && p.event_id && <Suspense fallback={null}><EventTurnQuestion eventId={p.event_id} /></Suspense>}
        {vai && p.dates.length > 0 && (
          <section aria-labelledby="convite-datas">
            <h3 id="convite-datas" className="font-display text-base font-bold text-ink">
              {p.dates.some((d) => d.game_day) ? t('Em quais datas você vai (e joga)?') : t('Em quais datas você vai?')}
            </h3>
            <ul className="divide-y divide-gray-100">
              {p.dates.map((d) => (
                <DataDoEvento key={d.id} d={d} minha={p.my?.dates?.[d.id]} titulo={p.title} token={token} onDone={() => peek.refetch()} />
              ))}
            </ul>
          </section>
        )}
        {/* O link já deu a passagem: o evento abre mesmo antes de responder. */}
        {p.club_id && (
          <div className="flex justify-center">
            <V2Button asChild variant="secondary"><Link to={`/clubes/${p.club_id}/eventos/${p.event_id}`}>{t('Abrir o evento')}</Link></V2Button>
          </div>
        )}
        {p.my?.organizer && <p className="text-center text-xs text-gray-500">{t('Este é o link do evento que você organiza.')}</p>}
      </div>
    );
  }

  return (
    <V2Page className="space-y-6">
      <V2PageIntro title={t('Convite')} subtitle={t('Evento')} />
      <V2Surface>{corpo}</V2Surface>
    </V2Page>
  );
}

export default function V2EventInvite() {
  const { token } = useParams();
  const { isAuthenticated, isLoadingAuth } = useAuth();
  if (isLoadingAuth) return null;
  const tok = String(token || '');
  return isAuthenticated ? <ComConta token={tok} /> : <SemConta token={tok} />;
}
