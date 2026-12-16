/**
 * Como o TORNEIO cobra (docs/63), dentro de "Configurar" do financeiro: valor
 * por modalidade (o de sempre) ou por NÚMERO de inscrições — a tabela de
 * degraus com a prévia do total, como cada modalidade entra na contagem, o
 * limite por atleta e o que acontece com a diferença quando alguém cancela.
 * Só monta o formulário; quem confere e grava é o servidor.
 */
import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useModalities } from '@/modules/tournament/hooks/useTournament';
import {
  MAX_PER_ATHLETE_MAX, MODALITY_PRICING, MODALITY_PRICING_LABELS, PRICING_MODES, PRICING_MODE_LABELS, REFUND_MODES, REFUND_MODE_LABELS, TIERS_MAX, tierLabel, tierTotal,
} from '@/modules/tournament/domain/bag';
import { parseBrlCents } from '@/modules/federations/domain/charges';
import { formatBrlCents } from '@/modules/tournament/domain/payment.js';
import { localInputToMs, msToLocalInput } from '@/modules/events/domain/seats';
import { V2Button, V2ErrorState, V2Field, V2Input, V2Select } from '@/v2/ui/primitives';
import { t } from '@/core/i18n';

const reais = (cents) => (Number.isFinite(cents) ? (cents / 100).toFixed(2).replace('.', ',') : '');

/** O que veio do servidor → o estado do formulário. */
export function pricingForm(p = {}) {
  const tiers = Array.isArray(p.tiers) && p.tiers.length ? p.tiers.map(reais) : ['', '', '', ''];
  return {
    mode: PRICING_MODES.includes(p.mode) ? p.mode : 'modality',
    tiers,
    max: p.max_per_athlete ? String(p.max_per_athlete) : '',
    refund: p.refund || 'refund',
    no_refund_after: msToLocalInput(p.no_refund_after_ms),
    kinds: { ...(p.modality_kinds || {}) },
  };
}

/** O estado do formulário → o que vai ao servidor (ou `{ error }`). */
export function pricingPayload(f) {
  const tiers = f.mode === 'count' ? f.tiers.filter((x) => String(x).trim()).map(parseBrlCents) : [];
  if (tiers.some((c) => !Number.isFinite(c))) return { error: t('Preencha o valor de cada inscrição da tabela (0,00 para gratuita).') };
  if (f.mode === 'count' && !tiers.length) return { error: t('Diga ao menos o valor da 1ª inscrição.') };
  return {
    pricing: {
      mode: f.mode,
      tiers,
      max_per_athlete: f.max.trim() ? Number(f.max) : null,
      refund: f.refund,
      no_refund_after_ms: localInputToMs(f.no_refund_after),
      modality_kinds: f.kinds,
    },
  };
}

