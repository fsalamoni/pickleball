/**
 * Uma TELA do telão do torneio que roda sozinho (docs/14 §6): em andamento,
 * próximos, resultados, classificação de uma fase ou a chave de um mata-mata.
 * Só desenha — a lista de telas sai de `buildTournamentTelaoSlides` e os
 * dados de `useTournamentTelao`. Letra grande: é lida de longe, numa TV.
 */
import React from 'react';
import { MapPin, Clock } from 'lucide-react';
import ExceptionBadge, { PhaseExceptionNotes } from '@/modules/tournament/components/ExceptionBadge';
import V2BracketTree from '@/v2/components/tournament/V2BracketTree';
import { cn } from '@/core/lib/utils';
import { t } from '@/core/i18n';
import { courtLabel, scoreText, setsText, timeText } from './telaoFormat';

function Etiqueta({ m }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span className="truncate">{m.modality_name}</span>
      {m.group && <span className="shrink-0 rounded-full bg-white/10 px-2.5 py-0.5 font-semibold text-acid">{m.group}</span>}
      <ExceptionBadge match={m} />
    </span>
  );
}

function EmAndamento({ matches }) {
  return (
    <div className={cn('grid gap-5', matches.length > 1 && 'md:grid-cols-2', matches.length > 4 && 'xl:grid-cols-3')}>
      {matches.map((m) => (
        <div key={m.id} className="rounded-3xl border border-acid/30 bg-white/5 p-6">
          <div className="mb-3 flex items-center justify-between gap-3 text-lg text-white/60">
            <Etiqueta m={m} />
            {m.court && <span className="flex shrink-0 items-center gap-1.5 font-semibold text-white"><MapPin className="h-5 w-5" aria-hidden="true" /> {courtLabel(m)}</span>}
          </div>
          <div className="space-y-1 text-3xl font-bold">
            <div className="truncate">{m.side_a_label}</div>
            <div className="truncate text-white/70">{m.side_b_label}</div>
          </div>
          <div className="mt-3 font-display text-5xl font-black tabular-nums text-acid">{scoreText(m)}</div>
        </div>
      ))}
    </div>
  );
}

