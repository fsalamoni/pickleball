import React from 'react';
import { t, tk } from '@/core/i18n';
import { WO_REASONS, WO_REASON, WO_ELO, WO_DOUBLES, normalizeWalkoverPolicy } from '@/modules/rating/domain/walkoverPolicy';
import { useWalkoverPolicy } from '@/modules/rating/hooks/useWalkoverPolicy';
import { V2Select } from '@/v2/ui/primitives';
import { cn } from '@/core/lib/utils';

/** Rótulo de cada motivo de W.O. (os ids são gravados em `wo_reason`). */
export const WO_REASON_LABEL = Object.freeze({
  [WO_REASON.NO_SHOW]: tk('Não compareceu'),
  [WO_REASON.WITHDRAWAL]: tk('Desistiu da competição'),
  [WO_REASON.INJURY]: tk('Lesão ou problema de saúde'),
  [WO_REASON.OTHER]: tk('Outro motivo'),
});

export const WO_ELO_LABEL = Object.freeze({
  [WO_ELO.FULL]: tk('conta inteiro no ranking nacional'),
  [WO_ELO.HALF]: tk('conta pela metade no ranking nacional'),
  [WO_ELO.NONE]: tk('não conta no ranking nacional'),
});
export const WO_DOUBLES_LABEL = Object.freeze({
  [WO_DOUBLES.COUNT]: tk('conta no de duplas'),
  [WO_DOUBLES.NONE]: tk('não conta no de duplas'),
});

/**
 * Motivo do W.O. — o fato que quem organiza registra. Quanto o W.O. vale no
 * ranking é a regra da plataforma por motivo (docs/18 §12), não escolha daqui;
 * a linha de baixo diz, na hora, o que a regra de hoje faz com este motivo.
 */
export default function WoReasonSelect({ value, onChange, dark = false, id = 'wo-reason' }) {
  const motivo = WO_REASONS.includes(value) ? value : WO_REASON.NO_SHOW;
  const { data } = useWalkoverPolicy();
  const regra = data ? normalizeWalkoverPolicy(data)[motivo] : null;
  return (
    <div>
      <label htmlFor={id} className={cn('mb-1 block text-xs font-semibold', dark ? 'text-white/70' : 'text-gray-500')}>
        {t('Motivo do W.O.')}
      </label>
      <V2Select
        id={id}
        className={cn('h-10 px-3', dark && 'bg-white/10 text-white')}
        value={motivo}
        onChange={(e) => onChange(e.target.value)}
      >
        {WO_REASONS.map((r) => <option key={r} value={r}>{t(WO_REASON_LABEL[r])}</option>)}
      </V2Select>
      <p className={cn('mt-1 text-xs', dark ? 'text-white/60' : 'text-gray-500')} data-wo-consequence={regra ? `${regra.elo}:${regra.doubles}` : undefined}>
        {regra
          ? t('Pela regra da plataforma, este W.O. {elo} e {duplas}. Nunca entra no 2.0–8.0 nem vai ao DUPR.', {
            elo: t(WO_ELO_LABEL[regra.elo]), duplas: t(WO_DOUBLES_LABEL[regra.doubles]),
          })
          : t('O motivo decide quanto o W.O. vale no ranking da plataforma, pela regra do admin.')}
      </p>
    </div>
  );
}
