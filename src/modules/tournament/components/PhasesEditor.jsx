import React from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  formatSetsPerMatchLabel, formatScoringSummary, normalizeStageScoringOverride, phaseSportScoring,
} from '@/modules/tournament/domain/scoring';
import { deuceChoices, scoringFormats } from '@/core/domain/sportScoring';
import { Plus, Trash2, ArrowDown, Sparkles, Info, AlertTriangle, Users2, User } from 'lucide-react';
import { CollapsibleSection } from '@/components/ui/collapsible-section';
import {
  TOURNAMENT_STAGE_TYPE,
  TOURNAMENT_STAGE_TYPE_LABELS,
  availableStageTypes,
  PHASE_DIVISION_MODE,
  PHASE_DIVISION_MODE_LABELS,
  PHASE_QUALIFIER_MODE,
  PHASE_QUALIFIER_MODE_LABELS,
  PHASE_FEED_MODE,
  PHASE_FEED_MODE_LABELS,
  PHASE_PAIRING_MODE,
  PHASE_PAIRING_MODE_LABELS,
  PHASE_BRACKET_SEEDING_LABELS,
  MAX_PHASES_PER_MODALITY,
  TARGET_SCORE,
  rotulos,
} from '@/modules/tournament/domain/constants';
import { normalizePhase, normalizePhases, supportsGroups, BRACKET_FORMATS } from '@/modules/tournament/domain/phases';
import PhaseAdvancedRules from './PhaseAdvancedRules';
import AmericanoComplementField from './AmericanoComplementField';
import GroupCompositionField from './GroupCompositionField';
import { describeStage } from '@/modules/tournament/domain/formatExplain';
import { presetsForFormat, buildPreset } from '@/modules/tournament/domain/tournamentPresets';
import { compatibleStageTypes } from '@/modules/tournament/domain/formatExplain';
import {
  ETAPAS_MIN, ETAPAS_MAX, TAMANHOS_DE_GRUPO,
} from '@/modules/tournament/domain/americanoEtapasConfig';
import { t, tk, tn } from '@/core/i18n';

const ROTATION_TYPES = [
  TOURNAMENT_STAGE_TYPE.AMERICANO, TOURNAMENT_STAGE_TYPE.MEXICANO, TOURNAMENT_STAGE_TYPE.AMERICANO_ETAPAS,
];
const isEtapas = (tt) => tt === TOURNAMENT_STAGE_TYPE.AMERICANO_ETAPAS;

/** "4 atletas — 3 jogos para cada um por etapa" */
const tamanhoLabel = () => Object.fromEntries(
  TAMANHOS_DE_GRUPO.map((tt) => [tt, t('{tt} atletas — {v2} jogos para cada um por etapa', { tt, v2: tt - 1 })]),
);
const isRotation = (tt) => ROTATION_TYPES.includes(tt);

/* ----- Textos de ajuda (o que é cada opção e o que preencher a seguir) ----- */

/**
 * `unit` é a unidade que disputa a fase: "atletas" no normal, "equipes" numa
 * modalidade de equipes — os textos de ajuda falam a língua do formato.
 */
