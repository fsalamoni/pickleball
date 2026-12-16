/**
 * "Sugerir modalidades" (docs/61 §12, flag `format_planner`): quem organiza o
 * evento diz os turnos, as quadras, o ritmo e o que importa; o motor
 * (`modules/planner`) devolve até três cenários. Nada é gravado até a pessoa
 * escolher "Implementar este cenário" e confirmar (`ImplementScenarioPanel`).
 *
 * As pessoas vêm dos participantes do evento; categoria e turno de cada uma
 * podem ser ajustados aqui só para a simulação, e dá para acrescentar quem
 * ainda não está na lista. Turnos, preferências e cenários são as MESMAS peças
 * do torneio avulso (`v2/components/planner/PlannerParts`).
 */
import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Plus, Save, Sparkles, Trash2, Users } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import {
  V2Badge, V2Button, V2ErrorState, V2Field, V2Input, V2Select, V2Skeleton, V2Surface,
} from '@/v2/ui/primitives';
import {
  ALL_TURNS, DEFAULT_TURNS, PLAN_FORMATS, suggestScenarios,
} from '@/modules/planner/domain/planner';
import { paceFor, planBandId, planBandLabel, planBandOfValue } from '@/modules/planner/domain/sportPlan';
import { draftFromState, personTurn, stateFromDraft } from '@/modules/planner/domain/draft';
import { usePlannerDraft, useSavePlannerDraft } from '@/modules/planner/hooks/usePlannerDraft';
import { useEventPlayerPool } from '@/modules/events/hooks/useEventGames';
import { useSportLevels, useUnifiedLevels } from '@/modules/rating/hooks/useMyUnifiedLevel';
import { playGenderOf } from '@/modules/athletes/domain/profileMeta';
import { formatDuprRating } from '@/core/domain/duprRating';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { t } from '@/core/i18n';
import {
  DEFAULT_PRIORITIES, GENDER_OPTIONS, GameEditor, PreferencesEditor, ScenarioList, TurnsEditor, paceMinutes,
} from '@/v2/components/planner/PlannerParts';
import { usePlannerGame } from '@/v2/components/planner/usePlannerGame';

const ImplementScenarioPanel = lazy(() => import('./ImplementScenarioPanel'));

