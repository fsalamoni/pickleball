/**
 * O seletor do ESPORTE ATIVO (docs/62 §5B), no topo: só para quem escolheu
 * MAIS DE UM esporte no perfil. Quem joga um só — e todo mundo, com as flags
 * de esporte desligadas — nunca o vê.
 *
 * No computador mora no cabeçalho; no celular o cabeçalho não tem espaço, e
 * ele mora na gaveta (`drawer`). As listas com filtro de esporte abrem no
 * esporte escolhido (`useSportFilter`).
 */
import React, { useId } from 'react';
import { sportLabel } from '@/core/domain/sports';
import { useActiveSport } from '@/core/lib/useActiveSport';
import { cn } from '@/core/lib/utils';
import { t } from '@/core/i18n';

export default function ActiveSportSwitcher({ drawer = false }) {
  const { options, active, setActive } = useActiveSport();
  const id = useId();
  if (options.length < 2) return null;
  const campo = (
    <select
      id={id}
      value={active}
      onChange={(e) => setActive(e.target.value)}
      aria-label={drawer ? undefined : t('Esporte ativo')}
      title={t('Esporte ativo')}
      className={cn(
        'cursor-pointer rounded-full text-sm font-semibold outline-none focus:ring-4',
        drawer
          ? 'h-11 w-full bg-white/10 px-4 text-white focus:ring-white/20 [&>option]:text-ink'
          : 'h-10 max-w-[11rem] bg-white px-3 text-ink shadow-sm focus:ring-gray-100 sm:h-11',
      )}
    >
      {options.map((s) => <option key={s} value={s}>{sportLabel(s)}</option>)}
    </select>
  );
  if (!drawer) return <div className="hidden sm:block">{campo}</div>;
  return (
    <div className="px-4 pb-3 pt-1 sm:hidden">
      <label htmlFor={id} className="mb-2 block text-2xs font-bold uppercase tracking-widest text-white/40">{t('Esporte ativo')}</label>
      {campo}
    </div>
  );
}
