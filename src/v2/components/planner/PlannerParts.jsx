/**
 * As peças do "Sugerir modalidades" que o evento (`EventPlannerDialog`) e o
 * torneio avulso (`TournamentPlannerDialog`) dividem: turnos e ritmo, o que
 * importa e os formatos, e a lista de cenários. Uma cópia por tela divergiria
 * em silêncio (docs/61 §12).
 */
import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2, Wand2 } from 'lucide-react';
import {
  V2Badge, V2Button, V2EmptyState, V2FilterChip, V2Field, V2Input, V2Select, V2Surface,
} from '@/v2/ui/primitives';
import { V2NumberInput } from '@/v2/ui/V2NumberInput';
import {
  OUT_REASON, PLAN_FORMATS, PLAN_PRIORITY, PLAN_PRIORITY_LABEL, PLAN_STRATEGY_META, planFormatLabel,
} from '@/modules/planner/domain/planner';
import {
  CUSTOM_PACE, matchPaces, paceFor, paceMinutesFor, planBandText,
} from '@/modules/planner/domain/sportPlan';
import { formatDuprRating } from '@/core/domain/duprRating';
import { SportPicker } from '@/v2/components/sports/SportChips';
import { GameKindToggle } from '@/v2/components/games/GameKindToggle';
import { GAME_KIND } from '@/modules/games/domain/gameKind';
import { t, tk } from '@/core/i18n';

export const MAX_TURNS = 3;
export const GENDER_OPTIONS = [
  { value: '', label: tk('Sem categoria') },
  { value: 'female', label: tk('Feminina') },
  { value: 'male', label: tk('Masculina') },
];
export const DEFAULT_PRIORITIES = [PLAN_PRIORITY.MAX_GAMES, PLAN_PRIORITY.EQUAL_GAMES];
const OUT_LABEL = {
  [OUT_REASON.FEW]: tk('menos de 4 pessoas no turno'),
  [OUT_REASON.UNPAIRED]: tk('sobrou sem dupla'),
  [OUT_REASON.NO_TURN]: tk('sem turno'),
  [OUT_REASON.NO_FIT]: tk('nenhum formato coube no horário e nas quadras'),
};

const novoTurno = (n) => ({ id: `t${Date.now()}${n}`, label: `${t('Turno')} ${n}`, start: '18:00', end: '22:00', courts: 4 });

/** Minutos por jogo do ritmo escolhido (o ritmo é do esporte: `sportPlan.js`). */
export const paceMinutes = (pace, customMinutes, sport) => paceMinutesFor(sport, paceFor(sport, pace), customMinutes);

/** O cartão "Esporte e tipo de jogo" — some quando só o pickleball está liberado. */
export function GameEditor({ game, onChange }) {
  if (game.options.length < 2) return null;
  return (
    <V2Surface className="space-y-3">
      <h3 className="font-display text-base font-bold text-ink">{t('Esporte')}</h3>
      <SportPicker multiple={false} options={game.options} value={game.sport} onChange={(id) => { game.setSport(id); onChange(); }} label={t('Esporte do planejamento')} />
      {game.outroEsporte && (
        <div className="flex flex-wrap items-center gap-2">
          <GameKindToggle
            value={game.singles ? GAME_KIND.SINGLES : GAME_KIND.DOUBLES}
            onChange={(kind) => { game.setSingles(kind === GAME_KIND.SINGLES); onChange(); }}
          />
          <p className="text-xs text-gray-500">
            {game.singles
              ? t('Jogo de um contra um: as sugestões usam pontos corridos, grupos e chave, com cada pessoa inscrita.')
              : t('Jogo de duplas: as sugestões usam os formatos de dupla, como no pickleball.')}
          </p>
        </div>
      )}
      <p className="text-xs text-gray-500">
        {t('O ritmo de jogo e os níveis das pessoas são os deste esporte. O que for criado nasce com ele.')}
      </p>
    </V2Surface>
  );
}