const divisionHelp = (unit) => ({
  [PHASE_DIVISION_MODE.SINGLE]: t('Todos jogam juntos, sem subdivisão.'),
  [PHASE_DIVISION_MODE.GROUP_COUNT]: t('Você define quantos grupos; {v1} de forma equilibrada (diferença máxima de 1 entre grupos).', { v1: unit === 'equipes' ? t('as equipes são repartidas') : t('os atletas são repartidos') }),
  [PHASE_DIVISION_MODE.MAX_PER_GROUP]: t('Você define o teto de {unit} por grupo; o sistema cria o menor número de grupos equilibrados que respeita o teto.', { unit: t(unit) }),
});
const QUALIFIER_HELP = rotulos({
  [PHASE_QUALIFIER_MODE.OVERALL]: tk('Passam os N melhores classificados do grupo, sem distinção de gênero.'),
  [PHASE_QUALIFIER_MODE.BY_GENDER]: tk('Passam o(s) melhor(es) de cada gênero (M e F). Exige o gênero informado em cada inscrição.'),
});
const FEED_HELP = rotulos({
  [PHASE_FEED_MODE.INHERIT_GROUPS]: tk('Cada grupo da fase anterior segue como uma fonte (ex.: vencedor do A enfrenta o do B).'),
  [PHASE_FEED_MODE.MERGE_GROUPS]: tk('Junta grupos da fase anterior em novos grupos (ex.: A+B → AB).'),
  [PHASE_FEED_MODE.POOL_ALL]: tk('Junta todos os classificados em um pote e redistribui conforme a divisão desta fase.'),
});
const PAIRING_HELP = rotulos({
  [PHASE_PAIRING_MODE.NONE]: tk('Cada classificado avança individualmente.'),
  [PHASE_PAIRING_MODE.MIXED_BY_GROUP]: tk('Forma uma dupla mista (melhor homem + melhor mulher) por grupo. Exige classificação por gênero.'),
  [PHASE_PAIRING_MODE.PAIR_TOP_TWO]: tk('Forma uma dupla com os 2 melhores de cada grupo — é assim que um torneio individual vira de duplas na fase seguinte.'),
});
const SEEDING_HELP = rotulos({
  standard: tk('Cabeças-de-chave espalhadas: os primeiros colocados só se encontram nas fases finais.'),
  adjacent: tk('Cruzado por grupos: o classificado do grupo A enfrenta o do B, o do C enfrenta o do D, e assim por diante.'),
});

function HelpText({ children }) {
  return <p className="text-[11px] leading-snug text-gray-500 mt-1">{children}</p>;
}

function MiniSelect({ label, value, options, onChange, help }) {
  return (
    <div>
      <Label className="text-xs">{label}</Label>
      <select
        className="w-full h-9 rounded-md border border-input bg-background px-2 text-sm"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {Object.entries(options).map(([k, v]) => (
          <option key={k} value={k}>{v}</option>
        ))}
      </select>
      {help && <HelpText>{help}</HelpText>}
    </div>
  );
}

/** Unidade de jogo de cada fase: Individual ou Duplas (e como evolui). */
function computePlayUnits(phases, format) {
  let formedDoubles = format === 'doubles';
  return phases.map((p, i) => {
    const unit = isRotation(p.type)
      ? t('Individual (rotação)')
      : formedDoubles
        ? t('Duplas')
        : t('Individual');
    const nextIsRotation = isRotation(phases[i + 1]?.type);
    if (p.pairing_mode && p.pairing_mode !== PHASE_PAIRING_MODE.NONE && !nextIsRotation) {
      formedDoubles = true;
    }
    return unit;
  });
}

