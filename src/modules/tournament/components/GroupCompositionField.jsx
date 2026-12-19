/**
 * DE ONDE VEM QUEM FORMA OS GRUPOS desta fase (docs/26 §34): o mesmo "1º do
 * Grupo A / melhor 2º" do mata-mata, agora para grupos, pontos corridos
 * divididos, Americano em grupos e a 1ª etapa do Americano em etapas.
 *
 * Oferecido com a flag `tournament_stage_builder`; já gravado, aparece sempre
 * (para poder ser visto e trocado).
 */
import React from 'react';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { V2Select } from '@/v2/ui/primitives';
import { Plus, Trash2 } from 'lucide-react';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import {
  GROUP_COMPOSITION, GROUP_COMPOSITION_LABELS, GROUP_COMPOSITION_HINTS, SEAT_KIND, SEAT_LIMITS,
  compositionApplies, compositionOf, describeSeat, normalizeSeats, validateSeats,
} from '@/modules/tournament/domain/groupComposition';
import { groupLetter } from '@/modules/tournament/domain/grouping';
import { PHASE_DIVISION_MODE } from '@/modules/tournament/domain/constants';
import { t } from '@/core/i18n';

const num = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.floor(Number(v)) : null);

/** Quantos grupos a fase anterior tem (só quando ela diz o número). */
function gruposDaAnterior(prev) {
  if (!prev) return null;
  if (prev.division_mode === PHASE_DIVISION_MODE.SINGLE) return 1;
  if (prev.division_mode === PHASE_DIVISION_MODE.GROUP_COUNT) return num(prev.group_count);
  return null;
}

const seatValue = (s) => (!s ? '' : s.kind === SEAT_KIND.GROUP ? `g:${s.group}:${s.pos}` : `b:${s.pos}:${s.rank}`);
function seatFromValue(v) {
  const [k, a, b] = String(v || '').split(':');
  if (k === 'g') return { kind: SEAT_KIND.GROUP, group: Number(a), pos: Number(b) };
  if (k === 'b') return { kind: SEAT_KIND.BEST, pos: Number(a), rank: Number(b) };
  return null;
}

/** As opções de vaga: "Sorteada", cada "Nº do Grupo X" e cada "melhor Nº". */
function seatOptions(prevGroups, qualifiers) {
  const grupos = prevGroups || 8;
  const q = qualifiers || 2;
  const opts = [{ value: '', label: describeSeat(null) }];
  for (let g = 0; g < grupos; g++) {
    for (let p = 1; p <= q; p++) opts.push({ value: seatValue({ kind: SEAT_KIND.GROUP, group: g, pos: p }), label: describeSeat({ kind: SEAT_KIND.GROUP, group: g, pos: p }) });
  }
  for (let p = 1; p <= q; p++) {
    for (let r = 1; r <= grupos; r++) opts.push({ value: seatValue({ kind: SEAT_KIND.BEST, pos: p, rank: r }), label: describeSeat({ kind: SEAT_KIND.BEST, pos: p, rank: r }) });
  }
  return opts;
}