function segmentTitle(g, sport) {
  const cat = g.gender === 'female' ? t('Feminina') : g.gender === 'male' ? t('Masculina') : t('Todos');
  const doEsporte = planBandText(sport, g);
  if (doEsporte) return `${cat} · ${doEsporte}`;
  if (g.levelMin == null && g.levelMax == null) return cat;
  const nivel = g.levelMin == null
    ? t('até {max}', { max: formatDuprRating(g.levelMax) })
    : g.levelMax == null
      ? t('{min} ou mais', { min: formatDuprRating(g.levelMin) })
      : t('{min} a {max}', { min: formatDuprRating(g.levelMin), max: formatDuprRating(g.levelMax) });
  return `${cat} · ${nivel}`;
}

function segmentDetail(g) {
  const partes = [];
  if (g.pairs) partes.push(t('{n} duplas', { n: g.pairs }));
  if (Array.isArray(g.groups) && g.groups.length) partes.push(t('grupos de {sizes}', { sizes: g.groups.join(', ') }));
  if (g.etapas) partes.push(t('{n} etapas', { n: g.etapas }));
  if (g.rounds) partes.push(t('{n} rodadas', { n: g.rounds }));
  partes.push(t('{n} jogos', { n: g.matches }));
  return partes.join(' · ');
}

const gamesText = (g) => (g.min === g.max ? t('{n} jogos por pessoa', { n: g.min }) : t('{min} a {max} jogos por pessoa', { min: g.min, max: g.max }));

