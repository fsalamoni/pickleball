/**
 * Os editores das LISTAS do torneio (docs/26 §22.4): os mesmos na aba Listas
 * do torneio e nas Listas padrão do Painel admin. Só desenham e devolvem os
 * itens; quem normaliza e grava é o domínio (`tournamentLists.js`).
 *
 * Ordenar é por ↑ ↓ (alvo de 44 px no celular), não por arrastar.
 */
import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react';
import { V2Button, V2Field, V2Input } from '@/v2/ui/primitives';
import {
  AGE_BRACKETS, AGE_LIMITS, AGE_PRESET_LABELS, AGE_PRESETS, AGE_RULE, ageCategoryLabel, ageItemUsageKey, ageRuleText,
  normalizeAgeItems, normalizeAgeRow,
} from '@/modules/tournament/domain/tournamentLists';
import { t } from '@/core/i18n';

const usoTexto = (n) => (n === 1 ? t('usada em 1 modalidade') : t('usada em {n} modalidades', { n }));

/** Uma chave nova para linha própria, que não repete as da lista. */
const novaChave = (items) => {
  const usadas = new Set(items.filter((x) => typeof x !== 'string').map((x) => x.key));
  let i = usadas.size + 1;
  while (usadas.has(`l${i}`)) i += 1;
  return `l${i}`;
};

/** A lista em ordem: cada item com ↑ ↓ e tirar, e quantas modalidades o usam. */
export function OrderedItems({ items, describe, onChange, usage }) {
  const mover = (i, d) => {
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    const nova = [...items];
    [nova[i], nova[j]] = [nova[j], nova[i]];
    onChange(nova);
  };
  if (!items.length) return <p className="text-sm text-gray-500">{t('Nenhum item na lista. Acrescente abaixo.')}</p>;
  return (
    <ol className="divide-y divide-gray-100 rounded-2xl border border-gray-100">
      {items.map((it, i) => {
        const d = describe(it);
        const n = usage?.get(d.usageKey) || 0;
        return (
          <li key={d.id} className="flex items-center gap-2 px-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-ink">
                {d.label}
                {d.own && <span className="ml-2 rounded-full border border-gray-200 px-2 py-0.5 text-2xs font-bold text-ink">{t('Própria')}</span>}
              </p>
              {(d.hint || n > 0) && (
                <p className="text-xs text-gray-500">{[d.hint, n > 0 ? usoTexto(n) : ''].filter(Boolean).join(' · ')}</p>
              )}
            </div>
            <button type="button" aria-label={t('Subir {nome}', { nome: d.label })} disabled={i === 0} onClick={() => mover(i, -1)} className="flex h-11 w-11 items-center justify-center rounded-full text-gray-500 hover:bg-paper disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
            <button type="button" aria-label={t('Descer {nome}', { nome: d.label })} disabled={i === items.length - 1} onClick={() => mover(i, 1)} className="flex h-11 w-11 items-center justify-center rounded-full text-gray-500 hover:bg-paper disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
            <button type="button" aria-label={t('Tirar {nome} da lista', { nome: d.label })} onClick={() => onChange(items.filter((_, k) => k !== i))} className="flex h-11 w-11 items-center justify-center rounded-full text-gray-500 hover:bg-red-50 hover:text-red-600"><X className="h-4 w-4" /></button>
          </li>
        );
      })}
    </ol>
  );
}

