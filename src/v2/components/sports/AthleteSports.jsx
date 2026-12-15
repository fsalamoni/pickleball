/**
 * Os esportes de uma PESSOA, com o nível declarado em cada um (docs/62 §5B):
 * "Padel · 5ª categoria". Serve ao perfil público, à Minha área e ao cartão
 * do diretório — `athlete` é o `users` da própria pessoa ou o espelho público.
 *
 * Cala-se como `SportBadges`: com as flags de esporte desligadas e a pessoa só
 * no pickleball, não aparece nada. O pickleball não leva nível aqui (o nível
 * dele tem selo próprio na tela).
 */
import React from 'react';
import { sportLabel, sportsOf, sportLevelsOf } from '@/core/domain/sports';
import { sportLevelLabel } from '@/core/domain/sportLevels';
import { useSports } from '@/core/lib/useSports';
import { V2Badge } from '@/v2/ui/primitives';
import { cn } from '@/core/lib/utils';

export default function AthleteSports({ athlete, className }) {
  const { shows } = useSports();
  const sports = sportsOf(athlete);
  if (!shows(sports)) return null;
  const levels = sportLevelsOf(athlete, sports);
  return (
    <span className={cn('inline-flex flex-wrap gap-1.5', className)}>
      {sports.map((s) => (
        <V2Badge key={s} tone="neutral">
          {sportLabel(s)}{levels[s] ? ` · ${sportLevelLabel(s, levels[s])}` : ''}
        </V2Badge>
      ))}
    </span>
  );
}