/** Turnos, quadras e ritmo de jogo. `children` entra no fim do cartão. */
export function TurnsEditor({ turns, setTurns, pace, setPace, customMinutes, setCustomMinutes, onChange, children, sport }) {
  const ritmo = paceFor(sport, pace);
  const mudarTurno = (i, campo, valor) => { setTurns((ts) => ts.map((x, j) => (j === i ? { ...x, [campo]: valor } : x))); onChange(); };
  return (
    <V2Surface className="space-y-3">
      <h3 className="font-display text-base font-bold text-ink">{t('Turnos e quadras')}</h3>
      {turns.map((x, i) => (
        <div key={x.id} className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_7rem_7rem_11rem_auto] sm:items-end">
          <V2Field label={t('Nome')} htmlFor={`turno-${i}-nome`} className="col-span-2 sm:col-span-1">
            <V2Input id={`turno-${i}-nome`} value={x.label} onChange={(e) => mudarTurno(i, 'label', e.target.value)} />
          </V2Field>
          <V2Field label={t('Início')} htmlFor={`turno-${i}-inicio`}>
            <V2Input id={`turno-${i}-inicio`} type="time" value={x.start} onChange={(e) => mudarTurno(i, 'start', e.target.value)} />
          </V2Field>
          <V2Field label={t('Fim')} htmlFor={`turno-${i}-fim`}>
            <V2Input id={`turno-${i}-fim`} type="time" value={x.end} onChange={(e) => mudarTurno(i, 'end', e.target.value)} />
          </V2Field>
          <V2Field label={t('Quadras')} htmlFor={`turno-${i}-quadras`}>
            <V2NumberInput id={`turno-${i}-quadras`} rotulo={t('Quadras')} min={1} max={30} value={x.courts} onChange={(e) => mudarTurno(i, 'courts', e.target.value)} />
          </V2Field>
          <V2Button type="button" size="sm" variant="ghost" disabled={turns.length < 2} onClick={() => { setTurns((ts) => ts.filter((_, j) => j !== i)); onChange(); }} aria-label={t('Tirar o turno {nome}', { nome: x.label })}>
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </V2Button>
        </div>
      ))}
      {turns.length < MAX_TURNS && (
        <V2Button type="button" size="sm" variant="ghost" onClick={() => { setTurns((ts) => [...ts, novoTurno(ts.length + 1)]); onChange(); }}>
          <Plus className="h-4 w-4" aria-hidden="true" /> {t('Acrescentar turno')}
        </V2Button>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        <V2Field label={t('Ritmo de jogo')} htmlFor="planner-ritmo" hint={t('A duração estimada já conta a troca de quadra.')}>
          <V2Select
            id="planner-ritmo"
            value={ritmo}
            onChange={(e) => { setPace(e.target.value); onChange(); }}
            options={[...matchPaces(sport).map((p) => ({ value: p.id, label: `${p.label} (${t('{n} min', { n: p.minutes })})` })), { value: CUSTOM_PACE, label: t('Outro') }]}
          />
        </V2Field>
        {ritmo === CUSTOM_PACE && (
          <V2Field label={t('Minutos por jogo')} htmlFor="planner-minutos">
            <V2NumberInput id="planner-minutos" rotulo={t('Minutos por jogo')} min={5} max={120} step={5} value={customMinutes} onChange={(e) => { setCustomMinutes(e.target.value); onChange(); }} />
          </V2Field>
        )}
      </div>
      {children}
    </V2Surface>
  );
}

/** O que importa (em ordem) e os formatos que podem entrar. */
export function PreferencesEditor({ priorities, setPriorities, formats, setFormats, allowExceptions, onChange, formatOptions = PLAN_FORMATS, singles = false }) {
  const alternar = (setter, lista, id) => { setter(lista.includes(id) ? lista.filter((x) => x !== id) : [...lista, id]); onChange(); };
  const mover = (i, d) => {
    setPriorities((ps) => {
      const out = [...ps];
      [out[i], out[i + d]] = [out[i + d], out[i]];
      return out;
    });
    onChange();
  };
  return (
    <V2Surface className="space-y-3">
      <h3 className="font-display text-base font-bold text-ink">{t('O que importa')}</h3>
      <p className="text-xs text-gray-500">{t('Marque o que vale para este evento. O primeiro da lista pesa mais.')}</p>
      <ol className="space-y-1">
        {priorities.map((id, i) => (
          <li key={id} className="flex items-center gap-2 text-sm text-ink">
            <span className="w-5 text-xs font-bold text-gray-500">{i + 1}.</span>
            <span className="flex-1">{t(PLAN_PRIORITY_LABEL[id])}</span>
            <V2Button type="button" size="sm" variant="ghost" disabled={i === 0} onClick={() => mover(i, -1)} aria-label={t('Subir')}><ArrowUp className="h-4 w-4" aria-hidden="true" /></V2Button>
            <V2Button type="button" size="sm" variant="ghost" disabled={i === priorities.length - 1} onClick={() => mover(i, 1)} aria-label={t('Descer')}><ArrowDown className="h-4 w-4" aria-hidden="true" /></V2Button>
            <V2Button type="button" size="sm" variant="ghost" onClick={() => alternar(setPriorities, priorities, id)} aria-label={t('Tirar')}><Trash2 className="h-4 w-4" aria-hidden="true" /></V2Button>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2">
        {Object.values(PLAN_PRIORITY).filter((id) => !priorities.includes(id)).map((id) => (
          <V2FilterChip key={id} onClick={() => alternar(setPriorities, priorities, id)}>+ {t(PLAN_PRIORITY_LABEL[id])}</V2FilterChip>
        ))}
      </div>
      <h3 className="pt-2 font-display text-base font-bold text-ink">{t('Formatos que podem entrar')}</h3>
      <div className="flex flex-wrap gap-2">
        {formatOptions.map((f) => (
          <V2FilterChip key={f} active={formats.includes(f)} onClick={() => alternar(setFormats, formats, f)}>{t(planFormatLabel(f, singles))}</V2FilterChip>
        ))}
      </div>
      {!allowExceptions && (
        <p className="text-xs text-gray-500">{t('As exceções de formato (jogo de complemento, chave de consolação, folga no Mexicano) estão desligadas na plataforma e não entram nas sugestões.')}</p>
      )}
    </V2Surface>
  );
}

/**
 * Os cenários sugeridos. `nomes` (id → nome) liga o "Ver nomes" de cada grupo;
 * sem ele (torneio avulso, só contagens) o botão não aparece. `sport` dá o
 * nome das faixas de nível quando o planejamento é de outro esporte.
 */
export function ScenarioList({ result, turnLabel, nomes = null, onImplement, sport }) {
  const [aberto, setAberto] = useState(null);
  return (
    <section className="space-y-3" aria-label={t('Sugestões')}>
      <p className="text-sm text-gray-500">
        {result.capacity.map((c) => t('{turno}: {pessoas} pessoas, {jogos} jogos possíveis (até {porPessoa} por pessoa)', {
          turno: turnLabel(c.turnId), pessoas: c.present, jogos: c.matches, porPessoa: c.perPerson,
        })).join(' · ')}
      </p>
      {!result.scenarios.length ? (
        <V2EmptyState title={t('Nenhuma sugestão coube')} description={t('Com estas pessoas, quadras e horários nenhum formato fecha. Tente mais tempo, mais quadras ou outros formatos.')} />
      ) : result.scenarios.map((s) => (
        <V2Surface key={s.id} className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="font-display text-lg font-bold text-ink">{t(PLAN_STRATEGY_META[s.strategy].label)}</h3>
              <p className="text-sm text-gray-500">{t(PLAN_STRATEGY_META[s.strategy].body)}</p>
            </div>
            <div className="flex flex-wrap gap-1">
              <V2Badge tone="acid">{gamesText(s.games)}</V2Badge>
              {s.exceptions.length > 0 && <V2Badge tone="amber">{t('Exceção à regra')}</V2Badge>}
            </div>
          </div>
          {s.turns.map((tr) => (
            <div key={tr.turnId} className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wide text-gray-500">{turnLabel(tr.turnId)} · {t('{n} pessoas', { n: tr.present })}</p>
              {tr.segments.map((g, gi) => {
                const chave = `${s.id}-${tr.turnId}-${gi}`;
                return (
                  <div key={chave} className="rounded-2xl border border-gray-100 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-bold text-ink">{segmentTitle(g, sport)} · {t(planFormatLabel(g.format, g.singles))}</p>
                      {g.exception && <V2Badge tone="amber">{t('Exceção à regra')}</V2Badge>}
                    </div>
                    <p className="text-xs text-gray-500">
                      {t('{n} pessoas', { n: g.people.length })} · {t('{n} quadras', { n: g.courts })} · {gamesText(g.games)} · {segmentDetail(g)}
                    </p>
                    {nomes && (
                      <>
                        <button type="button" className="mt-1 text-xs font-semibold text-ink underline" aria-expanded={aberto === chave} onClick={() => setAberto(aberto === chave ? null : chave)}>
                          {aberto === chave ? t('Esconder nomes') : t('Ver nomes')}
                        </button>
                        {aberto === chave && <p className="mt-1 text-xs text-gray-600">{g.people.map((id) => nomes.get(id) || id).join(', ')}</p>}
                      </>
                    )}
                  </div>
                );
              })}
              {tr.freeCourts > 0 && <p className="text-xs text-gray-500">{t('{n} quadras livres para jogo livre', { n: tr.freeCourts })}</p>}
            </div>
          ))}
          <div className="flex justify-end">
            <V2Button type="button" size="sm" onClick={() => onImplement(s.id)} data-dica="evento-implementar-cenario">
              <Wand2 className="h-4 w-4" aria-hidden="true" /> {t('Implementar este cenário')}
            </V2Button>
          </div>
          {s.out.length > 0 && (
            <div className="rounded-2xl bg-amber-50 p-3 text-xs text-amber-800">
              {s.out.map((o, i) => (
                <p key={i}>
                  {o.turnId ? `${turnLabel(o.turnId)}: ` : ''}
                  {t('{n} de fora', { n: o.count })} ({t(OUT_LABEL[o.reason] || OUT_LABEL[OUT_REASON.NO_FIT])})
                  {nomes && o.ids?.length ? ` — ${o.ids.map((id) => nomes.get(id) || id).join(', ')}` : ''}
                </p>
              ))}
            </div>
          )}
        </V2Surface>
      ))}
      <p className="text-xs text-gray-500">
        {t('Os números são estimativas pelo ritmo escolhido. "Implementar este cenário" mostra o que será criado antes de criar.')}
      </p>
    </section>
  );
}