/** Os que ainda não estão na lista, para acrescentar com um toque. */
function AddFromCatalog({ options, onAdd }) {
  if (!options.length) return null;
  return (
    <div className="space-y-2">
      <p className="text-2xs font-bold uppercase tracking-widest text-gray-500">{t('Acrescentar')}</p>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button key={o.value} type="button" onClick={() => onAdd(o.value)} title={o.hint} className="inline-flex min-h-11 items-center gap-1 rounded-full border border-gray-200 bg-paper-pure px-3 text-sm font-semibold text-ink hover:border-ink sm:min-h-9">
            <Plus className="h-3.5 w-3.5" /> {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

const describeAge = (it) => (typeof it === 'string'
  ? { id: it, label: ageCategoryLabel(it), hint: ageRuleText(AGE_RULE[it]), usageKey: ageItemUsageKey(it) }
  : { id: `custom:${it.key}`, label: it.label, hint: ageRuleText(it), usageKey: ageItemUsageKey(it), own: true });

/** Faixa etária: catálogo, atalhos e faixas próprias (nome + idade mínima e/ou máxima). */
export function AgeListEditor({ items, onChange, usage, idPrefix = 'lista-idade' }) {
  const [linha, setLinha] = useState({ label: '', min: '', max: '' });
  const [erro, setErro] = useState('');
  const faltam = AGE_BRACKETS.filter((id) => !items.includes(id))
    .map((id) => ({ value: id, label: ageCategoryLabel(id), hint: ageRuleText(AGE_RULE[id]) }));
  const acrescentarLinha = () => {
    const row = normalizeAgeRow({ ...linha, key: novaChave(items) });
    if (!row) {
      setErro(t('Dê um nome e pelo menos uma idade (mínima ou máxima). A mínima não pode passar da máxima.'));
      return;
    }
    if (items.some((x) => typeof x !== 'string' && x.label.toLowerCase() === row.label.toLowerCase())) {
      setErro(t('Já existe uma faixa com esse nome.'));
      return;
    }
    onChange(normalizeAgeItems([...items, row]));
    setLinha({ label: '', min: '', max: '' });
    setErro('');
  };
  return (
    <div className="space-y-4">
      <OrderedItems items={items} describe={describeAge} onChange={onChange} usage={usage} />
      <div className="flex flex-wrap gap-2">
        {Object.keys(AGE_PRESETS).map((k) => (
          <V2Button key={k} type="button" size="sm" variant="ghost" onClick={() => onChange(k === 'padrao'
            ? [...AGE_PRESETS.padrao]
            : normalizeAgeItems([...items, ...AGE_PRESETS[k]]))}
          >
            {t(AGE_PRESET_LABELS[k])}
          </V2Button>
        ))}
      </div>
      <AddFromCatalog options={faltam} onAdd={(id) => onChange([...items, id])} />
      <div className="rounded-2xl bg-paper p-4">
        <p className="text-sm font-bold text-ink">{t('Nova faixa própria')}</p>
        <p className="mt-1 text-xs text-gray-500">{t('Ex.: "Sub-21" até 20 anos, "Master" de 55 a 64 anos. A modalidade guarda o nome e a regra: mudar a lista depois não muda quem já se inscreveu.')}</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-[2fr_1fr_1fr_auto] sm:items-end">
          <V2Field label={t('Nome')} htmlFor={`${idPrefix}-nome`}>
            <V2Input id={`${idPrefix}-nome`} value={linha.label} maxLength={AGE_LIMITS.label} onChange={(e) => setLinha((l) => ({ ...l, label: e.target.value }))} />
          </V2Field>
          <V2Field label={t('Idade mínima')} htmlFor={`${idPrefix}-min`}>
            <V2Input id={`${idPrefix}-min`} type="number" min={AGE_LIMITS.minAge} max={AGE_LIMITS.maxAge} value={linha.min} onChange={(e) => setLinha((l) => ({ ...l, min: e.target.value }))} />
          </V2Field>
          <V2Field label={t('Idade máxima')} htmlFor={`${idPrefix}-max`}>
            <V2Input id={`${idPrefix}-max`} type="number" min={AGE_LIMITS.minAge} max={AGE_LIMITS.maxAge} value={linha.max} onChange={(e) => setLinha((l) => ({ ...l, max: e.target.value }))} />
          </V2Field>
          <V2Button type="button" variant="secondary" onClick={acrescentarLinha}><Plus className="h-4 w-4" /> {t('Acrescentar')}</V2Button>
        </div>
        {erro && <p role="alert" className="mt-2 text-xs font-medium text-red-500">{erro}</p>}
      </div>
    </div>
  );
}

/** Nível: as categorias do esporte e categorias próprias (só o nome). */
export function LevelListEditor({ items, onChange, options, usage, idPrefix = 'lista-nivel' }) {
  const [nome, setNome] = useState('');
  const [erro, setErro] = useState('');
  const rotulo = (v) => options.find((o) => o.value === v)?.label || v;
  const describe = (it) => (typeof it === 'string'
    ? { id: it, label: rotulo(it), usageKey: it }
    : { id: `other:${it.key}`, label: it.label, usageKey: `other:${it.label.toLowerCase()}`, own: true });
  const faltam = options.filter((o) => !items.includes(o.value));
  const acrescentar = () => {
    const n = nome.trim().slice(0, AGE_LIMITS.label);
    if (!n) { setErro(t('Dê um nome à categoria.')); return; }
    if (items.some((x) => typeof x !== 'string' && x.label.toLowerCase() === n.toLowerCase())) { setErro(t('Já existe uma categoria com esse nome.')); return; }
    onChange([...items, { key: novaChave(items), label: n }]);
    setNome('');
    setErro('');
  };
  return (
    <div className="space-y-4">
      <OrderedItems items={items} describe={describe} onChange={onChange} usage={usage} />
      <AddFromCatalog options={faltam} onAdd={(v) => onChange([...items, v])} />
      <div className="rounded-2xl bg-paper p-4">
        <p className="text-sm font-bold text-ink">{t('Nova categoria própria')}</p>
        <p className="mt-1 text-xs text-gray-500">{t('Ex.: "Série A", "Estreantes". É só o nome: a plataforma não confere o nível de quem se inscreve nela.')}</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <V2Field label={t('Nome')} htmlFor={`${idPrefix}-nome`}>
            <V2Input id={`${idPrefix}-nome`} value={nome} maxLength={AGE_LIMITS.label} onChange={(e) => setNome(e.target.value)} />
          </V2Field>
          <V2Button type="button" variant="secondary" onClick={acrescentar}><Plus className="h-4 w-4" /> {t('Acrescentar')}</V2Button>
        </div>
        {erro && <p role="alert" className="mt-2 text-xs font-medium text-red-500">{erro}</p>}
      </div>
    </div>
  );
}

/** Gênero e formato: só escolher quais aparecem (pelo menos um). */
export function SubsetEditor({ items, onChange, options, usage, legend }) {
  const toggle = (v) => {
    const nova = items.includes(v) ? items.filter((x) => x !== v) : options.map((o) => o.value).filter((x) => x === v || items.includes(x));
    if (nova.length) onChange(nova);
  };
  return (
    <fieldset>
      <legend className="sr-only">{legend}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map((o) => {
          const n = usage?.get(o.value) || 0;
          const marcado = items.includes(o.value);
          return (
            <label key={o.value} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-2xl border border-gray-100 px-3 py-2">
              <input type="checkbox" checked={marcado} disabled={marcado && items.length === 1} onChange={() => toggle(o.value)} className="h-4 w-4 accent-ink" />
              <span className="text-sm font-semibold text-ink">{o.label}</span>
              {n > 0 && <span className="ml-auto text-xs text-gray-500">{usoTexto(n)}</span>}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
