import React from 'react';
import { Link } from 'react-router-dom';
import { Medal, Check, AlertTriangle, Filter } from 'lucide-react';
import { V2Surface } from '@/v2/ui/primitives';
import { useRankingWorkerStatus } from '@/modules/rating/hooks/useRating';
import { describeRankingWorker, describeRankingExclusions, formatarMomento } from '@/modules/rating/domain/rankingWorkerStatus';
import { t, tk, tn } from '@/core/i18n';

/**
 * RANKING E RATING SÃO AUTOMÁTICOS — o painel que explica por que não há mais
 * botão de recalcular.
 *
 * Havia quatro botões espalhados pelo painel admin ("Recalcular ratings",
 * "Recalcular agora", "Recalcular" no ranking 2.0–8.0 e o backfill dos clubes),
 * e eles eram um problema em três frentes:
 *
 *  1. **Mentiam sobre de quem é a responsabilidade.** Materializar ranking é
 *     escrita que só o admin da plataforma pode fazer, então quem publicava um
 *     resultado dependia de OUTRA pessoa apertar um botão para o seu jogo
 *     aparecer. Na prática, o ranking ficava atrasado até alguém lembrar.
 *  2. **Competiam com o servidor.** Desde a Onda W os gatilhos do Firestore
 *     recalculam sozinhos a cada resultado — o botão só refazia, em duplicado,
 *     o que já tinha sido feito.
 *  3. **Escondiam o defeito real.** Quando algo não entrava no ranking, o
 *     botão "resolvia" e ninguém investigava a causa.
 *
 * O que dispara o recálculo hoje, sem ninguém apertar nada:
 *
 *  - **Torneio**: qualquer resultado lançado, editado ou excluído
 *    (`tournament_matches`) — em torneio o lançamento não é facultativo, então
 *    conta a partir do momento em que entra na plataforma.
 *  - **Dia de jogo / evento de clube**: a PUBLICAÇÃO no ranking, que é uma
 *    decisão de quem organiza, e toda edição ou exclusão posterior
 *    (`club_event_games`).
 *  - **Mudança de elegibilidade** do torneio (arquivar, cancelar, tornar
 *    privado) — o recálculo é integral, então o que saiu some do ranking.
 *  - **Recuperação** a cada 30 min: se entrou resultado sem recálculo (gatilho
 *    perdido com as funções fora do ar), o servidor recalcula sozinho.
 *
 * E o painel MOSTRA quando o servidor recalculou pela última vez. Em
 * 2026-09-22 as funções estavam apagadas pelo deploy de outro aplicativo do
 * mesmo projeto Firebase, a última passada era de 18/09 — e nada dizia isso.
 */
/** A última passada do servidor, dita em uma linha. Falha de leitura não afirma nada. */
function EstadoDoServidor() {
  const { data, isLoading, isError } = useRankingWorkerStatus();
  if (isLoading) return null;
  if (isError) {
    return (
      <p className="mt-3 text-[11px] leading-4 text-gray-500">
        {t('Não foi possível ler agora quando o servidor recalculou pela última vez.')}
      </p>
    );
  }
  const estado = describeRankingWorker(data);
  const fora = describeRankingExclusions(data);
  return (
    <>
    <div className="mt-3 space-y-1.5 rounded-xl bg-gray-50 px-3 py-2 text-[11px] leading-4 text-gray-600">
      {estado.registrado ? (
        <p>
          <strong className="text-ink">{t('Última atualização do servidor:')}</strong>{' '}
          {formatarMomento(estado.ultimaPassadaMs)}
          {estado.motivo ? ` — ${estado.motivo}` : ''}
          {estado.emCurso ? ` · ${t('recalculando agora')}` : ''}
        </p>
      ) : (
        <p>{t('O servidor ainda não registrou nenhum recálculo.')}</p>
      )}
      {estado.erro && (
        <p className="flex items-start gap-1.5 text-amber-700">
          <AlertTriangle aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0" />
          <span>
            {t('A tentativa de {quando} falhou ({erro}). A próxima publicação ou a recuperação agendada tenta de novo.', { quando: formatarMomento(estado.erro.ms), erro: estado.erro.mensagem })}
          </span>
        </p>
      )}
    </div>
    {fora && <ForaDoRanking fora={fora} />}
    </>
  );
}

/**
 * O que a última passada DEIXOU DE FORA, e por quê. É a resposta para "lancei
 * os jogos e o atleta não aparece": quase sempre é um jogador sem conta na
 * inscrição ou um torneio em rascunho/privado — e os dois têm conserto.
 */
