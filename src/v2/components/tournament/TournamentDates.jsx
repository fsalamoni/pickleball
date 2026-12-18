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

// O ponto, o anel e o traço de cada estado (docs/26 §30): o que passou fica
// verde, o que vem a seguir ganha o anel escuro, o de agora o verde-limão.
const PASSO = {
  done: { ponto: 'bg-green-600 border-green-200', linha: 'bg-green-600', data: 'text-green-700' },
  now: { ponto: 'bg-acid border-ink', linha: 'bg-gray-200', data: 'text-ink' },
  next: { ponto: 'bg-paper-pure border-ink', linha: 'bg-gray-200', data: 'text-ink' },
  later: { ponto: 'bg-paper-pure border-gray-300', linha: 'bg-gray-200', data: 'text-gray-500' },
};

export function TournamentDatesStrip({ tournament, className, agora }) {
  const marcos = tournamentMilestones(tournament, agora ?? Date.now());
  if (marcos.length === 0) return null;
  return (
    <ol
      aria-label={t('Datas do torneio')}
      className={cn('grid grid-cols-2 gap-x-3 gap-y-5 rounded-[1.75rem] bg-paper-pure px-5 py-5 sm:px-6 lg:[grid-template-columns:repeat(var(--passos),minmax(0,1fr))]', className)}
      style={{ '--passos': marcos.length }}
    >
      {marcos.map((m, i) => {
        const v = PASSO[m.state] || PASSO.later;
        return (
          <li key={m.key} className="flex min-w-0 flex-col gap-2">
            <span className="flex items-center gap-2" aria-hidden="true">
              <span className={cn('h-3.5 w-3.5 shrink-0 rounded-full border-[3px]', v.ponto, m.state === 'now' && 'motion-safe:animate-pulse')} />
              {i < marcos.length - 1 && <span className={cn('h-[3px] flex-1 rounded-full', v.linha)} />}
            </span>
            <span className={cn('text-xs font-bold', v.data)}>
              {m.state === 'now' ? t('Agora') : quando(m)}
              {m.state === 'done' && <Check className="ml-1 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />}
              {SITUACAO[m.state] && m.state !== 'now' && <span className="sr-only"> · {t(SITUACAO[m.state])}</span>}
            </span>
            <span className={cn('text-sm font-semibold leading-snug sm:text-[0.9375rem]', m.state === 'done' ? 'text-gray-500' : 'text-ink')}>
              {t(ROTULO[m.key])}
              {m.state === 'now' && <span className="block text-xs font-medium text-gray-500">{quando(m)}</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
