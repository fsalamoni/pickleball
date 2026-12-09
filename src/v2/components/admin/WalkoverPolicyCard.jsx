import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { t, tk } from '@/core/i18n';
import {
  WO_REASONS, WO_ELO, WO_DOUBLES, WO_PRESETS, WO_PRESET_IDS, matchingWoPreset, normalizeWalkoverPolicy,
} from '@/modules/rating/domain/walkoverPolicy';
import { useWalkoverPolicy, useSaveWalkoverPolicy } from '@/modules/rating/hooks/useWalkoverPolicy';
import { WO_REASON_LABEL } from '@/v2/components/rating/WoReasonSelect';
import { walkoverPolicyLines } from '@/v2/components/rating/WalkoverPolicyNote';
import { V2Button, V2ErrorState, V2Select, V2Skeleton, V2Surface } from '@/v2/ui/primitives';
import { cn } from '@/core/lib/utils';

const PRESET_META = {
  as_today: { label: tk('Como sempre foi'), hint: tk('Todo W.O. conta como vitória e derrota.') },
  recommended: { label: tk('Recomendado'), hint: tk('Não comparecer pesa metade; lesão e desistência não contam.') },
  dupr_like: { label: tk('Como o DUPR'), hint: tk('W.O. não mexe em ranking nenhum.') },
};
const ELO_OPTIONS = [
  { value: WO_ELO.FULL, label: tk('Conta inteiro') },
  { value: WO_ELO.HALF, label: tk('Conta pela metade') },
  { value: WO_ELO.NONE, label: tk('Não conta') },
];
const DOUBLES_OPTIONS = [
  { value: WO_DOUBLES.COUNT, label: tk('Conta') },
  { value: WO_DOUBLES.NONE, label: tk('Não conta') },
];

/**
 * W.O. no ranking (Painel admin → Visão geral, ao lado de "Ranking
 * automático"): quanto cada MOTIVO de W.O. vale no ranking nacional e no de
 * duplas. Grava `platform_settings/ranking_policy.walkover`; o servidor
 * recalcula tudo ao salvar. docs/18 §11.
 */
export default function WalkoverPolicyCard() {
  const { data, isLoading, isError, refetch } = useWalkoverPolicy();
  const save = useSaveWalkoverPolicy();
  const [p, setP] = useState(null);
  useEffect(() => { if (data) setP(data); }, [data]);

  if (isLoading || (!p && !isError)) return <V2Skeleton className="h-40 rounded-3xl" />;
  if (isError) {
    // Sem a regra na mão, não se oferece salvar: gravaria o padrão por cima.
    return <V2ErrorState inline title={t('A regra do W.O. não carregou')} description="" onRetry={() => refetch()} />;
  }

  const set = (reason, patch) => setP((cur) => normalizeWalkoverPolicy({ ...cur, [reason]: { ...cur[reason], ...patch } }));
  const preset = matchingWoPreset(p);
  const mudou = JSON.stringify(p) !== JSON.stringify(data);

  async function salvar() {
    try {
      await save.mutateAsync({ policy: p, antes: data });
      toast.success(t('Regra do W.O. salva. O ranking está sendo recalculado.'));
    } catch (err) {
      toast.error(err?.message || t('Não foi possível salvar a regra do W.O.'));
    }
  }

  return (
    <V2Surface as="section" className="space-y-4 p-4" data-dica="admin-wo-ranking" aria-labelledby="wo-ranking-titulo">
      <div>
        <h3 id="wo-ranking-titulo" className="font-display text-base font-bold text-ink">{t('W.O. no ranking')}</h3>
        <p className="mt-1 text-xs text-gray-500">
          {t('Quanto vale uma vitória sem jogo. Quem organiza registra o motivo do W.O.; aqui você decide o que cada motivo vale no ranking nacional e no de duplas. W.O. nunca entra no 2.0–8.0 nem vai ao DUPR (não tem placar). W.O. antigo, sem motivo, vale como "Outro motivo". Salvar recalcula o ranking de todo mundo.')}
        </p>
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label={t('Modelos prontos')}>
        {WO_PRESET_IDS.map((id) => (
          <button type="button"
            key={id}
            aria-pressed={preset === id}
            onClick={() => setP(normalizeWalkoverPolicy(WO_PRESETS[id]))}
            className={cn(
              'min-h-11 rounded-2xl border px-3 py-2 text-left text-sm',
              preset === id ? 'border-ink bg-ink text-white' : 'border-gray-200 bg-white text-ink',
            )}
          >
            <span className="block font-semibold">{t(PRESET_META[id].label)}</span>
            <span className={cn('block text-xs', preset === id ? 'text-white/80' : 'text-gray-500')}>{t(PRESET_META[id].hint)}</span>
          </button>
        ))}
        {!preset && <span className="self-center text-xs font-semibold text-gray-500">{t('Personalizado')}</span>}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[30rem] text-sm">
          <thead>
            <tr className="text-left text-xs text-gray-500">
              <th scope="col" className="py-2 pr-3 font-semibold">{t('Motivo do W.O.')}</th>
              <th scope="col" className="py-2 pr-3 font-semibold">{t('Ranking nacional')}</th>
              <th scope="col" className="py-2 font-semibold">{t('Ranking de duplas')}</th>
            </tr>
          </thead>
          <tbody>
            {WO_REASONS.map((r) => (
              <tr key={r} className="border-t border-gray-100">
                <th scope="row" className="py-2 pr-3 text-left font-medium text-ink">{t(WO_REASON_LABEL[r])}</th>
                <td className="py-2 pr-3">
                  <V2Select
                    aria-label={t('{motivo} no ranking nacional', { motivo: t(WO_REASON_LABEL[r]) })}
                    className="h-10 px-3"
                    value={p[r].elo}
                    onChange={(e) => set(r, { elo: e.target.value })}
                    options={ELO_OPTIONS.map((o) => ({ value: o.value, label: t(o.label) }))}
                  />
                </td>
                <td className="py-2">
                  <V2Select
                    aria-label={t('{motivo} no ranking de duplas', { motivo: t(WO_REASON_LABEL[r]) })}
                    className="h-10 px-3"
                    value={p[r].doubles}
                    onChange={(e) => set(r, { doubles: e.target.value })}
                    options={DOUBLES_OPTIONS.map((o) => ({ value: o.value, label: t(o.label) }))}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="text-xs text-gray-500">
        {t('"Pela metade": o W.O. entra em vitórias e derrotas, mas move o rating nacional com metade do peso de um jogo disputado.')}
      </p>
      <p className="rounded-2xl bg-paper px-3 py-2 text-xs text-gray-600">
        <strong>{t('Os atletas vão ver:')}</strong> {walkoverPolicyLines(p).join(' ')}
      </p>

      <div className="flex justify-end">
        <V2Button type="button" onClick={salvar} disabled={!mudou || save.isPending}>{t('Salvar e recalcular')}</V2Button>
      </div>
    </V2Surface>
  );
}
