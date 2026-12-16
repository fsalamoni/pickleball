/**
 * As duas peças de esporte da plataforma (docs/62): o SELETOR (`SportPicker`)
 * e os SELOS (`SportBadges`). Toda tela usa estas — nenhuma escreve a própria
 * lista de esportes.
 *
 * As duas se calam sozinhas: o seletor some quando só há um esporte para
 * escolher, e os selos somem quando a plataforma só tem pickleball liberado e
 * a coisa mostrada é de pickleball. Com as flags de esporte desligadas, a
 * tela fica como sempre foi.
 */
import React, { useState } from 'react';
import { DEFAULT_SPORT, sportLabel } from '@/core/domain/sports';
import { t } from '@/core/i18n';
import { useSports } from '@/core/lib/useSports';
import { V2Badge, V2FilterChip } from '@/v2/ui/primitives';
import { cn } from '@/core/lib/utils';

/**
 * O seletor de UMA escolha com muitos esportes, no celular, eram quatro linhas
 * de botões antes da lista. Com `mine` (os esportes da pessoa) ele mostra só
 * os dela e o escolhido, mais "Mais esportes (N)", que abre o resto. Esconder
 * um só não vale o toque: aí mostra todos.
 */
export function compactSportChoices(choices, mine, value) {
  if (!Array.isArray(mine) || choices.length < 5) return choices;
  const meus = mine.length > 0 ? mine : [DEFAULT_SPORT];
  const curtos = choices.filter((id) => id === value || meus.includes(id));
  return choices.length - curtos.length > 1 ? curtos : choices;
}

/**
 * Seletor de esportes por toque. `multiple` (padrão): `value` é a lista e
 * tocar liga/desliga cada um. Sem `multiple`: `value` é um id (ou `''` para
 * "todos", quando `allLabel` é informado) e tocar escolhe.
 *
 * `options`: a lista vem da COISA (os esportes que a quadra ou a arena já
 * recebe — a reserva escolhe entre eles), não do que a plataforma libera.
 */
export function SportPicker({ value, onChange, multiple = true, allLabel = '', label, className, options, mine }) {
  const { choicesFor } = useSports();
  const [todos, setTodos] = useState(false);
  const atuais = multiple ? (value || []) : (value ? [value] : []);
  const choices = options || choicesFor(atuais);
  if (choices.length < 2) return null;
  const visiveis = todos || multiple ? choices : compactSportChoices(choices, mine, value);
  const escondidos = choices.length - visiveis.length;
  const toggle = (id) => {
    if (!multiple) { onChange(id); return; }
    onChange(atuais.includes(id) ? atuais.filter((s) => s !== id) : [...atuais, id]);
  };
  return (
    <div role="group" aria-label={label} className={cn('flex flex-wrap gap-2', className)}>
      {!multiple && allLabel && (
        <V2FilterChip active={!value} onClick={() => onChange('')}>{allLabel}</V2FilterChip>
      )}
      {visiveis.map((id) => (
        <V2FilterChip key={id} active={atuais.includes(id)} onClick={() => toggle(id)}>
          {sportLabel(id)}
        </V2FilterChip>
      ))}
      {escondidos > 0 && (
        <V2FilterChip onClick={() => setTodos(true)}>
          {t('Mais esportes ({n})', { n: escondidos })}
        </V2FilterChip>
      )}
    </div>
  );
}

/** Os esportes de uma coisa, em selos. */
export function SportBadges({ sports = [], tone = 'neutral', className }) {
  const { shows } = useSports();
  if (!shows(sports)) return null;
  return (
    <span className={cn('inline-flex flex-wrap gap-1.5', className)}>
      {sports.map((id) => <V2Badge key={id} tone={tone}>{sportLabel(id)}</V2Badge>)}
    </span>
  );
}
