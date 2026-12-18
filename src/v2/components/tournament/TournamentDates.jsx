/**
 * A LINHA DAS DATAS do torneio (docs/26 §28): abertura e encerramento das
 * inscrições, prazo do pagamento e os dias de jogo, em ordem, com o que já
 * passou riscado de verde, o que vem a seguir em destaque e os dias de jogo em
 * andamento como "agora". A conta é `tournamentMilestones` (domínio puro);
 * com menos de duas datas a linha não aparece (a capa já diz a única).
 * Usada nas duas páginas: `/torneios/:id` e o link público `/p/:id`.
 */
import React from 'react';
import { Check } from 'lucide-react';
import { t, tk, fmtData, localeAtivo } from '@/core/i18n';
import { cn } from '@/core/lib/utils';
import { tournamentMilestones } from '@/modules/tournament/domain/pageLook';

const ROTULO = {
  opens: tk('Inscrições abrem'),
  closes: tk('Inscrições encerram'),
  payment: tk('Prazo do pagamento'),
  play: tk('Dias de jogo'),
};
const SITUACAO = { done: tk('Já passou'), now: tk('Agora'), next: tk('A seguir'), later: '' };

const DIA = { day: '2-digit', month: 'short' };

function quando(m) {
  if (m.key !== 'play') return fmtData(new Date(m.ms), DIA);
  // `ms` do jogo é a meia-noite e `endMs` o fim do último dia: o meio-dia acha o dia certo.
  const ini = new Date(m.ms + 12 * 3600 * 1000);
  const fim = new Date(m.endMs - 12 * 3600 * 1000 + 1);
  // O navegador junta o que se repete: "20 – 22 de fev.".
  return fmtData(ini, DIA) === fmtData(fim, DIA) ? fmtData(ini, DIA) : new Intl.DateTimeFormat(localeAtivo(), DIA).formatRange(ini, fim);
}

export function TournamentDatesStrip({ tournament, className, agora }) {
  const marcos = tournamentMilestones(tournament, agora ?? Date.now());
  if (marcos.length === 0) return null;
  return (
    <ol aria-label={t('Datas do torneio')} className={cn('grid grid-cols-2 gap-2 sm:flex sm:flex-wrap', className)}>
      {marcos.map((m) => {
        const destaque = m.state === 'next' || m.state === 'now';
        return (
          <li
            key={m.key}
            className={cn(
              'flex min-w-0 items-center gap-3 rounded-2xl px-3 py-2.5 ring-1 sm:flex-1',
              destaque ? 'bg-ink text-white ring-ink' : 'bg-paper-pure text-ink ring-gray-100',
            )}
          >
            <span
              className={cn(
                'flex h-7 w-7 shrink-0 items-center justify-center rounded-full',
                m.state === 'done' && 'bg-green-100 text-green-800',
                m.state === 'now' && 'bg-acid text-ink',
                m.state === 'next' && 'bg-white/15 text-white',
                m.state === 'later' && 'bg-gray-100 text-gray-500',
              )}
              aria-hidden="true"
            >
              {m.state === 'done' ? <Check className="h-4 w-4" /> : <span className={cn('h-2 w-2 rounded-full', m.state === 'now' ? 'animate-pulse bg-ink' : 'bg-current')} />}
            </span>
            <span className="min-w-0">
              <span className={cn('block text-xs font-semibold leading-tight', destaque ? 'text-white/75' : 'text-gray-500')}>
                {t(ROTULO[m.key])}
                {SITUACAO[m.state] && <span className="sr-only"> · {t(SITUACAO[m.state])}</span>}
              </span>
              <span className={cn('mt-0.5 block text-sm font-bold leading-tight', m.state === 'done' && 'text-gray-500')}>
                {quando(m)}
                {m.state === 'now' && <span className="ml-1.5 rounded-full bg-acid px-1.5 py-0.5 text-2xs font-bold text-ink">{t('Agora')}</span>}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
