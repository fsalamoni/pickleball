/**
 * A lista de padrões de formato (docs/26 §21) — a MESMA tela no torneio (aba
 * "Padrões") e no Painel admin (Torneios → Formatos padrão). Quem a monta
 * diz de onde vêm e para onde vão os padrões (`patterns`, `onSave`); aqui só
 * se edita a lista inteira e se salva de uma vez.
 */
import React, { useState } from 'react';
import { toast } from 'sonner';
import { Copy, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  MINIMUM_ACTION_LABELS, PATTERN_KIND, PATTERN_KIND_LABELS, PATTERN_LIMITS,
  bandLabel, describeStages, newPatternId, normalizePattern, withNextVersion,
} from '@/modules/tournament/domain/formatPatterns';
import { TOURNAMENT_STAGE_TYPE, PHASE_DIVISION_MODE } from '@/modules/tournament/domain/constants';
import { sportLabel } from '@/core/domain/sports';
import FormatPatternEditor from './FormatPatternEditor';
import { V2Badge, V2Button, V2EmptyState, V2Select, V2Surface } from '@/v2/ui/primitives';
import { t } from '@/core/i18n';

function novoPadrao() {
  return normalizePattern({
    id: newPatternId(),
    applies: { kinds: [PATTERN_KIND.DOUBLES] },
    minimum: { count: 4 },
    bands: [{ from: 4, to: 5, stages: [{ type: TOURNAMENT_STAGE_TYPE.ROUND_ROBIN, division_mode: PHASE_DIVISION_MODE.SINGLE }] }],
  });
}

/** Um padrão na lista: o que ele diz, faixa a faixa. */
export function PatternSummary({ pattern }) {
  const p = pattern;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {p.applies.kinds.map((k) => <V2Badge key={k}>{t(PATTERN_KIND_LABELS[k])}</V2Badge>)}
        {p.applies.sport && <V2Badge tone="blue">{sportLabel(p.applies.sport)}</V2Badge>}
        {p.public && <V2Badge tone="green">{t('Público')}</V2Badge>}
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

/**
 * `copyFrom`: outros padrões para copiar (os da plataforma, no torneio).
 * `onRestore`: volta aos de fábrica (só no Painel admin).
 */
export default function FormatPatternsManager({
  patterns, onSave, saving = false, intro, copyFrom = null, copyLabel = '', onRestore = null, tournament = null,
}) {
  const [editando, setEditando] = useState(null); // { pattern, index } | null
  const [copiar, setCopiar] = useState('');
  const cheio = patterns.length >= PATTERN_LIMITS.patterns;

  async function gravar(lista, msg) {
    try {
      await onSave(lista);
      toast.success(msg);
    } catch (err) {
      toast.error(err?.message || t('Não foi possível salvar os padrões.'));
    }
  }

  function usar(pattern) {
    const i = editando?.index ?? -1;
    const lista = i >= 0
      ? patterns.map((x, j) => (j === i ? withNextVersion(x, pattern) : x))
      : [...patterns, pattern];
    setEditando(null);
    gravar(lista, t('Padrão salvo.'));
  }

  function remover(i) {
    if (!window.confirm(t('Remover o padrão "{nome}"? As modalidades que já o usam guardam a cópia delas.', { nome: patterns[i].name }))) return;
    gravar(patterns.filter((_, j) => j !== i), t('Padrão removido.'));
  }

  function duplicar(p) {
    setEditando({ pattern: normalizePattern({ ...p, id: newPatternId(), name: t('{nome} (cópia)', { nome: p.name }), version: 1 }), index: -1 });
  }

  function copiarEscolhido() {
    const fonte = (copyFrom || []).find((x) => x.id === copiar);
    if (!fonte) return;
    setCopiar('');
    setEditando({ pattern: normalizePattern({ ...fonte, id: newPatternId(), version: 1 }), index: -1 });
  }

  return (
    <div className="space-y-4">
      <V2Surface className="space-y-3 p-4">
        {intro}
        <div className="flex flex-wrap items-center gap-2">
          <V2Button type="button" onClick={() => setEditando({ pattern: novoPadrao(), index: -1 })} disabled={cheio || saving}>
            <Plus className="h-4 w-4" /> {t('Novo padrão')}
          </V2Button>
          {copyFrom && copyFrom.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <V2Select
                aria-label={copyLabel}
                className="h-11 w-auto min-w-[14rem]"
                value={copiar}
                onChange={(e) => setCopiar(e.target.value)}
                options={[{ value: '', label: copyLabel }, ...copyFrom.map((x) => ({ value: x.id, label: x.name }))]}
              />
              <V2Button type="button" variant="secondary" onClick={copiarEscolhido} disabled={!copiar || cheio || saving}>
                <Copy className="h-4 w-4" /> {t('Copiar')}
              </V2Button>
            </div>
          )}
          {onRestore && (
            <V2Button type="button" variant="ghost" onClick={onRestore} disabled={saving}>{t('Voltar aos de fábrica')}</V2Button>
          )}
        </div>
        {cheio && <p className="text-xs text-gray-500">{t('Limite de {n} padrões.', { n: PATTERN_LIMITS.patterns })}</p>}
      </V2Surface>

      {patterns.length === 0 ? (
        <V2EmptyState title={t('Nenhum padrão ainda')} description={t('Sem padrão, cada modalidade define o próprio formato, como sempre.')} />
      ) : (
        patterns.map((p, i) => (
          <V2Surface key={p.id} as="section" className="space-y-3 p-4" aria-label={p.name}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <h3 className="font-display text-base font-bold text-ink">{p.name}</h3>
              <div className="flex gap-1">
                <V2Button type="button" size="sm" variant="ghost" onClick={() => setEditando({ pattern: p, index: i })} disabled={saving} aria-label={t('Editar {nome}', { nome: p.name })}>
                  <Pencil className="h-4 w-4" />
                </V2Button>
                <V2Button type="button" size="sm" variant="ghost" onClick={() => duplicar(p)} disabled={cheio || saving} aria-label={t('Duplicar {nome}', { nome: p.name })}>
                  <Copy className="h-4 w-4" />
                </V2Button>
                <V2Button type="button" size="sm" variant="ghost" onClick={() => remover(i)} disabled={saving} aria-label={t('Remover {nome}', { nome: p.name })}>
                  <Trash2 className="h-4 w-4" />
                </V2Button>
              </div>
            </div>
            <PatternSummary pattern={p} />
          </V2Surface>
        ))
      )}

      {editando && (
        <FormatPatternEditor
          open
          key={editando.pattern.id}
          pattern={editando.pattern}
          tournament={tournament}
          onClose={() => setEditando(null)}
          onSave={usar}
        />
      )}
    </div>
  );
}
