/**
 * Telão do dia de jogo — ambiente de visualização para a SEGUNDA TELA.
 *
 * Página inteira, fundo escuro e tipografia grande, para abrir numa TV, num
 * notebook na mesa do organizador ou num tablet apoiado na beira da quadra e
 * ser lida de longe por todo mundo. Atualiza sozinha; ninguém precisa mexer.
 *
 * Rota: `/dia-de-jogo/:gameDayId/telao` (fora do V2Layout — sem menu, sem
 * cabeçalho da plataforma: a tela inteira é conteúdo).
 *
 * O painel muda conforme o formato, porque os dois modelos de dia de jogo
 * guardam coisas diferentes:
 *
 * | bloco                  | Americano / Mexicano / Rei da Quadra | Play |
 * |------------------------|--------------------------------------|------|
 * | Em quadra agora        | sim                                  | sim  |
 * | Próximos jogos         | as rodadas seguintes já sorteadas    | a previsão de quem entra, pela fila |
 * | Ordem de participação  | —                                    | sim  |
 * | Ranking do dia         | sim                                  | —    |
 * | Últimos resultados     | sim                                  | —    |
 *
 * **O Play não tem placar.** `finishPlayGame` apenas marca o jogo como
 * concluído e devolve os quatro à fila — nenhum resultado é gravado. Logo, no
 * Play não existem "últimos resultados" nem ranking do dia: mostrá-los seria
 * exibir traços numa tela que a sala inteira está olhando.
 *
 * ## Organizar do próprio telão (só o Play, só para quem organiza)
 *
 * Num Play, quem organiza fica de pé ao lado da quadra com o telão aberto — ter
 * de voltar para a outra tela a cada partida encerrada não faz sentido. Por
 * isso, para o CRIADOR do dia de jogo, o telão traz as mesmas ações da tela
 * normal: criar a próxima partida, criar jogo numa quadra livre, cancelar,
 * tirar alguém da partida clicando no nome — escolhendo entre deixá-lo
 * indisponível para aquela partida (entra o próximo da ordem) e substituí-lo
 * por um jogador escolhido na fila —, pausar/retomar a participação e
 * vincular ou desfazer dupla fixa.
 *
 * Para todo mundo que não é o criador, o telão continua sendo só leitura — é
 * uma tela pública, e ninguém que passa na frente dela pode mexer no dia de
 * jogo. As ações usam exatamente os mesmos hooks da tela normal; nada de regra
 * de negócio nova mora aqui.
 */

import { useCourtNumber, CourtNumbersContext } from '@/v2/components/games/courtNumbersContext';
import { courtNumberAt } from '@/core/domain/courtNumbers';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  Radio, Clock, Trophy, ListOrdered, CheckCircle2, ArrowLeft, Maximize2, Minimize2, Users,
  PlayCircle, Check, Pause, Link2, Unlink, Swords, Shuffle, WifiOff, Sun,
} from 'lucide-react';

import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog';
import { V2Button } from '@/v2/ui/primitives';
import { getGameDay, listGameDayParticipants, listGameDayGames } from '@/modules/games/services/gameDayService';
import { gameDayWhenText } from '@/modules/games/domain/gameDay';
import { useGameDayRoles } from '@/modules/games/hooks/useGameDayRoles';
import { buildGameDayBoard, sideNames, scoreText, winnerSide } from '@/modules/games/domain/gameDayBoard';
import { setsReady, setsText } from '@/modules/games/domain/gameSets';
import { piecesWord } from '@/core/domain/sportScoring';
import SetScoreEditor from '@/v2/components/games/SetScoreEditor';
import { DayScoringProvider, useDayScoring } from '@/modules/games/hooks/useDayScoring';
import {
  computePlayOrder, forecastPlayByCourt, freePlayCourts,
  PLAY_STATUS, PLAY_SLOTS, PLAY_GAME_STATUS, PAUSE_UNTIL_BACK, isPausedUntilBack,
} from '@/modules/games/domain/gamePlay';
import {
  buildPlayHistory, forecastPlayByCourtBalanced, applyPlayEntryOrder,
} from '@/modules/games/domain/playRotation.js';

import {
  useCreateNextPlayGame, useCreatePlayRound, useFinishPlayGame, useCancelPlayGame, useNoShowSwapPlayGame,
  useSetPlayParticipantSkip, useSetPlayParticipantPartner,
  useCreateNextAmericanoLiveGame, useCreateAmericanoLiveRound, useSubmitAmericanoLiveResult,
} from '@/modules/games/hooks/useGameDays';
import { SkipDialog, PartnerDialog, CourtPlayerDialog } from '@/v2/components/games/AthletePlayOrganizer';
import { computeGameDayLeaderboards } from '@/modules/clubs/domain/gameDayLeaderboard';
import {
  GAME_KIND, courtKindsFromGames, fillableCourts, gameKindOf, hasSinglesCourt, kindOfCourt, slotsForKind,
} from '@/modules/games/domain/gameKind';
import { GameKindBadge, GameKindToggle } from '@/v2/components/games/GameKindToggle';
import { useCourtKinds } from '@/v2/components/games/useCourtKinds';
import {
  GAME_DAY_FORMAT_LABELS, isAmericanoLiveFormat,
} from '@/modules/clubs/domain/gameDayFormats';
import { forecastAmericanoLiveMatches } from '@/modules/games/domain/americanoLive';
import { buildGroupedPlayView, courtHasMatch } from '@/modules/games/domain/playGroupsDraw';
import { usePlayGroupsContext } from '@/modules/games/hooks/usePlayGroups';
import { PlayGroupBadge, NoGroupBadge } from '@/v2/components/games/playGroups/PlayGroupBadge';
import { telaoConnectionState } from '@/modules/games/domain/telaoConnection';
import { useWakeLock } from '@/core/lib/useWakeLock';
import { useRelogio } from '@/core/lib/useRelogio';
import TelaoLineTicker from '@/v2/components/linecall/TelaoLineTicker';
import { t } from '@/core/i18n';
import { isDefaultSport, sportLabel, sportOf } from '@/core/domain/sports';

/** De quanto em quanto tempo o painel se atualiza sozinho. */
const REFRESH_MS = 15_000;

/**
 * Quantas partidas concluídas o telão do Americano aprimorado mostra. É um
 * telão, não um relatório: passar disso vira rolagem, e o histórico completo
 * está no painel do dia de jogo. O que passar aparece como contagem.
 */
const RECENTES_AO_VIVO = 12;

/* -------------------------------- helpers -------------------------------- */

/**
 * Tela cheia do navegador — numa TV, tirar a barra de endereço muda tudo.
 * A API não existe em todo navegador (iOS Safari, por exemplo): quando não
 * existe, o botão simplesmente não aparece.
 */