export default function GroupCompositionField({ phase, index, phases, prevIsKo = false, onChange }) {
  const oferta = useFeatureFlag(FEATURE_FLAG.TOURNAMENT_STAGE_BUILDER);
  const modo = compositionOf(phase);
  if (!compositionApplies(phase, { isFirst: index === 0, prevIsKo })) return null;
  if (!oferta && modo === GROUP_COMPOSITION.BALANCED) return null;

  const prev = phases[index - 1];
  const prevGroups = gruposDaAnterior(prev);
  const qualifiers = num(prev?.qualifiers_per_group);
  const vagas = normalizeSeats(phase.group_seats);
  const nGrupos = phase.division_mode === PHASE_DIVISION_MODE.GROUP_COUNT ? num(phase.group_count) : null;
  const grade = vagas.length ? vagas : Array.from({ length: Math.min(nGrupos || 2, SEAT_LIMITS.groups) }, () => [null, null]);
  const salvar = (novas) => onChange({ group_composition: GROUP_COMPOSITION.MANUAL, group_seats: novas.map((g) => ({ seats: g })) });
  const { errors, warnings } = modo === GROUP_COMPOSITION.MANUAL ? validateSeats(grade, { prevGroups, qualifiers }) : { errors: [], warnings: [] };
  const opcoes = seatOptions(prevGroups, qualifiers);

  return (
    <div className="rounded-md bg-white border border-gray-200 p-2 space-y-2" data-dica="fase-montagem-grupos">
      <div className="space-y-1">
        <Label className="text-xs" htmlFor={`fase-${index}-montagem`}>{t('Como os grupos desta fase são montados')}</Label>
        <V2Select
          id={`fase-${index}-montagem`}
          className="h-10 bg-white px-2 text-sm"
          value={modo}
          onChange={(e) => onChange(e.target.value === GROUP_COMPOSITION.MANUAL
            ? { group_composition: e.target.value, group_seats: grade.map((g) => ({ seats: g })) }
            : { group_composition: e.target.value })}
        >
          {Object.entries(GROUP_COMPOSITION_LABELS).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}
        </V2Select>
        <p className="text-[11px] leading-snug text-gray-500">{t(GROUP_COMPOSITION_HINTS[modo])}</p>
      </div>

      {modo === GROUP_COMPOSITION.MANUAL && (
        <div className="space-y-2">
          <div className="grid gap-2 sm:grid-cols-2">
            {grade.map((g, gi) => (
              <div key={gi} className="rounded-md border border-gray-100 bg-gray-50 p-2 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-gray-700">{t('Grupo {grupo}', { grupo: groupLetter(gi) })}</span>
                  {grade.length > 1 && (
                    <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-gray-500"
                      aria-label={t('Tirar o Grupo {grupo}', { grupo: groupLetter(gi) })}
                      onClick={() => salvar(grade.filter((_, i) => i !== gi))}>
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  )}
                </div>
                {g.map((s, si) => (
                  <div key={si} className="flex items-center gap-1">
                    <V2Select
                      className="h-9 flex-1 bg-white px-2 text-sm"
                      aria-label={t('Vaga {n} do Grupo {grupo}', { n: si + 1, grupo: groupLetter(gi) })}
                      value={seatValue(s)}
                      onChange={(e) => salvar(grade.map((gg, i) => (i !== gi ? gg : gg.map((ss, j) => (j === si ? seatFromValue(e.target.value) : ss)))))}
                    >
                      {opcoes.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </V2Select>
                    {g.length > 1 && (
                      <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-gray-500"
                        aria-label={t('Tirar a vaga {n}', { n: si + 1 })}
                        onClick={() => salvar(grade.map((gg, i) => (i !== gi ? gg : gg.filter((_, j) => j !== si))))}>
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    )}
                  </div>
                ))}
                {g.length < SEAT_LIMITS.perGroup && (
                  <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs"
                    onClick={() => salvar(grade.map((gg, i) => (i === gi ? [...gg, null] : gg)))}>
                    <Plus className="w-3.5 h-3.5 mr-1" /> {t('Vaga')}
                  </Button>
                )}
              </div>
            ))}
          </div>
          {grade.length < SEAT_LIMITS.groups && (
            <Button type="button" variant="outline" size="sm" className="h-8 text-xs"
              onClick={() => salvar([...grade, grade[grade.length - 1].map(() => null)])}>
              <Plus className="w-3.5 h-3.5 mr-1" /> {t('Grupo')}
            </Button>
          )}
          <p className="text-[11px] leading-snug text-gray-500">
            {t('A vaga "Sorteada" e quem não foi citado entram por colocação, como nos potes. Se um grupo tiver mais vagas que o tamanho da fase, ele cresce e os outros diminuem.')}
          </p>
          {errors.map((e) => <p key={e} className="text-[11px] text-red-700">{e}</p>)}
          {warnings.map((w) => <p key={w} className="text-[11px] text-amber-700">{w}</p>)}
        </div>
      )}
    </div>
  );
}
