/**
 * Editor de UM padrão de formato (docs/26 §21): nome, a que modalidade serve,
 * o mínimo de inscritos, as faixas (cada uma com as MESMAS fases da
 * modalidade, pelo `PhasesEditor`), o que o padrão já traz pronto e o
 * simulador "com N inscritos fica assim". O mesmo editor serve ao torneio e
 * ao Painel admin. Não grava nada: devolve o padrão por `onSave`.
 */
import React, { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import PhasesEditor from '@/modules/tournament/components/PhasesEditor';
import StageBuilderEditor from '@/modules/tournament/components/StageBuilderEditor';
import { isStageBuilt } from '@/modules/tournament/domain/stageBuilderConfig';
import { initialStages, toStageBuilt } from '@/modules/tournament/domain/stageBuilderEdit';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import {
  MINIMUM_ACTION, MINIMUM_ACTION_LABELS, PATTERN_KIND, PATTERN_KIND_LABELS, PATTERN_LIMITS,
  americanoGaps, bandLabel, normalizePattern, outcomeLine, patternByStages, stageFormatForKind, validatePattern,
  withAmericanoGapsCovered,
} from '@/modules/tournament/domain/formatPatterns';
import { TOURNAMENT_STAGE_TYPE, PHASE_DIVISION_MODE } from '@/modules/tournament/domain/constants';
import { SportPicker } from '@/v2/components/sports/SportChips';
import { useSports } from '@/core/lib/useSports';
import {
  V2Button, V2Field, V2FilterChip, V2Input, V2Select, V2Surface, V2Textarea, V2Toggle,
} from '@/v2/ui/primitives';
import { V2NumberInput } from '@/v2/ui/V2NumberInput';
import { t } from '@/core/i18n';

const KIND_ORDER = [PATTERN_KIND.SINGLES, PATTERN_KIND.DOUBLES, PATTERN_KIND.TEAM];
const novaFase = () => ({ type: TOURNAMENT_STAGE_TYPE.ROUND_ROBIN, division_mode: PHASE_DIVISION_MODE.SINGLE });

/** Número opcional: vazio = em aberto (`null`). */
const opcional = (v) => (v === '' || v == null ? null : Number(v));

export default function FormatPatternEditor({ open, pattern, onClose, onSave, tournament = null }) {
  // Montagem por etapas (docs/26 §32): o mesmo editor das modalidades. Com a
  // flag, TODA faixa já abre com fases e etapas (inclusive as gravadas no
  // formato antigo); nada muda no banco até "Salvar".
  const etapasOn = useFeatureFlag(FEATURE_FLAG.TOURNAMENT_STAGE_BUILDER);
  const [p, setP] = useState(() => (etapasOn ? patternByStages(pattern) : normalizePattern(pattern)));
  const [taxa, setTaxa] = useState(() => (pattern?.defaults?.entry_fee_cents == null ? '' : (pattern.defaults.entry_fee_cents / 100).toFixed(2)));
  const { multi } = useSports();
  const check = useMemo(() => validatePattern(p), [p]);
  // Americano com números que não fecham (6, 7, 11…): a exceção do jogo de
  // complemento cobre os buracos (docs/61). Só com a flag das exceções.
  const excecoesOn = useFeatureFlag(FEATURE_FLAG.FORMAT_EXCEPTIONS);
  const buracos = useMemo(() => (excecoesOn ? americanoGaps(p) : []), [p, excecoesOn]);
  // Id do catálogo ou `null` (= qualquer esporte), já normalizado.
  const { sport: esporteDoPadrao } = p.applies;

  const set = (patch) => setP((cur) => ({ ...cur, ...patch }));
  const setMin = (patch) => setP((cur) => normalizePattern({ ...cur, minimum: { ...cur.minimum, ...patch } }));
  const setDef = (patch) => setP((cur) => ({ ...cur, defaults: { ...cur.defaults, ...patch } }));
  const setBand = (i, patch) => setP((cur) => ({ ...cur, bands: cur.bands.map((b, j) => (j === i ? { ...b, ...patch } : b)) }));
  const toggleKind = (k) => setP((cur) => {
    const tem = cur.applies.kinds.includes(k);
    const kinds = tem ? cur.applies.kinds.filter((x) => x !== k) : [...cur.applies.kinds, k];
    return kinds.length ? { ...cur, applies: { ...cur.applies, kinds } } : cur;
  });
  const addBand = () => setP((cur) => {
    const ultima = cur.bands[cur.bands.length - 1];
    const from = ultima ? (ultima.to == null ? ultima.from + 1 : ultima.to + 1) : cur.minimum.count;
    const anteriores = ultima && ultima.to == null ? cur.bands.map((b, j) => (j === cur.bands.length - 1 ? { ...b, to: b.from } : b)) : cur.bands;
    const stages = etapasOn ? initialStages(formato) : [novaFase()];
    return { ...cur, bands: [...anteriores, { from, to: from, stages, match_duration_minutes: null, note: '' }] };
  });
  const removeBand = (i) => setP((cur) => ({ ...cur, bands: cur.bands.filter((_, j) => j !== i) }));

  // As fases seguem o tipo mais "largo": só simples ⇒ simples; senão duplas
  // (equipes jogam confrontos com as fases de duplas).
  const soSimples = p.applies.kinds.length === 1 && p.applies.kinds[0] === PATTERN_KIND.SINGLES;
  const formato = stageFormatForKind(soSimples ? PATTERN_KIND.SINGLES : PATTERN_KIND.DOUBLES);
  const unidade = p.applies.kinds.length === 1 && p.applies.kinds[0] === PATTERN_KIND.TEAM ? 'equipes' : 'atletas';
  const ultimaFaixa = p.bands[p.bands.length - 1];
  const ateSimular = Math.min(64, Math.max(16, (ultimaFaixa?.to ?? ultimaFaixa?.from ?? 12) + 4));
  const autoPossivel = p.minimum.action === MINIMUM_ACTION.CANCEL || p.minimum.action === MINIMUM_ACTION.MERGE;

  function salvar() {
    const cents = taxa === '' ? null : Math.round(Number(String(taxa).replace(',', '.')) * 100);
    const final = normalizePattern({ ...p, defaults: { ...p.defaults, entry_fee_cents: Number.isFinite(cents) ? cents : null } });
    if (!validatePattern(final).valid) return;
    onSave(final);
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="max-h-[90dvh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{pattern?.name ? t('Editar padrão') : t('Novo padrão')}</DialogTitle>
          <DialogDescription>
            {t('Para cada faixa de inscritos, como a modalidade é jogada. O que ficar em branco é decidido na própria modalidade.')}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <V2Field label={t('Nome')} htmlFor="padrao-nome" required>
            <V2Input id="padrao-nome" value={p.name} maxLength={PATTERN_LIMITS.name} onChange={(e) => set({ name: e.target.value })} />
          </V2Field>
          <V2Field label={t('Descrição (opcional)')} htmlFor="padrao-descricao">
            <V2Textarea id="padrao-descricao" rows={2} value={p.description} maxLength={PATTERN_LIMITS.description} onChange={(e) => set({ description: e.target.value })} />
          </V2Field>

          <div className="space-y-2">
            <p className="text-sm font-semibold text-ink">{t('Serve para')}</p>
            <div role="group" aria-label={t('Serve para')} className="flex flex-wrap gap-2">
              {KIND_ORDER.map((k) => (
                <V2FilterChip key={k} active={p.applies.kinds.includes(k)} aria-pressed={p.applies.kinds.includes(k)} onClick={() => toggleKind(k)}>
                  {t(PATTERN_KIND_LABELS[k])}
                </V2FilterChip>
              ))}
            </div>
            {multi && (
              <SportPicker
                multiple={false}
                allLabel={t('Qualquer esporte')}
                label={t('Esporte')}
                value={esporteDoPadrao || ''}
                onChange={(id) => set({ applies: { ...p.applies, sport: id || null } })}
              />
            )}
          </div>

          <V2Surface className="space-y-3 p-4">
            <p className="text-sm font-semibold text-ink">{t('Mínimo de inscritos')}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <V2Field label={t('Mínimo')}>
                <V2NumberInput min={2} max={64} value={p.minimum.count} onChange={(e) => setMin({ count: e.target.value })} rotulo={t('Mínimo de inscritos')} />
              </V2Field>
              <V2Field label={t('Abaixo do mínimo')} htmlFor="padrao-acao">
                <V2Select
                  id="padrao-acao"
                  value={p.minimum.action}
                  onChange={(e) => setMin({ action: e.target.value })}
                  options={Object.values(MINIMUM_ACTION).map((a) => ({ value: a, label: t(MINIMUM_ACTION_LABELS[a]) }))}
                />
              </V2Field>
            </div>
            {autoPossivel && (
              <V2Toggle
                id="padrao-auto"
                checked={p.minimum.auto}
                onChange={(v) => setMin({ auto: v })}
                label={t('Fazer sozinho quando as inscrições encerrarem')}
                hint={t('Desligado, o painel do torneio avisa e a organização confirma com um toque.')}
              />
            )}
          </V2Surface>

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-ink">{t('Faixas de inscritos')}</p>
              <V2Button type="button" size="sm" variant="secondary" onClick={addBand} disabled={p.bands.length >= PATTERN_LIMITS.bands}>
                <Plus className="h-4 w-4" /> {t('Nova faixa')}
              </V2Button>
            </div>
            {p.bands.length === 0 && <p className="text-xs text-gray-500">{t('Sem faixas: o formato fica todo para a modalidade.')}</p>}
            {buracos.length > 0 && (
              <V2Surface className="space-y-2 p-4">
                <p className="text-sm text-ink">
                  {t('Com {numeros} o Americano não fecha e fica sem formato. A exceção do jogo de complemento resolve: a dupla que sobra joga um jogo a mais.', { numeros: buracos.join(', ') })}
                </p>
                <V2Button type="button" size="sm" variant="secondary" onClick={() => setP((cur) => withAmericanoGapsCovered(cur))}>
                  {t('Cobrir {numeros} com o jogo de complemento', { numeros: buracos.join(', ') })}
                </V2Button>
              </V2Surface>
            )}
            {p.bands.map((b, i) => (
              <V2Surface key={i} className="space-y-3 p-4">
                <div className="flex flex-wrap items-end gap-3">
                  <V2Field label={t('De')} className="w-28">
                    <V2Input type="number" min={2} value={b.from} onChange={(e) => setBand(i, { from: Number(e.target.value) || 2 })} aria-label={t('De quantos inscritos')} />
                  </V2Field>
                  <V2Field label={t('Até')} className="w-28">
                    <V2Input type="number" min={b.from} value={b.to ?? ''} placeholder={t('sem teto')} onChange={(e) => setBand(i, { to: opcional(e.target.value) })} aria-label={t('Até quantos inscritos (vazio = sem teto)')} />
                  </V2Field>
                  <V2Field label={t('Minutos por jogo')} className="w-36">
                    <V2Input type="number" min={5} value={b.match_duration_minutes ?? ''} placeholder={t('da modalidade')} onChange={(e) => setBand(i, { match_duration_minutes: opcional(e.target.value) })} />
                  </V2Field>
                  <V2Button type="button" size="sm" variant="ghost" className="ml-auto" onClick={() => removeBand(i)} aria-label={t('Remover {faixa}', { faixa: bandLabel(b) })}>
                    <Trash2 className="h-4 w-4" />
                  </V2Button>
                </div>
                <V2Field label={t('Observação (opcional)')}>
                  <V2Input value={b.note} maxLength={PATTERN_LIMITS.note} onChange={(e) => setBand(i, { note: e.target.value })} />
                </V2Field>
                {isStageBuilt(b.stages) ? (
                  <StageBuilderEditor
                    tournament={tournament}
                    format={formato}
                    stages={b.stages}
                    onChange={(stages) => setBand(i, { stages })}
                    unit={unidade}
                    expected={b.to ?? b.from}
                  />
                ) : (
                  <>
                    {etapasOn && (
                      <V2Button type="button" size="sm" variant="ghost" onClick={() => setBand(i, { stages: toStageBuilt(b.stages.length ? b.stages : [novaFase()], { expected: b.to ?? b.from }) })}>
                        {t('Passar para a montagem por etapas')}
                      </V2Button>
                    )}
                    <PhasesEditor
                      tournament={tournament}
                      format={formato}
                      phases={b.stages.length ? b.stages : [novaFase()]}
                      onChange={(stages) => setBand(i, { stages })}
                      unit={unidade}
                    />
                  </>
                )}
              </V2Surface>
            ))}
          </div>

          <V2Surface className="space-y-3 p-4">
            <p className="text-sm font-semibold text-ink">{t('O que o padrão já traz pronto (opcional)')}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <V2Field label={t('Vagas')}>
                <V2Input type="number" min={2} value={p.defaults.max_entries ?? ''} placeholder={t('da modalidade')} onChange={(e) => setDef({ max_entries: opcional(e.target.value) })} />
              </V2Field>
              <V2Field label={t('Valor da inscrição (R$)')}>
                <V2Input type="number" min={0} step="0.01" value={taxa} placeholder={t('da modalidade')} onChange={(e) => setTaxa(e.target.value)} />
              </V2Field>
              <V2Field label={t('Quadras')}>
                <V2Input type="number" min={1} value={p.defaults.court_count ?? ''} placeholder={t('da modalidade')} onChange={(e) => setDef({ court_count: opcional(e.target.value) })} />
              </V2Field>
              <V2Field label={t('Enviar ao DUPR')} htmlFor="padrao-dupr">
                <V2Select
                  id="padrao-dupr"
                  value={p.defaults.dupr_submit == null ? '' : String(p.defaults.dupr_submit)}
                  onChange={(e) => setDef({ dupr_submit: e.target.value === '' ? null : e.target.value === 'true' })}
                  options={[
                    { value: '', label: t('A modalidade decide') },
                    { value: 'true', label: t('Sim') },
                    { value: 'false', label: t('Não') },
                  ]}
                />
              </V2Field>
            </div>
            <V2Field label={t('Observações para a modalidade')}>
              <V2Textarea rows={2} value={p.defaults.notes || ''} maxLength={PATTERN_LIMITS.description} onChange={(e) => setDef({ notes: e.target.value || null })} />
            </V2Field>
          </V2Surface>

          <V2Toggle
            id="padrao-publico"
            checked={p.public}
            onChange={(v) => set({ public: v })}
            label={t('Mostrar na página pública do torneio')}
            hint={t('Junto com os critérios de desempate, para quem vai se inscrever saber como a modalidade fica com cada número de inscritos.')}
          />

          <details className="rounded-2xl border border-gray-100 bg-paper p-4">
            <summary className="cursor-pointer text-sm font-semibold text-ink">{t('Simular: com N inscritos fica assim')}</summary>
            <ul className="mt-3 space-y-1 text-xs text-gray-600">
              {Array.from({ length: ateSimular - 1 }, (_, k) => k + 2).map((n) => (
                <li key={n}><strong className="text-ink">{n}</strong> · {outcomeLine(p, n)}</li>
              ))}
            </ul>
          </details>

          {(check.errors.length > 0 || check.warnings.length > 0) && (
            <div className="space-y-2" aria-live="polite">
              {check.errors.map((e) => <p key={e} className="rounded-2xl bg-red-50 px-3 py-2 text-xs text-red-700">{e}</p>)}
              {check.warnings.map((w) => <p key={w} className="rounded-2xl bg-amber-50 px-3 py-2 text-xs text-amber-800">{w}</p>)}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <V2Button type="button" variant="ghost" onClick={onClose}>{t('Cancelar')}</V2Button>
            <V2Button type="button" onClick={salvar} disabled={!check.valid}>{t('Usar este padrão')}</V2Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