function useTelaCheia() {
  const [ativa, setAtiva] = useState(false);
  const suportada = typeof document !== 'undefined' && !!document.documentElement?.requestFullscreen;

  useEffect(() => {
    if (!suportada) return undefined;
    const onChange = () => setAtiva(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, [suportada]);

  const alternar = () => {
    try {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen();
    } catch {
      /* o navegador pode recusar sem gesto do usuário — ignorar é o certo */
    }
  };

  return { suportada, ativa, alternar };
}

/**
 * Nomes de um lado da partida.
 *
 * Duas variantes, e a diferença importa: no card grande a dupla vai empilhada
 * (há espaço e as linhas horizontais separam os dois lados). Nas listas
 * compactas ela vai numa LINHA SÓ, com os nomes unidos por "·" — quatro nomes
 * empilhados sem separação viram uma lista indistinguível, e quem olha de longe
 * não descobre quem joga contra quem.
 */
function Lado({ side, vencedor, variante = 'empilhado', onJogador = null }) {
  const nomes = sideNames(side);
  const cor = vencedor ? 'text-acid' : 'text-white';

  if (nomes.length === 0) {
    const vazio = variante === 'empilhado' ? 'text-2xl font-bold xl:text-3xl' : 'text-base font-semibold';
    return <div className={`${vazio} text-white/30`}>{t('A definir')}</div>;
  }

  if (variante === 'linha') {
    return (
      <div className={`truncate text-lg font-semibold leading-snug ${cor}`}>
        {nomes.join(' · ')}
      </div>
    );
  }

  // Com `onJogador`, cada nome vira botão: abre as opções da partida (deixar
  // indisponível ou substituir), igual à tela normal do Play.
  const jogadores = (side || []).filter((p) => p && typeof p === 'object' && p.name);
  if (onJogador && jogadores.length === nomes.length) {
    return (
      <div className={`text-2xl font-bold leading-tight xl:text-3xl ${cor}`}>
        {jogadores.map((p) => (
          <button
            key={p.id || p.name}
            type="button"
            onClick={() => onJogador(p)}
            title={t('Opções para {nome}: indisponível para esta partida ou substituir', { nome: p.name })}
            className="block max-w-full truncate rounded-lg px-1 text-left transition-colors hover:bg-white/10 hover:text-acid"
          >
            {p.name}
          </button>
        ))}
      </div>
    );
  }

  return (
    <div className={`text-2xl font-bold leading-tight xl:text-3xl ${cor}`}>
      {nomes.map((n) => <div key={n} className="truncate">{n}</div>)}
    </div>
  );
}

/** @param {React.ReactNode} [acoes] botões à direita do título (opcional). */
function Bloco({ icon: Icon, titulo, contagem, children, className = '', corpoClassName = '', acoes = null }) {
  return (
    <section className={className}>
      <h2 className="mb-3 flex flex-wrap items-center gap-2 text-lg font-bold uppercase tracking-wide text-white/60">
        <Icon aria-hidden="true" className="h-5 w-5" />
        {titulo}
        {contagem != null && <span className="text-white/30">({contagem})</span>}
        {acoes && <span className="ml-auto flex flex-wrap gap-2 normal-case tracking-normal">{acoes}</span>}
      </h2>
      <div className={corpoClassName}>{children}</div>
    </section>
  );
}

function Vazio({ children }) {
  return (
    <p className="rounded-3xl border border-white/10 bg-white/5 px-6 py-8 text-center text-lg text-white/40">
      {children}
    </p>
  );
}

/* ------------------------------ jogo em quadra ---------------------------- */

/**
 * @param {boolean} [props.comPlacar=true] O Play NÃO tem placar: `finishPlayGame`
 *   só marca o jogo como concluído. A trava é explícita em vez de confiar em
 *   `score_a` vir nulo — um dado ruim virando "0 × 0" numa tela que a sala
 *   inteira está olhando seria pior do que um erro discreto.
 */
function CardEmQuadra({ jogo, comPlacar = true, onJogador = null, acoes = null, grupo = null }) {
  const qn = useCourtNumber();
  const venc = comPlacar ? winnerSide(jogo) : null;
  const placar = comPlacar ? scoreText(jogo) : null;
  return (
    <div className="flex flex-col justify-center rounded-3xl border border-acid/30 bg-white/5 p-5 landscape:lg:min-h-[14rem] landscape:lg:max-h-[24rem] portrait:lg:min-h-[16rem] xl:p-6">
      <div className="mb-3 flex items-center justify-between">
        <span className="flex items-center gap-2">
          <span className="rounded-full bg-acid px-3 py-1 text-sm font-black text-ink">
            {jogo.court != null ? `QUADRA ${qn(jogo.court)}` : 'EM JOGO'}
          </span>
          <GameKindBadge kind={gameKindOf(jogo)} variant="dark" />
          {grupo && <PlayGroupBadge name={grupo.name} color={grupo.color} variant="dark" />}
        </span>
        {placar && <span className="font-display text-3xl font-black text-acid">{placar}</span>}
      </div>
      <Lado side={jogo.side_a} vencedor={venc === 'a'} onJogador={onJogador} />
      <div className="my-2 flex items-center gap-3">
        <span className="h-px flex-1 bg-white/10" />
        <span className="text-sm font-bold text-white/30">{t('VS')}</span>
        <span className="h-px flex-1 bg-white/10" />
      </div>
      <Lado side={jogo.side_b} vencedor={venc === 'b'} onJogador={onJogador} />
      {acoes && <div className="mt-4 flex flex-wrap gap-2">{acoes}</div>}
    </div>
  );
}

/** Botão do telão: escuro, e grande o bastante para o dedo numa TV/tablet. */
function BotaoTelao({ tone = 'ghost', onClick, disabled, title, children }) {
  const tons = {
    acid: 'bg-acid text-ink hover:bg-acid/90 disabled:bg-white/10 disabled:text-white/30',
    ghost: 'border border-white/20 text-white/70 hover:border-white/40 hover:text-white disabled:opacity-30',
    danger: 'border border-red-400/30 text-red-300/80 hover:border-red-400/60 hover:text-red-200 disabled:opacity-30',
  };
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-bold transition-colors disabled:cursor-not-allowed ${tons[tone]}`}
    >
      {children}
    </button>
  );
}

/**
 * Quadra sem jogo. No telão do Play ela não some da tela: quem organiza precisa
 * ver que há quadra vaga — e poder criar o jogo dali mesmo.
 */
function CardQuadraLivre({ court, acoes = null, kind = GAME_KIND.DOUBLES, onKind = null }) {
  const qn = useCourtNumber();
  return (
    <div className="flex flex-col justify-center rounded-3xl border border-dashed border-white/15 bg-white/[0.02] p-5 landscape:lg:min-h-[14rem] portrait:lg:min-h-[16rem] xl:p-6">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-white/10 px-3 py-1 text-sm font-black text-white/50">
          {t('QUADRA {n}', { n: qn(court) })}
        </span>
        {/* O tipo da próxima partida desta quadra: quem organiza escolhe; os
            demais só veem o selo quando é de simples. */}
        {onKind
          ? <GameKindToggle value={kind} onChange={onKind} variant="dark" label={t('Tipo de jogo da quadra {n}', { n: qn(court) })} />
          : <GameKindBadge kind={kind} variant="dark" />}
      </div>
      <p className="text-2xl font-bold text-white/30 xl:text-3xl">{t('Livre')}</p>
      {acoes && <div className="mt-4 flex flex-wrap gap-2">{acoes}</div>}
    </div>
  );
}

function LinhaJogo({ jogo, mostrarRodada }) {
  const qn = useCourtNumber();
  return (
    <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3">
      <div className="mb-1.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-white/40">
        {mostrarRodada && jogo.round != null && <span>{t('Rodada {n}', { n: jogo.round })}</span>}
        {jogo.court != null && <span>· {t('Quadra {n}', { n: qn(jogo.court) })}</span>}
      </div>
      <Lado side={jogo.side_a} variante="linha" />
      <div className="my-1 flex items-center gap-2">
        <span className="h-px flex-1 bg-white/10" />
        <span className="text-2xs font-bold text-white/30">{t('VS')}</span>
        <span className="h-px flex-1 bg-white/10" />
      </div>
      <Lado side={jogo.side_b} variante="linha" />
    </div>
  );
}

/**
 * Resultado já decidido: uma LINHA POR LADO, cada uma com o seu próprio placar
 * à direita. Assim não é preciso decifrar de que lado do "11 × 7" está cada
 * dupla — quem venceu está em destaque, com o número maior na mesma linha.
 */
function LinhaResultado({ jogo }) {
  const scoring = useDayScoring();
  const venc = winnerSide(jogo);
  const linha = (side, placar, ganhou) => (
    <div className="flex items-baseline justify-between gap-3">
      <div className="min-w-0 flex-1">
        <Lado side={side} vencedor={ganhou} variante="linha" />
      </div>
      <span className={`shrink-0 font-display text-2xl font-black tabular-nums ${ganhou ? 'text-acid' : 'text-white/40'}`}>
        {placar == null ? '—' : Number(placar)}
      </span>
    </div>
  );
  const detalhe = setsText(jogo);
  return (
    <div className="space-y-1 rounded-2xl border border-white/10 bg-white/5 px-4 py-3">
      {linha(jogo.side_a, jogo.score_a, venc === 'a')}
      {linha(jogo.side_b, jogo.score_b, venc === 'b')}
      {detalhe && <p className="text-right text-xs tabular-nums text-white/40">{piecesWord(scoring)} {detalhe}</p>}
    </div>
  );
}

/* ------------------------------ blocos laterais --------------------------- */

/** Jogadores por partida no Play — quantos formam a próxima chamada. */
const POR_JOGO = 4;

/**
 * A fila do Play. É o bloco mais consultado do telão: quem está esperando quer
 * saber duas coisas — a sua posição e se é a próxima a entrar.
 *
 * Quem está EM QUADRA ou PAUSADO aparece resumido numa linha só, não como
 * item da lista: os nomes de quem está jogando já estão, em letra grande, nos
 * cards de quadra ao lado — repeti-los aqui só empurraria a fila para baixo.
 */
function OrdemDeParticipacao({
  view, onAtleta = null, porJogo = POR_JOGO, grupos = null, proximosIds = null,
}) {
  const { order, inCourt, unavailable } = view;
  const total = order.length + inCourt.length + unavailable.length;
  if (total === 0) return <Vazio>{t('Ninguém na ordem ainda.')}</Vazio>;

  // Só faz sentido anunciar "entra a seguir" quando há gente suficiente para
  // formar uma partida; com 3 na fila, ninguém entra. Numa quadra de SIMPLES
  // a partida é de dois (Onda CF). COM grupos 4 na fila não quer dizer partida
  // (cada grupo tem a sua fila e as suas regras): quem entra a seguir é quem a
  // PREVISÃO põe em quadra, não os quatro primeiros da lista.
  const proximos = order.length >= porJogo ? porJogo : 0;
  const entraAseguir = (p, i) => (proximosIds ? proximosIds.has(p.id) : i < proximos);

  const linha = (p, destacado, numero) => {
    const classe = `flex w-full items-center gap-3 rounded-2xl border px-4 py-2.5 text-left ${
      destacado ? 'border-acid/40 bg-acid/10' : 'border-white/10 bg-white/5'
    } ${onAtleta ? 'transition-colors hover:border-white/40' : ''}`;
    const corpo = (
      <>
        <span className={`w-8 shrink-0 text-center font-display text-xl font-black ${destacado ? 'text-acid' : 'text-white/40'}`}>
          {numero}
        </span>
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <span className="truncate text-lg font-semibold text-white">{p.name}</span>
          {p.partner_id && <Link2 aria-hidden="true" className="h-4 w-4 shrink-0 text-blue-300" />}
        </span>
        {destacado && <span className="shrink-0 text-xs font-bold uppercase text-acid">{t('entra a seguir')}</span>}
      </>
    );
    return onAtleta
      ? (
        <button key={p.id} type="button" onClick={() => onAtleta(p)} className={classe} title={t('Ações de {nome}', { nome: p.name })}>
          {corpo}
        </button>
      )
      : <div key={p.id} className={classe}>{corpo}</div>;
  };

  // COM grupos a fila se parte em uma por grupo, cada uma com a sua numeração —
  // o "#2" de um grupo não compete com o "#2" de outro.
  const secoes = grupos
    ? [...grupos.groups.map((g) => ({ id: g.id, g })), { id: null, g: null }]
      .map((sec) => ({ ...sec, fila: order.filter((p) => (p.group_id ?? null) === sec.id) }))
      .filter((sec) => sec.g || sec.fila.length > 0)
    : null;

  return (
    <div className="space-y-1.5">
      {order.length === 0 && (
        <p className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-white/40">
          {t('Ninguém aguardando no momento.')}
        </p>
      )}
      {secoes
        ? secoes.map(({ id, g, fila }) => (
          <section
            key={id ?? 'sem-grupo'}
            aria-label={g ? t('Fila do grupo {nome}', { nome: g.name }) : t('Fila de quem está sem grupo')}
            className="space-y-1.5 pb-2"
          >
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {g ? <PlayGroupBadge name={g.name} color={g.color} variant="dark" /> : <NoGroupBadge variant="dark" />}
              <span className="text-xs font-semibold uppercase tracking-wide text-white/40">
                {g?.paused ? t('grupo em pausa') : t('{n} aguardando', { n: fila.length })}
              </span>
            </div>
            {fila.length === 0 && !g?.paused && (
              <p className="rounded-2xl border border-dashed border-white/10 px-4 py-2 text-sm text-white/30">
                {t('Ninguém aguardando neste grupo.')}
              </p>
            )}
            {fila.map((p) => linha(p, entraAseguir(p, order.indexOf(p)), p.groupNo ?? p.orderNo))}
          </section>
        ))
        : order.map((p, i) => linha(p, entraAseguir(p, i), p.orderNo))}

      {inCourt.length > 0 && (
        <p className="pt-1 text-sm leading-relaxed text-white/40">
          <span className="font-bold uppercase text-white/50">{t('Em quadra:')} </span>
          {inCourt.map((p) => p.name).join(', ')}
        </p>
      )}
      {/* Pausados viram botão quando quem organiza está no telão: é dali que se
          traz alguém de volta para a fila. */}
      {unavailable.length > 0 && (
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm text-amber-300/50">
          <span className="font-bold uppercase">{t('Pausado:')}</span>
          {unavailable.map((p) => (onAtleta ? (
            <button
              key={p.id}
              type="button"
              onClick={() => onAtleta(p)}
              className="rounded-md px-1 underline decoration-dotted underline-offset-2 transition-colors hover:bg-white/10 hover:text-amber-200"
            >
              {p.name}
            </button>
          ) : <span key={p.id}>{p.name}</span>))}
        </div>
      )}
    </div>
  );
}

/**
 * Próxima partida DE CADA QUADRA.
 *
 * O Play cria um jogo por vez, então "próximos jogos" aqui não são partidas
 * gravadas: é quem a fila indica que entra em cada quadra, calculado em
 * `forecastPlayByCourt` na mesma ordem que `createNextPlayGame` usaria — as
 * quadras livres primeiro, as ocupadas quando liberarem.
 *
 * As DUPLAS não são decididas agora: só na hora de criar o jogo, equilibrando
 * nível e sexo. A tela diz isso com todas as letras — prometer uma dupla que
 * pode mudar seria pior do que não mostrar nada.
 */
function ProximaPorQuadra({
  entradas, disponiveis, acoesPorQuadra = null, comGrupos = false,
}) {
  const qn = useCourtNumber();
  const comGente = entradas.filter((e) => e.players.length > 0);
  if (comGente.length === 0) {
    // COM grupos "faltam jogadores" seria meia verdade: pode haver gente de
    // sobra e nenhum grupo com partida pronta (regra de formação, de nível).
    // O porquê de cada grupo está no painel de quem organiza.
    return (
      <Vazio>
        {disponiveis === 0
          ? t('Ninguém aguardando no momento.')
          : comGrupos
            ? t('Nenhum grupo tem partida pronta ainda ({n} na fila).', { n: disponiveis })
            : t('Faltam jogadores para a próxima partida ({n} na fila).', { n: disponiveis })}
      </Vazio>
    );
  }
  return (
    <div className="space-y-3">
      <p className="text-sm text-white/40">
        {t('Quem entra em cada quadra, pela ordem da fila. As duplas são formadas na hora de criar o jogo.')}
      </p>
      {/* Mesma grade dos cards de quadra logo acima: cada previsão fica na
          mesma coluna da quadra a que se refere. */}
      <div className="grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr))] landscape:[grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr))]">
      {entradas.map((e) => {
        const acoes = acoesPorQuadra ? acoesPorQuadra(e) : null;
        const destaque = e.free && e.full;
        return (
          <div
            key={e.court}
            className={`rounded-2xl border px-4 py-3 ${
              destaque ? 'border-acid/40 bg-acid/10' : 'border-white/10 bg-white/5'
            }`}
          >
            <div className="mb-1 flex items-center gap-2">
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-black ${
                destaque ? 'bg-acid text-ink' : 'bg-white/10 text-white/50'
              }`}
              >
                {t('QUADRA {n}', { n: qn(e.court) })}
              </span>
              <span className={`text-xs font-bold uppercase tracking-wide ${destaque ? 'text-acid' : 'text-white/40'}`}>
                {e.free ? t('livre agora') : t('quando liberar')}
              </span>
              <GameKindBadge kind={e.kind} variant="dark" />
              {e.group && <PlayGroupBadge name={e.group.name} color={e.group.color} variant="dark" />}
            </div>

            {e.players.length === 0 ? (
              <div className="text-lg font-semibold text-white/30">
                {comGrupos ? t('Nenhum grupo tem partida pronta para esta quadra') : t('A fila acaba antes desta quadra')}
              </div>
            ) : (
              <div className="text-lg font-semibold leading-snug text-white">
                {e.players.map((p) => p.name).join(' · ')}
              </div>
            )}

            {e.waiting > 0 && (
              <div className="mt-1 text-sm text-amber-300/70">
                {t('faltam {n} — a partida sai quando houver {min} na fila', { n: e.waiting, min: e.slots || PLAY_SLOTS })}
              </div>
            )}
            {acoes && <div className="mt-2 flex flex-wrap gap-2">{acoes}</div>}
          </div>
        );
      })}
      </div>
    </div>
  );
}

