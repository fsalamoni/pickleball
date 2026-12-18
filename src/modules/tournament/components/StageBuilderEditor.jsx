import React, { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  AlertTriangle, GitBranch, Link2, Plus, Trash2, Info, Trophy, Medal,
} from 'lucide-react';
import { normalizePhase, normalizePhases } from '@/modules/tournament/domain/phases';
import { MAX_STAGES_PER_MODALITY } from '@/modules/tournament/domain/constants';
import { normalizeStageScoringOverride } from '@/modules/tournament/domain/scoring';
import { KNOCKOUT_ROUND } from '@/modules/tournament/domain/stageBuilderConfig';
import {
  buildStageDiagram, describeSource, feederIndexOf, validateStageLinks,
} from '@/modules/tournament/domain/stageBuilder';
import {
  addPhase, addSlot, addStageToPhase, buildFullElimination, estimatedGroupCounts, gameNumberOf,
  phasesOf, refreshAutoRounds, relinkRound, removePhase, removeSlot, removeStage, setPhaseName,
  setSlotFlag, setSlotSide, setStageType, sourceFromKey, sourceKey, sourceOptions, stageTypeChoices,
  stageTypeLabel,
} from '@/modules/tournament/domain/stageBuilderEdit';
import V2BracketTree from '@/v2/components/tournament/V2BracketTree';
import { PhaseFields, PhaseScoringFields } from './PhasesEditor';
import { t } from '@/core/i18n';

const isKo = (s) => s?.type === KNOCKOUT_ROUND;
const CAMPO = 'h-9 coarse:h-11 rounded-md border border-input bg-background px-2 text-sm';
/** Mudanças numa etapa de grupos que mexem em quem chega ao mata-mata. */
const ESTRUTURA = ['type', 'division_mode', 'group_count', 'max_per_group', 'qualifiers_per_group', 'wildcard_slots', 'wildcard_from_position', 'group_sizes', 'group_qualifiers'];

/** "+ Adicionar etapa…": a lista objetiva primeiro, o resto em "Mais formatos". */
function TypePicker({ format, label, onPick, disabled, id }) {
  const { main, more } = stageTypeChoices(format);
  return (
    <select
      id={id}
      aria-label={label}
      className={`${CAMPO} w-full sm:w-auto`}
      value=""
      disabled={disabled}
      onChange={(e) => e.target.value && onPick(e.target.value)}
    >
      <option value="">{label}</option>
      {main.map((k) => <option key={k} value={k}>{stageTypeLabel(k)}</option>)}
      {more.length > 0 && (
        <optgroup label={t('Mais formatos')}>
          {more.map((k) => <option key={k} value={k}>{stageTypeLabel(k)}</option>)}
        </optgroup>
      )}
    </select>
  );
}

