/**
 * TELÃO DO EVENTO DE CLUBE (docs/59 §12, flag `event_games`).
 *
 * Uma TV para o evento inteiro, de dois jeitos:
 *
 * - **Telas fixas** (o padrão): o telão do TORNEIO do evento e o de cada DIA
 *   DE JOGO — os MESMOS telões da plataforma, montados por dentro — com uma
 *   barra para trocar. Abre no dia de jogo de hoje; sem ele, no torneio.
 * - **Rodando as telas** (docs/59 §12.1): uma tela por vez, trocando pelo
 *   tempo escolhido — jogos em andamento, próximos, resultados, classificação
 *   dos grupos e a chave de cada fase das modalidades, e o telão de cada dia
 *   de jogo de HOJE. Tela vazia é pulada. A escolha (ligado, tempo, tipos de
 *   tela) vai na URL e no navegador — nada no banco.
 *
 * Fica fora do V2Layout (tela cheia), no claro de sempre (`AparenciaClara`)
 * e com o boundary que se recupera sozinho (`unattended`), como os outros.
 */
import React, { lazy, Suspense, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Play, Swords, Trophy } from 'lucide-react';
import { useClubEvent, useEventDates } from '@/modules/clubs/hooks/useClubs';
import { useEventTournament } from '@/modules/events/hooks/useEventGames';
import { eventTelaoScreens, eventTelaoPlaylist } from '@/modules/events/domain/eventGames';
import { useTournamentTelao } from '@/modules/tournament/hooks/useTournamentTelao';
import { buildTournamentTelaoSlides, tournamentAgendaRows } from '@/modules/tournament/domain/telaoSlides';
import { telaoConnectionState } from '@/modules/games/domain/telaoConnection';
import { slidesOfKinds } from '@/core/domain/telaoRotation';
import { useRelogio } from '@/core/lib/useRelogio';
import TelaoRotativo from '@/v2/components/telao/TelaoRotativo';
import TournamentTelaoSlide from '@/v2/components/telao/TournamentTelaoSlide';
import { telaoSlideLabel } from '@/v2/components/telao/telaoFormat';
import { useTelaoRotation } from '@/v2/components/telao/useTelaoRotation';
import { V2ErrorState } from '@/v2/ui/primitives';
import { cn } from '@/core/lib/utils';
import { t, fmtData } from '@/core/i18n';

const TournamentTelao = lazy(() => import('@/pages/Telao'));
const GameDayTelao = lazy(() => import('@/v2/pages/V2GameDayTelao'));

function TelaCheia({ children }) {
  return <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-ink px-6 text-center text-white">{children}</div>;
}

function rotulo(screen) {
  if (screen.kind === 'tournament') return t('Torneio');
  const quando = screen.at != null ? fmtData(new Date(screen.at), { weekday: 'short', day: '2-digit', month: '2-digit' }) : '';
  return quando ? t('Dia de jogo · {quando}', { quando }) : t('Dia de jogo');
}

const carregandoTela = <TelaCheia><p className="text-2xl text-white/50">{t('Carregando…')}</p></TelaCheia>;

