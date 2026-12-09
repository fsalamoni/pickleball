/**
 * "Sugerir modalidades" (docs/61 §12, flag `format_planner`): quem organiza o
 * evento diz os turnos, as quadras, o ritmo e o que importa; o motor
 * (`modules/planner`) devolve até três cenários. Nada é gravado até a pessoa
 * escolher "Implementar este cenário" e confirmar (`ImplementScenarioPanel`).
 *
 * As pessoas vêm dos participantes do evento; categoria e turno de cada uma
 * podem ser ajustados aqui só para a simulação, e dá para acrescentar quem
 * ainda não está na lista.
 */
import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { ArrowDown, ArrowUp, Plus, Save, Sparkles, Trash2, Users, Wand2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import {
  V2Badge, V2Button, V2EmptyState, V2ErrorState, V2FilterChip, V2Field, V2Input, V2Select, V2Skeleton, V2Surface,
} from '@/v2/ui/primitives';
import { V2NumberInput } from '@/v2/ui/V2NumberInput';
import {
  ALL_TURNS, DEFAULT_TURNS, MATCH_PACES, OUT_REASON, PLAN_FORMAT_META, PLAN_FORMATS, PLAN_PRIORITY,
  PLAN_PRIORITY_LABEL, PLAN_STRATEGY_META, suggestScenarios,
} from '@/modules/planner/domain/planner';
import { draftFromState, personTurn, stateFromDraft } from '@/modules/planner/domain/draft';
import { usePlannerDraft, useSavePlannerDraft } from '@/modules/planner/hooks/usePlannerDraft';
import { useEventPlayerPool } from '@/modules/events/hooks/useEventGames';
import { useUnifiedLevels } from '@/modules/rating/hooks/useMyUnifiedLevel';
import { playGenderOf } from '@/modules/athletes/domain/profileMeta';
import { formatDuprRating } from '@/core/domain/duprRating';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { t, tk } from '@/core/i18n';

const ImplementScenarioPanel = lazy(() => import('./ImplementScenarioPanel'));

const MAX_TURNS = 3;
const GENDER_OPTIONS = [
  { value: '', label: tk('Sem categoria') },
  { value: 'female', label: tk('Feminina') },
  { value: 'male', label: tk('Masculina') },
];
const OUT_LABEL = {
  [OUT_REASON.FEW]: tk('menos de 4 pessoas no turno'),
  [OUT_REASON.UNPAIRED]: tk('sobrou sem dupla'),
  [OUT_REASON.NO_TURN]: tk('sem turno'),
  [OUT_REASON.NO_FIT]: tk('nenhum formato coube no horário e nas quadras'),
};
const DEFAULT_PRIORITIES = [PLAN_PRIORITY.MAX_GAMES, PLAN_PRIORITY.EQUAL_GAMES];

const novoTurno = (n) => ({ id: `t${Date.now()}${n}`, label: `${t('Turno')} ${n}`, start: '18:00', end: '22:00', courts: 4 });

function segmentTitle(g) {
  const cat = g.gender === 'female' ? t('Feminina') : g.gender === 'male' ? t('Masculina') : t('Todos');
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

export default function EventPlannerDialog({ event, open, onOpenChange }) {
  const allowExceptions = useFeatureFlag(FEATURE_FLAG.FORMAT_EXCEPTIONS);
  const pool = useEventPlayerPool(event.id, { enabled: open });
  const uids = useMemo(() => pool.people.map((p) => p.uid), [pool.people]);
  const { levels, isLoading: levelsLoading } = useUnifiedLevels(uids, { enabled: open });

  const [turns, setTurns] = useState(() => DEFAULT_TURNS.map((x) => ({ ...x, label: t(x.label) })));
  const [pace, setPace] = useState(MATCH_PACES[0].id);
  const [customMinutes, setCustomMinutes] = useState('20');
  const [priorities, setPriorities] = useState(DEFAULT_PRIORITIES);
  const [formats, setFormats] = useState([...PLAN_FORMATS]);
  const [overrides, setOverrides] = useState({}); // uid → { include, gender, turn }
  const [extras, setExtras] = useState([]); // pessoas só da simulação
  const [extraName, setExtraName] = useState('');
  const [extraGender, setExtraGender] = useState('');
  const [result, setResult] = useState(null);
  const [aberto, setAberto] = useState(null); // segmento com os nomes à mostra
  const [implementar, setImplementar] = useState(null); // id do cenário sendo criado
  // O rascunho guardado no servidor (docs/61 §12.5): sem ele carregado, nada
  // se guarda — gravar por cima de um rascunho que não se viu apagaria o dele.
  const rascunho = usePlannerDraft(event.id, { enabled: open });
  const guardar = useSavePlannerDraft(event.id);
  const [askTurn, setAskTurn] = useState(false);
  const [restaurado, setRestaurado] = useState(false);
  useEffect(() => {
    if (restaurado || !rascunho.isSuccess) return;
    const s = stateFromDraft(rascunho.data?.draft);
    if (s) {
      setTurns(s.turns);
      setPace(s.pace);
      setCustomMinutes(s.customMinutes);
      if (s.priorities.length) setPriorities(s.priorities);
      if (s.formats.length) setFormats(s.formats);
      setOverrides(s.overrides);
      setExtras(s.extras);
    }
    setAskTurn(rascunho.data?.ask_turn === true);
    setRestaurado(true);
  }, [restaurado, rascunho.isSuccess, rascunho.data]);
  const answers = useMemo(() => rascunho.data?.answers || {}, [rascunho.data]);
  const respostas = Object.keys(answers).length;

  const matchMinutes = pace === 'custom'
    ? Number(customMinutes) || 20
    : MATCH_PACES.find((p) => p.id === pace)?.minutes || 20;

  const pessoas = useMemo(() => [
    ...pool.people.map((p) => {
      const o = overrides[p.uid] || {};
      return {
        id: p.uid,
        name: p.name,
        status: p.status,
        include: o.include ?? p.status !== 'invited',
        gender: o.gender ?? (playGenderOf(p) || ''),
        level: levels[p.uid] ?? null,
        photo_url: p.photo_url || null,
        levelCode: p.leveling_level || null,
        turn: personTurn(o, answers[p.uid]),
        fromInvite: o.turn == null && answers[p.uid] != null,
      };
    }),
    ...extras,
  ], [pool.people, overrides, levels, extras, answers]);
  const nomes = useMemo(() => new Map(pessoas.map((p) => [p.id, p.name])), [pessoas]);
  const porId = useMemo(() => new Map(pessoas.map((p) => [p.id, p])), [pessoas]);
  const incluidas = pessoas.filter((p) => p.include);

  const mudarPessoa = (id, campo, valor) => {
    if (extras.some((x) => x.id === id)) setExtras((xs) => xs.map((x) => (x.id === id ? { ...x, [campo]: valor } : x)));
    else setOverrides((o) => ({ ...o, [id]: { ...o[id], [campo]: valor } }));
    setResult(null);
  };
  const todosNoTurno = (turn) => {
    if (!turn) return;
    setOverrides(Object.fromEntries(pool.people.map((p) => [p.uid, { ...overrides[p.uid], turn }])));
    setExtras((xs) => xs.map((x) => ({ ...x, turn })));
    setResult(null);
  };
  const acrescentar = () => {
    const name = extraName.trim();
    if (!name) return;
    setExtras((xs) => [...xs, { id: `sim-${Date.now()}`, name, status: 'sim', include: true, gender: extraGender, level: null, turn: ALL_TURNS, extra: true }]);
    setExtraName('');
    setResult(null);
  };

  const mudarTurno = (i, campo, valor) => { setTurns((ts) => ts.map((x, j) => (j === i ? { ...x, [campo]: valor } : x))); setResult(null); };
  const moverPrioridade = (i, d) => {
    setPriorities((ps) => {
      const out = [...ps];
      [out[i], out[i + d]] = [out[i + d], out[i]];
      return out;
    });
    setResult(null);
  };
  const alternar = (setter, lista, id) => { setter(lista.includes(id) ? lista.filter((x) => x !== id) : [...lista, id]); setResult(null); };

  const salvarRascunho = async ({ ask = askTurn, aviso = true } = {}) => {
    if (!rascunho.isSuccess) return;
    try {
      await guardar.mutateAsync({ draft: draftFromState({ turns, pace, customMinutes, priorities, formats, overrides, extras }), askTurn: ask });
      if (aviso) toast.success(t('Planejamento guardado.'));
    } catch (err) {
      toast.error(t(err?.message || 'Não foi possível guardar o planejamento.'));
    }
  };
  const perguntar = (ask) => { setAskTurn(ask); salvarRascunho({ ask }); };

  const sugerir = () => {
    // Quem sugere guarda junto o que preencheu (sem aviso: não é o que pediu).
    salvarRascunho({ aviso: false });
    setAberto(null);
    setImplementar(null);
    setResult(suggestScenarios({
      people: incluidas.map((p) => ({ id: p.id, gender: p.gender || null, level: p.level, turns: [p.turn] })),
      turns: turns.map((x) => ({ ...x, courts: Number(x.courts) || 0 })),
      matchMinutes,
      priorities,
      formats,
      allowExceptions,
    }));
  };

  const turnLabel = (id) => turns.find((x) => x.id === id)?.label || t('Sem turno');
  const turnOptions = [{ value: ALL_TURNS, label: t('O dia todo') }, ...turns.map((x) => ({ value: x.id, label: x.label }))];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] max-w-3xl overflow-y-auto">
        <DialogTitle className="flex items-center gap-2"><Sparkles className="h-5 w-5" aria-hidden="true" /> {t('Sugerir modalidades')}</DialogTitle>
        <DialogDescription>
          {t('Diga os turnos, as quadras e o que importa. A plataforma monta até três formas de organizar o evento. Nada é criado até você escolher um cenário e confirmar.')}
        </DialogDescription>

        {rascunho.isError && (
          <V2ErrorState inline title={t('Não foi possível carregar o planejamento guardado. Dá para simular, mas nada é guardado até ele carregar.')} onRetry={() => rascunho.refetch()} />
        )}
        {rascunho.isLoading ? <V2Skeleton className="h-64 rounded-3xl" /> : (
        <div className="space-y-5">
          <V2Surface className="space-y-3">
            <h3 className="font-display text-base font-bold text-ink">{t('Turnos e quadras')}</h3>
            {turns.map((x, i) => (
              <div key={x.id} className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_7rem_7rem_9rem_auto] sm:items-end">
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
                <V2Button type="button" size="sm" variant="ghost" disabled={turns.length < 2} onClick={() => { setTurns((ts) => ts.filter((_, j) => j !== i)); setResult(null); }} aria-label={t('Tirar o turno {nome}', { nome: x.label })}>
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </V2Button>
              </div>
            ))}
            {turns.length < MAX_TURNS && (
              <V2Button type="button" size="sm" variant="ghost" onClick={() => { setTurns((ts) => [...ts, novoTurno(ts.length + 1)]); setResult(null); }}>
                <Plus className="h-4 w-4" aria-hidden="true" /> {t('Acrescentar turno')}
              </V2Button>
            )}
            <div className="grid gap-2 sm:grid-cols-2">
              <V2Field label={t('Ritmo de jogo')} htmlFor="planner-ritmo" hint={t('A duração estimada já conta a troca de quadra.')}>
                <V2Select
                  id="planner-ritmo"
                  value={pace}
                  onChange={(e) => { setPace(e.target.value); setResult(null); }}
                  options={[...MATCH_PACES.map((p) => ({ value: p.id, label: `${t(p.label)} (${t('{n} min', { n: p.minutes })})` })), { value: 'custom', label: t('Outro') }]}
                />
              </V2Field>
              {pace === 'custom' && (
                <V2Field label={t('Minutos por jogo')} htmlFor="planner-minutos">
                  <V2NumberInput id="planner-minutos" rotulo={t('Minutos por jogo')} min={5} max={120} step={5} value={customMinutes} onChange={(e) => { setCustomMinutes(e.target.value); setResult(null); }} />
                </V2Field>
              )}
            </div>
            {rascunho.isSuccess && (
              <div className="space-y-1 border-t border-gray-100 pt-3" data-dica="evento-perguntar-turno">
                <label className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <input type="checkbox" className="h-4 w-4 accent-ink" checked={askTurn} disabled={guardar.isPending} onChange={(e) => perguntar(e.target.checked)} />
                  {t('Perguntar o turno a quem vai ao evento')}
                </label>
                <p className="text-xs text-gray-500">
                  {askTurn
                    ? t('Quem confirmou presença vê a pergunta na página do evento e no convite por link. {n} já responderam; só você vê as respostas.', { n: respostas })
                    : t('Ligado, quem confirmou presença escolhe entre estes turnos. A resposta preenche o turno de cada pessoa aqui, e você ainda pode mudar.')}
                </p>
              </div>
            )}
          </V2Surface>

          <V2Surface className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 font-display text-base font-bold text-ink">
                <Users className="h-4 w-4" aria-hidden="true" /> {t('Quem joga')} <V2Badge tone="neutral">{incluidas.length}</V2Badge>
              </h3>
              <V2Select
                aria-label={t('Marcar todos num turno')}
                value=""
                onChange={(e) => todosNoTurno(e.target.value)}
                options={[{ value: '', label: t('Marcar todos como…') }, ...turnOptions]}
              />
            </div>
            <p className="text-xs text-gray-500">
              {t('A categoria e o turno mudados aqui valem só para a simulação. Quem foi só convidado começa desmarcado.')}
            </p>
            {pool.isError ? (
              <V2ErrorState inline title={t('Não foi possível carregar os participantes do evento.')} />
            ) : pool.isLoading ? (
              <V2Skeleton className="h-32 rounded-3xl" />
            ) : (
              <ul className="max-h-72 divide-y divide-gray-100 overflow-y-auto">
                {pessoas.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center gap-2 py-2">
                    <label className="flex min-w-0 flex-1 items-center gap-2 text-sm text-ink">
                      <input type="checkbox" className="h-4 w-4 accent-ink" checked={p.include} onChange={(e) => mudarPessoa(p.id, 'include', e.target.checked)} />
                      <span className="truncate">{p.name}</span>
                      <span className="shrink-0 text-xs text-gray-500">
                        {p.level != null ? formatDuprRating(p.level) : levelsLoading && !p.extra ? '…' : t('nível ?')}
                      </span>
                      {p.extra && <V2Badge tone="purple">{t('só na simulação')}</V2Badge>}
                      {p.fromInvite && <V2Badge tone="blue">{t('turno pelo convite')}</V2Badge>}
                    </label>
                    <V2Select aria-label={t('Categoria de {nome}', { nome: p.name })} value={p.gender} onChange={(e) => mudarPessoa(p.id, 'gender', e.target.value)} options={GENDER_OPTIONS.map((g) => ({ ...g, label: t(g.label) }))} className="w-36" />
                    <V2Select aria-label={t('Turno de {nome}', { nome: p.name })} value={p.turn} onChange={(e) => mudarPessoa(p.id, 'turn', e.target.value)} options={turnOptions} className="w-36" />
                    {p.extra && (
                      <V2Button type="button" size="sm" variant="ghost" onClick={() => { setExtras((xs) => xs.filter((x) => x.id !== p.id)); setResult(null); }} aria-label={t('Tirar {nome} da simulação', { nome: p.name })}>
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </V2Button>
                    )}
                  </li>
                ))}
                {!pessoas.length && <li className="py-3 text-sm text-gray-500">{t('O evento ainda não tem participantes. Acrescente pessoas para simular.')}</li>}
              </ul>
            )}
            <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); acrescentar(); }}>
              <V2Field label={t('Acrescentar pessoa só para a simulação')} htmlFor="planner-extra" className="min-w-48 flex-1">
                <V2Input id="planner-extra" value={extraName} onChange={(e) => setExtraName(e.target.value)} placeholder={t('Nome')} />
              </V2Field>
              <V2Select aria-label={t('Categoria')} value={extraGender} onChange={(e) => setExtraGender(e.target.value)} options={GENDER_OPTIONS.map((g) => ({ ...g, label: t(g.label) }))} className="w-36" />
              <V2Button type="submit" size="sm" variant="ghost" disabled={!extraName.trim()}><Plus className="h-4 w-4" aria-hidden="true" /> {t('Acrescentar')}</V2Button>
            </form>
          </V2Surface>

          <V2Surface className="space-y-3">
            <h3 className="font-display text-base font-bold text-ink">{t('O que importa')}</h3>
            <p className="text-xs text-gray-500">{t('Marque o que vale para este evento. O primeiro da lista pesa mais.')}</p>
            <ol className="space-y-1">
              {priorities.map((id, i) => (
                <li key={id} className="flex items-center gap-2 text-sm text-ink">
                  <span className="w-5 text-xs font-bold text-gray-500">{i + 1}.</span>
                  <span className="flex-1">{t(PLAN_PRIORITY_LABEL[id])}</span>
                  <V2Button type="button" size="sm" variant="ghost" disabled={i === 0} onClick={() => moverPrioridade(i, -1)} aria-label={t('Subir')}><ArrowUp className="h-4 w-4" aria-hidden="true" /></V2Button>
                  <V2Button type="button" size="sm" variant="ghost" disabled={i === priorities.length - 1} onClick={() => moverPrioridade(i, 1)} aria-label={t('Descer')}><ArrowDown className="h-4 w-4" aria-hidden="true" /></V2Button>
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
              {PLAN_FORMATS.map((f) => (
                <V2FilterChip key={f} active={formats.includes(f)} onClick={() => alternar(setFormats, formats, f)}>{t(PLAN_FORMAT_META[f].label)}</V2FilterChip>
              ))}
            </div>
            {!allowExceptions && (
              <p className="text-xs text-gray-500">{t('As exceções de formato (jogo de complemento, chave de consolação, folga no Mexicano) estão desligadas na plataforma e não entram nas sugestões.')}</p>
            )}
          </V2Surface>

          <div className="flex flex-wrap justify-end gap-2">
            {rascunho.isSuccess && (
              <V2Button type="button" variant="ghost" onClick={() => salvarRascunho()} disabled={guardar.isPending}>
                <Save className="h-4 w-4" aria-hidden="true" /> {t('Guardar planejamento')}
              </V2Button>
            )}
            <V2Button type="button" onClick={sugerir} disabled={!incluidas.length || !formats.length || !turns.length}>
              <Sparkles className="h-4 w-4" aria-hidden="true" /> {result ? t('Sugerir de novo') : t('Ver sugestões')}
            </V2Button>
          </div>

          {result && implementar && (
            <Suspense fallback={<V2Skeleton className="h-40 rounded-3xl" />}>
              <ImplementScenarioPanel
                event={event}
                scenario={result.scenarios.find((s) => s.id === implementar)}
                turns={turns}
                matchMinutes={matchMinutes}
                people={porId}
                onBack={() => setImplementar(null)}
              />
            </Suspense>
          )}

          {result && !implementar && (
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
                              <p className="text-sm font-bold text-ink">{segmentTitle(g)} · {t(PLAN_FORMAT_META[g.format].label)}</p>
                              {g.exception && <V2Badge tone="amber">{t('Exceção à regra')}</V2Badge>}
                            </div>
                            <p className="text-xs text-gray-500">
                              {t('{n} pessoas', { n: g.people.length })} · {t('{n} quadras', { n: g.courts })} · {gamesText(g.games)} · {segmentDetail(g)}
                            </p>
                            <button type="button" className="mt-1 text-xs font-semibold text-ink underline" aria-expanded={aberto === chave} onClick={() => setAberto(aberto === chave ? null : chave)}>
                              {aberto === chave ? t('Esconder nomes') : t('Ver nomes')}
                            </button>
                            {aberto === chave && <p className="mt-1 text-xs text-gray-600">{g.people.map((id) => nomes.get(id) || id).join(', ')}</p>}
                          </div>
                        );
                      })}
                      {tr.freeCourts > 0 && <p className="text-xs text-gray-500">{t('{n} quadras livres para jogo livre', { n: tr.freeCourts })}</p>}
                    </div>
                  ))}
                  <div className="flex justify-end">
                    <V2Button type="button" size="sm" onClick={() => setImplementar(s.id)} data-dica="evento-implementar-cenario">
                      <Wand2 className="h-4 w-4" aria-hidden="true" /> {t('Implementar este cenário')}
                    </V2Button>
                  </div>
                  {s.out.length > 0 && (
                    <div className="rounded-2xl bg-amber-50 p-3 text-xs text-amber-800">
                      {s.out.map((o, i) => (
                        <p key={i}>
                          {o.turnId ? `${turnLabel(o.turnId)}: ` : ''}
                          {t('{n} de fora', { n: o.count })} ({t(OUT_LABEL[o.reason] || OUT_LABEL[OUT_REASON.NO_FIT])})
                          {o.ids?.length ? ` — ${o.ids.map((id) => nomes.get(id) || id).join(', ')}` : ''}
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
          )}
        </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
