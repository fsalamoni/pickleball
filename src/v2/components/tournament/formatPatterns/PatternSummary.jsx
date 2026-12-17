/**
 * Um padrão de formato em poucas linhas (docs/26 §21): para quem, o mínimo e
 * cada faixa. Arquivo leve, sem o editor: é o que as páginas públicas do
 * torneio importam.
 */
import React from 'react';
import {
  MINIMUM_ACTION_LABELS, PATTERN_KIND_LABELS, bandLabel, describeStages,
} from '@/modules/tournament/domain/formatPatterns';
import { sportLabel } from '@/core/domain/sports';
import { V2Badge } from '@/v2/ui/primitives';
import { t } from '@/core/i18n';

export function PatternSummary({ pattern, showPublic = true }) {
  const p = pattern;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {p.applies.kinds.map((k) => <V2Badge key={k}>{t(PATTERN_KIND_LABELS[k])}</V2Badge>)}
        {p.applies.sport && <V2Badge tone="blue">{sportLabel(p.applies.sport)}</V2Badge>}
        {showPublic && p.public && <V2Badge tone="green">{t('Público')}</V2Badge>}
      </div>
      {p.description && <p className="text-xs text-gray-500">{p.description}</p>}
      <ul className="space-y-1 text-xs text-gray-600">
        <li>
          <strong className="text-ink">{t('Menos de {n}', { n: p.minimum.count })}</strong>
          {' · '}{t(MINIMUM_ACTION_LABELS[p.minimum.action])}{p.minimum.auto ? ` (${t('sozinho')})` : ''}
        </li>
        {p.bands.map((b) => (
          <li key={`${b.from}-${b.to}`}>
            <strong className="text-ink">{bandLabel(b)}</strong> · {describeStages(b.stages, b.from)}
            {b.note ? <span className="text-gray-500"> — {b.note}</span> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default PatternSummary;
