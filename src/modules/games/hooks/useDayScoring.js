import { createContext, createElement, useContext, useMemo } from 'react';
import { scoringOf } from '@/core/domain/sportScoring';

/**
 * O PLACAR DO DIA na tela (multi esportes, etapa 5 — docs/62 §5F).
 *
 * Quem monta o dia (`GameDayModule`, o telão) envolve a tela em
 * `<DayScoringProvider gameDay={…}>`; quem lança ou mostra placar
 * (`SetScoreEditor`, a grade, o ranking do dia) pergunta a `useDayScoring()`.
 * Fora de um provedor — o organizador legado do clube — vale o placar de
 * sempre, o do pickleball.
 */
const DayScoringContext = createContext(null);
const CLASSICO = scoringOf(null);

export function DayScoringProvider({ gameDay, children }) {
  const sport = gameDay?.sport;
  const format = gameDay?.scoring?.format;
  const deuce = gameDay?.scoring?.deuce;
  const value = useMemo(() => scoringOf({ sport, scoring: { format, deuce } }), [sport, format, deuce]);
  return createElement(DayScoringContext.Provider, { value }, children);
}

export function useDayScoring() {
  return useContext(DayScoringContext) || CLASSICO;
}
