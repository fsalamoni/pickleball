/**
 * Telao — Modo Telão/TV do torneio.
 *
 * Página pública em tela cheia (fundo escuro, tipografia grande) para exibir num
 * telão durante o evento: jogos em andamento, próximos chamados e resultados
 * recentes. Atualiza sozinha (refetch periódico). Rota /torneios/:id/telao.
 *
 * ⚠️ Esta tela tem a MESMA exposição do telão do dia de jogo — horas numa TV na
 * beira da quadra, atualizando sozinha —, e por isso segue exatamente as mesmas
 * três regras (ver `docs/14-DIA-DE-JOGO-TELAO.md`):
 *
 * 1. **Falha de atualização não apaga o painel.** Numa atualização de fundo o
 *    React Query MANTÉM o dado e só marca `isError`; decidir por `isError` cru
 *    substituiria o quadro inteiro por um aviso, na frente de todo mundo, com o
 *    estado bom ainda na memória.
 * 2. **Continuar mostrando não pode virar mentir.** Passada a tolerância, o
 *    painel DIZ há quanto tempo está parado e o pulso "ao vivo" para de pulsar.
 * 3. **A tela não apaga sozinha.** Sem `wakeLock` o tablet dorme em 30 s–2 min
 *    e alguém precisa cutucá-lo a noite inteira.
 */

import React, { useMemo } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Radio, Clock, CheckCircle2, MapPin, WifiOff, Sun, Play } from 'lucide-react';
import { telaoConnectionState } from '@/modules/games/domain/telaoConnection';
import { useWakeLock } from '@/core/lib/useWakeLock';
import { useRelogio } from '@/core/lib/useRelogio';
import { categorizeBoardMatches } from '@/modules/tournament/domain/tournamentBoard';
import { buildTournamentTelaoSlides } from '@/modules/tournament/domain/telaoSlides';
import { useTournamentTelao } from '@/modules/tournament/hooks/useTournamentTelao';
import { TELAO_SLIDE_KINDS, slidesOfKinds } from '@/core/domain/telaoRotation';
import { TournamentTelaoLines } from '@/v2/components/linecall/TelaoLineTicker';
import TelaoRotativo from '@/v2/components/telao/TelaoRotativo';
import TournamentTelaoSlide from '@/v2/components/telao/TournamentTelaoSlide';
import { useTelaoRotation } from '@/v2/components/telao/useTelaoRotation';
import { courtLabel, scoreText, timeText, telaoSlideLabel } from '@/v2/components/telao/telaoFormat';
import { t, tn } from '@/core/i18n';
import ExceptionBadge from '@/modules/tournament/components/ExceptionBadge';
import SponsorsStrip from '@/v2/components/sponsors/SponsorsStrip';
import { courtSponsor } from '@/core/domain/sponsors';

/** O telão de um torneio só não tem dia de jogo para rodar. */
const KINDS_DO_TORNEIO = TELAO_SLIDE_KINDS.filter((k) => k !== 'dia_de_jogo');

