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
import { V2Surface } from '@/v2/ui/primitives';

const MOMENTO = {
  [PASS_MOMENT.DRAFT]: { texto: 'Rascunho', ponto: 'bg-amber-500' },
  [PASS_MOMENT.SOON]: { texto: 'Inscrições em breve', ponto: 'bg-amber-500' },
  [PASS_MOMENT.OPEN]: { texto: 'Inscrições abertas', ponto: 'bg-green-500', pulsa: true },
  [PASS_MOMENT.CLOSED]: { texto: 'Inscrições encerradas', ponto: 'bg-gray-400' },
  [PASS_MOMENT.LIVE]: { texto: 'Torneio em andamento', ponto: 'bg-red-500', pulsa: true },
  [PASS_MOMENT.FINISHED]: { texto: 'Torneio encerrado', ponto: 'bg-gray-400' },
  [PASS_MOMENT.CANCELLED]: { texto: 'Torneio cancelado', ponto: 'bg-red-500' },
};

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

function Linha({ rotulo, children }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5">
      <dt className="shrink-0 text-sm text-gray-500">{rotulo}</dt>
      <dd className="min-w-0 text-right text-sm font-semibold text-ink">{children}</dd>
    </div>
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
  const visual = MOMENTO[momento];
  const contador = passCountdown(tournament, momento);
  const antesDoJogo = [PASS_MOMENT.DRAFT, PASS_MOMENT.SOON, PASS_MOMENT.OPEN].includes(momento);
  const seats = antesDoJogo ? passSeats(modalities, stats || {}) : null;
  const quando = contador?.at ? formatInstant(contador.at) : tournamentPeriodLabel(tournament);
  const Icone = action?.icon;
  const botao = cn(
    // O verde-limão é a cor de "faça isto" da marca, e vale igual no claro e no escuro.
    'btn-press mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-acid px-5 py-3.5 text-base font-bold text-ink shadow-sm',
    'hover:brightness-95 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ink/30',
  );
  const conteudoDoBotao = <>{Icone && <Icone className="h-5 w-5" aria-hidden="true" />} {action?.label}</>;

  return (
    <V2Surface
      as="section"
      variant="compacto"
      id="torneio-credencial"
      aria-label={t('Inscrições do torneio')}
      className={cn('relative p-5 pt-7 text-ink shadow-organic sm:p-6 sm:pt-8', className)}
      data-dica="torneio-credencial"
    >
      {/* O furo do cordão: a credencial que o atleta pendura no pescoço no dia. */}
      <span className="absolute left-1/2 top-3 h-1.5 w-12 -translate-x-1/2 rounded-full bg-gray-200" aria-hidden="true" />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-sm font-bold text-ink">
          <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
            {visual.pulsa && <span className={cn('absolute inline-flex h-full w-full rounded-full opacity-60 motion-safe:animate-ping', visual.ponto)} />}
            <span className={cn('relative inline-flex h-2.5 w-2.5 rounded-full', visual.ponto)} />
          </span>
          {t(visual.texto)}
        </span>
        {registered && (
          <span className="inline-flex items-center gap-1 rounded-full bg-green-50 px-2.5 py-1 text-xs font-bold text-green-800">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> {t('Você está inscrito')}
          </span>
        )}
      </div>

      {contador && <div className="mt-3"><Contador c={contador} /></div>}
      {quando && <p className={cn('text-sm text-gray-500', contador ? 'mt-1' : 'mt-3')}>{quando}</p>}

      {(antesDoJogo && (priceText || modalities.length > 0)) && (
        <dl className="mt-4 divide-y divide-dashed divide-gray-200 border-t border-dashed border-gray-200 pt-2">
          {priceText && <Linha rotulo={t('Valor')}>{priceText}</Linha>}
          {modalities.length > 0 && <Linha rotulo={seats?.unlimited ? t('Inscrições') : seats ? t('Vagas') : t('Modalidades')}>{textoDasVagas(seats, modalities.length)}</Linha>}
        </dl>
      )}
      {seats && !seats.unlimited && seats.max > 0 && (
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-gray-100"
          role="progressbar" aria-label={t('Vagas preenchidas')}
          aria-valuenow={Math.min(seats.occupied, seats.max)} aria-valuemin={0} aria-valuemax={seats.max}>
          <div className={cn('h-full rounded-full', seats.free === 0 ? 'bg-amber-500' : 'bg-acid')}
            style={{ width: `${Math.min(100, Math.round((seats.occupied / seats.max) * 100))}%` }} />
        </div>
      )}

      {action && (action.to ? (
        <Link to={action.to} className={botao} data-dica="torneio-chamada">{conteudoDoBotao}</Link>
      ) : (
        <button type="button" onClick={action.onClick} className={botao} data-dica="torneio-chamada">{conteudoDoBotao}</button>
      ))}
      <RegistrationWindowNote tournament={tournament} className="mt-3 text-center text-xs leading-5 text-gray-500" />
    </V2Surface>
  );
}