function Proximos({ matches }) {
  return (
    <ul className="space-y-3">
      {matches.map((m) => (
        <li key={m.id} className="flex items-center gap-5 rounded-2xl border border-white/10 bg-white/5 px-5 py-4">
          <div className="w-32 shrink-0 text-center">
            <div className="font-display text-3xl font-black tabular-nums text-white">{timeText(m.scheduled_at) || '—'}</div>
            {m.court && <div className="mt-0.5 text-base font-semibold text-acid">{courtLabel(m)}</div>}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-base text-white/60"><Etiqueta m={m} /></div>
            <div className="truncate text-2xl font-bold">
              {m.side_a_label} <span className="px-2 text-lg font-semibold text-white/40">{t('vs')}</span> {m.side_b_label}
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

function Resultados({ matches }) {
  return (
    <ul className="space-y-3">
      {matches.map((m) => {
        const venceuA = m.winner_side === 'a';
        const venceuB = m.winner_side === 'b';
        return (
          <li key={m.id} className="flex items-center gap-5 rounded-2xl border border-white/10 bg-white/5 px-5 py-4">
            <div className="min-w-0 flex-1">
              <div className="text-base text-white/60"><Etiqueta m={m} /></div>
              <div className={cn('truncate text-2xl', venceuA ? 'font-black text-white' : 'font-semibold text-white/70')}>{m.side_a_label}</div>
              <div className={cn('truncate text-2xl', venceuB ? 'font-black text-white' : 'font-semibold text-white/70')}>{m.side_b_label}</div>
            </div>
            <div className="shrink-0 font-display text-4xl font-black tabular-nums text-acid">
              {m.status === 'walkover' ? t('WO') : setsText(m)}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function Tabela({ grupo, grande }) {
  return (
    <section className="rounded-3xl border border-white/10 bg-white/5 p-5">
      {grupo.name && (
        <h3 className="mb-3 text-2xl font-bold text-acid">
          {grupo.name}{grupo.cont ? ` ${t('(continuação)')}` : ''}
        </h3>
      )}
      <table className={cn('w-full table-fixed', grande ? 'text-2xl' : 'text-xl')}>
        <colgroup>
          <col className="w-[10%]" /><col className="w-[50%]" /><col className="w-[10%]" />
          <col className="w-[10%]" /><col className="w-[10%]" /><col className="w-[10%]" />
        </colgroup>
        <thead>
          <tr className="text-left text-base uppercase tracking-wide text-white/50">
            <th className="pb-2">#</th>
            <th className="pb-2">{t('Participante')}</th>
            <th className="pb-2 text-center" title={t('Partidas jogadas')}>{t('PJ')}</th>
            <th className="pb-2 text-center" title={t('Vitórias')}>V</th>
            <th className="pb-2 text-center" title={t('Derrotas')}>D</th>
            <th className="pb-2 text-right" title={t('Saldo de pontos (PF − PC)')}>{t('Saldo')}</th>
          </tr>
        </thead>
        <tbody>
          {grupo.rows.map((r) => {
            const saldo = (r.points_for || 0) - (r.points_against || 0);
            return (
              <tr key={r.key} className="border-t border-white/10">
                <td className="py-2 font-display font-black tabular-nums text-acid">{r.position}</td>
                <td className="truncate py-2 font-semibold" title={r.label}>{r.label}</td>
                <td className="py-2 text-center tabular-nums text-white/70">{r.played}</td>
                <td className="py-2 text-center font-bold tabular-nums">{r.wins}</td>
                <td className="py-2 text-center tabular-nums text-white/70">{r.losses}</td>
                <td className={cn('py-2 text-right font-semibold tabular-nums', saldo > 0 ? 'text-acid' : saldo < 0 ? 'text-red-300' : 'text-white/60')}>
                  {saldo > 0 ? `+${saldo}` : saldo}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

function Classificacao({ slide }) {
  if (slide.error) {
    return (
      <div className="mx-auto max-w-2xl rounded-3xl border border-amber-400/40 bg-amber-400/10 p-8 text-center">
        <p className="text-3xl font-bold text-amber-100">{t('A classificação de {modalidade} não carregou agora.', { modalidade: slide.modalityName })}</p>
        <p className="mt-2 text-xl text-amber-100/70">{t('O telão tenta de novo sozinho na próxima atualização.')}</p>
      </div>
    );
  }
  const grupos = slide.groups || [];
  return (
    <div className="space-y-4">
      {slide.exceptionInfo && <PhaseExceptionNotes info={slide.exceptionInfo} className="mx-auto max-w-4xl text-base" />}
      <div className={cn('grid gap-5', grupos.length > 1 && 'lg:grid-cols-2')}>
        {grupos.map((g, i) => <Tabela key={`${g.name || i}-${g.cont ? 'c' : ''}`} grupo={g} grande={grupos.length === 1} />)}
      </div>
    </div>
  );
}

/**
 * A chave fica num cartão claro (o desenho da plataforma) e cresce conforme o
 * tamanho: uma chave pequena precisa ser lida do outro lado do ginásio.
 */
function zoomDaChave(matches) {
  const r1 = Math.min(...matches.map((m) => Number(m.round) || 1));
  const primeira = matches.filter((m) => (Number(m.round) || 1) === r1 && !m.bracket).length;
  if (primeira <= 2) return 1.8;
  if (primeira <= 4) return 1.4;
  if (primeira <= 8) return 1.05;
  return 1;
}

function Chave({ slide, labelById }) {
  return (
    <div className="overflow-auto rounded-3xl bg-white p-6 text-ink">
      <div style={{ zoom: zoomDaChave(slide.matches || []) }}>
        <V2BracketTree
          matches={slide.matches || []}
          labelById={labelById}
          thirdPlace={slide.thirdPlace}
          double={slide.double}
        />
      </div>
    </div>
  );
}

export default function TournamentTelaoSlide({ slide, board }) {
  if (!slide) return null;
  const labelById = board?.modalities?.find((m) => m.modality?.id === slide.modalityId)?.labelById;
  switch (slide.kind) {
    case 'andamento': return <EmAndamento matches={slide.matches} />;
    case 'proximos': return <Proximos matches={slide.matches} />;
    case 'resultados': return <Resultados matches={slide.matches} />;
    case 'classificacao': return <Classificacao slide={slide} />;
    case 'chave': return <Chave slide={slide} labelById={labelById} />;
    default: return (
      <p className="flex items-center justify-center gap-2 text-2xl text-white/50">
        <Clock className="h-6 w-6" aria-hidden="true" /> {t('Nada para mostrar nesta tela agora.')}
      </p>
    );
  }
}