export default function V2EventTelao() {
  const { clubId, eventId } = useParams();
  const evento = useClubEvent(eventId);
  const datas = useEventDates(eventId);
  const torneio = useEventTournament(evento.data || null, { enabled: Boolean(evento.data) });
  const { screens, initial } = useMemo(
    () => eventTelaoScreens({ tournament: torneio.tournament, dates: datas.data || [] }),
    [torneio.tournament, datas.data],
  );
  const [escolhida, setEscolhida] = useState(null);
  const indice = escolhida == null ? initial : Math.min(escolhida, Math.max(0, screens.length - 1));

  // ── Rodando as telas ──────────────────────────────────────────────────
  const { settings, setSettings, link } = useTelaoRotation(`telao:evento:${eventId}`);
  const tournamentId = torneio.tournament?.id || null;
  const quadro = useTournamentTelao(tournamentId, { standings: true, enabled: settings.on });
  const { ms: agora } = useRelogio();
  const slides = useMemo(() => slidesOfKinds(eventTelaoPlaylist({
    tournamentSlides: buildTournamentTelaoSlides(quadro.data, { now: agora, windowMinutes: settings.window, agenda: false }),
    agendaRows: tournamentAgendaRows(quadro.data),
    screens,
    now: agora,
  }), settings.kinds), [quadro.data, screens, settings.kinds, settings.window, agora]);

  const voltar = `/clubes/${clubId}/eventos/${eventId}`;
  const carregando = evento.isLoading || datas.isLoading || (Boolean(evento.data) && torneio.isLoading);
  if (carregando) {
    return <TelaCheia><p className="text-2xl text-white/50">{t('Carregando o evento…')}</p></TelaCheia>;
  }
  if (evento.isError || datas.isError || torneio.isError || !evento.data) {
    return (
      <TelaCheia>
        <div className="w-full max-w-lg rounded-3xl bg-white p-6 text-ink">
          <V2ErrorState
            title={t('Não foi possível abrir o telão do evento')}
            description={t('A conexão falhou ou você não tem acesso a este evento.')}
            onRetry={() => { evento.refetch(); datas.refetch(); torneio.refetch(); }}
          />
        </div>
        <Link to={voltar} className="text-sm font-semibold text-white/70 underline">{t('Voltar ao evento')}</Link>
      </TelaCheia>
    );
  }
  if (screens.length === 0) {
    return (
      <TelaCheia>
        <h1 className="font-display text-3xl font-bold">{evento.data.title}</h1>
        <p className="max-w-md text-lg text-white/70">{t('Este evento ainda não tem dias de jogo nem modalidades de torneio para mostrar.')}</p>
        <Link to={voltar} className="text-sm font-semibold text-acid underline">{t('Voltar ao evento')}</Link>
      </TelaCheia>
    );
  }

  if (settings.on) {
    if (tournamentId && quadro.isLoading) {
      return <TelaCheia><p className="text-2xl text-white/50">{t('Carregando os jogos do evento…')}</p></TelaCheia>;
    }
    // ⚠️ O torneio que não carregou não vira "não há jogos": é dito.
    const torneioFalhou = Boolean(tournamentId) && quadro.isError && !quadro.data;
    const conexao = torneioFalhou
      ? { mode: 'stale', label: t('Os jogos do torneio não carregaram. O telão tenta de novo sozinho.') }
      : telaoConnectionState({ isError: quadro.isError, hasData: Boolean(quadro.data), dataUpdatedAt: quadro.dataUpdatedAt, now: agora });
    return (
      <TelaoRotativo
        titulo={evento.data.title}
        slides={slides}
        settings={settings}
        onChangeSettings={setSettings}
        onStop={() => setSettings({ on: false })}
        link={link}
        conexao={conexao}
        labelOf={telaoSlideLabel}
        vazioTexto={t('Ainda não há jogos para mostrar. O telão começa a rodar sozinho assim que houver.')}
        isFull={(s) => s.kind === 'dia_de_jogo'}
        renderSlide={(s) => (s.kind === 'dia_de_jogo'
          ? <Suspense fallback={carregandoTela}><GameDayTelao key={s.key} gameDayId={s.id} /></Suspense>
          : <TournamentTelaoSlide slide={s} board={quadro.data} />)}
        vazio={torneioFalhou ? (
          <TelaCheia>
            <div className="w-full max-w-lg rounded-3xl bg-white p-6 text-ink">
              <V2ErrorState
                title={t('Os jogos do torneio não carregaram')}
                description={t('O telão tenta de novo sozinho assim que a rede voltar.')}
                onRetry={() => quadro.refetch()}
              />
            </div>
          </TelaCheia>
        ) : null}
      />
    );
  }

  // ── Telas fixas ───────────────────────────────────────────────────────
  const atual = screens[indice];
  return (
    <div className="relative min-h-screen bg-ink">
      <Suspense fallback={carregandoTela}>
        {atual.kind === 'tournament'
          ? <TournamentTelao key={atual.key} tournamentId={atual.id} />
          : <GameDayTelao key={atual.key} gameDayId={atual.id} />}
      </Suspense>

      <nav
        aria-label={t('Telas do evento')}
        className="fixed inset-x-0 bottom-3 z-50 mx-auto flex w-fit max-w-[calc(100vw-2rem)] flex-wrap items-center justify-center gap-1.5 rounded-full border border-white/10 bg-black/70 p-1.5 shadow-lg backdrop-blur print:hidden"
      >
        {screens.length > 1 && screens.map((s, i) => {
          const Icon = s.kind === 'tournament' ? Trophy : Swords;
          return (
            <button type="button"
              key={s.key}
              aria-current={i === indice ? 'true' : undefined}
              onClick={() => setEscolhida(i)}
              className={cn(
                'inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold transition-colors',
                i === indice ? 'bg-acid text-ink' : 'text-white/80 hover:bg-white/10 hover:text-white',
              )}
            >
              <Icon className="h-4 w-4" aria-hidden="true" /> {rotulo(s)}
            </button>
          );
        })}
        <button type="button"
          onClick={() => setSettings({ on: true })}
          data-dica="evento-telao-rodar"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-white/80 hover:bg-white/10 hover:text-white"
        >
          <Play className="h-4 w-4" aria-hidden="true" /> {t('Rodar as telas')}
        </button>
      </nav>
    </div>
  );
}
