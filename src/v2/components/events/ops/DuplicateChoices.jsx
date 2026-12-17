/**
 * O que mais levar ao DUPLICAR o evento (docs/65 §7.1), além dos ajustes de
 * sempre: a equipe, o quadro e as tarefas, os parceiros (como contatos) e o
 * local. Cada item só aparece com a ferramenta ligada; nasce tudo marcado.
 * O servidor (`copy_from`, `include`) decide o que de fato vai.
 */
import React, { useMemo, useState } from 'react';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { t } from '@/core/i18n';

export function useDuplicateChoices({ semData = false } = {}) {
  const parceiros = useFeatureFlag(FEATURE_FLAG.EVENT_PARTNERS);
  const local = useFeatureFlag(FEATURE_FLAG.EVENT_VENUE);
  const opcoes = useMemo(() => [
    { id: 'team', label: t('A equipe (quem tem conta recebe o convite de novo)') },
    {
      id: 'board',
      label: semData
        ? t('O quadro e as tarefas (todas abertas; os prazos ficam em branco)')
        : t('O quadro e as tarefas (todas abertas, prazos andando com a data)'),
    },
    ...(parceiros ? [{ id: 'partners', label: t('Os parceiros, como contatos (sem valores, parcelas nem acordos)') }] : []),
    ...(local ? [{ id: 'venue', label: t('O local e a lista de materiais (sem os pedidos de quadras)') }] : []),
  ], [parceiros, local, semData]);
  const [fora, setFora] = useState(() => new Set());
  const include = opcoes.map((o) => o.id).filter((id) => !fora.has(id));
  const alternar = (id) => setFora((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const campos = (
    <fieldset className="space-y-2">
      <legend className="mb-1 text-sm font-semibold text-ink">{t('Levar também')}</legend>
      {opcoes.map((o) => (
        <label key={o.id} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-2xl border border-gray-100 px-3 text-sm">
          <input type="checkbox" className="h-4 w-4 accent-ink" checked={!fora.has(o.id)} onChange={() => alternar(o.id)} />
          {o.label}
        </label>
      ))}
    </fieldset>
  );
  return { include, campos };
}
