import React from 'react';
import { t, tk } from '@/core/i18n';
import { WO_REASONS, WO_REASON } from '@/modules/rating/domain/walkoverPolicy';
import { V2Select } from '@/v2/ui/primitives';
import { cn } from '@/core/lib/utils';

/** Rótulo de cada motivo de W.O. (os ids são gravados em `wo_reason`). */
export const WO_REASON_LABEL = Object.freeze({
  [WO_REASON.NO_SHOW]: tk('Não compareceu'),
  [WO_REASON.WITHDRAWAL]: tk('Desistiu da competição'),
  [WO_REASON.INJURY]: tk('Lesão ou problema de saúde'),
  [WO_REASON.OTHER]: tk('Outro motivo'),
});

/**
 * Motivo do W.O. — o fato que quem organiza registra. Quanto o W.O. vale no
 * ranking é a regra da plataforma por motivo (docs/18 §11), não escolha daqui.
 */
export default function WoReasonSelect({ value, onChange, dark = false, id = 'wo-reason' }) {
  return (
    <div>
      <label htmlFor={id} className={cn('mb-1 block text-xs font-semibold', dark ? 'text-white/70' : 'text-gray-500')}>
        {t('Motivo do W.O.')}
      </label>
      <V2Select
        id={id}
        className={cn('h-10 px-3', dark && 'bg-white/10 text-white')}
        value={value || WO_REASON.NO_SHOW}
        onChange={(e) => onChange(e.target.value)}
      >
        {WO_REASONS.map((r) => <option key={r} value={r}>{t(WO_REASON_LABEL[r])}</option>)}
      </V2Select>
      <p className={cn('mt-1 text-xs', dark ? 'text-white/60' : 'text-gray-500')}>
        {t('O motivo decide quanto o W.O. vale no ranking da plataforma, pela regra do admin.')}
      </p>
    </div>
  );
}