export default function TournamentBagPricing({ tournamentId, value: f, onChange }) {
  const mods = useModalities(tournamentId);
  const set = (patch) => onChange({ ...f, ...patch });
  const tiersCents = f.tiers.filter((x) => String(x).trim()).map(parseBrlCents).filter(Number.isFinite);
  return (
    <section className="space-y-4">
      <h3 className="text-sm font-bold text-ink">{t('Como cobrar as inscrições')}</h3>
      <fieldset className="space-y-2">
        <legend className="sr-only">{t('Como cobrar as inscrições')}</legend>
        {PRICING_MODES.map((m) => (
          <label key={m} className="flex items-start gap-2 text-sm text-ink">
            <input type="radio" name={`bag-mode-${tournamentId}`} value={m} checked={f.mode === m} onChange={() => set({ mode: m })} className="mt-0.5 h-4 w-4" />
            <span>
              <span className="font-semibold">{t(PRICING_MODE_LABELS[m])}</span>
              <span className="block text-xs text-gray-500">
                {m === 'modality'
                  ? t('Cada inscrição custa o valor da modalidade (aba Modalidades). Na dupla, quem inscreve paga a inscrição toda.')
                  : t('Cada atleta paga pela quantidade de inscrições dele, não importa a ordem: a 1ª custa um valor, a 2ª outro… Na dupla, cada um paga a própria.')}
              </span>
            </span>
          </label>
        ))}
      </fieldset>

      {f.mode === 'count' && (
        <>
          <div className="space-y-2">
            <p className="text-xs text-gray-500">{t('O último valor da tabela vale para todas as inscrições seguintes.')}</p>
            {f.tiers.map((v, i) => (
              <div key={i} className="flex items-end gap-2">
                <V2Field
                  label={i === f.tiers.length - 1 && f.tiers.length > 1 ? t('A partir da {n}ª (R$ cada)', { n: i + 1 }) : t('{rotulo} (R$)', { rotulo: tierLabel(i + 1) })}
                  htmlFor={`bag-tier-${i}`}
                  className="w-48"
                >
                  <V2Input id={`bag-tier-${i}`} inputMode="decimal" placeholder="0,00" value={v} onChange={(e) => set({ tiers: f.tiers.map((x, j) => (j === i ? e.target.value : x)) })} />
                </V2Field>
                {f.tiers.length > 1 && (
                  <V2Button type="button" size="sm" variant="ghost" onClick={() => set({ tiers: f.tiers.filter((_, j) => j !== i) })} aria-label={t('Tirar a {rotulo}', { rotulo: tierLabel(i + 1) })}><Trash2 className="h-4 w-4" /></V2Button>
                )}
              </div>
            ))}
            {f.tiers.length < TIERS_MAX && (
              <V2Button type="button" size="sm" variant="secondary" onClick={() => set({ tiers: [...f.tiers, ''] })}><Plus className="h-4 w-4" />{t('Mais um valor')}</V2Button>
            )}
            {tiersCents.length > 0 && (
              <p className="rounded-2xl bg-paper px-3 py-2 text-xs text-gray-600">
                {[1, 2, 3, 4, 5].map((n) => t('{n} inscrição(ões): {valor}', { n, valor: formatBrlCents(tierTotal(tiersCents, n)) })).join(' · ')}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <p className="text-sm font-semibold text-ink">{t('Cada modalidade')}</p>
            {mods.isError && <V2ErrorState inline title={t('Não deu para carregar as modalidades.')} onRetry={mods.refetch} />}
            {(mods.data || []).map((m) => (
              <V2Field key={m.id} label={m.name} htmlFor={`bag-kind-${m.id}`}>
                <V2Select
                  id={`bag-kind-${m.id}`}
                  value={f.kinds[m.id] || 'count'}
                  onChange={(e) => set({ kinds: { ...f.kinds, [m.id]: e.target.value } })}
                  options={MODALITY_PRICING.map((k) => ({ value: k, label: k === 'own' ? `${t(MODALITY_PRICING_LABELS[k])} · ${formatBrlCents(m.entry_fee_cents || 0)}` : t(MODALITY_PRICING_LABELS[k]) }))}
                />
              </V2Field>
            ))}
            <p className="text-xs text-gray-500">{t('Equipes pagam sempre o valor da modalidade, pelo capitão.')}</p>
          </div>

          <V2Field label={t('Máximo de inscrições por atleta')} htmlFor={`bag-max-${tournamentId}`} hint={t('Em branco, sem limite (até {n}).', { n: MAX_PER_ATHLETE_MAX })}>
            <V2Input id={`bag-max-${tournamentId}`} type="number" min={1} max={MAX_PER_ATHLETE_MAX} value={f.max} onChange={(e) => set({ max: e.target.value })} className="w-32" />
          </V2Field>
        </>
      )}

      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold text-ink">{t('Quando alguém cancela uma inscrição já paga')}</legend>
        {REFUND_MODES.map((r) => (
          <label key={r} className="flex items-center gap-2 text-sm text-ink">
            <input type="radio" name={`bag-refund-${tournamentId}`} value={r} checked={f.refund === r} onChange={() => set({ refund: r })} className="h-4 w-4" />
            {t(REFUND_MODE_LABELS[r])}
          </label>
        ))}
      </fieldset>
      <V2Field label={t('Sem devolução depois de')} htmlFor={`bag-norefund-${tournamentId}`} hint={t('Em branco, sempre devolve. Depois desta data, a inscrição cancelada continua na sacola e o valor não volta.')}>
        <V2Input id={`bag-norefund-${tournamentId}`} type="datetime-local" value={f.no_refund_after} onChange={(e) => set({ no_refund_after: e.target.value })} />
      </V2Field>
    </section>
  );
}
