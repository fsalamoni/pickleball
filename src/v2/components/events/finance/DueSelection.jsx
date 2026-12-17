/**
 * A ESCOLHA de uma participação no financeiro do evento (docs/59 §6): quantas
 * pessoas em cada categoria e quantos itens extras (com tamanho/opção). É a
 * mesma para quem paga e para a organização montar a de alguém. O total é
 * uma prévia — quem grava e confere é o servidor.
 */
import React from 'react';
import { V2NumberInput } from '@/v2/ui/V2NumberInput';
import { formatBrlCents } from '@/modules/tournament/domain/payment.js';
import { QTY_MAX, CATEGORY_KIND_LABELS, dueAmount } from '@/modules/events/domain/finance';
import { t } from '@/core/i18n';

/** Estado da tela ← participação gravada (ou a sugestão). */
export function selectionState(sel = {}) {
  const lines = {};
  (sel.lines || []).forEach((l) => { lines[l.cat] = (lines[l.cat] || 0) + (Number(l.qty) || 0); });
  const extras = {};
  (sel.extras || []).forEach((e) => { const k = `${e.id}|${e.option || ''}`; extras[k] = (extras[k] || 0) + (Number(e.qty) || 0); });
  return { lines, extras };
}

/** Estado da tela → o que vai ao servidor. */
export function selectionPayload(state) {
  return {
    lines: Object.entries(state.lines).filter(([, q]) => q > 0).map(([cat, qty]) => ({ cat, qty })),
    extras: Object.entries(state.extras).filter(([, q]) => q > 0).map(([k, qty]) => {
      const [id, option] = k.split('|');
      return { id, option, qty };
    }),
  };
}

/** O total da escolha com os preços de AGORA (prévia). */
export function selectionTotal(settings, state, adjustCents = 0) {
  const cats = new Map((settings.categories || []).map((c) => [c.id, c]));
  const exts = new Map((settings.extras || []).map((x) => [x.id, x]));
  const p = selectionPayload(state);
  return dueAmount({
    lines: p.lines.map((l) => ({ qty: l.qty, price_cents: cats.get(l.cat)?.price_cents || 0 })),
    extras: p.extras.map((e) => ({ qty: e.qty, price_cents: exts.get(e.id)?.price_cents || 0 })),
    adjust_cents: adjustCents,
  });
}

/** `onlyExtras`: no torneio (docs/64 §7) as linhas saem das inscrições; só os extras se escolhem. */
export default function DueSelection({ settings, value, onChange, idPrefix = 'fin', onlyExtras = false }) {
  const setLine = (cat, q) => onChange({ ...value, lines: { ...value.lines, [cat]: q } });
  const setExtra = (k, q) => onChange({ ...value, extras: { ...value.extras, [k]: q } });
  const num = (e) => Math.max(0, Math.min(QTY_MAX, Math.trunc(Number(e?.target ? e.target.value : e) || 0)));

  return (
    <div className="space-y-4">
      {!onlyExtras && (
      <fieldset className="space-y-2">
        <legend className="text-sm font-bold text-ink">{t('Quem vai')}</legend>
        {(settings.categories || []).map((c) => (
          <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-paper px-3 py-2">
            <label htmlFor={`${idPrefix}-cat-${c.id}`} className="min-w-0 text-sm">
              <span className="font-semibold text-ink">{c.name}</span>
              <span className="block text-xs text-gray-500">
                {[t(CATEGORY_KIND_LABELS[c.kind]), c.plays ? t('joga') : t('não joga'), c.price_cents ? formatBrlCents(c.price_cents) : t('Gratuito')].join(' · ')}
              </span>
            </label>
            <V2NumberInput id={`${idPrefix}-cat-${c.id}`} compacto min={0} max={QTY_MAX} value={value.lines[c.id] || 0} onChange={(e) => setLine(c.id, num(e))} rotulo={c.name} inputClassName="w-14 text-center" />
          </div>
        ))}
      </fieldset>
      )}
      {(settings.extras || []).length > 0 && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-bold text-ink">{t('Itens extras')}</legend>
          {(settings.extras || []).flatMap((x) => (x.options.length ? x.options : ['']).map((op) => {
            const k = `${x.id}|${op}`;
            const nome = op ? `${x.name} (${op})` : x.name;
            return (
              <div key={k} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-paper px-3 py-2">
                <label htmlFor={`${idPrefix}-ext-${k}`} className="min-w-0 text-sm">
                  <span className="font-semibold text-ink">{nome}</span>
                  <span className="block text-xs text-gray-500">{x.price_cents ? formatBrlCents(x.price_cents) : t('Gratuito')}</span>
                </label>
                <V2NumberInput id={`${idPrefix}-ext-${k}`} compacto min={0} max={QTY_MAX} value={value.extras[k] || 0} onChange={(e) => setExtra(k, num(e))} rotulo={nome} inputClassName="w-14 text-center" />
              </div>
            );
          }))}
        </fieldset>
      )}
    </div>
  );
}
