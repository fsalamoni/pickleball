/**
 * O MEU nível para um documento que tem esporte (vaga de jogo aberto, dia de
 * jogo) — docs/62 §5E.
 *
 * No pickleball é a régua única 2.0–8.0 (`useMyUnifiedLevel`). Em outro
 * esporte é o nível que EU declarei naquele esporte, posto no mesmo eixo por
 * `sportLevelValue` — o de pickleball nunca vale no lugar dele. Nível
 * desconhecido é `null`, e nível desconhecido não barra ninguém.
 *
 * `levelFor` vai direto aonde o domínio pede `level` (`slotActionState`,
 * `openMatchSectionModel`, `buildPlayList`), que aceitam número ou função.
 */
import { useCallback } from 'react';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { isDefaultSport, sportLevelsOf, sportOf } from '@/core/domain/sports';
import { sportLevelValue } from '@/core/domain/sportLevels';
import { useMyUnifiedLevel } from './useMyUnifiedLevel';

export function useMyLevelFor() {
  const { userProfile } = useAuth();
  const { level } = useMyUnifiedLevel();
  const levelFor = useCallback((doc) => {
    if (isDefaultSport(doc)) return level;
    const sport = sportOf(doc);
    return sportLevelValue(sport, sportLevelsOf(userProfile)[sport]);
  }, [level, userProfile]);
  return { level, levelFor };
}
