/**
 * Selo "Exceção à regra" de um JOGO (docs/61). O mesmo na lista de jogos, na
 * aba de sorteio, na página pública, no telão e na impressão — por isso não
 * depende do V2: as telas públicas V1 também o usam.
 */
import React from 'react';
import { describeAmericanoComplement, isComplementMatch, substitutesOf } from '../domain/americanoExceptions.js';
import { isConsolationMatch, isLuckyLoserMatch } from '../domain/luckyLoser.js';
import { describePhaseExceptions } from '../domain/phaseExceptions.js';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { t } from '@/core/i18n';

export default function ExceptionBadge({ match, className = '' }) {
  let rotulo;
  let titulo;
  if (isComplementMatch(match)) {
    const d = describeAmericanoComplement(match.exception);
    rotulo = t('Exceção à regra · jogo de complemento');
    titulo = d ? d.lines.join(' ') : undefined;
  } else if (isLuckyLoserMatch(match)) {
    rotulo = t('Exceção à regra · lucky loser');
    titulo = t('O vencedor deste jogo desistiu antes do próximo, e quem perdeu seguiu na chave no lugar dele.');
  } else if (isConsolationMatch(match)) {
    rotulo = t('Exceção à regra · consolação');
    titulo = t('Jogo da chave de consolação: quem perdeu o primeiro jogo na chave principal joga de novo. Não muda o pódio.');
  } else if (substitutesOf(match).some((s) => s.late)) {
    rotulo = t('Exceção à regra · substituto');
    titulo = t('Um atleta ainda não tinha chegado e outro entrou no lugar dele neste jogo. O jogo vale para os outros três; o substituto não pontua com ele na classificação.');
  } else if (substitutesOf(match).length > 0) {
    rotulo = t('Exceção à regra · substituto');
    titulo = t('Um atleta desistiu e outro entrou no lugar dele neste jogo. O jogo vale para os outros três; o substituto não pontua com ele na classificação.');
  } else {
    return null;
  }
  return (
    <span
      title={titulo}
      className={`inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-2xs font-bold text-amber-800 print:border-black print:bg-white print:text-black ${className}`}
    >
      {rotulo}
    </span>
  );
}

/**
 * Os avisos de exceção na CLASSIFICAÇÃO da fase: o texto inteiro, porque é
 * ali que a pessoa pergunta "por que ele tem um jogo a menos contado?" ou
 * "por que fulano sumiu da tabela?". `info` é o `exceptionInfo` da fase
 * (`rankingService`). As exceções gravadas aparecem sempre; as de contexto
 * (grupos desiguais, folga, repescagem), só com a flag `format_exceptions`.
 * Sai também no papel: não é `print:hidden`.
 */
export function PhaseExceptionNotes({ info, className = '' }) {
  const contextual = useFeatureFlag(FEATURE_FLAG.FORMAT_EXCEPTIONS);
  if (!info?.phase) return null;
  const notas = describePhaseExceptions(info.phase, {
    contextual,
    isLast: info.isLast,
    groupSizes: info.groupSizes,
    nameOf: (id) => info.names?.[id] || id,
  });
  if (notas.length === 0) return null;
  return (
    <div className={`space-y-2 ${className}`}>
      {notas.map((d) => (
        <div key={d.kind} className="rounded-xl border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900 print:border-black print:bg-white print:text-black">
          <p className="font-bold">{t('Exceção à regra')} · {d.title}</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {d.lines.map((linha) => <li key={linha}>{linha}</li>)}
          </ul>
        </div>
      ))}
    </div>
  );
}