/** Um lado de um jogo: de onde vem quem entra. */
function SideSelect({ id, label, value, groups, current, onChange }) {
  const key = sourceKey(value);
  const conhecido = !key || groups.some((g) => g.options.some((o) => o.key === key));
  return (
    <select
      id={id}
      aria-label={label}
      className={`${CAMPO} w-full min-w-0`}
      value={key}
      onChange={(e) => onChange(sourceFromKey(e.target.value))}
    >
      <option value="">{t('— de onde vem? —')}</option>
      {!conhecido && <option value={key}>{current}</option>}
      {groups.map((g) => (
        <optgroup key={g.label} label={g.label}>
          {g.options.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
        </optgroup>
      ))}
    </select>
  );
}

/** Uma rodada de mata-mata: a lista de jogos, cada lado dizendo de onde vem. */
function KnockoutRound({ stages, at, ctx, onChange, sport }) {
  const stage = stages[at];
  const groups = sourceOptions(stages, at, ctx);
  const descCtx = { stages, groupCounts: ctx.groupCounts };
  const feeder = feederIndexOf(stages, at);
  const prevIsKo = isKo(stages[at - 1]);
  const slots = stage.slots || [];
  return (
    <div className="space-y-2">
      {stage.auto_links !== false && feeder >= 0 && (
        <p className="flex items-start gap-1.5 rounded-md bg-green-50 p-2 text-xs text-green-900">
          <Link2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-green-700" aria-hidden />
          {t('Ligada sozinha a partir da etapa anterior: no sorteio ela é refeita pelo número real de grupos. Se você mexer num jogo, esta rodada passa a valer exatamente como você deixar.')}
        </p>
      )}
      <ol className="space-y-2">
        {slots.map((slot, gi) => {
          const game = gi + 1;
          const n = gameNumberOf(stages, at, game);
          const base = `etapa-${at}-jogo-${game}`;
          return (
            <li key={gi} className="rounded-lg border border-gray-200 bg-white p-2">
              <div className="mb-1.5 flex flex-wrap items-center gap-2">
                <span className="font-display text-sm font-bold text-ink">{t('Jogo {n}', { n })}</span>
                {slot.final && <Badge className="gap-1 bg-ink text-white"><Trophy className="h-3 w-3" aria-hidden /> {t('Final')}</Badge>}
                {slot.third_place && <Badge variant="secondary" className="gap-1"><Medal className="h-3 w-3" aria-hidden /> {t('3º lugar')}</Badge>}
                <div className="ml-auto flex items-center gap-1">
                  <label className="inline-flex items-center gap-1 text-xs text-gray-600 coarse:min-h-11 coarse:px-1">
                    <input type="checkbox" checked={Boolean(slot.final)} onChange={(e) => onChange(setSlotFlag(stages, at, game, 'final', e.target.checked))} />
                    {t('Final')}
                  </label>
                  <label className="ml-2 inline-flex items-center gap-1 text-xs text-gray-600 coarse:min-h-11 coarse:px-1">
                    <input type="checkbox" checked={Boolean(slot.third_place)} onChange={(e) => onChange(setSlotFlag(stages, at, game, 'third_place', e.target.checked))} />
                    {t('3º lugar')}
                  </label>
                  {slots.length > 1 && (
                    <Button type="button" variant="ghost" size="icon" title={t('Tirar o jogo {n}', { n })} aria-label={t('Tirar o jogo {n}', { n })} onClick={() => onChange(removeSlot(stages, at, game))}>
                      <Trash2 className="h-4 w-4 text-red-600" />
                    </Button>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-[1fr_auto_1fr]">
                <SideSelect
                  id={`${base}-a`}
                  label={t('Jogo {n}, lado A: de onde vem', { n })}
                  value={slot.a}
                  current={describeSource(slot.a, descCtx)}
                  groups={groups}
                  onChange={(src) => onChange(setSlotSide(stages, at, game, 'a', src))}
                />
                <span className="text-center text-xs font-semibold text-gray-500">×</span>
                <SideSelect
                  id={`${base}-b`}
                  label={t('Jogo {n}, lado B: de onde vem', { n })}
                  value={slot.b}
                  current={describeSource(slot.b, descCtx)}
                  groups={groups}
                  onChange={(src) => onChange(setSlotSide(stages, at, game, 'b', src))}
                />
              </div>
            </li>
          );
        })}
      </ol>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" onClick={() => onChange(addSlot(stages, at))}>
          <Plus className="mr-1 h-4 w-4" /> {t('Adicionar jogo')}
        </Button>
        {prevIsKo && (
          <Button type="button" size="sm" variant="outline" onClick={() => onChange(relinkRound(stages, at))}>
            <Link2 className="mr-1 h-4 w-4" /> {t('Ligar à rodada anterior')}
          </Button>
        )}
      </div>
      <PhaseScoringFields
        id={`etapa-${at}`}
        phase={stage}
        sport={sport}
        onChange={(patch) => onChange(stages.map((s, i) => (i === at ? normalizePhase({
          ...s, scoring_override: normalizeStageScoringOverride({ ...(s.scoring_override || {}), ...patch }),
        }) : s)))}
      />
    </div>
  );
}

/**
 * MONTAGEM POR ETAPAS (docs/26 §32). A modalidade é montada fase a fase,
 * etapa a etapa: Grupos, Mata-mata (uma rodada por etapa), Americano e mais
 * formatos. Em cada jogo do mata-mata a organização diz de onde vem cada
 * lado — é assim que o 1º do Grupo A entra direto na semifinal. "Montar
 * eliminatória completa" liga tudo sozinho; qualquer jogo pode ser mexido.
 *
 * `expected` é quantos inscritos a organização espera: só serve para prever
 * os grupos e a chave na tela (o sorteio usa o número real).
 */
export default function StageBuilderEditor({
  stages, format, onChange, unit = 'atletas', tournament = null, sport = null, expected: esperado = null,
}) {
  const [expected, setExpected] = useState(() => Number(esperado) || 8);
  const [thirdPlace, setThirdPlace] = useState(true);
  const [aviso, setAviso] = useState(null);
  const list = useMemo(() => normalizePhases(stages || []), [stages]);
  const groupCounts = useMemo(() => estimatedGroupCounts(list, expected), [list, expected]);
  const fases = phasesOf(list);
  const check = validateStageLinks(list);
  const diagram = useMemo(() => buildStageDiagram(list, { groupCounts }), [list, groupCounts]);
  const cheio = list.length >= MAX_STAGES_PER_MODALITY;
  const ctx = { groupCounts, expected };

  const mudar = (next) => { setAviso(null); onChange(normalizePhases(next)); };
  const atualizar = (at, patch) => {
    const next = list.map((s, i) => (i === at ? normalizePhase({ ...s, ...patch }, { isFirst: at === 0 }) : s));
    mudar(Object.keys(patch).some((k) => ESTRUTURA.includes(k)) ? refreshAutoRounds(next, { expected }) : next);
  };
  const montarChave = () => {
    const { stages: next, issue } = buildFullElimination(list, { thirdPlace, expected });
    if (issue) { setAviso(issue); return; }
    mudar(next);
  };

  return (
    <div className="space-y-3" data-dica="etapas-editor">
      <div>
        <Label className="text-sm font-semibold">{t('Montagem por etapas')}</Label>
        <p className="text-xs text-gray-500">
          {t('Monte o torneio do seu jeito: cada fase tem uma ou mais etapas (Grupos, Mata-mata, Americano…). No mata-mata, cada lado de cada jogo diz de onde vem — 1º do Grupo A, vencedor do jogo 3, cabeça de chave 2. Tudo o que você montar entra no regulamento, jogo a jogo.')}
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-2 rounded-md border border-gray-200 bg-paper/40 p-2">
        <div>
          <Label htmlFor="etapas-esperados" className="text-xs">{t('Inscritos esperados')}</Label>
          <Input
            id="etapas-esperados"
            type="number"
            min={2}
            max={256}
            value={expected}
            onChange={(e) => setExpected(Math.max(2, Math.min(256, Number(e.target.value) || 2)))}
            className="h-9 w-24"
          />
        </div>
        <p className="min-w-0 flex-1 text-xs text-gray-500">
          {t('Só para prever os grupos e a chave aqui na tela. No sorteio vale o número real de inscritos.')}
        </p>
      </div>

      {fases.map((fase) => (
        <section key={fase.no} className="space-y-2 rounded-xl border border-gray-200 bg-paper/40 p-3" aria-label={t('Fase {n}', { n: fase.no })}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-display text-base font-bold text-ink">{t('Fase {n}', { n: fase.no })}</span>
            <Input
              aria-label={t('Nome da fase {n}', { n: fase.no })}
              placeholder={t('Nome da fase (opcional, ex.: Classificatória)')}
              value={fase.name}
              maxLength={60}
              onChange={(e) => mudar(setPhaseName(list, fase.no, e.target.value))}
              className="h-9 min-w-0 flex-1"
            />
            {fases.length > 1 && (
              <Button type="button" variant="ghost" size="icon" title={t('Tirar a fase {n}', { n: fase.no })} aria-label={t('Tirar a fase {n}', { n: fase.no })} onClick={() => mudar(removePhase(list, fase.no))}>
                <Trash2 className="h-4 w-4 text-red-600" />
              </Button>
            )}
          </div>

          {fase.indices.map((at) => {
            const stage = list[at];
            const { main, more } = stageTypeChoices(format, stage.type);
            return (
              <div key={at} className="space-y-2 rounded-lg border border-gray-200 bg-white p-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary">{t('Etapa {n}', { n: at + 1 })}</Badge>
                  <select
                    aria-label={t('Formato da etapa {n}', { n: at + 1 })}
                    className={CAMPO}
                    value={stage.type}
                    onChange={(e) => mudar(setStageType(list, at, e.target.value))}
                  >
                    {main.map((k) => <option key={k} value={k}>{stageTypeLabel(k)}</option>)}
                    {more.length > 0 && (
                      <optgroup label={t('Mais formatos')}>
                        {more.map((k) => <option key={k} value={k}>{stageTypeLabel(k)}</option>)}
                      </optgroup>
                    )}
                  </select>
                  <Input
                    aria-label={t('Nome da etapa {n}', { n: at + 1 })}
                    placeholder={isKo(stage) ? t('Nome (ex.: Semifinal)') : t('Nome (opcional)')}
                    value={stage.name || ''}
                    maxLength={60}
                    onChange={(e) => atualizar(at, { name: e.target.value })}
                    className="h-9 min-w-0 flex-1"
                  />
                  {list.length > 1 && (
                    <Button type="button" variant="ghost" size="icon" title={t('Tirar a etapa {n}', { n: at + 1 })} aria-label={t('Tirar a etapa {n}', { n: at + 1 })} onClick={() => mudar(removeStage(list, at))}>
                      <Trash2 className="h-4 w-4 text-red-600" />
                    </Button>
                  )}
                </div>
                {isKo(stage) ? (
                  <KnockoutRound stages={list} at={at} ctx={ctx} onChange={mudar} sport={sport} />
                ) : (
                  <PhaseFields
                    builder
                    phase={stage}
                    index={at}
                    phases={list}
                    format={format}
                    unit={unit}
                    playUnit={format === 'doubles' ? t('Duplas') : t('Individual')}
                    tournament={tournament}
                    sport={sport}
                    onChange={(patch) => atualizar(at, patch)}
                  />
                )}
              </div>
            );
          })}

          <TypePicker
            id={`fase-${fase.no}-nova-etapa`}
            format={format}
            label={t('+ Adicionar etapa nesta fase…')}
            disabled={cheio}
            onPick={(type) => mudar(addStageToPhase(list, fase.no, type))}
          />
        </section>
      ))}

      <div className="flex flex-wrap items-center gap-2" data-dica="etapas-nova-fase">
        <TypePicker
          id="etapas-nova-fase"
          format={format}
          label={t('+ Nova fase…')}
          disabled={cheio}
          onPick={(type) => mudar(addPhase(list, type))}
        />
        <Button type="button" size="sm" onClick={montarChave} disabled={cheio && !list.some(isKo)} data-dica="etapas-eliminatoria">
          <GitBranch className="mr-1 h-4 w-4" /> {t('Montar eliminatória completa')}
        </Button>
        <label className="inline-flex items-center gap-1.5 text-xs text-gray-600 coarse:min-h-11">
          <input type="checkbox" checked={thirdPlace} onChange={(e) => setThirdPlace(e.target.checked)} />
          {t('com disputa de 3º lugar')}
        </label>
      </div>
      <p className="flex items-start gap-1.5 text-xs text-gray-500">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
        {t('"Montar eliminatória completa" cria as rodadas de mata-mata depois da última etapa, cruzando os classificados (1º de um grupo contra o 2º de outro). Se já houver mata-mata no fim, ele é refeito. Depois, mexa no jogo que quiser.')}
      </p>
      {cheio && <p className="text-xs text-amber-800">{t('Chegou ao máximo de {n} etapas por modalidade.', { n: MAX_STAGES_PER_MODALITY })}</p>}
      {aviso && <p role="alert" className="text-xs text-amber-800">{aviso}</p>}

      {(check.errors.length > 0 || check.warnings.length > 0) && (
        <div className="rounded-md border border-amber-300 bg-amber-50 p-2" role="status">
          <div className="flex items-center gap-1 text-xs font-medium text-amber-800">
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden /> {check.errors.length > 0 ? t('Revise antes de salvar') : t('Confira')}
          </div>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs text-amber-900">
            {[...check.errors, ...check.warnings].map((it) => <li key={it}>{it}</li>)}
          </ul>
        </div>
      )}

      {diagram && (
        <div className="space-y-1">
          <Label className="text-xs">{t('Como fica a chave')}</Label>
          <div className="overflow-x-auto rounded-xl border border-gray-200 bg-paper p-2">
            <V2BracketTree
              diagram={diagram}
              nota={t('Prévia com {n} inscritos. Os nomes entram no sorteio; cada jogo seguinte nasce quando os que o alimentam terminam.', { n: expected })}
            />
          </div>
        </div>
      )}
    </div>
  );
}
