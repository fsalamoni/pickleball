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
import { t, tk, tn } from '@/core/i18n';
import { useRelogio } from '@/core/lib/useRelogio';
import { toTime } from '@/modules/tournament/domain/tournamentBoard';
import { courtLabel, scoreText, setsText, startsInText, timeText } from './telaoFormat';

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

/** "Mais N jogos a partir das 15:30" — o que a janela deixou para depois. */
export function DepoisDaJanela({ slide, className = '' }) {
  if (!slide?.later) return null;
  const quando = slide.laterFrom ? timeText(slide.laterFrom) : '';
  return (
    <p className={cn('flex items-center gap-2 text-xl text-white/60', className)}>
      <Clock className="h-5 w-5 shrink-0" aria-hidden="true" />
      {quando
        ? tn(slide.later, 'Mais {n} jogo a partir das {hora}.', 'Mais {n} jogos a partir das {hora}.', { hora: quando })
        : tn(slide.later, 'Mais {n} jogo sem horário definido.', 'Mais {n} jogos sem horário definido.')}
    </p>
  );
}

function Proximos({ slide }) {
  const { ms: agora } = useRelogio();
  const matches = slide.matches || [];
  return (
    <div className="space-y-4">
      <ul className="space-y-3">
        {matches.map((m) => {
          const hora = toTime(m.scheduled_at);
          return (
            <li key={m.id} className="flex items-center gap-5 rounded-2xl border border-white/10 bg-white/5 px-5 py-4">
              <div className="w-36 shrink-0 text-center">
                <div className="font-display text-3xl font-black tabular-nums text-white">{timeText(m.scheduled_at) || '—'}</div>
                {/* Quanto falta: é o que a pessoa no corredor quer saber. */}
                {!Number.isNaN(hora) && (
                  <div className={cn('text-base font-semibold', hora <= agora ? 'text-amber-300' : 'text-white/60')}>
                    {hora < agora - 5 * 60000 ? t('Atrasado') : startsInText(hora, agora)}
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-base text-white/60"><Etiqueta m={m} /></div>
                <div className="truncate text-2xl font-bold">
                  {m.side_a_label} <span className="px-2 text-lg font-semibold text-white/40">{t('vs')}</span> {m.side_b_label}
                </div>
              </div>
              {m.court && (
                <div className="shrink-0 rounded-2xl bg-acid px-4 py-2 text-center font-display text-2xl font-black text-ink">
                  {courtLabel(m)}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <DepoisDaJanela slide={slide} />
    </div>
  );
}

const SITUACAO = {
  a_comecar: tk('A começar'),
  andamento: tk('Em andamento'),
  encerrada: tk('Encerrada'),
  // Dia de jogo: o telão não lê os jogos dele, então não afirma se acabou.
  comecou: tk('Começou'),
};

/** A programação: cada parte, a hora, as quadras e a situação (docs/14 §6.4). */
function Agenda({ rows = [] }) {
  const { ms: agora } = useRelogio();
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li
          key={r.key}
          className={cn(
            'flex items-center gap-5 rounded-2xl border px-5 py-4',
            r.status === 'andamento' ? 'border-acid/60 bg-acid/10' : 'border-white/10 bg-white/5',
            r.status === 'encerrada' && 'opacity-60',
          )}
        >
          <div className="w-36 shrink-0 text-center">
            <div className="font-display text-3xl font-black tabular-nums">{r.startsAt ? timeText(r.startsAt) : '—'}</div>
            {r.status === 'a_comecar' && r.startsAt && (
              <div className="text-base font-semibold text-white/60">{startsInText(r.startsAt, agora)}</div>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-2xl font-bold">{r.name || (r.gameDay ? t('Dia de jogo') : t('Modalidade'))}</div>
            {r.courts?.length > 0 && (
              <div className="mt-0.5 flex items-center gap-1.5 text-lg text-acid">
                <MapPin className="h-5 w-5" aria-hidden="true" />
                {tn(r.courts.length, 'Quadra {lista}', 'Quadras {lista}', { lista: r.courts.join(', ') })}
              </div>
            )}
          </div>
          <span className="shrink-0 rounded-full bg-white/10 px-3 py-1 text-base font-semibold">{t(SITUACAO[r.status])}</span>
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
function zoomDaChave(matches, diagram) {
  const r1 = Math.min(...matches.map((m) => Number(m.round) || 1));
  // Chave montada: o tamanho é a primeira coluna do desenho (existe antes dos jogos).
  const primeira = diagram
    ? diagram.sections[0].columns[0]?.cells.length || 0
    : matches.filter((m) => (Number(m.round) || 1) === r1 && !m.bracket).length;
  if (primeira <= 2) return 1.8;
  if (primeira <= 4) return 1.4;
  if (primeira <= 8) return 1.05;
  return 1;
}

function Chave({ slide, labelById }) {
  return (
    <div className="overflow-auto rounded-3xl bg-white p-6 text-ink">
      <div style={{ zoom: zoomDaChave(slide.matches || [], slide.diagram) }}>
        <V2BracketTree
          matches={slide.matches || []}
          labelById={labelById}
          diagram={slide.diagram}
          thirdPlace={slide.thirdPlace}
          double={slide.double}
        />
      </div>
    </div>
  );
}

/**
 * A tela do patrocinador (docs/65 §5.5): a imagem do telão que ele mandou
 * (16:9, a TV inteira) ou, sem ela, quem apresenta o evento — banner ou logo
 * num cartão branco, para aparecer no fundo escuro.
 */
function Patrocinio({ s }) {
  if (!s) return null;
  if (s.screen_url) {
    return <img src={s.screen_url} alt={s.screen_alt || s.name} className="mx-auto max-h-[75vh] w-full rounded-3xl object-contain" />;
  }
  return (
    <div className="flex flex-col items-center justify-center gap-6 text-center">
      <p className="text-2xl font-bold uppercase tracking-widest text-white/60">{t('Apresentado por')}</p>
      <div className="flex w-full max-w-4xl items-center justify-center rounded-3xl bg-white p-8">
        {s.banner_url
          ? <img src={s.banner_url} alt={s.banner_alt || s.name} className="aspect-[4/1] w-full rounded-xl object-cover" />
          : <img src={s.logo_url} alt={s.name} className="max-h-[40vh] max-w-full object-contain" />}
      </div>
      <p className="font-display text-4xl font-bold text-white">{s.name}</p>
    </div>
  );
}

export default function TournamentTelaoSlide({ slide, board }) {
  if (!slide) return null;
  const labelById = board?.modalities?.find((m) => m.modality?.id === slide.modalityId)?.labelById;
  switch (slide.kind) {
    case 'andamento': return <EmAndamento matches={slide.matches} />;
    case 'proximos': return <Proximos slide={slide} />;
    case 'agenda': return <Agenda rows={slide.rows} />;
    case 'resultados': return <Resultados matches={slide.matches} />;
    case 'classificacao': return <Classificacao slide={slide} />;
    case 'chave': return <Chave slide={slide} labelById={labelById} />;
    case 'patrocinio': return <Patrocinio s={slide.sponsor} />;
    default: return (
      <p className="flex items-center justify-center gap-2 text-2xl text-white/50">
        <Clock className="h-6 w-6" aria-hidden="true" /> {t('Nada para mostrar nesta tela agora.')}
      </p>
    );
  }
}
