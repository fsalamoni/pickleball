/**
 * Os NÚMEROS DAS QUADRAS do local de um dia de jogo (docs/25 §17).
 *
 * O jogo guarda a quadra DO DIA (1…N, a fila e o sorteio contam assim); a tela
 * mostra a quadra DO LOCAL (`game_days.court_numbers`). Quem monta o dia
 * (`GameDayModule`, telão) fornece a lista uma vez; cada rótulo pergunta a
 * `useCourtNumber()` em vez de receber a lista por props em cascata.
 * Sem provedor (ou sem lista) o número é o próprio — dado antigo igual.
 */
import { createContext, useContext } from 'react';
import { courtNumberAt } from '@/core/domain/courtNumbers';

export const CourtNumbersContext = createContext(null);

/** `(quadraDoDia) => número no local`. */
export function useCourtNumber() {
  const numeros = useContext(CourtNumbersContext);
  return (k) => courtNumberAt(numeros, k);
}
