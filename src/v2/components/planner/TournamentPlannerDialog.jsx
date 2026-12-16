/**
 * "Sugerir modalidades" num torneio avulso (docs/61 §12.6, flag
 * `format_planner`): ainda não há inscritos, então quem organiza diz QUANTAS
 * pessoas espera (categoria, faixa de nível, turno) e o mesmo motor do evento
 * sugere as modalidades. "Implementar" cria só as modalidades, vazias — as
 * inscrições abrem como sempre. Nada de dia de jogo: ele mora no evento.
 *
 * Turnos, preferências e cenários são as MESMAS peças do evento
 * (`PlannerParts`); a gravação é a do evento com o torneio dado
 * (`ImplementScenarioPanel` com `tournament`).
 */
import React, { lazy, Suspense, useMemo, useState } from 'react';
import { Plus, Sparkles, Trash2, Users } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { V2Badge, V2Button, V2Select, V2Skeleton, V2Surface } from '@/v2/ui/primitives';
import { V2NumberInput } from '@/v2/ui/V2NumberInput';
import {
  ALL_TURNS, DEFAULT_TURNS, LEVEL_BANDS, PLAN_FORMAT, PLAN_FORMATS, suggestScenarios,
} from '@/modules/planner/domain/planner';
import { paceFor, planBandOptions } from '@/modules/planner/domain/sportPlan';
import { COUNT_LIMITS, peopleFromCounts } from '@/modules/planner/domain/counts';
import { levelBracketText } from '@/core/domain/levelBrackets';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { t } from '@/core/i18n';
import {
  DEFAULT_PRIORITIES, GENDER_OPTIONS, GameEditor, PreferencesEditor, ScenarioList, TurnsEditor, paceMinutes,
} from './PlannerParts';
import { usePlannerGame } from './usePlannerGame';

const ImplementScenarioPanel = lazy(() => import('@/v2/components/events/planner/ImplementScenarioPanel'));

/** No torneio avulso não há dia de jogo: só formatos de torneio. */
const FORMATOS = PLAN_FORMATS.filter((f) => f !== PLAN_FORMAT.PLAY);
const linha = (gender) => ({ key: `l${Date.now()}${Math.random().toString(36).slice(2, 6)}`, gender, band: '', turn: ALL_TURNS, count: 0 });