// `tournamentId` por prop: o telão do EVENTO de clube monta este telão por
// dentro (docs/59 §12); pela rota, vem da URL. Montado por dentro, o modo que
// roda as telas é o do EVENTO — este fica no painel de sempre.
export default function Telao({ tournamentId: idDoEvento } = {}) {
  const params = useParams();
  const tournamentId = idDoEvento || params.tournamentId;
  const embutido = Boolean(idDoEvento);

  const { settings, setSettings, link } = useTelaoRotation(`telao:torneio:${tournamentId}`);
  const rodando = !embutido && settings.on;
  const { data, isLoading, isError, dataUpdatedAt } = useTournamentTelao(tournamentId, { standings: rodando });

  const { hora, ms: agoraMs } = useRelogio();
  // A janela dos próximos (docs/14 §6.2) vale também no painel de sempre.
  const board = useMemo(
    () => categorizeBoardMatches(data?.matches || [], { now: agoraMs, windowMinutes: settings.window }),
    [data, agoraMs, settings.window],
  );
  const slides = useMemo(
    () => (rodando
      ? slidesOfKinds(buildTournamentTelaoSlides(data, { now: agoraMs, windowMinutes: settings.window }), settings.kinds)
      : []),
    [rodando, data, settings.kinds, settings.window, agoraMs],
  );
  const { suportado: podeManterAcesa, ativo: telaAcesa } = useWakeLock(true);
  // A quadra que leva o nome de um patrocinador (docs/65 §5.3).
  const quadraDe = (m) => courtSponsor(data?.tournament, m.court_index || m.court);

  // ⚠️ A decisão sai do domínio, não de `isError` cru: com o quadro em mãos a
  // falha de um ciclo NÃO apaga o telão — ela só passa a ser dita.
  const conexao = telaoConnectionState({
    isError,
    hasData: !!data?.tournament,
    dataUpdatedAt,
    now: agoraMs,
  });

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ink text-2xl text-white/50">
        {t('Carregando o torneio…')}
      </div>
    );
  }

  if (!conexao.showBoard) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-ink px-6 text-center">
        <p className="text-2xl font-bold text-white">
          {isError ? t('Não foi possível carregar o torneio') : t('Torneio não encontrado')}
        </p>
        <p className="max-w-md text-lg text-white/50">
          {isError
            ? t('A conexão falhou. O telão volta sozinho assim que a rede voltar.')
            : t('Confira o link recebido — ele pode apontar para um torneio removido.')}
        </p>
        <Link
          to={`/p/${tournamentId}`}
          className="rounded-full bg-acid px-5 py-2.5 font-bold text-ink"
        >
          {t('Ver a página do torneio')}
        </Link>
      </div>
    );
  }

  if (rodando) {
    return (
      <>
        <TelaoRotativo
          titulo={data.tournament.name}
          slides={slides}
          settings={settings}
          onChangeSettings={setSettings}
          onStop={() => setSettings({ on: false })}
          link={link}
          conexao={conexao}
          kinds={KINDS_DO_TORNEIO}
          labelOf={telaoSlideLabel}
          vazioTexto={t('Ainda não há jogos para mostrar. O telão começa a rodar sozinho assim que houver.')}
          renderSlide={(s) => <TournamentTelaoSlide slide={s} board={data} />}
        />
        <TournamentTelaoLines tournamentId={tournamentId} />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-ink text-white">
      <div className="mx-auto max-w-[1600px] px-8 py-6">
        {/* ⚠️ Dado velho apresentado como ao vivo manda alguém para a quadra
            errada: é pelo telão que as pessoas sabem quando são chamadas. */}
        {conexao.mode === 'stale' && (
          <div
            role="status"
            className="mb-4 flex items-center justify-center gap-2 rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-2 text-center text-lg font-bold text-amber-200"
          >
            <WifiOff aria-hidden="true" className="h-5 w-5 shrink-0" />
            {conexao.label}
          </div>
        )}

        <header className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
          <div className="min-w-0">
            <h1 className="truncate font-display text-4xl font-bold text-acid">
              {data.tournament.name}
            </h1>
            <p className="mt-1 text-lg text-gray-300">{t('Acompanhe os jogos ao vivo')}</p>
          </div>

          <div className="ml-auto flex items-center gap-4">
            <div className="text-right">
              <div className="font-display text-3xl font-black tabular-nums text-white">{hora}</div>
              {/* A tela acesa é promessa que o navegador pode recusar. Só se
                  anuncia o que está valendo — prometer e não cumprir faz alguém
                  deixar o tablet sozinho e voltar para uma tela preta. */}
              {podeManterAcesa && telaAcesa && (
                <div className="flex items-center justify-end gap-1.5 text-xs text-white/40">
                  <Sun aria-hidden="true" className="h-3.5 w-3.5" /> {t('Tela sempre acesa')}
                </div>
              )}
            </div>
            <div
              className={`flex items-center gap-2 text-sm ${
                conexao.mode === 'stale' ? 'text-amber-300' : 'text-gray-400'}`}
            >
              {/* ⚠️ O pulso diz "ao vivo". Mantê-lo pulsando com o dado parado
                  é a própria mentira que este bloco veio tirar da tela. */}
              <Radio
                aria-hidden="true"
                className={`h-5 w-5 ${
                  conexao.mode === 'stale' ? 'text-amber-300' : 'animate-pulse text-acid'}`}
              />
              {conexao.mode === 'stale' ? t('Sem conexão') : t('Atualiza automaticamente')}
            </div>
          </div>
        </header>

        <div className="grid gap-6 lg:grid-cols-3">
            {/* Em andamento */}
            <section className="lg:col-span-2">
              <h2 className="mb-3 flex items-center gap-2 text-xl font-bold text-acid">
                <Radio className="h-5 w-5" /> {t('Em andamento ({n})', { n: board.inProgress.length })}
              </h2>
              {board.inProgress.length === 0 ? (
                <p className="rounded-2xl border border-white/10 bg-white/5 p-6 text-lg text-gray-400">{t('Nenhum jogo em andamento.')}</p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {board.inProgress.map((m) => (
                    <div key={m.id} className="rounded-3xl border border-acid/30 bg-white/5 p-5">
                      <div className="mb-2 flex items-center justify-between text-sm text-gray-400">
                        <span className="flex items-center gap-2">
                          {m.modality_name}
                          {m.group && <span className="rounded-full bg-white/10 px-2 py-0.5 text-xs font-semibold text-acid">{m.group}</span>}
                          <ExceptionBadge match={m} />
                        </span>
                        {m.court && <span className="flex items-center gap-1"><MapPin className="h-4 w-4" /> {courtLabel(m)}{quadraDe(m) && (quadraDe(m).logo_url ? <img src={quadraDe(m).logo_url} alt={quadraDe(m).name} className="ml-1 h-6 max-w-[5rem] rounded bg-white object-contain px-1" /> : ` · ${quadraDe(m).name}`)}</span>}
                      </div>
                      <div className="space-y-1 text-2xl font-bold">
                        <div className="truncate">{m.side_a_label}</div>
                        <div className="truncate text-gray-300">{m.side_b_label}</div>
                      </div>
                      <div className="mt-2 font-display text-3xl font-bold text-acid">{scoreText(m)}</div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Próximos + Recentes */}
            <aside className="space-y-6">
              <section>
                <h2 className="mb-3 flex items-center gap-2 text-xl font-bold text-white">
                  <Clock className="h-5 w-5" /> {t('Próximos')}
                </h2>
                <div className="space-y-2">
                  {board.upcoming.length === 0 && board.later === 0 ? (
                    <p className="text-gray-500">{t('Sem próximos jogos.')}</p>
                  ) : board.upcoming.map((m) => (
                    <div key={m.id} className="rounded-2xl border border-white/10 bg-white/5 p-3">
                      <div className="flex items-center justify-between text-xs text-gray-400">
                        <span className="flex items-center gap-1.5">
                          {m.modality_name}
                          {m.group && <span className="rounded-full bg-white/10 px-1.5 py-0.5 font-semibold text-acid">{m.group}</span>}
                          <ExceptionBadge match={m} />
                        </span>
                        <span>{m.court ? courtLabel(m) : ''} {timeText(m.scheduled_at)}</span>
                      </div>
                      <div className="mt-1 truncate text-lg font-semibold">{m.side_a_label}</div>
                      <div className="truncate text-lg text-gray-300">{m.side_b_label}</div>
                    </div>
                  ))}
                  {board.later > 0 && (
                    <p className="text-sm text-gray-400">
                      {board.laterFrom
                        ? tn(board.later, 'Mais {n} jogo a partir das {hora}.', 'Mais {n} jogos a partir das {hora}.', { hora: timeText(board.laterFrom) })
                        : tn(board.later, 'Mais {n} jogo sem horário definido.', 'Mais {n} jogos sem horário definido.')}
                    </p>
                  )}
                </div>
              </section>

              <section>
                <h2 className="mb-3 flex items-center gap-2 text-xl font-bold text-white">
                  <CheckCircle2 className="h-5 w-5" /> {t('Resultados recentes')}
                </h2>
                <div className="space-y-2">
                  {board.recent.length === 0 ? (
                    <p className="text-gray-500">{t('Sem resultados ainda.')}</p>
                  ) : board.recent.map((m) => (
                    <div key={m.id} className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/5 p-3">
                      <div className="min-w-0">
                        {m.group && <div className="mb-0.5 text-[11px] font-semibold uppercase tracking-wide text-acid/80">{m.group}</div>}
                        <ExceptionBadge match={m} className="mb-0.5" />
                        <div className="truncate text-base font-semibold">{m.side_a_label}</div>
                        <div className="truncate text-base text-gray-300">{m.side_b_label}</div>
                      </div>
                      <div className="ml-3 shrink-0 font-display text-xl font-bold text-acid">
                        {m.status === 'walkover' ? t('WO') : scoreText(m)}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </aside>
        </div>
        {/* Os patrocinadores do evento (docs/65 §5.3); sem nenhum, nada aparece. */}
        <SponsorsStrip doc={data.tournament} variant="telao" className="mt-6 border-t border-white/10 pt-4" />
      </div>
      {/* O último lance das câmeras de cada quadra (flag `line_control`). */}
      <TournamentTelaoLines tournamentId={tournamentId} />
      {/* Rodar as telas (docs/14 §6). Montado no evento, quem roda é o evento. */}
      {!embutido && (
        <button
          type="button"
          onClick={() => setSettings({ on: true })}
          className="fixed bottom-3 right-3 z-40 inline-flex min-h-11 items-center gap-1.5 rounded-full border border-white/10 bg-black/70 px-4 text-sm font-semibold text-white/70 opacity-70 backdrop-blur transition-opacity hover:text-white hover:opacity-100 focus-visible:opacity-100 print:hidden"
        >
          <Play className="h-4 w-4" aria-hidden="true" /> {t('Rodar as telas')}
        </button>
      )}
    </div>
  );
}
