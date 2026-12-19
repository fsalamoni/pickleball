/**
 * EXCEÇÃO DO AMERICANO no EDITOR de fases (modalidade, montagem por etapas e
 * padrão de formato): "se o número de atletas não fechar, usar o jogo de
 * complemento". Vale só quando o número não fecha (6, 7, 10, 11…): com um
 * número que fecha o sorteio a ignora (`complementApplies`). É a mesma
 * exceção da aba de sorteio (docs/61), gravada em `stages[i].exceptions[]`.
 *
 * Oferecida com a flag `format_exceptions`; já gravada, aparece sempre (para
 * poder ser vista e tirada).
 */
import React from 'react';
import { Label } from '@/components/ui/label';
import { V2Badge, V2Select } from '@/v2/ui/primitives';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import {
  COMPLEMENT_COUNT, COMPLEMENT_COUNT_LABELS, COMPLEMENT_OPPONENTS_LABELS, COMPLEMENT_STAGE_TYPES,
  EXCEPTION_KIND, americanoComplementOf, normalizeExceptions, stagesWithComplement,
} from '@/modules/tournament/domain/americanoExceptions';
import { TOURNAMENT_STAGE_TYPE } from '@/modules/tournament/domain/constants';
import { t } from '@/core/i18n';

export const COMPLEMENT_DEFAULT = normalizeExceptions([{ kind: EXCEPTION_KIND.AMERICANO_COMPLEMENT }])[0];

/** As duas escolhas da exceção: contra quem a dupla joga e como conta. */
export function ComplementRuleFields({ valor, onChange, disabled = false, idPrefix = 'complemento' }) {
  const semJogo = valor.count === COMPLEMENT_COUNT.PER_GAME;
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <div className={semJogo ? 'hidden' : 'space-y-1'}>
        <Label className="text-xs" htmlFor={`${idPrefix}-adversarios`}>{t('Contra quem a dupla joga')}</Label>
        <V2Select
          id={`${idPrefix}-adversarios`}
          className="h-10 bg-white px-2 text-sm"
          value={valor.opponents}
          disabled={disabled}
          onChange={(e) => onChange({ ...valor, opponents: e.target.value })}
        >
          {Object.entries(COMPLEMENT_OPPONENTS_LABELS).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}
        </V2Select>
      </div>
      <div className="space-y-1">
        <Label className="text-xs" htmlFor={`${idPrefix}-conta`}>{t('Como o jogo conta na classificação')}</Label>
        <V2Select
          id={`${idPrefix}-conta`}
          className="h-10 bg-white px-2 text-sm"
          value={valor.count}
          disabled={disabled}
          onChange={(e) => onChange({ ...valor, count: e.target.value })}
        >
          {Object.entries(COMPLEMENT_COUNT_LABELS).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}
        </V2Select>
      </div>
    </div>
  );
}

/**
 * O campo dentro do cartão da fase. `onChange(patch)` recebe `{ exceptions }`,
 * como os outros campos da fase.
 */
export default function AmericanoComplementField({ phase, index = 0, onChange }) {
  const flagOn = useFeatureFlag(FEATURE_FLAG.FORMAT_EXCEPTIONS);
  if (!phase || !COMPLEMENT_STAGE_TYPES.includes(phase.type)) return null;
  const atual = americanoComplementOf(phase);
  if (!atual && !flagOn) return null;
  const etapas = phase.type === TOURNAMENT_STAGE_TYPE.AMERICANO_ETAPAS;
  const idaEVolta = Number(phase.round_robin_legs) === 2;
  const gravar = (excecao) => onChange({ exceptions: stagesWithComplement([phase], 0, excecao)[0].exceptions || [] });
  return (
    <div className="space-y-2 rounded-md border border-amber-200 bg-amber-50/60 p-2 md:col-span-2">
      <label className="flex items-start gap-2 text-xs text-ink coarse:min-h-11">
        <input
          type="checkbox"
          className="mt-0.5"
          checked={Boolean(atual)}
          onChange={(e) => gravar(e.target.checked ? COMPLEMENT_DEFAULT : null)}
        />
        <span>
          <span className="font-semibold">{t('Se o número não fechar, usar o jogo de complemento')}</span>{' '}
          <V2Badge tone="amber">{t('Exceção à regra')}</V2Badge>
          <span className="mt-0.5 block text-gray-600">
            {etapas
              ? t('Os grupos do Americano em etapas fecham com 4, 5, 8 ou 9. Quando o número de inscritos não fecha (ex.: 11), entram grupos de 6 ou 7: neles sobra uma dupla em cada etapa, que faz um jogo de complemento antes da etapa seguinte.')
              : t('O Americano fecha com 4, 5, 8, 9, 12, 13… Com 6, 7, 10, 11… sobra uma dupla que nunca jogaria junta: a escala joga todas as outras, e essa dupla faz um jogo de complemento.')}
            {' '}
            {t('Com um número que fecha, nada muda. Quando vale, o aviso "Exceção à regra" aparece para todos e entra no regulamento.')}
          </span>
        </span>
      </label>
      {atual && idaEVolta && (
        <p className="text-xs font-semibold text-amber-800">
          {t('A exceção vale para o Americano de um turno só. Troque "Turnos" para 1 turno na fase antes de usar.')}
        </p>
      )}
      {atual && <ComplementRuleFields valor={atual} onChange={gravar} idPrefix={`fase-${index}-complemento`} />}
    </div>
  );
}
