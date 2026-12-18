/**
 * A CREDENCIAL do torneio (docs/26 §27): o cartão branco que fica pendurado na
 * capa e responde, nesta ordem, o que quem chega quer saber — dá para se
 * inscrever? até quando? quanto custa? ainda tem vaga? — e oferece UM passo.
 * O mesmo cartão na página do torneio e na página do link (/p/:id).
 *
 * A conta mora em `modules/tournament/domain/tournamentPass.js`; aqui é só
 * desenho.
 */
import React from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import { t, tn } from '@/core/i18n';
import { cn } from '@/core/lib/utils';
import { PASS_MOMENT, passCountdown, passMoment, passSeats } from '@/modules/tournament/domain/tournamentPass';
import { tournamentPeriodLabel } from '@/modules/tournament/domain/tournamentPeriod';
import { RegistrationWindowNote, formatInstant } from './RegistrationSchedule';

const MOMENTO = {
  [PASS_MOMENT.DRAFT]: { texto: 'Rascunho', ponto: 'bg-amber-500', pilula: 'bg-amber-100 text-amber-900' },
  [PASS_MOMENT.SOON]: { texto: 'Inscrições em breve', ponto: 'bg-amber-500', pilula: 'bg-amber-100 text-amber-900' },
  [PASS_MOMENT.OPEN]: { texto: 'Inscrições abertas', ponto: 'bg-green-600', pilula: 'bg-green-100 text-green-800', pulsa: true },
  [PASS_MOMENT.CLOSED]: { texto: 'Inscrições encerradas', ponto: 'bg-gray-500', pilula: 'bg-gray-100 text-gray-700' },
  [PASS_MOMENT.LIVE]: { texto: 'Torneio em andamento', ponto: 'bg-red-500', pilula: 'bg-red-100 text-red-800', pulsa: true },
  [PASS_MOMENT.FINISHED]: { texto: 'Torneio encerrado', ponto: 'bg-gray-500', pilula: 'bg-gray-100 text-gray-700' },
  [PASS_MOMENT.CANCELLED]: { texto: 'Torneio cancelado', ponto: 'bg-red-500', pilula: 'bg-red-100 text-red-800' },
};

/** A pílula do momento ("Inscrições abertas"), no alto da capa (docs/26 §30). */
export function TournamentStatusPill({ tournament }) {
  const visual = MOMENTO[passMoment(tournament)];
  return (
    <span className={cn('inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-sm font-bold', visual.pilula)}>
      <span className="relative flex h-2 w-2" aria-hidden="true">
        {visual.pulsa && <span className={cn('absolute inline-flex h-full w-full rounded-full opacity-60 motion-safe:animate-ping', visual.ponto)} />}
        <span className={cn('relative inline-flex h-2 w-2 rounded-full', visual.ponto)} />
      </span>
      {t(visual.texto)}
    </span>
  );
}

/** A frase do contador ("Encerram em 12 dias"), já no idioma de quem lê. */
function fraseDoContador(c) {
  const n = c.value;
  if (c.kind === 'starts') {
    if (n === 0) return t('Começa hoje');
    if (n === 1) return t('Começa amanhã');
    return tn(n, 'Começa em {n} dia', 'Começa em {n} dias');
  }
  if (c.kind === 'opens') {
    if (c.unit === 'minutes') return tn(n, 'Abrem em {n} minuto', 'Abrem em {n} minutos');
    if (c.unit === 'hours') return tn(n, 'Abrem em {n} hora', 'Abrem em {n} horas');
    return tn(n, 'Abrem em {n} dia', 'Abrem em {n} dias');
  }
  if (c.unit === 'minutes') return tn(n, 'Encerram em {n} minuto', 'Encerram em {n} minutos');
  if (c.unit === 'hours') return tn(n, 'Encerram em {n} hora', 'Encerram em {n} horas');
  return tn(n, 'Encerram em {n} dia', 'Encerram em {n} dias');
}

/** O número da frase ganha o destaque de placar; o resto fica como texto. */
function Contador({ c }) {
  const frase = fraseDoContador(c);
  const num = String(c.value);
  const i = c.kind === 'starts' && c.value < 2 ? -1 : frase.indexOf(num);
  return (
    <p className="font-display text-2xl font-bold leading-tight text-ink sm:text-3xl">
      {i < 0 ? frase : (
        <>
          {frase.slice(0, i)}
          <span className="rounded-lg bg-acid px-1.5 tabular-nums text-ink">{num}</span>
          {frase.slice(i + num.length)}
        </>
      )}
    </p>
  );
}