/** O formato de placar do esporte numa fase: formato e, se houver escolha, o 40 a 40. */
function SportScoringFields({ id, sport, scoring, onChange }) {
  const regras = deuceChoices(sport, scoring.format, 'tour');
  const campo = 'w-full h-9 rounded-md border border-input bg-background px-2 text-sm mt-1';
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      <div>
        <Label htmlFor={`${id}-formato`} className="text-xs">{t('Formato do placar')}</Label>
        <select id={`${id}-formato`} className={campo} value={scoring.format} onChange={(e) => onChange({ format: e.target.value })}>
          {scoringFormats(sport).map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
        </select>
      </div>
      {regras.length > 1 && (
        <div>
          <Label htmlFor={`${id}-40`} className="text-xs">{t('No 40 a 40')}</Label>
          <select id={`${id}-40`} className={campo} value={scoring.deuce || ''} onChange={(e) => onChange({ deuce: e.target.value })}>
            {regras.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
          </select>
        </div>
      )}
    </div>
  );
}

/** Resumo de uma fase em linguagem simples (para o cabeçalho colapsado). */
function phaseSummary(phase, index, phases, sport) {
  const parts = [TOURNAMENT_STAGE_TYPE_LABELS[phase.type]];
  if (phase.scoring_override || phaseSportScoring(sport, phase)) {
    parts.push(formatScoringSummary({ ...phase.scoring_override, sport_scoring: phaseSportScoring(sport, phase) }));
  }
  if (isEtapas(phase.type)) {
    parts.push(tn(phase.etapa_count, '{n} etapa', '{n} etapas'));
    parts.push(t('grupos de {max_per_group}', { max_per_group: phase.max_per_group }));
  } else if (supportsGroups(phase.type)) {
    if (phase.division_mode === PHASE_DIVISION_MODE.GROUP_COUNT) parts.push(t('{group_count} grupos', { group_count: phase.group_count }));
    else if (phase.division_mode === PHASE_DIVISION_MODE.MAX_PER_GROUP) parts.push(t('até {max_per_group}/grupo', { max_per_group: phase.max_per_group }));
    else parts.push(t('grupo único'));
  }
  if (Number(phase.round_robin_legs) === 2) parts.push(t('ida e volta'));
  const isLast = index === phases.length - 1;
  if (!isLast) {
    parts.push(t('passam {qualifiers_per_group}/grupo', { qualifiers_per_group: phase.qualifiers_per_group }));
    if (Number(phase.wildcard_slots) > 0) parts.push(t('+{wildcard_slots} repescado(s)', { wildcard_slots: phase.wildcard_slots }));
    if (phase.pairing_mode === PHASE_PAIRING_MODE.MIXED_BY_GROUP) parts.push(t('dupla mista'));
    else if (phase.pairing_mode === PHASE_PAIRING_MODE.PAIR_TOP_TWO) parts.push(t('dupla dos 2 melhores'));
  }
  return parts.join(' · ');
}

/** Avisos do que falta/está incoerente nesta fase (em tempo real). */
function phaseIssues(phase, index, phases, format) {
  const issues = [];
  const isLast = index === phases.length - 1;
  // Compatibilidade é do FORMATO (não da flag): um formato que saiu da lista
  // de escolha continua válido para quem já o tem gravado.
  const allowed = compatibleStageTypes(format);
  if (!allowed.includes(phase.type)) {
    issues.push(t('Formato incompatível com o tipo de inscrição desta modalidade.'));
  }
  if (phase.division_mode === PHASE_DIVISION_MODE.GROUP_COUNT && Number(phase.group_count) < 1) {
    issues.push(t('Defina um número de grupos válido (ao menos 1).'));
  }
  if (phase.division_mode === PHASE_DIVISION_MODE.MAX_PER_GROUP && Number(phase.max_per_group) < 2) {
    issues.push(t('O máximo de atletas por grupo deve ser ao menos 2.'));
  }
  if (!isLast && Number(phase.qualifiers_per_group) < 1) {
    issues.push(t('Defina quantos classificados avançam para a próxima fase (ao menos 1).'));
  }
  if (phase.pairing_mode === PHASE_PAIRING_MODE.MIXED_BY_GROUP
      && phase.qualifier_mode !== PHASE_QUALIFIER_MODE.BY_GENDER) {
    issues.push(t('Para formar dupla mista por grupo, escolha a classificação “por gênero (M e F)”.'));
  }
  if (Number(phase.wildcard_slots) > 0 && isLast) {
    issues.push(t('A repescagem só faz sentido numa fase que classifica para a próxima — na última fase ela é ignorada.'));
  }
  if (!isLast && isRotation(phases[index + 1]?.type) && Number(phase.qualifiers_per_group) < 2) {
    issues.push(t('A próxima fase ({v1}) exige ao menos 4 atletas por grupo — garanta classificados suficientes (ex.: 2 por grupo em 2 grupos = 4).', { v1: TOURNAMENT_STAGE_TYPE_LABELS[phases[index + 1].type] }));
  }
  return issues;
}

/**
 * A pontuação de uma fase/etapa: pontos por game e sets (pickleball) ou o
 * formato de placar do esporte. `onChange` recebe só o que mudou.
 */
export function PhaseScoringFields({ id, phase, sport = null, onChange }) {
  return (
    <div className="rounded-md border border-gray-200 bg-white p-3 space-y-3">
      <div>
        <div className="text-xs font-medium text-gray-600">{t('Pontuação da fase')}</div>
        <p className="text-[11px] leading-snug text-gray-500 mt-1">
          {phaseSportScoring(sport, phase)
            ? t('Cada fase pode ter o seu formato de placar. O que for lançado fora dele é avisado, nunca barrado.')
            : t('Cada fase pode ter sua própria configuração de pontos por game e sets por partida.')}
        </p>
      </div>
      {phaseSportScoring(sport, phase) ? (
        <SportScoringFields
          id={id}
          sport={sport}
          scoring={phaseSportScoring(sport, phase)}
          onChange={onChange}
        />
      ) : (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div>
          <Label className="text-xs">{t('Pontos por game')}</Label>
          <div className="mt-2 flex flex-wrap gap-2">
            {Object.values(TARGET_SCORE).map((score) => (
              <button
                key={score}
                type="button"
                onClick={() => onChange({ target_score: score })}
                className={[
                  'rounded-full border px-3 py-1.5 text-xs font-medium transition-all duration-200',
                  Number(phase.scoring_override?.target_score) === score
                    ? 'border-green-500 bg-ink text-white'
                    : 'border-gray-100 bg-background text-gray-600 hover:border-green-400',
                ].join(' ')}
              >
                {t('{score} pontos', { score })}
              </button>
            ))}
          </div>
        </div>
        <div>
          <Label className="text-xs">{t('Sets por partida')}</Label>
          <div className="mt-2 flex flex-wrap gap-2">
            {[1, 3, 5].map((sets) => (
              <button
                key={sets}
                type="button"
                onClick={() => onChange({ sets_per_match: sets })}
                className={[
                  'rounded-full border px-3 py-1.5 text-xs font-medium transition-all duration-200',
                  Number(phase.scoring_override?.sets_per_match) === sets
                    ? 'border-green-500 bg-ink text-white'
                    : 'border-gray-100 bg-background text-gray-600 hover:border-green-400',
                ].join(' ')}
              >
                {formatSetsPerMatchLabel(sets)}
              </button>
            ))}
          </div>
        </div>
      </div>
      )}
    </div>
  );
}

/**
 * Os campos de UMA fase (ou etapa). `builder` é a montagem por etapas
 * (docs/26 §32): o tipo é escolhido pelo editor de etapas, a entrada direta
 * vira a origem de cada lado do jogo, e antes de um mata-mata montado não há
 * critério nem formação de duplas (o lado do jogo já diz quem entra).
 */
export function PhaseFields({
  phase, index, phases, format, unit: kind = 'atletas', playUnit, tournament = null, sport = null,
  onChange, builder = false,
}) {
  const DIVISION_HELP = divisionHelp(kind);
  const ofertados = availableStageTypes(format, true, { americanoEtapas: true });
  const stageOptionsFor = (atual) => Object.fromEntries(
    [...ofertados, ...(atual && !ofertados.includes(atual) && compatibleStageTypes(format).includes(atual) ? [atual] : [])]
      .map((k) => [k, TOURNAMENT_STAGE_TYPE_LABELS[k]]),
  );
  const isFirst = index === 0;
  const isLast = index === phases.length - 1;
  const grouped = supportsGroups(phase.type);
  const isBracket = BRACKET_FORMATS.has(phase.type);
  const isKnockout = phase.type === TOURNAMENT_STAGE_TYPE.KNOCKOUT;
  const nextIsRotation = isRotation(phases[index + 1]?.type);
  const nextIsKo = builder && phases[index + 1]?.type === TOURNAMENT_STAGE_TYPE.KNOCKOUT_ROUND;
  const prevIsKo = builder && phases[index - 1]?.type === TOURNAMENT_STAGE_TYPE.KNOCKOUT_ROUND;
  const issues = phaseIssues(phase, index, phases, format);
  const unit = playUnit;
  const update = (patch) => onChange(patch);
  const updateScoring = (patch) => update({
    scoring_override: normalizeStageScoringOverride({ ...(phase.scoring_override || {}), ...patch }),
  });

  return (
            <div className="space-y-3">
              <div className="rounded-md bg-green-50 border border-green-100 p-2 flex items-start gap-2">
                <Info className="w-3.5 h-3.5 text-green-600 mt-0.5 shrink-0" />
                <p className="text-[11px] leading-snug text-gray-500">
                  <strong>{TOURNAMENT_STAGE_TYPE_LABELS[phase.type]}:</strong> {describeStage(phase.type)}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {!builder && (
                  <MiniSelect
                    label={t('Formato da fase')}
                    value={phase.type}
                    options={stageOptionsFor(phase.type)}
                    onChange={(v) => update({ type: v })}
                  />
                )}

                {/* AMERICANO EM ETAPAS: quantas etapas e o tamanho dos grupos.
                    A divisão é do formato (refeita a cada etapa), então os
                    controles de grupo comuns não aparecem. */}
                {isEtapas(phase.type) && (
                  <>
                    <div>
                      <Label className="text-xs" htmlFor={`fase-${index}-etapas`}>{t('Número de etapas')}</Label>
                      <Input
                        id={`fase-${index}-etapas`}
                        type="number"
                        min={ETAPAS_MIN}
                        max={ETAPAS_MAX}
                        value={phase.etapa_count}
                        onChange={(e) => update({ etapa_count: e.target.value })}
                        className="h-9"
                      />
                      <HelpText>
                        {t('Em cada etapa os grupos são refeitos, misturando quem ainda não se encontrou. A classificação soma todas as etapas. Dá para mudar depois: a próxima etapa só é gerada quando a anterior termina.')}
                      </HelpText>
                    </div>
                    <MiniSelect
                      label={t('Atletas por grupo')}
                      value={String(phase.max_per_group)}
                      options={tamanhoLabel()}
                      onChange={(v) => update({ max_per_group: Number(v) })}
                      help={t('O Americano só fecha com 4, 5, 8 ou 9 atletas no grupo. Quando o número de inscritos não divide certo, a plataforma usa grupos de tamanhos vizinhos (ex.: 9 = 5 + 4) e reveza quem fica no maior.')}
                    />
                  </>
                )}

                {grouped && (
                  <MiniSelect
                    label={t('Divisão em grupos')}
                    value={phase.division_mode}
                    options={PHASE_DIVISION_MODE_LABELS}
                    onChange={(v) => update({ division_mode: v })}
                    help={DIVISION_HELP[phase.division_mode]}
                  />
                )}

                {grouped && phase.division_mode === PHASE_DIVISION_MODE.GROUP_COUNT && (
                  <div>
                    <Label className="text-xs">{t('Número de grupos')}</Label>
                    <Input type="number" min={1} value={phase.group_count} onChange={(e) => update({ group_count: e.target.value })} className="h-9" />
                  </div>
                )}
                {grouped && phase.division_mode === PHASE_DIVISION_MODE.MAX_PER_GROUP && (
                  <div>
                    <Label className="text-xs">{t('Máx. de {unit} por grupo', { unit: t(unit) })}</Label>
                    <Input type="number" min={2} value={phase.max_per_group} onChange={(e) => update({ max_per_group: e.target.value })} className="h-9" />
                  </div>
                )}

                {/* IDA E VOLTA: existe para o grupo pequeno. Com 3 atletas, a
                    ida dá 2 jogos e a ida e volta dá 4 — que é o que quem se
                    inscreve espera. Só aparece onde há todos-contra-todos. */}
                {(grouped || phase.type === TOURNAMENT_STAGE_TYPE.ROUND_ROBIN || isEtapas(phase.type)) && (
                  <MiniSelect
                    label={t('Turnos')}
                    value={String(phase.round_robin_legs ?? 1)}
                    options={{ 1: t('1 turno (só ida: cada confronto uma vez)'), 2: t('2 turnos (ida e volta: cada confronto duas vezes)') }}
                    onChange={(v) => update({ round_robin_legs: Number(v) })}
                    help={isRotation(phase.type)
                      ? (String(phase.round_robin_legs) === '2'
                        ? t('Cada dupla joga junta duas vezes (uma por turno), com os lados trocados no returno — o dobro de jogos.')
                        : t('O padrão: cada dupla joga junta uma vez. Em 2 turnos, tudo se repete no returno, com os lados trocados.'))
                      : (String(phase.round_robin_legs) === '2'
                        ? t('Dobra os jogos: bom para grupo pequeno, em que a ida sozinha deixaria cada um com dois jogos.')
                        : t('O padrão. Com grupo de 3, considere ida e volta — dois jogos por atleta é pouco para quem se inscreveu.'))}
                  />
                )}

                {!grouped && isFirst && !isEtapas(phase.type) && (
                  <div>
                    <Label className="text-xs">{t('Cabeças-de-chave')}</Label>
                    <Input type="number" min={0} value={phase.seed_count} onChange={(e) => update({ seed_count: e.target.value })} className="h-9" />
                    <HelpText>{t('Quantos melhores são espalhados na chave para não se cruzarem cedo (0 = sorteio livre).')}</HelpText>
                  </div>
                )}

                {isBracket && !isFirst && (
                  <MiniSelect
                    label={t('Chaveamento (a partir dos classificados)')}
                    value={phase.bracket_seeding}
                    options={PHASE_BRACKET_SEEDING_LABELS}
                    onChange={(v) => update({ bracket_seeding: v })}
                    help={SEEDING_HELP[phase.bracket_seeding]}
                  />
                )}

                {isKnockout && (
                  <label className="flex items-start gap-2 text-xs text-gray-600 md:col-span-2">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={Boolean(phase.third_place)}
                      onChange={(e) => update({ third_place: e.target.checked })}
                    />
                    <span>{t('Disputa de 3º lugar (medalha de bronze entre os perdedores das semifinais)')}</span>
                  </label>
                )}
              </div>

              <AmericanoComplementField phase={phase} index={index} onChange={update} />

              <PhaseScoringFields
                id={`fase-${index}`}
                phase={phase}
                sport={sport}
                onChange={(patch) => updateScoring(patch)}
              />

              {/* Classificação para a próxima fase (não aparece na última). */}
              {!isLast && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 rounded-md bg-white border border-gray-200 p-2">
                  <div className="md:col-span-2 text-xs font-medium text-gray-600">
                    {t('Quem se classifica para a próxima fase')}
                  </div>
                  <div>
                    <Label className="text-xs">{isEtapas(phase.type) ? t('Classificados (da classificação geral das etapas)') : t('Classificados por grupo')}</Label>
                    <Input type="number" min={1} value={phase.qualifiers_per_group} onChange={(e) => update({ qualifiers_per_group: e.target.value })} className="h-9" />
                    {isEtapas(phase.type) && (
                      <HelpText>{t('Os N primeiros da tabela única, somando todas as etapas.')}</HelpText>
                    )}
                  </div>
                  {!isEtapas(phase.type) && (
                  <div>
                    <Label className="text-xs">{t('Repescagem (vagas extras)')}</Label>
                    <Input
                      type="number"
                      min={0}
                      value={phase.wildcard_slots ?? 0}
                      onChange={(e) => update({ wildcard_slots: e.target.value })}
                      className="h-9"
                    />
                    <HelpText>
                      {t('Vagas para os')} <strong>{t('melhores não classificados')}</strong> {t('da colocação seguinte ao corte (os "melhores terceiros", quando passam 2 por grupo).')} Serve para fechar a chave quando os classificados diretos não dão
                      uma potência de 2 — em vez de um mata-mata cheio de byes. Eles são
                      comparados por <strong>{t('aproveitamento')}</strong>{t(', não por número de vitórias, para que grupos de tamanhos diferentes não distorçam a conta. 0 = sem repescagem.')}
                    </HelpText>
                  </div>
                  )}
                  {!nextIsKo && (<>
                  <MiniSelect
                    label={t('Critério')}
                    value={phase.qualifier_mode}
                    options={PHASE_QUALIFIER_MODE_LABELS}
                    onChange={(v) => update({ qualifier_mode: v })}
                    help={QUALIFIER_HELP[phase.qualifier_mode]}
                  />
                  {!nextIsRotation ? (
                    <MiniSelect
                      label={t('Formar duplas com os classificados?')}
                      value={phase.pairing_mode}
                      options={PHASE_PAIRING_MODE_LABELS}
                      onChange={(v) => update({ pairing_mode: v })}
                      help={PAIRING_HELP[phase.pairing_mode]}
                    />
                  ) : (
                    <div className="md:col-span-1">
                      <Label className="text-xs">{t('Formar duplas com os classificados?')}</Label>
                      <HelpText>
                        {t('A próxima fase é de rotação (Americano/Mexicano): os classificados avançam individualmente e as duplas são montadas a cada rodada.')}
                      </HelpText>
                    </div>
                  )}
                  {phase.pairing_mode !== PHASE_PAIRING_MODE.NONE && !nextIsRotation && (
                    <p className="md:col-span-2 text-[11px] text-green-700 inline-flex items-center gap-1">
                      <Users2 className="w-3.5 h-3.5" /> {t('A partir da próxima fase joga-se em')}
                      <strong> {t('duplas')}</strong> {t('formadas pelos classificados.')}
                    </p>
                  )}
                  </>)}
                </div>
              )}

              {/* Alimentação a partir da fase anterior (não aparece na primeira). */}
              {!isFirst && !prevIsKo && (
                <div className="rounded-md bg-white border border-gray-200 p-2 space-y-2">
                  <div className="flex items-center gap-1 text-xs font-medium text-gray-600">
                    <ArrowDown className="w-3.5 h-3.5" /> {t('Como recebe os classificados')}
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    <MiniSelect
                      label={t('Alimentação')}
                      value={phase.feed_mode}
                      options={PHASE_FEED_MODE_LABELS}
                      onChange={(v) => update({ feed_mode: v })}
                      help={FEED_HELP[phase.feed_mode]}
                    />
                    {phase.feed_mode === PHASE_FEED_MODE.MERGE_GROUPS && (
                      <div>
                        <Label className="text-xs">{t('Grupos por fusão (ex.: 2 → AB)')}</Label>
                        <Input type="number" min={2} value={phase.merge_size} onChange={(e) => update({ merge_size: e.target.value })} className="h-9" />
                      </div>
                    )}
                  </div>
                </div>
              )}

              <GroupCompositionField phase={phase} index={index} phases={phases} prevIsKo={prevIsKo} onChange={update} />

              {/* CONTROLE TOTAL: tamanhos manuais, classificados por grupo,
                  comparação entre grupos e entrada direta (pular fases). A
                  ordem de desempate é do TORNEIO (aba Geral): aqui só aparece.
                  Fechado por padrão — quem só quer "4 grupos, passam 2" não
                  precisa ver nada disso. */}
              <PhaseAdvancedRules
                tournament={tournament}
                phase={phase}
                index={index}
                isFirst={isFirst}
                isLast={isLast}
                grouped={grouped}
                unit={unit}
                onChange={(patch) => update(patch)}
                noDirectEntry={builder}
              />

              {/* Avisos do que falta/está incoerente. */}
              {issues.length > 0 && (
                <div className="rounded-md border border-amber-300 bg-amber-50 p-2">
                  <div className="flex items-center gap-1 text-xs font-medium text-amber-800">
                    <AlertTriangle className="w-3.5 h-3.5" /> {t('Revise antes de salvar')}
                  </div>
                  <ul className="list-disc pl-5 mt-1 space-y-0.5 text-[11px] text-amber-900">
                    {issues.map((it, i) => <li key={i}>{it}</li>)}
                  </ul>
                </div>
              )}
            </div>
  );
}