/**
 * PREVISÃO do Americano aprimorado. Difere da previsão do Play num ponto que
 * muda o texto da tela: aqui as DUPLAS já estão decididas. O sorteio deste
 * formato escolhe os quatro E o pareamento na mesma conta (equilíbrio de
 * nível, quem ainda não jogou com quem, quem ainda não jogou contra quem), e
 * é exatamente esse pareamento que sai se nada mudar até a hora de criar.
 *
 * "Se nada mudar" é a ressalva honesta: alguém que pausa, entra, sai ou vincula
 * dupla refaz a conta. E a previsão de quadra OCUPADA continua condicional —
 * depende de qual partida termina primeiro, o que não dá para saber.
 */
function ProximaAoVivo({ entradas, disponiveis, acoesPorQuadra = null }) {
  const qn = useCourtNumber();
  if (entradas.length === 0) {
    return (
      <Vazio>
        {disponiveis === 0
          ? t('Ninguém aguardando no momento.')
          : t('Faltam jogadores para a próxima partida ({n} na fila).', { n: disponiveis })}
      </Vazio>
    );
  }
  return (
    <div className="space-y-3">
      <p className="text-sm text-white/40">
        {t('As duplas abaixo são as que o sorteio formaria agora. Quem entra, pausa ou vincula dupla refaz a conta.')}
      </p>
      {/* Mesma grade dos cards de quadra logo acima: cada previsão fica na
          mesma coluna da quadra a que se refere. */}
      <div className="grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr))] landscape:[grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr))]">
        {entradas.map((e) => {
          const nomeDe = (id) => e.players.find((p) => p.id === id)?.name || id;
          const acoes = acoesPorQuadra ? acoesPorQuadra(e) : null;
          const destaque = !e.conditional;
          return (
            <div
              key={`${e.court}-${e.conditional ? 'c' : 'l'}`}
              className={`rounded-2xl border px-4 py-3 ${
                destaque ? 'border-acid/40 bg-acid/10' : 'border-white/10 bg-white/5'
              }`}
            >
              <div className="mb-1.5 flex items-center gap-2">
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-black ${
                  destaque ? 'bg-acid text-ink' : 'bg-white/10 text-white/50'
                }`}
                >
                  {t('QUADRA {n}', { n: qn(e.court) })}
                </span>
                <span className={`text-xs font-bold uppercase tracking-wide ${destaque ? 'text-acid' : 'text-white/40'}`}>
                  {destaque ? t('livre agora') : t('quando liberar')}
                </span>
                <GameKindBadge kind={e.kind} variant="dark" />
              </div>
              <div className="truncate text-lg font-semibold leading-snug text-white">
                {(e.side_a || []).map(nomeDe).join(' · ')}
              </div>
              <div className="my-1 flex items-center gap-2">
                <span className="h-px flex-1 bg-white/10" />
                <span className="text-2xs font-bold text-white/30">{t('VS')}</span>
                <span className="h-px flex-1 bg-white/10" />
              </div>
              <div className="truncate text-lg font-semibold leading-snug text-white">
                {(e.side_b || []).map(nomeDe).join(' · ')}
              </div>
              {acoes && <div className="mt-2 flex flex-wrap gap-2">{acoes}</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Quantas posições cabem confortavelmente num telão sem virar planilha. */
const RANKING_VISIVEL = 10;

/**
 * O ranking do dia no telão. Com jogo SIMPLES e em DUPLAS no mesmo dia são
 * DUAS tabelas, uma por tipo, cada uma com o seu título (Onda CF) — vitória
 * no simples não soma nas duplas.
 */
function RankingsDoDia({ secoes }) {
  if (secoes.length <= 1) return <RankingDoDia linhas={secoes[0]?.rows || []} />;
  return (
    <div className="space-y-5">
      {secoes.map((sec) => (
        <div key={sec.kind} className="space-y-2">
          <p className="text-sm font-black uppercase tracking-widest text-white/50">{sec.label}</p>
          <RankingDoDia linhas={sec.rows} />
        </div>
      ))}
    </div>
  );
}

function RankingDoDia({ linhas }) {
  if (linhas.length === 0) return <Vazio>{t('Ainda sem resultados.')}</Vazio>;
  const visiveis = linhas.slice(0, RANKING_VISIVEL);
  const restantes = linhas.length - visiveis.length;
  return (
    <div className="overflow-hidden rounded-3xl border border-white/10">
      <table className="w-full text-left">
        <thead>
          <tr className="bg-white/5 text-xs font-bold uppercase tracking-wide text-white/40">
            <th className="px-3 py-2">#</th>
            <th className="px-3 py-2">{t('Atleta')}</th>
            <th className="px-3 py-2 text-center">V</th>
            <th className="px-3 py-2 text-center">D</th>
            <th className="px-3 py-2 text-right">{t('Saldo')}</th>
          </tr>
        </thead>
        <tbody>
          {visiveis.map((linha) => (
            <tr key={linha.id} className="border-t border-white/5">
              {/* A posição do ranking do dia (empatados dividem), a mesma do organizador. */}
              <td className={`px-3 py-2 font-display text-lg font-black ${linha.position <= 3 ? 'text-acid' : 'text-white/30'}`}>
                {linha.position}
              </td>
              <td className="max-w-0 truncate px-3 py-2 text-lg font-semibold text-white">{linha.name}</td>
              <td className="px-3 py-2 text-center text-lg font-bold text-white">{linha.wins}</td>
              <td className="px-3 py-2 text-center text-lg text-white/50">{linha.losses}</td>
              <td className={`px-3 py-2 text-right text-lg font-bold ${linha.diff > 0 ? 'text-acid' : 'text-white/50'}`}>
                {linha.diff > 0 ? `+${linha.diff}` : linha.diff}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {restantes > 0 && (
        <p className="border-t border-white/5 bg-white/5 px-3 py-2 text-center text-sm text-white/30">
          + {restantes} atleta(s) com jogo disputado
        </p>
      )}
    </div>
  );
}

/* --------------------------------- página --------------------------------- */

// `gameDayId` por prop: o telão do EVENTO de clube monta este telão por
// dentro (docs/59 §12); pela rota, vem da URL.
export default function V2GameDayTelao({ gameDayId: idDoEvento } = {}) {
  const params = useParams();
  const gameDayId = idDoEvento || params.gameDayId;
  const { hora, ms: agoraMs } = useRelogio();
  const telaCheia = useTelaCheia();
  const qc = useQueryClient();

  // Ações do Play, exatamente os mesmos hooks da tela normal.
  const criarProximo = useCreateNextPlayGame(gameDayId);
  const criarRodada = useCreatePlayRound(gameDayId);
  const encerrarPartida = useFinishPlayGame(gameDayId);
  const cancelarJogo = useCancelPlayGame(gameDayId);
  const substituirAusente = useNoShowSwapPlayGame(gameDayId);
  const definirPausa = useSetPlayParticipantSkip(gameDayId);
  const definirDupla = useSetPlayParticipantPartner(gameDayId);
  // Americano aprimorado: os MESMOS serviços da tela normal. O telão nunca tem
  // caminho próprio de escrita — se as duas telas divergissem, a regra passaria
  // a depender de por onde o organizador clicou.
  const criarProximoAoVivo = useCreateNextAmericanoLiveGame(gameDayId);
  const criarRodadaAoVivo = useCreateAmericanoLiveRound(gameDayId);
  const lancarResultado = useSubmitAmericanoLiveResult(gameDayId);

  // Diálogos.
  const [alvoSubstituir, setAlvoSubstituir] = useState(null); // { gid, player, game }
  const [alvoCancelar, setAlvoCancelar] = useState(null); // gid
  const [alvoEncerrar, setAlvoEncerrar] = useState(null); // { gid, court }
  const [atletaAberto, setAtletaAberto] = useState(null); // participante
  const [pausaPara, setPausaPara] = useState(null);
  const [duplaPara, setDuplaPara] = useState(null);
  const [alvoResultado, setAlvoResultado] = useState(null); // { gid, court, game }
  const [ocupado, setOcupado] = useState(false);

  /**
   * O telão tem consultas PRÓPRIAS (`gameday-telao`), então os hooks de mutação
   * — que invalidam as chaves `game-days` da tela normal — não o atualizariam.
   * Sem isto, uma ação tomada aqui só apareceria no refetch de 15 s.
   */
  const recarregar = useCallback(
    () => qc.invalidateQueries({ queryKey: ['gameday-telao', gameDayId] }),
    [qc, gameDayId],
  );

  // Consultas próprias do painel (e não os hooks compartilhados) porque só aqui
  // faz sentido buscar de novo a cada 15 s: ligar isso nos hooks gerais poria
  // toda a plataforma a consultar em laço.
  const comum = { enabled: !!gameDayId, refetchInterval: REFRESH_MS, refetchOnWindowFocus: true };
  const {
    data: gameDay, isLoading, isError, dataUpdatedAt,
  } = useQuery({
    queryKey: ['gameday-telao', gameDayId, 'dia'],
    queryFn: () => getGameDay(gameDayId),
    ...comum,
  });
  const { data: participants = [] } = useQuery({
    queryKey: ['gameday-telao', gameDayId, 'participantes'],
    queryFn: () => listGameDayParticipants(gameDayId),
    ...comum,
  });
  const { data: games = [] } = useQuery({
    queryKey: ['gameday-telao', gameDayId, 'jogos'],
    queryFn: () => listGameDayGames(gameDayId),
    ...comum,
  });

  // O FORMATO é informado de propósito: o Americano aprimorado grava `status`
  // como o Play e placar como a grade, e só olhando os dados o painel o
  // confundiria com o Play — escondendo resultado e ranking.
  const board = useMemo(
    () => buildGameDayBoard(games, {
      format: gameDay?.format,
      // No Americano aprimorado as partidas concluídas ocupam a coluna larga e
      // são o registro do dia: cabem mais do que na coluna estreita da grade.
      recentLimit: isAmericanoLiveFormat(gameDay?.format) ? RECENTES_AO_VIVO : undefined,
    }),
    [games, gameDay?.format],
  );
  const qn = (k) => courtNumberAt(gameDay?.court_numbers, k);
  const ehAoVivo = isAmericanoLiveFormat(gameDay?.format);
  // Rodízio equilibrado (flag `play_smart_rotation`). Declarado ANTES de
  // `playView` de propósito: o useMemo dele lê esta constante durante a
  // renderização — declarar depois dá ReferenceError (zona morta temporal).
  const rodizioEquilibrado = true;
  // GRUPOS do Play (flag `play_groups`). É o MESMO hook do painel de quem
  // organiza: participantes com o nível resolvido e o sorteador que a previsão
  // e o serviço compartilham. Sem grupos devolve os participantes intactos e
  // `drawer: null` — o telão de sempre.
  const grupos = usePlayGroupsContext({ gameDay, participants, games });
  const comGrupos = board.isPlay && grupos.ativo;

  const playView = useMemo(
    () => {
      if (!board.isPlay) return null;
      const courtsDoDia = Math.max(1, Number(gameDay?.play_courts) || 1);
      if (comGrupos) {
        return buildGroupedPlayView({
          participants: grupos.participants, games, courts: courtsDoDia, drawer: grupos.drawer,
          history: rodizioEquilibrado ? buildPlayHistory(games) : null,
          courtKinds: courtKindsFromGames(games, courtsDoDia, gameDay),
        });
      }
      const bruto = computePlayOrder({ participants, games });
      if (!rodizioEquilibrado) return bruto;
      // A ordem exibida no telão passa a ser a ordem REAL de entrada — é ela
      // que alimenta a numeração e o destaque "entra a seguir".
      return applyPlayEntryOrder(bruto, {
        courts: courtsDoDia, games, history: buildPlayHistory(games),
        courtKinds: courtKindsFromGames(games, courtsDoDia, gameDay),
      });
    },
    [board.isPlay, participants, games, rodizioEquilibrado, gameDay, comGrupos, grupos.participants, grupos.drawer],
  );
  // Ranking do dia só existe onde há placar. O Play não grava resultado, então
  // nem calculamos: a lista viria vazia de qualquer jeito. O Americano
  // aprimorado grava — e por isso tem ranking, mesmo sendo quadra a quadra.
  // Um ranking por TIPO de jogo (Onda CF): simples e duplas não se somam.
  // Seção sem ninguém com jogo disputado não entra.
  const rankings = useMemo(
    () => (board.hasScores
      ? computeGameDayLeaderboards(participants, games)
        .map((sec) => ({ ...sec, rows: sec.rows.filter((l) => l.games > 0) }))
        .filter((sec) => sec.rows.length > 0)
      : []),
    [board.hasScores, participants, games],
  );
  const temRanking = rankings.length > 0;

  const disponiveis = playView
    ? playView.all.filter((p) => p.status === PLAY_STATUS.AVAILABLE).length
    : 0;

  const quadras = Math.max(1, Number(gameDay?.play_courts) || 1);
  // SIMPLES × DUPLAS por quadra (Onda CF) — a mesma conta do painel: o tipo do
  // último jogo de cada quadra, com a escolha de quem organiza por cima.
  const { tipos: tiposDasQuadras, definir: definirTipo, pedido: pedidoDoTipo } = useCourtKinds(games, quadras, gameDay);
  const comSimples = hasSinglesCourt(tiposDasQuadras);
  // Quantos entram na PRÓXIMA partida: os da primeira quadra livre (ou da
  // quadra 1, com todas ocupadas) — 2 no simples, 4 nas duplas.
  const vagasDaProxima = useMemo(() => {
    const livres = freePlayCourts({ courts: quadras, games });
    return slotsForKind(kindOfCourt(tiposDasQuadras, livres[0] ?? 1));
  }, [quadras, games, tiposDasQuadras]);

  // A próxima partida DE CADA QUADRA, na mesma ordem em que
  // `createNextPlayGame` criaria os jogos. Com quadra de simples, a previsão é
  // sempre a por quadra (é a única que sabe que ali entram dois).
  const proximasPlay = useMemo(() => {
    if (!playView) return [];
    if (!comGrupos && !rodizioEquilibrado && !comSimples) {
      return forecastPlayByCourt(playView.order, { courts: quadras, games });
    }
    return forecastPlayByCourtBalanced(playView.order, {
      courts: quadras, games,
      history: rodizioEquilibrado ? buildPlayHistory(games) : null,
      courtKinds: tiposDasQuadras,
      ...(comGrupos ? { groups: grupos.drawer } : {}),
    });
  }, [playView, quadras, games, rodizioEquilibrado, comSimples, tiposDasQuadras, comGrupos, grupos.drawer]);

  // Quem entra a seguir COM grupos: quem a previsão põe nas quadras livres (ou,
  // com todas ocupadas, na primeira partida pronta). Sem grupos o telão
  // destaca os primeiros da fila, como sempre.
  const proximosIds = useMemo(() => {
    if (!comGrupos) return null;
    const prontas = proximasPlay.filter((e) => e.full);
    const agora = prontas.filter((e) => e.free);
    const alvo = agora.length > 0 ? agora : prontas.slice(0, 1);
    return new Set(alvo.flatMap((e) => e.players.map((p) => p.id)));
  }, [comGrupos, proximasPlay]);

  // "Criar jogo" numa quadra livre. Sem grupos basta haver gente na fila; COM
  // grupos pode haver oito esperando e nenhuma partida pronta — pergunta ao
  // sorteador, que responde pela mesma conta do serviço.
  const historicoDoRodizio = useMemo(
    () => (rodizioEquilibrado ? buildPlayHistory(games) : null),
    [rodizioEquilibrado, games],
  );
  const podeCriarNa = (court) => {
    const tipo = kindOfCourt(tiposDasQuadras, court);
    if (!comGrupos) return disponiveis >= slotsForKind(tipo);
    return courtHasMatch(grupos.drawer, {
      order: playView ? playView.order : [], court, kind: tipo, history: historicoDoRodizio,
    });
  };

  // Previsão do Americano aprimorado: já com as duplas, porque neste formato o
  // sorteio decide os quatro E o pareamento na mesma conta.
  const previsaoAoVivo = useMemo(
    () => (ehAoVivo && playView
      ? forecastAmericanoLiveMatches(playView.order, {
        courts: quadras, games, participants, courtKinds: tiposDasQuadras,
      })
      : []),
    [ehAoVivo, playView, quadras, games, participants, tiposDasQuadras],
  );

  /**
   * Dá para sortear a RODADA? Só com pelo menos duas quadras livres e fila
   * para encher as duas — é aí que os dois grupos estão na mesa e o sorteio
   * pode misturá-los. Com uma quadra livre, "sortear todas" seria o mesmo que
   * "criar próximo jogo" com outro nome.
   */
  const podeSortearRodada = useMemo(() => {
    if (!board.isPlay) return false;
    // COM grupos, "fila para encher duas quadras" não basta: cada quadra
    // precisa de um grupo com partida pronta — e a previsão já sabe disso.
    if (comGrupos) return proximasPlay.filter((e) => e.free && e.full).length >= 2;
    const livres = freePlayCourts({ courts: quadras, games });
    return fillableCourts(livres, tiposDasQuadras, disponiveis) >= 2;
  }, [board.isPlay, quadras, games, disponiveis, tiposDasQuadras, comGrupos, proximasPlay]);

  // Uma linha por quadra existente: o jogo aberto dela, ou `null` se está livre.
  const quadrasDoPlay = useMemo(() => {
    if (!board.isPlay) return [];
    const porQuadra = new Map();
    games
      .filter((g) => g.status !== PLAY_GAME_STATUS.FINISHED && g.court != null)
      .forEach((g) => porQuadra.set(Number(g.court), g));
    return Array.from({ length: quadras }, (_, i) => i + 1)
      .map((court) => ({ court, jogo: porQuadra.get(court) || null }));
  }, [board.isPlay, games, quadras]);

  // Quem organiza pelo telão é quem organiza o dia: o criador, quem ele nomeou,
  // ou qualquer participante se ele abriu a gestão. Para todo o resto o telão é
  // só leitura — é uma tela pública, e quem passa na frente dela não pode mexer
  // no dia de jogo.
  // (num dia de jogo de ARENA isso inclui quem gerencia a arena — o telão
  // costuma ficar justamente no balcão dela.)
  const { podeGerenciar } = useGameDayRoles(gameDay, participants);
  const podeGerir = board.isPlay && podeGerenciar;

  const executar = useCallback(async (acao, sucesso) => {
    setOcupado(true);
    try {
      const res = await acao();
      toast.success(typeof sucesso === 'function' ? sucesso(res) : sucesso);
      await recarregar();
    } catch (err) {
      toast.error(err?.message || t('Não foi possível concluir a ação.'));
    } finally {
      setOcupado(false);
    }
  }, [recarregar]);

  const criarJogoNaQuadra = (court) => executar(
    () => criarProximo.mutateAsync({ court, ...pedidoDoTipo(court) }),
    (res) => t('Jogo criado na quadra {n}.', { n: qn(res?.court ?? court) }),
  );
  const encerrarECriarProxima = (gid, court = null) => executar(
    () => encerrarPartida.mutateAsync({
      gid, createNext: true, ...(court != null ? pedidoDoTipo(court) : {}),
    }),
    (res) => (res?.next
      ? t('Partida encerrada. Próxima criada na quadra {n}.', { n: qn(res.next.court) })
      : t('Partida encerrada. Não há gente suficiente na fila — a quadra ficou livre.')),
  );
  /** Encerra SEM sortear: libera a quadra para o sorteio da rodada inteira. */
  const encerrarSemSortear = (gid) => executar(
    () => encerrarPartida.mutateAsync({ gid, createNext: false }),
    t('Partida encerrada. A quadra ficou livre para o sorteio da rodada.'),
  );
  /**
   * Sorteia as próximas partidas de TODAS as quadras livres de uma vez — é o
   * que mistura os grupos. Sortear quadra a quadra com o número exato de
   * jogadores devolve sempre os mesmos quatro para a mesma quadra.
   */
  const sortearRodada = () => executar(
    () => (ehAoVivo
      ? criarRodadaAoVivo.mutateAsync({ courtKinds: tiposDasQuadras })
      : criarRodada.mutateAsync({ courtKinds: tiposDasQuadras })),
    (res) => {
      const n = res?.created?.length || 0;
      return n === 1
        ? t('Partida sorteada na quadra {n}.', { n: qn(res.courts[0]) })
        : t('{n} partidas sorteadas (quadras {lista}), com os grupos misturados.', { n, lista: res.courts.join(', ') });
    },
  );
  const cancelar = (gid) => executar(() => cancelarJogo.mutateAsync(gid), t('Jogo cancelado.'));
  // `replacementId` nulo = entra o próximo da ordem; preenchido = entra quem
  // quem organiza escolheu. Os dois caminhos são a mesma troca no serviço.
  const trocarAusente = (gid, absentId, nome, replacementId = null, nomeEntrando = '') => executar(
    () => substituirAusente.mutateAsync({ gid, absentId, replacementId }),
    replacementId
      ? t('{nome} saiu da partida e {entrando} entrou.', { nome, entrando: nomeEntrando || t('o substituto escolhido') })
      : t('{nome} saiu da partida e entrou o próximo da ordem.', { nome }),
  );
  const pausar = (pid, count) => executar(
    () => definirPausa.mutateAsync({ pid, count }),
    count === PAUSE_UNTIL_BACK ? t('Pausado até voltar.')
      : count > 0 ? t('Pausado por {n} partida(s).', { n: count }) : t('De volta à fila.'),
  );
  const gerarAoVivo = (court) => executar(
    () => criarProximoAoVivo.mutateAsync({ court, ...pedidoDoTipo(court) }),
    (res) => t('Partida sorteada na quadra {n}.', { n: qn(res?.court ?? court) }),
  );
  const salvarResultado = ({ gid, court, sets }) => executar(
    () => lancarResultado.mutateAsync({ gid, sets }),
    t('Resultado salvo. A quadra {n} está livre para a próxima partida.', { n: qn(court) }),
  );
  const vincular = (pid, partnerId) => executar(
    () => definirDupla.mutateAsync({ pid, partnerId }),
    partnerId ? t('Dupla fixa formada.') : t('Dupla desfeita.'),
  );

  // ⚠️ O telão fica HORAS numa TV ou num tablet na beira da quadra, e o
  // aparelho apaga a tela sozinho em 30 s a 2 min sem toque — o que tornava a
  // funcionalidade inútil sem alguém cutucando o aparelho a noite inteira.
  const { suportado: podeManterAcesa, ativo: telaAcesa } = useWakeLock(true);

  // ⚠️ Numa atualização de fundo o React Query MANTÉM o dado e só marca
  // `isError`. A tela trocava o painel inteiro por "Dia de jogo não
  // encontrado" a cada falha de 15 s — num ginásio, o tempo todo, na TV, com o
  // estado bom ainda na memória. Ver `domain/telaoConnection.js`.
  const conexao = telaoConnectionState({
    isError,
    hasData: !!gameDay,
    dataUpdatedAt,
    now: agoraMs,
  });

  if (isLoading) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-ink text-2xl text-white/50">
        {t('Carregando o dia de jogo…')}
      </div>
    );
  }

  if (!conexao.showBoard) {
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 bg-ink px-6 text-center">
        <p className="text-2xl font-bold text-white">
          {isError ? t('Não foi possível carregar o dia de jogo') : t('Dia de jogo não encontrado')}
        </p>
        <p className="max-w-md text-lg text-white/50">
          {isError
            ? t('A conexão falhou. O telão volta sozinho assim que a rede voltar.')
            : t('Ele pode ter sido arquivado, ou esta conta não participa dele.')}
        </p>
        <Link to="/dia-de-jogo" className="rounded-full bg-acid px-5 py-2.5 font-bold text-ink">
          {t('Voltar aos dias de jogo')}
        </Link>
      </div>
    );
  }

  const rotuloFormato = [
    t(GAME_DAY_FORMAT_LABELS[gameDay.format]) || t('Americano'),
    ...(isDefaultSport(gameDay) ? [] : [sportLabel(sportOf(gameDay))]),
  ].join(' · ');

  // Quando nada mais ocupa a coluna larga (Play, ou grade que ainda não tem
  // ranking), os cards de quadra CRESCEM para preencher a altura em paisagem.
  // Num telão, meia tela vazia é desperdício: o que está em quadra é
  // justamente o que precisa ser lido de longe.

  return (
    <CourtNumbersContext.Provider value={gameDay?.court_numbers || null}>
    <DayScoringProvider gameDay={gameDay}>
    <div className="flex min-h-[100dvh] flex-col bg-ink text-white">
      <div className="mx-auto flex w-full max-w-[1800px] flex-1 flex-col px-5 py-5 sm:px-8 sm:py-6">
        {/* ⚠️ Dado velho apresentado como ao vivo manda alguém para a quadra
            errada: é pelo telão que as pessoas decidem quando entram. */}
        {conexao.mode === 'stale' && (
          <div
            role="status"
            className="mb-4 flex items-center justify-center gap-2 rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-2 text-center text-lg font-bold text-amber-200"
          >
            <WifiOff aria-hidden="true" className="h-5 w-5 shrink-0" />
            {conexao.label}
          </div>
        )}

        {/* Cabeçalho */}
        <header className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-4">
          <div className="min-w-0">
            <div
              className={`mb-1 flex items-center gap-3 text-sm font-bold uppercase tracking-widest ${
                conexao.mode === 'stale' ? 'text-amber-300' : 'text-acid'}`}
            >
              {/* ⚠️ O pulso diz "ao vivo". Mantê-lo pulsando com o dado parado
                  é a própria mentira que esta onda veio tirar da tela. */}
              <Radio
                aria-hidden="true"
                className={`h-4 w-4 ${conexao.mode === 'stale' ? '' : 'animate-pulse'}`}
              />
              {rotuloFormato}
            </div>
            <h1 className="truncate font-display text-4xl font-black text-white xl:text-5xl">
              {gameDay.title}
            </h1>
            {gameDayWhenText(gameDay) && (
              <p className="mt-1 text-lg text-white/50">{gameDayWhenText(gameDay)}</p>
            )}
          </div>

          <div className="ml-auto flex items-center gap-4">
            <div className="text-right">
              <div className="font-display text-3xl font-black tabular-nums text-white">{hora}</div>
              <div className="flex items-center justify-end gap-1.5 text-xs text-white/40">
                {/* A tela acesa é promessa que o navegador pode recusar
                    (bateria, política do aparelho). Só se anuncia o que está
                    valendo de fato — prometer e não cumprir faz alguém deixar
                    o tablet sozinho e voltar para uma tela preta. */}
                {podeManterAcesa && telaAcesa && (
                  <span className="inline-flex items-center gap-1" title={t('A tela não vai apagar enquanto o telão estiver aberto')}>
                    <Sun aria-hidden="true" className="h-3.5 w-3.5 text-acid/70" />
                    <span className="sr-only">{t('Tela mantida acesa')}</span>
                  </span>
                )}
                <Users aria-hidden="true" className="h-3.5 w-3.5" />
                {t('{n} participante(s)', { n: participants.length })}
                {board.isCourtByCourt
                  ? ` · ${t('{n} na fila', { n: disponiveis })} · ${ehAoVivo ? t('{n} partida(s) concluída(s)', { n: board.recent.length }) : t('{n} jogo(s) concluída(s)', { n: board.recent.length })}`
                  : ''}
              </div>
            </div>
            {telaCheia.suportada && (
              <button
                type="button"
                onClick={telaCheia.alternar}
                className="rounded-full border border-white/20 p-2.5 text-white/60 transition-colors hover:border-white/40 hover:text-white"
                title={telaCheia.ativa ? t('Sair da tela cheia') : t('Tela cheia')}
                aria-label={telaCheia.ativa ? t('Sair da tela cheia') : t('Tela cheia')}
              >
                {telaCheia.ativa ? <Minimize2 className="h-5 w-5" /> : <Maximize2 className="h-5 w-5" />}
              </button>
            )}
            <Link
              to={`/dia-de-jogo/${gameDayId}`}
              className="rounded-full border border-white/20 p-2.5 text-white/60 transition-colors hover:border-white/40 hover:text-white"
              title={t('Voltar ao dia de jogo')}
              aria-label={t('Voltar ao dia de jogo')}
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
          </div>
        </header>

        {/* O último lance das câmeras (flag `line_control`), no canto. */}
        <TelaoLineTicker gameDay={gameDay} />

        {/* GRADE PRINCIPAL — o layout segue a ORIENTAÇÃO da tela, não só a
            largura. Em PAISAGEM com espaço (TV, notebook) são duas colunas; em
            RETRATO (tablet de pé, TV girada, celular) tudo empilha na ordem em
            que está no HTML.

            A ordem do HTML é a ordem de urgência, e é a mesma nos dois formatos:
            o que está em quadra, quem vem a seguir, e só então a fila / o
            histórico. Em paisagem a grade recoloca cada bloco: a coluna larga
            fica com "em quadra" e "próximos jogos"; a estreita, com a ordem de
            participação (Play) ou o ranking e os resultados (grade).

            Usar `landscape:` em vez de só um breakpoint importa: um iPad Pro de
            pé tem 1024px de largura e cairia na regra de duas colunas por
            engano, espremendo tudo numa tela alta. */}
        <div className="grid gap-6 landscape:lg:grid-cols-3">
          {/* 1. Em quadra agora */}
          <Bloco
            icon={Radio}
            titulo={t('Em quadra agora')}
            // A contagem é de partidas ACONTECENDO, não de quadras: no Play a
            // grade mostra também as quadras livres, e dizer "(3)" com uma
            // vazia seria mentira.
            contagem={board.live.length}
            className="landscape:lg:col-span-2 landscape:lg:col-start-1 landscape:lg:row-start-1"
            // Sortear a RODADA inteira: é o que mistura os grupos entre as
            // quadras. Só aparece onde muda alguma coisa — mais de uma quadra
            // livre e fila para encher pelo menos duas.
            acoes={podeGerir && quadras > 1 && podeSortearRodada && (
              <BotaoTelao tone="acid" onClick={sortearRodada} disabled={ocupado}>
                <Shuffle className="h-4 w-4" /> {t('Sortear todas as quadras')}
              </BotaoTelao>
            )}
          >
            {/* `auto-fit` com o mínimo limitado por `min(100%, …)`: sem esse
                `min`, numa tela estreita a trilha ficaria maior que o contêiner
                e a página rolaria de lado. Em retrato o mínimo é maior, para os
                cards ficarem grandes e legíveis de longe. */}
            {board.isPlay ? (
              <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr))] landscape:[grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr))]">
                {quadrasDoPlay.map(({ court, jogo }) => (jogo ? (
                  <CardEmQuadra
                    key={court}
                    // A partida em andamento nunca mostra placar: no Play ele
                    // não existe, e no Americano aprimorado ele só nasce quando
                    // o organizador lança o resultado.
                    jogo={jogo}
                    comPlacar={false}
                    grupo={comGrupos && jogo.group_name ? { name: jogo.group_name, color: jogo.group_color } : null}
                    onJogador={podeGerir ? (pl) => setAlvoSubstituir({ gid: jogo.id, player: pl, game: jogo }) : null}
                    acoes={podeGerir && (
                      <>
                        {/* A diferença de fluxo entre os dois formatos vive
                            aqui: no Play um clique encerra E já chama a
                            próxima; no Americano aprimorado o resultado entra
                            primeiro, e só então a quadra oferece o sorteio. */}
                        {ehAoVivo ? (
                          <BotaoTelao
                            tone="acid"
                            onClick={() => setAlvoResultado({ gid: jogo.id, court, game: jogo })}
                            disabled={ocupado}
                          >
                            <Check className="h-4 w-4" /> {t('Lançar resultado')}
                          </BotaoTelao>
                        ) : (
                          <BotaoTelao tone="acid" onClick={() => setAlvoEncerrar({ gid: jogo.id, court })} disabled={ocupado}>
                            <Check className="h-4 w-4" /> {t('Criar próxima partida')}
                          </BotaoTelao>
                        )}
                        <BotaoTelao tone="danger" onClick={() => setAlvoCancelar(jogo.id)} disabled={ocupado}>
                          {t('Cancelar')}
                        </BotaoTelao>
                      </>
                    )}
                  />
                ) : (
                  <CardQuadraLivre
                    key={court}
                    court={court}
                    kind={kindOfCourt(tiposDasQuadras, court)}
                    onKind={podeGerir ? (k) => definirTipo(court, k) : null}
                    acoes={podeGerir && (
                      <BotaoTelao
                        tone="acid"
                        onClick={() => (ehAoVivo ? gerarAoVivo(court) : criarJogoNaQuadra(court))}
                        disabled={ocupado || !podeCriarNa(court)}
                        title={!podeCriarNa(court)
                          ? (comGrupos
                            ? t('Nenhum grupo tem partida pronta para esta quadra')
                            : t('Mínimo de {n} disponíveis na fila', { n: slotsForKind(kindOfCourt(tiposDasQuadras, court)) }))
                          : undefined}
                      >
                        <PlayCircle className="h-4 w-4" />
                        {ehAoVivo ? t('Gerar próxima partida') : t('Criar jogo')}
                      </BotaoTelao>
                    )}
                  />
                )))}
              </div>
            ) : board.live.length === 0 ? (
              <Vazio>
                {board.totals.total === 0
                  ? t('Os jogos ainda não foram sorteados.')
                  : t('Nenhum jogo em andamento no momento.')}
              </Vazio>
            ) : (
              <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr))] landscape:[grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr))]">
                {board.live.map((jogo) => <CardEmQuadra key={jogo.id} jogo={jogo} />)}
              </div>
            )}
          </Bloco>

          {/* 2. Próximos jogos — logo abaixo das quadras, nas duas orientações. */}
          <Bloco
            icon={Clock}
            titulo={t('Próximos jogos')}
            contagem={board.isPlay ? null : board.upcoming.length}
            className="landscape:lg:col-span-2 landscape:lg:col-start-1 landscape:lg:row-start-2"
          >
            {ehAoVivo ? (
              <ProximaAoVivo entradas={previsaoAoVivo} disponiveis={disponiveis} />
            ) : board.isPlay ? (
              <ProximaPorQuadra entradas={proximasPlay} disponiveis={disponiveis} comGrupos={comGrupos} />
            ) : board.upcoming.length === 0 ? (
              <Vazio>{t('Sem jogos programados adiante.')}</Vazio>
            ) : (
              <div className="grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr))]">
                {board.upcoming.map((jogo) => <LinhaJogo key={jogo.id} jogo={jogo} mostrarRodada />)}
              </div>
            )}
          </Bloco>

          {/* 3. Coluna estreita: a fila (Play), ranking + fila (Americano
              aprimorado) ou ranking + resultados (grade). No Americano
              aprimorado o ranking vem ANTES da fila de propósito: ele é o que
              a sala inteira olha, e a fila já não é a única resposta para
              "quando eu jogo". */}
          <aside
            className={`space-y-8 landscape:lg:col-start-3 landscape:lg:row-start-1 ${
              ehAoVivo ? 'landscape:lg:row-span-3' : 'landscape:lg:row-span-2'
            }`}
          >
            {ehAoVivo && temRanking && (
              <Bloco icon={Trophy} titulo={t('Ranking do dia')}>
                <RankingsDoDia secoes={rankings} />
              </Bloco>
            )}
            {board.isCourtByCourt ? (
              <Bloco icon={ListOrdered} titulo={t('Ordem de participação')}>
                {playView
                  ? (
                    <OrdemDeParticipacao
                      view={playView}
                      onAtleta={podeGerir ? setAtletaAberto : null}
                      porJogo={vagasDaProxima}
                      grupos={comGrupos ? grupos.config : null}
                      proximosIds={proximosIds}
                    />
                  )
                  : null}
              </Bloco>
            ) : (
              <>
                {temRanking && (
                  <Bloco icon={Trophy} titulo={t('Ranking do dia')}>
                    <RankingsDoDia secoes={rankings} />
                  </Bloco>
                )}
                <Bloco icon={CheckCircle2} titulo={t('Últimos resultados')} contagem={board.totals.decided}>
                  {board.recent.length === 0 ? (
                    <Vazio>{t('Nenhum resultado ainda.')}</Vazio>
                  ) : (
                    <div className="space-y-2">
                      {board.recent.map((jogo) => <LinhaResultado key={jogo.id} jogo={jogo} />)}
                    </div>
                  )}
                </Bloco>
              </>
            )}
          </aside>

          {/* 4. Só no Americano aprimorado: as partidas JÁ DISPUTADAS, com
              placar, ocupando a coluna larga. É o registro em ordem que dá
              nome ao formato — no Play ele não existe (não há placar) e na
              grade os resultados já estão na coluna estreita. */}
          {ehAoVivo && (
            <Bloco
              icon={Swords}
              titulo={t('Partidas concluídas')}
              contagem={board.totals.decided}
              className="landscape:lg:col-span-2 landscape:lg:col-start-1 landscape:lg:row-start-3"
            >
              {board.recent.length === 0 ? (
                <Vazio>{t('Nenhuma partida concluída ainda.')}</Vazio>
              ) : (
                <>
                  <div className="grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr))] landscape:[grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr))]">
                    {board.recent.map((jogo) => <LinhaResultado key={jogo.id} jogo={jogo} />)}
                  </div>
                  {board.totals.decided > board.recent.length && (
                    <p className="mt-2 text-center text-sm text-white/30">
                      + {board.totals.decided - board.recent.length} partida(s) anteriores —
                      o histórico completo fica no painel do dia de jogo.
                    </p>
                  )}
                </>
              )}
            </Bloco>
          )}
        </div>

        <footer className="mt-8 border-t border-white/10 pt-4 text-center text-sm text-white/30">
          {!podeGerir
            ? t('Esta tela se atualiza sozinha. Deixe-a aberta durante o dia de jogo.')
            : ehAoVivo
              ? t('Você organiza este dia de jogo: lance o resultado da quadra para liberá-la, depois gere a próxima partida. Clique num nome em quadra para deixá-lo indisponível ou substituí-lo, ou num atleta da ordem para pausar e vincular dupla.')
              : t('Você organiza este Play: clique num nome em quadra para deixá-lo indisponível ou substituí-lo, ou num atleta da ordem para pausar e vincular dupla.')}
        </footer>
      </div>

      {/* Diálogos de organização (só existem para quem organiza). Reaproveitam
          os MESMOS componentes da tela normal, para as duas telas nunca
          divergirem no texto nem nas opções. */}
      {podeGerir && (
        <>
          {/* As duas saídas de encerrar — a diferença entre elas é quem joga
              com quem no resto da noite. Mesmo texto da tela normal. */}
          <ConfirmDialog
            open={!!alvoEncerrar}
            onOpenChange={(v) => !v && setAlvoEncerrar(null)}
            title={t('Encerrar a partida da quadra {n}?', { n: qn(alvoEncerrar?.court ?? '') })}
            description={quadras > 1
              ? t('Criar a próxima AQUI mantém este grupo nesta quadra. Só encerrar deixa a quadra livre — quando as outras terminarem, "Sortear todas as quadras" mistura todo mundo.')
              : t('A partida atual é encerrada e a próxima entra automaticamente nesta quadra (se houver gente suficiente na ordem).')}
            confirmLabel={t('Criar próxima aqui')}
            onConfirm={() => { const g = alvoEncerrar; setAlvoEncerrar(null); if (g) encerrarECriarProxima(g.gid, g.court); }}
            secondaryLabel={quadras > 1 ? t('Só encerrar') : null}
            onSecondary={quadras > 1
              ? () => { const g = alvoEncerrar; setAlvoEncerrar(null); if (g) encerrarSemSortear(g.gid); }
              : null}
          />
          <ConfirmDialog
            open={!!alvoCancelar}
            onOpenChange={(v) => !v && setAlvoCancelar(null)}
            destructive
            title={t('Cancelar jogo?')}
            description={t('O jogo será removido e os jogadores voltam para a fila. Nenhum próximo jogo é criado.')}
            confirmLabel={t('Cancelar jogo')}
            onConfirm={() => { const g = alvoCancelar; setAlvoCancelar(null); if (g) cancelar(g); }}
          />
          {/* Clicar num nome em quadra abre a ESCOLHA (indisponível para esta
              partida × substituir por alguém da fila). É o mesmo componente do
              painel: as duas telas oferecem exatamente as mesmas opções. */}
          <CourtPlayerDialog
            target={alvoSubstituir}
            order={playView ? playView.order : []}
            onClose={() => setAlvoSubstituir(null)}
            onConfirm={({ gid, absentId, replacementId }) => {
              const alvo = alvoSubstituir;
              setAlvoSubstituir(null);
              const entrando = replacementId && playView
                ? playView.order.find((p) => p.id === replacementId)
                : null;
              trocarAusente(gid, absentId, alvo?.player?.name || t('O jogador'), replacementId, entrando?.name || '');
            }}
          />

          {/* Americano aprimorado: o placar entra aqui, no mesmo passo em que
              a partida é encerrada. Só depois disso a quadra oferece o sorteio
              da próxima — os dois passos são deliberados. */}
          <ResultadoDialog
            alvo={alvoResultado}
            ocupado={ocupado}
            onClose={() => setAlvoResultado(null)}
            onConfirm={({ sets }) => {
              const alvo = alvoResultado;
              setAlvoResultado(null);
              if (alvo) salvarResultado({ gid: alvo.gid, court: alvo.court, sets });
            }}
          />

          <AcoesDoAtleta
            atleta={atletaAberto}
            onClose={() => setAtletaAberto(null)}
            onPausar={() => { setPausaPara(atletaAberto); setAtletaAberto(null); }}
            onVoltar={() => { const a = atletaAberto; setAtletaAberto(null); if (a) pausar(a.id, 0); }}
            onDupla={() => { setDuplaPara(atletaAberto); setAtletaAberto(null); }}
            onDesfazerDupla={() => { const a = atletaAberto; setAtletaAberto(null); if (a) vincular(a.id, null); }}
          />
          <SkipDialog
            participant={pausaPara}
            onClose={() => setPausaPara(null)}
            onConfirm={(count) => { const a = pausaPara; setPausaPara(null); if (a) pausar(a.id, count); }}
          />
          <PartnerDialog
            participant={duplaPara}
            participants={participants}
            view={playView || { order: [], inCourt: [], unavailable: [], all: [] }}
            onClose={() => setDuplaPara(null)}
            onConfirm={(partnerId) => { const a = duplaPara; setDuplaPara(null); if (a) vincular(a.id, partnerId); }}
          />
        </>
      )}
    </div>
    </DayScoringProvider>
    </CourtNumbersContext.Provider>
  );
}

/**
 * Lançamento de resultado no telão (Americano aprimorado).
 *
 * Os nomes das duas duplas aparecem em cima de cada campo: num telão, quem
 * digita costuma estar longe da quadra, e trocar o lado A pelo B falseia o
 * ranking do dia inteiro. Por isso também não há valor pré-preenchido —
 * um "0" herdado que ninguém percebeu seria pior do que um campo vazio.
 */
function ResultadoDialog({ alvo, ocupado, onClose, onConfirm }) {
  const qn = useCourtNumber();
  // Um set por padrão, com "Adicionar set" para quem jogou mais de um.
  const [sets, setSets] = useState([{ a: '', b: '' }]);

  // Cada partida começa com os campos limpos: o estado do diálogo anterior
  // nunca pode vazar para o próximo lançamento.
  useEffect(() => { setSets([{ a: '', b: '' }]); }, [alvo?.gid]);

  const valido = setsReady(sets);

  return (
    <Dialog open={!!alvo} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('Lançar resultado — quadra {n}', { n: qn(alvo?.court) })}</DialogTitle>
          <DialogDescription>
            {t('A partida vai para as concluídas com este placar e os quatro voltam ao fim da ordem de participação. A quadra fica livre para a próxima.')}
          </DialogDescription>
        </DialogHeader>

        <SetScoreEditor
          value={sets}
          onChange={setSets}
          labelA={sideNames(alvo?.game?.side_a).join(' · ') || t('Lado A')}
          labelB={sideNames(alvo?.game?.side_b).join(' · ') || t('Lado B')}
        />

        <DialogFooter>
          <V2Button variant="ghost" onClick={onClose}>{t('Cancelar')}</V2Button>
          <V2Button
            onClick={() => onConfirm({ sets })}
            disabled={!valido || ocupado}
          >
            <Check className="mr-1.5 h-4 w-4" /> {t('Salvar resultado')}
          </V2Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Menu de ações de um atleta da fila — o equivalente, no telão, aos botões que
 * ficam na linha do participante na tela normal.
 */
function AcoesDoAtleta({ atleta, onClose, onPausar, onVoltar, onDupla, onDesfazerDupla }) {
  const pausado = (Number(atleta?.skip_remaining) || 0) > 0;
  return (
    <Dialog open={!!atleta} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{atleta?.name}</DialogTitle>
          <DialogDescription>
            {!pausado ? t('Na ordem de participação.')
              : isPausedUntilBack(atleta) ? t('Pausado até voltar.')
                : t('Pausado pelas próximas {n} partida(s).', { n: Number(atleta?.skip_remaining) || 0 })}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          {pausado ? (
            <V2Button onClick={onVoltar}>
              <PlayCircle className="mr-1.5 h-4 w-4" /> {t('Voltar a jogar')}
            </V2Button>
          ) : (
            <V2Button variant="secondary" onClick={onPausar}>
              <Pause className="mr-1.5 h-4 w-4" /> {t('Ficar indisponível')}
            </V2Button>
          )}
          {atleta?.partner_id ? (
            <V2Button variant="ghost" onClick={onDesfazerDupla}>
              <Unlink className="mr-1.5 h-4 w-4" /> {t('Desfazer dupla')}
            </V2Button>
          ) : (
            <V2Button variant="ghost" onClick={onDupla}>
              <Link2 className="mr-1.5 h-4 w-4" /> {t('Vincular dupla')}
            </V2Button>
          )}
        </div>
        <DialogFooter>
          <V2Button variant="ghost" onClick={onClose}>{t('Fechar')}</V2Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
