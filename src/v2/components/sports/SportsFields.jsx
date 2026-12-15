/**
 * Os esportes que a pessoa JOGA e o nível que ela declara em cada um
 * (docs/62 §5B). A mesma peça no perfil (`ProfileSportsCard`) e no cadastro
 * (`V2OnboardingWizard`, por import preguiçoso: o catálogo de níveis não entra
 * no pacote inicial).
 *
 * O pickleball não pede nível aqui: segue na régua própria (autoindicação,
 * teste, DUPR). Cada um dos outros esportes pede a categoria ou classe com o
 * nome que o esporte usa. Quem valida é `sportsFormErrors`.
 */
import React from 'react';
import { normalizeSports, sportLabel } from '@/core/domain/sports';
import { hasSportLevels, sportLevelOptions, sportLevelTerm } from '@/core/domain/sportLevels';
import { SportPicker } from '@/v2/components/sports/SportChips';
import { V2Field, V2Select } from '@/v2/ui/primitives';
import { t } from '@/core/i18n';

/**
 * @param {{
 *   sports: string[], levels: Record<string, string>,
 *   onChange: (next: { sports: string[], levels: Record<string, string> }) => void,
 *   gender?: string, errors?: Record<string, string>, idPrefix?: string,
 * }} props `gender` é a categoria em que a pessoa joga (o rating feminino do
 *   tênis de mesa tem menos letras).
 */
export default function SportsFields({ sports, levels, onChange, gender, errors = {}, idPrefix = 'esporte' }) {
  return (
    <div className="space-y-3">
      <div>
        <p className="mb-1.5 text-sm font-semibold text-ink">{t('Quais esportes você joga?')}</p>
        <SportPicker
          label={t('Quais esportes você joga?')}
          value={sports}
          onChange={(next) => onChange({ sports: next, levels })}
        />
        {errors.sports && <p role="alert" className="mt-1.5 text-xs font-medium text-red-500">{errors.sports}</p>}
      </div>
      {normalizeSports(sports).filter(hasSportLevels).map((s) => (
        <V2Field
          key={s}
          label={t('{esporte}: {termo}', { esporte: sportLabel(s), termo: sportLevelTerm(s).toLowerCase() })}
          htmlFor={`${idPrefix}-${s}`}
          error={errors[s]}
          required
        >
          <V2Select
            id={`${idPrefix}-${s}`}
            value={levels[s] || ''}
            onChange={(e) => onChange({ sports, levels: { ...levels, [s]: e.target.value } })}
          >
            <option value="">{t('Selecione uma opção')}</option>
            {sportLevelOptions(s, { gender, current: levels[s] }).map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </V2Select>
        </V2Field>
      ))}
      {sports.some(hasSportLevels) && (
        <p className="text-xs leading-5 text-gray-500">
          {t('Diga a categoria ou classe em que você joga hoje, como o seu clube, o seu professor ou a federação classificam você. Dá para mudar quando quiser.')}
        </p>
      )}
    </div>
  );
}