/**
 * Editor das fases de uma modalidade (multi-fase). Cada fase escolhe o formato,
 * a divisão em grupos, a classificação para a próxima fase e como alimenta a
 * fase seguinte. Cada opção traz uma explicação e avisos do que falta preencher.
 */
/**
 * `sport` é o esporte da modalidade: fora do pickleball, a "Pontuação da fase"
 * vira o formato de placar do esporte (docs/62 §5J).
 */
export default function PhasesEditor({ phases, format, onChange, unit = 'atletas', tournament = null, sport = null }) {
  const presets = presetsForFormat(format);
  const normalized = phases.map((p, i) => normalizePhase(p, { isFirst: i === 0 }));
  const units = computePlayUnits(normalized, format);

  function applyPreset(presetId) {
    if (!presetId) return;
    const built = buildPreset(presetId, format);
    if (built) onChange(normalizePhases(built));
  }

  function update(index, patch) {
    const next = phases.map((p, i) => (i === index ? normalizePhase({ ...p, ...patch }, { isFirst: index === 0 }) : p));
    onChange(next);
  }

  function addPhase() {
    if (phases.length >= MAX_PHASES_PER_MODALITY) return;
    const allowed = availableStageTypes(format, true);
    onChange([
      ...phases,
      normalizePhase(
        { type: allowed[0], division_mode: PHASE_DIVISION_MODE.SINGLE, feed_mode: PHASE_FEED_MODE.POOL_ALL },
        { isFirst: false },
      ),
    ]);
  }

  function removePhase(index) {
    if (phases.length <= 1) return;
    onChange(phases.filter((_, i) => i !== index));
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <Label className="text-sm font-semibold">{t('Fases do torneio')}</Label>
          <p className="text-xs text-gray-500">
            {t('Encadeie fases (ex.: grupos → mata-mata). A inscrição é única; cada fase pode ter um formato diferente — inclusive virar de')} <strong>{t('duplas')}</strong> {t('a partir dos classificados.')}
          </p>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={addPhase} disabled={phases.length >= MAX_PHASES_PER_MODALITY}>
          <Plus className="w-4 h-4 mr-1" /> {t('Adicionar fase')}
        </Button>
      </div>

      <div className="rounded-md border border-green-200 bg-green-50 p-2">
        <Label className="text-xs flex items-center gap-1 text-green-700">
          <Sparkles className="w-3.5 h-3.5" /> {t('Começar a partir de um modelo')}
        </Label>
        <select
          className="w-full h-9 rounded-md border border-input bg-background px-2 text-sm mt-1"
          value=""
          onChange={(e) => applyPreset(e.target.value)}
        >
          <option value="">{t('— escolha um modelo pronto (opcional) —')}</option>
          {presets.map((p) => (
            <option key={p.id} value={p.id}>{p.label}</option>
          ))}
        </select>
        <p className="text-[11px] text-gray-500 mt-1">
          {t('Preenche as fases automaticamente; você pode ajustar tudo depois. Veja o que cada modelo faz no')}{' '}
          <a
            href={`${import.meta.env.BASE_URL}torneios/guia`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-green-700 underline"
          >
            {t('guia de formatos')}
          </a>.
        </p>
      </div>

      {normalized.map((phase, index) => {
        const issues = phaseIssues(phase, index, normalized, format);
        const playUnit = units[index];
        const unitIsDoubles = playUnit === t('Duplas');

        return (
          <CollapsibleSection
            key={index}
            className="border-gray-200 bg-paper/40"
            headerClassName="py-1.5"
            title={t('Fase {v1}', { v1: index + 1 })}
            subtitle={phaseSummary(phase, index, normalized, sport)}
            badges={(
              <>
                <Badge variant="secondary" className="gap-1">
                  {unitIsDoubles ? <Users2 className="w-3 h-3" /> : <User className="w-3 h-3" />}
                  {playUnit}
                </Badge>
                {issues.length > 0 && (
                  <Badge className="bg-amber-100 text-amber-800 gap-1">
                    <AlertTriangle className="w-3 h-3" /> {issues.length}
                  </Badge>
                )}
              </>
            )}
            actions={phases.length > 1 ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                title={t('Remover fase')}
                onClick={() => removePhase(index)}
              >
                <Trash2 className="w-4 h-4 text-red-600" />
              </Button>
            ) : null}
            defaultOpen
          >
            <PhaseFields
              phase={phase}
              index={index}
              phases={normalized}
              format={format}
              unit={unit}
              playUnit={playUnit}
              tournament={tournament}
              sport={sport}
              onChange={(patch) => update(index, patch)}
            />
          </CollapsibleSection>
        );
      })}
    </div>
  );
}