export default function TournamentPlannerDialog({ tournament, open, onOpenChange }) {
  const allowExceptions = useFeatureFlag(FEATURE_FLAG.FORMAT_EXCEPTIONS);
  const [turns, setTurns] = useState(() => DEFAULT_TURNS.map((x) => ({ ...x, label: t(x.label) })));
  // O esporte e o tipo de jogo (docs/62 §5K): com um esporte só, é o pickleball de sempre.
  const game = usePlannerGame();
  const { sport, singles, bands } = game;
  const [pace, setPace] = useState('');
  const [customMinutes, setCustomMinutes] = useState('20');
  const [priorities, setPriorities] = useState(DEFAULT_PRIORITIES);
  const [formats, setFormats] = useState([...FORMATOS]);
  const [rows, setRows] = useState(() => [linha('female'), linha('male')]);
  const [result, setResult] = useState(null);
  const [rodada, setRodada] = useState(0);
  const [implementar, setImplementar] = useState(null);

  const limpar = () => setResult(null);
  const matchMinutes = paceMinutes(pace, customMinutes, sport);
  // Sem dia de jogo (ele mora no evento), e só os formatos do tipo de jogo.
  const formatOptions = game.formatChoices.filter((f) => f !== PLAN_FORMAT.PLAY);
  const escolhidos = formats.filter((f) => formatOptions.includes(f));
  const pessoas = useMemo(() => peopleFromCounts(rows, { bands }), [rows, bands]);
  const porId = useMemo(() => new Map(pessoas.map((p) => [p.id, p])), [pessoas]);

  const mudar = (key, campo, valor) => { setRows((rs) => rs.map((r) => (r.key === key ? { ...r, [campo]: valor } : r))); limpar(); };
  const turnLabel = (id) => turns.find((x) => x.id === id)?.label || t('Sem turno');
  const turnOptions = [{ value: ALL_TURNS, label: t('O dia todo') }, ...turns.map((x) => ({ value: x.id, label: x.label }))];
  // As faixas são as do esporte: as de DUPR no pickleball, os níveis dele nos outros.
  const bandOptions = [
    { value: '', label: t('Nível: não sei') },
    ...(bands ? planBandOptions(sport) : LEVEL_BANDS.map((b) => ({ value: b, label: levelBracketText(b) }))),
  ];
  const trocarEsporte = () => { setRows((rs) => rs.map((r) => ({ ...r, band: '' }))); limpar(); };

  const sugerir = () => {
    setRodada((n) => n + 1);
    setImplementar(null);
    setResult(suggestScenarios({
      people: pessoas.map((p) => ({ id: p.id, gender: p.gender, level: p.level, band: p.band, turns: [p.turn] })),
      turns: turns.map((x) => ({ ...x, courts: Number(x.courts) || 0 })),
      matchMinutes,
      priorities,
      formats: escolhidos,
      allowExceptions,
      singles,
      bands,
    }));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] max-w-3xl overflow-y-auto">
        <DialogTitle className="flex items-center gap-2"><Sparkles className="h-5 w-5" aria-hidden="true" /> {t('Sugerir modalidades')}</DialogTitle>
        <DialogDescription>
          {t('Diga quantas pessoas você espera, os turnos, as quadras e o que importa. A plataforma monta até três formas de organizar o torneio. Nada é criado até você escolher um cenário e confirmar.')}
        </DialogDescription>

        <div className="space-y-5">
          <GameEditor game={game} onChange={trocarEsporte} />
          <TurnsEditor
            sport={sport}
            turns={turns}
            setTurns={setTurns}
            pace={pace}
            setPace={setPace}
            customMinutes={customMinutes}
            setCustomMinutes={setCustomMinutes}
            onChange={limpar}
          />

          <V2Surface className="space-y-3" data-dica="torneio-sugerir-contagem">
            <h3 className="flex items-center gap-2 font-display text-base font-bold text-ink">
              <Users className="h-4 w-4" aria-hidden="true" /> {t('Quantas pessoas você espera')} <V2Badge tone="neutral">{pessoas.length}</V2Badge>
            </h3>
            <p className="text-xs text-gray-500">
              {t('Uma linha por grupo de gente parecida: categoria, faixa de nível e turno. É só uma estimativa — ninguém é inscrito.')}
            </p>
            <ul className="space-y-2">
              {rows.map((r, i) => (
                <li key={r.key} className="flex flex-wrap items-center gap-2">
                  <V2Select aria-label={t('Categoria da linha {n}', { n: i + 1 })} value={r.gender} onChange={(e) => mudar(r.key, 'gender', e.target.value)} options={GENDER_OPTIONS.map((g) => ({ ...g, label: t(g.label) }))} className="w-36" />
                  <V2Select aria-label={t('Nível da linha {n}', { n: i + 1 })} value={r.band} onChange={(e) => mudar(r.key, 'band', e.target.value)} options={bandOptions} className="w-44" />
                  <V2Select aria-label={t('Turno da linha {n}', { n: i + 1 })} value={r.turn} onChange={(e) => mudar(r.key, 'turn', e.target.value)} options={turnOptions} className="w-36" />
                  <V2NumberInput id={`contagem-${r.key}`} rotulo={t('Pessoas da linha {n}', { n: i + 1 })} min={0} max={COUNT_LIMITS.PER_ROW} value={r.count} onChange={(e) => mudar(r.key, 'count', e.target.value)} />
                  <V2Button type="button" size="sm" variant="ghost" disabled={rows.length < 2} onClick={() => { setRows((rs) => rs.filter((x) => x.key !== r.key)); limpar(); }} aria-label={t('Tirar a linha {n}', { n: i + 1 })}>
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </V2Button>
                </li>
              ))}
            </ul>
            <V2Button type="button" size="sm" variant="ghost" onClick={() => { setRows((rs) => [...rs, linha('')]); limpar(); }}>
              <Plus className="h-4 w-4" aria-hidden="true" /> {t('Acrescentar linha')}
            </V2Button>
          </V2Surface>

          <PreferencesEditor
            priorities={priorities}
            setPriorities={setPriorities}
            formats={formats}
            setFormats={setFormats}
            allowExceptions={allowExceptions}
            onChange={limpar}
            formatOptions={formatOptions}
            singles={singles}
          />

          <div className="flex justify-end">
            <V2Button type="button" onClick={sugerir} disabled={!pessoas.length || !escolhidos.length || !turns.length}>
              <Sparkles className="h-4 w-4" aria-hidden="true" /> {result ? t('Sugerir de novo') : t('Ver sugestões')}
            </V2Button>
          </div>

          {result && implementar && (
            <Suspense fallback={<V2Skeleton className="h-40 rounded-3xl" />}>
              <ImplementScenarioPanel
                tournament={tournament}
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
            <ScenarioList key={rodada} result={result} turnLabel={turnLabel} onImplement={setImplementar} sport={sport} />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
