/**
 * TELÃO DO EVENTO DE CLUBE (docs/59 §12, flag `event_games`).
 *
 * Uma TV para o evento inteiro: o telão do TORNEIO do evento (todas as
 * modalidades, jogos em quadra, próximos e resultados) e o telão de cada DIA
 * DE JOGO do evento — os MESMOS telões da plataforma, montados por dentro,
 * com uma barra para trocar de tela (ou alternar sozinho). Abre no dia de
 * jogo de hoje; sem ele, no torneio.
 *
 * Fica fora do V2Layout (tela cheia), no claro de sempre (`AparenciaClara`)
 * e com o boundary que se recupera sozinho (`unattended`), como os outros.
 */
import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Pause, Play, Swords, Trophy } from 'lucide-react';
import { useClubEvent, useEventDates } from '@/modules/clubs/hooks/useClubs';
import { useEventTournament } from '@/modules/events/hooks/useEventGames';
import { eventTelaoScreens } from '@/modules/events/domain/eventGames';
import { V2ErrorState } from '@/v2/ui/primitives';
import { cn } from '@/core/lib/utils';
import { t, fmtData } from '@/core/i18n';

const TournamentTelao = lazy(() => import('@/pages/Telao'));
const GameDayTelao = lazy(() => import('@/v2/pages/V2GameDayTelao'));

/** Tempo de cada tela quando o telão alterna sozinho. */
const ALTERNAR_MS = 45_000;

function TelaCheia({ children }) {
  return <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-ink px-6 text-center text-white">{children}</div>;
}

function rotulo(screen) {
  if (screen.kind === 'tournament') return t('Torneio');
  const quando = screen.at != null ? fmtData(new Date(screen.at), { weekday: 'short', day: '2-digit', month: '2-digit' }) : '';
  return quando ? t('Dia de jogo · {quando}', { quando }) : t('Dia de jogo');
}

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
  const [alternar, setAlternar] = useState(false);
  const indice = escolhida == null ? initial : Math.min(escolhida, Math.max(0, screens.length - 1));

  useEffect(() => {
    if (!alternar || screens.length < 2) return undefined;
    const id = setInterval(() => setEscolhida((i) => ((i ?? initial) + 1) % screens.length), ALTERNAR_MS);
    return () => clearInterval(id);
  }, [alternar, screens.length, initial]);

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

  const atual = screens[indice];
  return (
    <div className="relative min-h-screen bg-ink">
      <Suspense fallback={<TelaCheia><p className="text-2xl text-white/50">{t('Carregando…')}</p></TelaCheia>}>
        {atual.kind === 'tournament'
          ? <TournamentTelao key={atual.key} tournamentId={atual.id} />
          : <GameDayTelao key={atual.key} gameDayId={atual.id} />}
      </Suspense>

      {screens.length > 1 && (
        <nav
          aria-label={t('Telas do evento')}
          className="fixed inset-x-0 bottom-3 z-50 mx-auto flex w-fit max-w-[calc(100vw-2rem)] flex-wrap items-center justify-center gap-1.5 rounded-full border border-white/10 bg-black/70 p-1.5 shadow-lg backdrop-blur print:hidden"
        >
          {screens.map((s, i) => {
            const Icon = s.kind === 'tournament' ? Trophy : Swords;
            return (
              <button
                key={s.key}
                type="button"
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
          <button
            type="button"
            aria-pressed={alternar}
            onClick={() => setAlternar((v) => !v)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-white/80 hover:bg-white/10 hover:text-white"
          >
            {alternar ? <Pause className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
            {alternar ? t('Parar de alternar') : t('Alternar sozinho')}
          </button>
        </nav>
      )}
    </div>
  );
}
