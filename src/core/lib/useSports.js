import { useMemo } from 'react';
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
