import React from 'react';
import { Plus, X } from 'lucide-react';
import { V2Input } from '@/v2/ui/primitives';
import { resultFromSets } from '@/modules/games/domain/gameSets';
import { useDayScoring } from '@/modules/games/hooks/useDayScoring';
import {
  addPieceLabel, isMatchTiebreak, pieceLabel, scoringSummary, setIssue, tallyText, unitWord,
} from '@/core/domain/sportScoring';
import { t } from '@/core/i18n';

const emBranco = (s) => (s?.a ?? '') === '' && (s?.b ?? '') === '';

/**
 * O placar de uma partida, por sets. Começa com UM set (a regra) e oferece
 * "Adicionar set" na hora do lançamento; com dois ou mais, cada set tem o seu
 * X para remover e a linha de baixo diz como fica (2 × 1) ou o que falta.
 *
 * Num dia de OUTRO esporte (`useDayScoring`, docs/62 §5F) a tela fala a língua
 * dele: games no lugar de pontos, "Game 1" no badminton, o match tie-break na
 * linha dele, e um placar em branco já abre com as parciais que o formato pede
 * (duas num melhor de 3). O placar que foge da regra do formato é AVISADO,
 * nunca barrado: jogo de dia de jogo é combinado na quadra.
 *
 * Controlado: `value` é a lista de sets digitados ({ a, b } em texto) e
 * `onChange` recebe a lista nova. A validação é a do domínio
 * (`resultFromSets`), a mesma que o serviço refaz antes de gravar.
 */
export default function SetScoreEditor({
  value, onChange, labelA = t('Lado A'), labelB = t('Lado B'), disabled = false, size = 'md',
}) {
  const scoring = useDayScoring();
  const recebidos = Array.isArray(value) && value.length > 0 ? value : [{ a: '', b: '' }];
  // Placar ainda em branco: abre com as parciais do formato (o primeiro
  // caractere digitado já devolve a lista inteira a quem controla).
  // Enquanto nada foi digitado não há o que remover (a lista de quem controla
  // ainda é a de uma linha, e ela voltaria a abrir assim).
  const aberturaDoFormato = recebidos.length === 1 && emBranco(recebidos[0]) && scoring.startRows > 1;
  const sets = aberturaDoFormato
    ? Array.from({ length: scoring.startRows }, () => ({ a: '', b: '' }))
    : recebidos;
  const varios = sets.length > 1;
  const largura = size === 'sm' ? 'w-16' : 'w-20';

  // A marca do match tie-break é da LINHA (a decisiva do formato), não do que
  // foi digitado: remover um set tira a marca de quem subiu de posição.
  const emitir = (lista) => onChange(lista.map((s, i) => ({
    a: s.a, b: s.b, ...(lista.length > 1 && isMatchTiebreak(scoring, i) ? { mtb: true } : {}),
  })));
  const alterar = (i, lado, v) => emitir(sets.map((s, k) => (k === i ? { ...s, [lado]: v } : s)));
  const remover = (i) => emitir(sets.filter((_, k) => k !== i));
  const adicionar = () => emitir([...sets, { a: '', b: '' }]);

  const preenchidos = sets.every((s) => s.a !== '' && s.b !== '');
  const resumo = varios && preenchidos ? resultFromSets(sets) : null;
  const aviso = sets.map((s, i) => setIssue(scoring, s, i)).find(Boolean);
  const formato = scoringSummary(scoring);
  const rotulo = (i) => pieceLabel(scoring, i);
  const remocao = (i) => (scoring.piece === 'game'
    ? t('Remover o game {n}', { n: i + 1 })
    : t('Remover o set {n}', { n: i + 1 }));

  return (
    <div className="space-y-2">
      {formato && (
        <p className="text-center text-2xs text-gray-500">
          {t('{formato}. O placar é em {unidade}.', { formato, unidade: unitWord(scoring) })}
        </p>
      )}
      <div className="flex items-center justify-center gap-2 text-2xs font-semibold text-gray-500">
        {varios && <span className="w-12" aria-hidden="true" />}
        <span className={`${largura} truncate text-center`} title={labelA}>{labelA}</span>
        <span className="w-3" aria-hidden="true" />
        <span className={`${largura} truncate text-center`} title={labelB}>{labelB}</span>
        {varios && <span className="w-7" aria-hidden="true" />}
      </div>
      {sets.map((s, i) => (
        <div key={i} className="flex items-center justify-center gap-2">
          {varios && <span className="w-12 text-right text-2xs font-semibold leading-tight text-gray-500">{rotulo(i)}</span>}
          <V2Input
            className={`${largura} text-center tabular-nums`}
            inputMode="numeric"
            value={s.a}
            disabled={disabled}
            onChange={(e) => alterar(i, 'a', e.target.value)}
            placeholder="0"
            aria-label={varios ? `${rotulo(i)}, ${labelA}` : `${t('Placar')}, ${labelA}`}
          />
          <span className="w-3 text-center text-xs text-gray-500">×</span>
          <V2Input
            className={`${largura} text-center tabular-nums`}
            inputMode="numeric"
            value={s.b}
            disabled={disabled}
            onChange={(e) => alterar(i, 'b', e.target.value)}
            placeholder="0"
            aria-label={varios ? `${rotulo(i)}, ${labelB}` : `${t('Placar')}, ${labelB}`}
          />
          {aberturaDoFormato && <span className="w-7" aria-hidden="true" />}
          {varios && !aberturaDoFormato && (
            <button
              type="button"
              onClick={() => remover(i)}
              disabled={disabled}
              className="flex h-7 w-7 items-center justify-center rounded-full text-gray-400 hover:bg-gray-100 hover:text-red-600"
              aria-label={remocao(i)}
              title={remocao(i)}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      ))}
      <div className="flex flex-col items-center gap-1">
        {sets.length < scoring.maxSets && (
          <button
            type="button"
            onClick={adicionar}
            disabled={disabled}
            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-2xs font-semibold text-gray-500 hover:bg-gray-100 hover:text-ink disabled:opacity-50"
          >
            <Plus className="h-3 w-3" /> {addPieceLabel(scoring)}
          </button>
        )}
        {resumo && (
          <p className={`text-2xs ${resumo.ok ? 'text-gray-500' : 'text-amber-700'}`} role="status">
            {resumo.ok ? tallyText(scoring, resumo.fields) : resumo.error}
          </p>
        )}
        {aviso && (
          <p className="text-center text-2xs text-amber-700" role="status">
            {t('{aviso} Se foi combinado diferente, pode salvar assim.', { aviso })}
          </p>
        )}
      </div>
    </div>
  );
}