function ForaDoRanking({ fora }) {
  if (fora.fora === 0) {
    return (
      <p className="mt-2 text-[11px] leading-4 text-gray-500">
        {t('Todas as {n} partidas decididas da última passada entraram no ranking.', { n: fora.usadas })}
      </p>
    );
  }
  return (
    <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/60 px-3 py-2.5 text-[11px] leading-4 text-gray-700">
      <p className="flex items-center gap-1.5 font-semibold text-ink">
        <Filter aria-hidden="true" className="h-3 w-3" />
        {tn(fora.usadas, '{n} partida no ranking', '{n} partidas no ranking')} · {tn(fora.fora, '{n} ficou de fora', '{n} ficaram de fora')}
      </p>
      <ul className="mt-1.5 space-y-1">
        {fora.linhas.map((l) => (
          <li key={l.chave}><strong className="tabular-nums">{l.quantidade}</strong> {l.texto}</li>
        ))}
      </ul>
      {fora.torneios.length > 0 && (
        <div className="mt-2">
          <p className="font-semibold text-ink">{t('Onde estão:')}</p>
          <ul className="mt-1 space-y-1">
            {fora.torneios.map((tor) => (
              <li key={tor.id || 'sem-torneio'}>
                {tor.id ? (
                  <Link to={`/torneios/${tor.id}/gerenciar`} className="font-semibold text-ink underline">
                    {tor.nome || t('Torneio sem nome visível')}
                  </Link>
                ) : t('Partidas sem torneio')}
                {' — '}{tn(tor.partidasFora, '{n} partida', '{n} partidas')}, {tor.texto}
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="mt-2 text-gray-500">
        {t('Jogo de dia de jogo que não foi PUBLICADO não aparece aqui: ele nem chega ao servidor. Quem organiza publica em “Resultados no ranking”, dentro do dia.')}
        {fora.semPlacar > 0 ? ` ${tn(fora.semPlacar, '{n} partida sem placar (W.O.) não entra no 2.0–8.0, que mede pelo placar.', '{n} partidas sem placar (W.O.) não entram no 2.0–8.0, que mede pelo placar.')}` : ''}
      </p>
      {fora.wo.total > 0 && (
        <p className="mt-1 text-gray-500">
          {t('Pela regra do W.O.: {meio} pela metade e {fora} fora do ranking nacional; {duplas} fora do de duplas.', {
            meio: fora.wo.eloMeio,
            fora: fora.wo.eloFora,
            duplas: fora.wo.duplasFora,
          })}
        </p>
      )}
    </div>
  );
}

export default function RankingAutomatico() {
  return (
    <V2Surface>
      <div className="flex items-center gap-2">
        <Medal className="h-5 w-5 text-ink" />
        <h2 className="font-display text-lg font-bold text-ink">{t('Ranking e rating')}</h2>
      </div>
      <p className="mt-2 text-xs leading-5 text-gray-500">
        {t('Não há nada para acionar aqui. Os três rankings de partida — ELO/nacional, rating 2.0–8.0 e duplas — são recalculados')}{' '}
        <strong>{t('pelo servidor')}</strong>{t(', na hora, a cada resultado que entra, muda ou sai.')}
      </p>
      <ul className="mt-3 space-y-2">
        {[
          [tk('Torneio'), tk('todo resultado lançado, editado ou excluído conta na hora — em torneio o lançamento não é facultativo.')],
          [tk('Dia de jogo e evento de clube'), tk('conta quando quem organiza PUBLICA no ranking, e a cada correção depois disso.')],
          [tk('Saiu do ar'), tk('arquivar, cancelar ou tornar o torneio privado remove os resultados no mesmo instante.')],
          [tk('Rede de segurança'), tk('a cada 30 minutos o servidor confere se entrou resultado sem recálculo — por exemplo, com as funções fora do ar — e recalcula sozinho.')],
        ].map(([titulo, texto]) => (
          <li key={titulo} className="flex items-start gap-2 text-xs leading-5 text-gray-600">
            <Check aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-acid" />
            <span><strong className="text-ink">{t(titulo)}:</strong> {t(texto)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[11px] leading-4 text-gray-400">
        {t('Rajadas (publicar um dia de jogo grava dezenas de partidas de uma vez) são agrupadas num recálculo só. O ranking interno dos clubes segue o mesmo caminho, pelos próprios gatilhos.')}
      </p>
      <EstadoDoServidor />
    </V2Surface>
  );
}