function textoDasVagas(seats, nModalidades) {
  const modalidades = nModalidades === 1 ? t('1 modalidade') : t('{n} modalidades', { n: nModalidades });
  if (!seats) return modalidades;
  if (seats.unlimited) return tn(seats.occupied, '{n} inscrição feita', '{n} inscrições feitas');
  if (seats.allFull) return t('Todas lotadas');
  return tn(seats.free, '{n} vaga livre', '{n} vagas livres');
}

/**
 * @param {{
 *   tournament: object, modalities?: object[], stats?: object|null, registered?: boolean,
 *   priceText?: string,
 *   action?: { label: string, icon?: React.ComponentType<any>, onClick?: () => void, to?: string } | null,
 *   className?: string,
 * }} props
 * `stats`: os números de `finderStatsFrom`. Vazio ou `null` ⇒ não afirma vagas.
 */
export default function TournamentPass({ tournament, modalities = [], stats = null, registered = false, priceText = '', action = null, className }) {
  const momento = passMoment(tournament);
  const contador = passCountdown(tournament, momento);
  const antesDoJogo = [PASS_MOMENT.DRAFT, PASS_MOMENT.SOON, PASS_MOMENT.OPEN].includes(momento);
  const seats = antesDoJogo ? passSeats(modalities, stats || {}) : null;
  const quando = contador?.at ? t('até {quando}', { quando: formatInstant(contador.at) }) : tournamentPeriodLabel(tournament);
  const Icone = action?.icon;
  const comBarra = seats && !seats.unlimited && seats.max > 0;
  const botao = cn(
    // O verde-limão é a cor de "faça isto" da marca, e vale igual no claro e no escuro.
    'btn-press flex min-h-[3.25rem] w-full items-center justify-center gap-2.5 rounded-full bg-acid px-5 text-base font-bold text-ink',
    'hover:brightness-95 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ink/30',
  );
  const conteudoDoBotao = <>{action?.label} {Icone && <Icone className="h-5 w-5" aria-hidden="true" />}</>;

  return (
    <section
      id="torneio-credencial"
      aria-label={t('Inscrições do torneio')}
      className={cn('flex flex-col gap-3.5 rounded-[1.75rem] bg-paper-pure p-5 text-ink shadow-organic sm:p-6', className)}
      data-dica="torneio-credencial"
    >
      {registered && (
        <span className="inline-flex w-fit items-center gap-1 rounded-full bg-green-100 px-2.5 py-1 text-xs font-bold text-green-800">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> {t('Você está inscrito')}
        </span>
      )}

      {(contador || quando) && (
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          {contador ? <Contador c={contador} /> : <p className="font-display text-2xl font-bold leading-tight text-ink">{quando}</p>}
          {contador && quando && <p className="text-sm text-gray-500">{quando}</p>}
        </div>
      )}

      {antesDoJogo && modalities.length > 0 && (
        <div className="flex items-center gap-2.5">
          {comBarra && (
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-gray-100"
              role="progressbar" aria-label={t('Vagas preenchidas')}
              aria-valuenow={Math.min(seats.occupied, seats.max)} aria-valuemin={0} aria-valuemax={seats.max}>
              <div className={cn('h-full rounded-full', seats.free === 0 ? 'bg-amber-500' : 'bg-ink')}
                style={{ width: `${Math.min(100, Math.round((seats.occupied / seats.max) * 100))}%` }} />
            </div>
          )}
          <span className={cn('text-sm font-semibold text-gray-700', !comBarra && 'flex-1')}>{textoDasVagas(seats, modalities.length)}</span>
        </div>
      )}
      {antesDoJogo && priceText && (
        <p className="text-sm text-gray-500">{t('Valor')}: <strong className="font-semibold text-ink">{priceText}</strong></p>
      )}

      {action && (action.to ? (
        <Link to={action.to} className={botao} data-dica="torneio-chamada">{conteudoDoBotao}</Link>
      ) : (
        <button type="button" onClick={action.onClick} className={botao} data-dica="torneio-chamada">{conteudoDoBotao}</button>
      ))}
      <RegistrationWindowNote tournament={tournament} className="text-center text-xs leading-5 text-gray-500" />
    </section>
  );
}
