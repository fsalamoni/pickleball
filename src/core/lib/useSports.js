import { useMemo, useState } from 'react';
import { useFeatureFlags } from '@/core/lib/FeatureFlagsContext';
import { enabledSports, sportChoices, showsSports } from '@/core/domain/sports';

/**
 * Os esportes na tela (docs/62). Toda tela pergunta aqui, nunca às flags:
 *  - `enabled`: os liberados na plataforma (pickleball + os de flag ligada);
 *  - `multi`: há mais de um liberado (com as flags desligadas, `false`);
 *  - `choicesFor(atuais)`: o que um seletor oferece — os liberados mais os que
 *    a coisa já tem;
 *  - `shows(esportes)`: a tela deve falar de esporte para esta coisa?
 */
export function useSports() {
  const { flags } = useFeatureFlags();
  return useMemo(() => {
    const enabled = enabledSports(flags);
    return {
      enabled,
      multi: enabled.length > 1,
      choicesFor: (current) => sportChoices(flags, current),
      shows: (sports) => showsSports(flags, sports),
    };
  }, [flags]);
}

/**
 * A escolha de UM esporte entre os que a coisa recebe (a quadra, a arena) —
 * é o que a reserva pergunta. Com menos de dois não há o que escolher: devolve
 * `''` e a tela não pergunta nada (a arena só de pickleball fica como sempre).
 * Com dois ou mais, começa no primeiro da lista e nunca fica sem escolha.
 *
 * @param {string[]} options os esportes da coisa (`sportsOf`, `arenaSportsFromCourts`)
 * @returns {[string, (id: string) => void]}
 */
export function useSportChoice(options = []) {
  const [picked, setPicked] = useState('');
  const sport = options.length > 1 ? (options.includes(picked) ? picked : options[0]) : '';
  return [sport, setPicked];
}