export default function EventPlannerDialog({ event, open, onOpenChange }) {
  const allowExceptions = useFeatureFlag(FEATURE_FLAG.FORMAT_EXCEPTIONS);
  const pool = useEventPlayerPool(event.id, { enabled: open, finance: event.finance_on === true });
  const uids = useMemo(() => pool.people.map((p) => p.uid), [pool.people]);
  // O esporte e o tipo de jogo (docs/62 §5K). Em outro esporte o nível é o que
  // cada pessoa declarou NELE — o de pickleball nunca entra no lugar.
  const game = usePlannerGame();
  const { sport, singles, bands } = game;
  const unificado = useUnifiedLevels(uids, { enabled: open && !bands });
  const doEsporte = useSportLevels(uids, sport, { enabled: open && bands > 0 });
  const { levels, isLoading: levelsLoading } = bands ? doEsporte : unificado;

  const [turns, setTurns] = useState(() => DEFAULT_TURNS.map((x) => ({ ...x, label: t(x.label) })));
  const [pace, setPace] = useState('');
  const [customMinutes, setCustomMinutes] = useState('20');
  const [priorities, setPriorities] = useState(DEFAULT_PRIORITIES);
  const [formats, setFormats] = useState([...PLAN_FORMATS]);
  const [overrides, setOverrides] = useState({}); // uid → { include, gender, turn }
  const [extras, setExtras] = useState([]); // pessoas só da simulação
  const [extraName, setExtraName] = useState('');
  const [extraGender, setExtraGender] = useState('');
  const [result, setResult] = useState(null);
  const [rodada, setRodada] = useState(0); // cada sugestão nova recolhe os nomes abertos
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
      game.setSport(s.sport);
      game.setSingles(s.singles);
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
    // `game` muda a cada desenho; o efeito roda uma vez (`restaurado`).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restaurado, rascunho.isSuccess, rascunho.data]);
  const answers = useMemo(() => rascunho.data?.answers || {}, [rascunho.data]);
  const respostas = Object.keys(answers).length;

  const matchMinutes = paceMinutes(pace, customMinutes, sport);
  const limpar = () => setResult(null);
  const escolhidos = formats.filter((f) => game.formatChoices.includes(f));

  const pessoas = useMemo(() => [
    ...pool.people.map((p) => {
      const o = overrides[p.uid] || {};
      return {
        id: p.uid,
        name: p.name,
        status: p.status,
        // Quem confirmou numa categoria que não joga entra desmarcado (docs/59 §5.3).
        include: o.include ?? (p.status !== 'invited' && p.plays !== false),
        gender: o.gender ?? (playGenderOf(p) || ''),
        ...(bands
          ? { level: null, band: planBandOfValue(sport, levels[p.uid]), levelCode: planBandId(sport, planBandOfValue(sport, levels[p.uid])) }
          : { level: levels[p.uid] ?? null, levelCode: p.leveling_level || null }),
        photo_url: p.photo_url || null,
        turn: personTurn(o, answers[p.uid]),
        fromInvite: o.turn == null && answers[p.uid] != null,
      };
    }),
    // Acompanhantes sem conta (docs/59 §5.1): contam na simulação, entram
    // marcados se jogam, mas não são inscritos ao implementar (sem conta).
    ...(pool.guests || []).map((g) => {
      const o = overrides[g.id] || {};
      return {
        id: g.id,
        name: g.name || t('Acompanhante de {nome}', { nome: g.host_name || t('Atleta') }),
        status: g.status,
        include: o.include ?? g.plays,
        gender: o.gender ?? '',
        level: null,
        turn: personTurn(o, undefined),
        companionOf: g.host_name || t('Atleta'),
        child: g.kind === 'child',
        extra: true,
      };
    }),
    ...extras,
  ], [pool.people, pool.guests, overrides, levels, extras, answers, bands, sport]);
  const nomes = useMemo(() => new Map(pessoas.map((p) => [p.id, p.name])), [pessoas]);
  const porId = useMemo(() => new Map(pessoas.map((p) => [p.id, p])), [pessoas]);
  const incluidas = pessoas.filter((p) => p.include);

  const mudarPessoa = (id, campo, valor) => {
    if (extras.some((x) => x.id === id)) setExtras((xs) => xs.map((x) => (x.id === id ? { ...x, [campo]: valor } : x)));
    else setOverrides((o) => ({ ...o, [id]: { ...o[id], [campo]: valor } }));
    limpar();
  };
  const todosNoTurno = (turn) => {
    if (!turn) return;
    const ids = [...pool.people.map((p) => p.uid), ...(pool.guests || []).map((g) => g.id)];
    setOverrides(Object.fromEntries(ids.map((id) => [id, { ...overrides[id], turn }])));
    setExtras((xs) => xs.map((x) => ({ ...x, turn })));
    limpar();
  };
  const acrescentar = () => {
    const name = extraName.trim();
    if (!name) return;
    setExtras((xs) => [...xs, { id: `sim-${Date.now()}`, name, status: 'sim', include: true, gender: extraGender, level: null, turn: ALL_TURNS, extra: true }]);
    setExtraName('');
    limpar();
  };

  const salvarRascunho = async ({ ask = askTurn, aviso = true } = {}) => {
    if (!rascunho.isSuccess) return;
    try {
      await guardar.mutateAsync({ draft: draftFromState({ turns, pace: paceFor(sport, pace), customMinutes, priorities, formats, overrides, extras, sport, singles }), askTurn: ask });
      if (aviso) toast.success(t('Planejamento guardado.'));
    } catch (err) {
      toast.error(t(err?.message || 'Não foi possível guardar o planejamento.'));
    }
  };
  const perguntar = (ask) => { setAskTurn(ask); salvarRascunho({ ask }); };

  const sugerir = () => {
    // Quem sugere guarda junto o que preencheu (sem aviso: não é o que pediu).
    salvarRascunho({ aviso: false });
    setRodada((n) => n + 1);
    setImplementar(null);
    setResult(suggestScenarios({
      people: incluidas.map((p) => ({ id: p.id, gender: p.gender || null, level: p.level, band: p.band ?? null, turns: [p.turn] })),
      turns: turns.map((x) => ({ ...x, courts: Number(x.courts) || 0 })),
      matchMinutes,
      priorities,
      formats: escolhidos,
      allowExceptions,
      singles,
      bands,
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
          <GameEditor game={game} onChange={limpar} />
          <TurnsEditor
            sport={sport}
            turns={turns}
            setTurns={setTurns}
            pace={pace}
            setPace={setPace}
            customMinutes={customMinutes}
            setCustomMinutes={setCustomMinutes}
            onChange={limpar}
          >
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
          </TurnsEditor>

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
                        {p.band != null ? planBandLabel(sport, p.band)
                          : p.level != null ? formatDuprRating(p.level) : levelsLoading && !p.extra ? '…' : t('nível ?')}
                      </span>
                      {p.companionOf ? <V2Badge tone="neutral">{p.child ? t('criança, com {nome}', { nome: p.companionOf }) : t('com {nome}', { nome: p.companionOf })}</V2Badge>
                        : p.extra && <V2Badge tone="purple">{t('só na simulação')}</V2Badge>}
                      {p.fromInvite && <V2Badge tone="blue">{t('turno pelo convite')}</V2Badge>}
                    </label>
                    <V2Select aria-label={t('Categoria de {nome}', { nome: p.name })} value={p.gender} onChange={(e) => mudarPessoa(p.id, 'gender', e.target.value)} options={GENDER_OPTIONS.map((g) => ({ ...g, label: t(g.label) }))} className="w-36" />
                    <V2Select aria-label={t('Turno de {nome}', { nome: p.name })} value={p.turn} onChange={(e) => mudarPessoa(p.id, 'turn', e.target.value)} options={turnOptions} className="w-36" />
                    {p.extra && !p.companionOf && (
                      <V2Button type="button" size="sm" variant="ghost" onClick={() => { setExtras((xs) => xs.filter((x) => x.id !== p.id)); limpar(); }} aria-label={t('Tirar {nome} da simulação', { nome: p.name })}>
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

          <PreferencesEditor
            priorities={priorities}
            setPriorities={setPriorities}
            formats={formats}
            setFormats={setFormats}
            allowExceptions={allowExceptions}
            onChange={limpar}
            formatOptions={game.formatChoices}
            singles={singles}
          />

          <div className="flex flex-wrap justify-end gap-2">
            {rascunho.isSuccess && (
              <V2Button type="button" variant="ghost" onClick={() => salvarRascunho()} disabled={guardar.isPending}>
                <Save className="h-4 w-4" aria-hidden="true" /> {t('Guardar planejamento')}
              </V2Button>
            )}
            <V2Button type="button" onClick={sugerir} disabled={!incluidas.length || !escolhidos.length || !turns.length}>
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
                sport={sport}
                pace={paceFor(sport, pace)}
                people={porId}
                onBack={() => setImplementar(null)}
              />
            </Suspense>
          )}

          {result && !implementar && (
            <ScenarioList key={rodada} result={result} turnLabel={turnLabel} nomes={nomes} onImplement={setImplementar} sport={sport} />
          )}
        </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
