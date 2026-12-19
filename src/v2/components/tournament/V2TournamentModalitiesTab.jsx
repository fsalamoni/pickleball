import React, { lazy, Suspense, useEffect, useState } from 'react';
import { Pencil, Plus, Trash2, BookOpen, CalendarClock, Layers, Settings2, Sparkles, Ticket, Wand2 } from 'lucide-react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import {
  useModalities,
  useCreateModality,
  useDeleteModality,
  useUpdateModality,
  useClearStaleSingleGroupMarkers,
  useRemapModalityCourts,
  useRegistrations,
  useAllModalityMatches,
} from '@/modules/tournament/hooks/useTournament';
import { isActiveRegistration } from '@/modules/tournament/domain/checkin';
import { defaultPatternOf, defaultRuleFor, followedBand } from '@/modules/tournament/domain/formatPatterns';
import { usePlatformFormatPatterns } from '@/modules/tournament/hooks/useFormatPatterns';
import { isModalityClosed, normalizeMinimumPlan } from '@/modules/tournament/domain/modalityMinimum';
import ModalityClosedNote from '@/modules/tournament/components/ModalityClosedNote';
import { courtNumbersText, normalizeCourtNumbers } from '@/core/domain/courtNumbers';
import { ModalityCourtsField, ModalityCourtConflicts, ModalityCourtsBadge } from '@/v2/components/tournament/ModalityCourts';
import {
  MODALITY_FORMAT,
  MODALITY_FORMAT_LABELS,
  SKILL_LEVEL,
  GENDER_CATEGORY,
  GENDER_CATEGORY_LABELS,
  AGE_CATEGORY,
  TOURNAMENT_STAGE_TYPE,
  TOURNAMENT_STAGE_TYPE_LABELS,
  STAGE_TYPES_BY_FORMAT,
  availableStageTypes,
  MAX_REGISTRATIONS_PER_MODALITY,
  TARGET_SCORE,
} from '@/modules/tournament/domain/constants';
import { ageCategoryChoices, ageChoiceFields, ageChoiceValue, formatChoices, FORMAT_TEAM, genderChoices } from '@/modules/tournament/domain/tournamentLists';
import { useTournamentLists } from '@/modules/tournament/hooks/useTournamentLists';
import { useTournamentBag } from '@/modules/tournament/hooks/useTournamentBag';
import { modalityPriceView } from '@/modules/tournament/domain/bag';
import { formatBrlCents } from '@/modules/tournament/domain/payment.js';
import { DEFAULT_MAX_ENTRIES, hasUnlimitedEntries } from '@/modules/tournament/domain/capacity';
import {
  DEFAULT_COURT_COUNT,
  DEFAULT_MATCH_DURATION_MINUTES,
  MAX_COURT_COUNT,
  computeWindowSlots,
  buildCourts,
} from '@/modules/tournament/domain/scheduling';
import { normalizePhases, validatePhases, defaultPhase, hasSingleGroupStage } from '@/modules/tournament/domain/phases';
import { formatScoringSummary, resolveStageScoringConfig } from '@/modules/tournament/domain/scoring';
import StageExplanation from '@/modules/tournament/components/StageExplanation';
import PhasesEditor from '@/modules/tournament/components/PhasesEditor';
import StageBuilderEditor from '@/modules/tournament/components/StageBuilderEditor';
import { isStageBuilt, KNOCKOUT_ROUND } from '@/modules/tournament/domain/stageBuilderConfig';
import { validateStageLinks } from '@/modules/tournament/domain/stageBuilder';
import { initialStages, toStageBuilt } from '@/modules/tournament/domain/stageBuilderEdit';
import TeamModalityConfig, { defaultTeamConfig } from '@/v2/components/tournament/TeamModalityConfig';
import { normalizeTeamConfig } from '@/modules/tournament/domain/teamFormat';
import { DUPR_BUCKET, duprBucket } from '@/modules/rating/domain/duprPolicy';
import DuprSubmitChoice from '@/v2/components/rating/DuprSubmitChoice';
import { V2Badge, V2Button, V2EmptyState, V2Surface, V2ErrorState } from '@/v2/ui/primitives';
import { V2NumberInput } from '@/v2/ui/V2NumberInput';
import { AdaptedClassField, AdaptedModalityBadge, useAdaptedOptions } from '@/v2/components/federations/adapted/AdaptedModality';
import { t, tn, fmtLista } from '@/core/i18n';
import { defaultModalityLevel, levelChoiceFields, levelChoiceValue, modalityLevelChoices, modalityLevelLabel, modalityLevelOptions, modalityLevelTerm } from '@/modules/tournament/domain/modalityLevel';
import { NumberInput } from '@/components/ui/input';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { isDefaultSport, isSport, sportOf } from '@/core/domain/sports';
import { useSports } from '@/core/lib/useSports';
import { useNewSportChoice } from '@/core/lib/useActiveSport';
import { SportBadges, SportPicker } from '@/v2/components/sports/SportChips';
import { CompetitionTextField, MODALITY_NOTES_MAX } from '@/v2/components/competition/CompetitionText';

const TournamentPlannerDialog = lazy(() => import('@/v2/components/planner/TournamentPlannerDialog'));
const FormatRuleField = lazy(() => import('@/v2/components/tournament/formatPatterns/FormatRuleField'));
const MinimumPlanField = lazy(() => import('@/v2/components/tournament/formatPatterns/MinimumPlanField'));
// "Gerar modalidades" a partir das listas do torneio (docs/26 §22.6).
const GenerateModalitiesDialog = lazy(() => import('@/v2/components/tournament/lists/GenerateModalitiesDialog'));

const PREVIEW_PLAYER_COUNT = 8;

/** As quadras da modalidade mudaram (números ou contagem)? */
const quadrasDe = (m) => buildCourts(m?.court_count, m?.court_numbers).map((c) => c.index).join(',');
const courtsChanged = (antes, depois) => quadrasDe(antes) !== quadrasDe(depois);

const emptyForm = {
  name: '',  format: MODALITY_FORMAT.DOUBLES,
  sport: '', // '' = o esporte de uma coisa nova (useNewSportChoice)
  skill_level: SKILL_LEVEL.INTERMEDIATE,
  level_label: null,
  gender_category: GENDER_CATEGORY.OPEN,
  age_category: AGE_CATEGORY.OPEN,
  age_label: '',
  age_min: null,
  age_max: null,
  max_entries: DEFAULT_MAX_ENTRIES,
  has_unlimited_entries: false,
  entry_fee_brl: 0,
  stage_type: TOURNAMENT_STAGE_TYPE.ROUND_ROBIN,
  group_count: 1,
  seed_count: 0,
  phases: [defaultPhase(MODALITY_FORMAT.DOUBLES, true)],
  court_count: DEFAULT_COURT_COUNT,
  court_numbers_text: '',
  match_duration_minutes: DEFAULT_MATCH_DURATION_MINUTES,
  play_date: '',
  play_start_time: '',
  play_end_time: '',
  notes: '',
  team_enabled: false,
  team_config: defaultTeamConfig(),
  adapted_class: '',
  adapted_class_label: '',
  dupr_submit: null,
  // O padrão de formato que a modalidade segue (docs/26 §21); null = à mão.
  format_rule: null,
  // O que fazer abaixo do mínimo de inscritos (docs/26 §21, Parte 4); null = o do padrão ou nenhum.
  minimum_plan: null,
};

/**
 * O formulário seguindo um padrão: as fases da faixa de `n` inscritos e, numa
 * modalidade NOVA, os valores sugeridos dele (vagas, valor, quadras, DUPR,
 * instruções). Editar uma modalidade não troca o que já foi decidido nela.
 */
function withFormatRule(f, rule, n, isNew) {
  const band = followedBand(rule.snapshot, n);
  const d = isNew ? (rule.snapshot.defaults || {}) : {};
  return {
    ...f,
    format_rule: rule,
    phases: band ? normalizePhases(band.stages) : f.phases,
    match_duration_minutes: band?.match_duration_minutes || f.match_duration_minutes,
    ...(d.max_entries ? { max_entries: d.max_entries, has_unlimited_entries: false } : {}),
    ...(d.entry_fee_cents != null ? { entry_fee_brl: (d.entry_fee_cents / 100).toFixed(2) } : {}),
    ...(d.court_count && !f.court_numbers_text ? { court_count: d.court_count } : {}),
    ...(typeof d.dupr_submit === 'boolean' ? { dupr_submit: d.dupr_submit } : {}),
    ...(d.notes && !String(f.notes || '').trim() ? { notes: d.notes } : {}),
  };
}

function buildFormState(modality) {
  if (!modality) return emptyForm;
  const stage = modality.stages?.[0] || {};
  return {
    team_enabled: !!modality.team_config,
    team_config: modality.team_config || defaultTeamConfig(),
    name: modality.name || '',
    sport: sportOf(modality),
    format: modality.format || MODALITY_FORMAT.DOUBLES,
    skill_level: modality.skill_level || SKILL_LEVEL.INTERMEDIATE,
    gender_category: modality.gender_category || GENDER_CATEGORY.OPEN,
    age_category: modality.age_category || AGE_CATEGORY.OPEN,
    // A fotografia da linha própria da faixa (docs/26 §22) segue junto: salvar não a perde.
    age_label: modality.age_label || '',
    level_label: modality.level_label || null,
    age_min: modality.age_min ?? null,
    age_max: modality.age_max ?? null,
    max_entries: hasUnlimitedEntries(modality.max_entries) ? DEFAULT_MAX_ENTRIES : modality.max_entries,
    has_unlimited_entries: hasUnlimitedEntries(modality.max_entries),
    entry_fee_brl: ((Number(modality.entry_fee_cents || 0)) / 100).toFixed(2),
    stage_type: stage.type || TOURNAMENT_STAGE_TYPE.ROUND_ROBIN,
    group_count: stage.group_count || 1,
    seed_count: stage.seed_count || 0,
    phases: normalizePhases(modality.stages),
    court_count: modality.court_count || DEFAULT_COURT_COUNT,
    court_numbers_text: courtNumbersText(modality.court_numbers),
    match_duration_minutes: modality.match_duration_minutes || DEFAULT_MATCH_DURATION_MINUTES,
    play_date: modality.play_date || '',
    play_start_time: modality.play_start_time || '',
    play_end_time: modality.play_end_time || '',
    notes: modality.notes || '',
    adapted_class: modality.adapted_class || '',
    adapted_class_label: modality.adapted_class_label || '',
    dupr_submit: typeof modality.dupr_submit === 'boolean' ? modality.dupr_submit : null,
    format_rule: modality.format_rule || null,
    minimum_plan: modality.minimum_plan || null,
  };
}

/**
 * O grupo da política do DUPR a que a modalidade pertence: equipes; rotação se
 * alguma fase é Americano/Mexicano (é ali que a escolha de quem cria vale);
 * senão simples/duplas fixas.
 */
function modalityDuprBucket(form) {
  if (form.team_enabled) return duprBucket({ origin: 'tournament', teamConfrontation: true });
  const fases = form.phases?.length ? form.phases : [{ type: form.stage_type }];
  const buckets = fases.map((p) => duprBucket({ origin: 'tournament', stageType: p.type }));
  return buckets.includes(DUPR_BUCKET.TOURNAMENT_ROTATION) ? DUPR_BUCKET.TOURNAMENT_ROTATION : buckets[0];
}

/**
 * "Passar para a montagem por etapas" (docs/26 §32): só antes do sorteio —
 * com jogos gravados, as etapas mudariam de número embaixo deles.
 */
function StageBuilderOffer({ modalityId, onConvert }) {
  const jogos = useAllModalityMatches(modalityId);
  if (modalityId && !(jogos.isSuccess && (jogos.data || []).length === 0)) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-gray-200 bg-paper-pure p-3">
      <p className="min-w-0 flex-1 text-xs text-gray-600">
        {t('Quer montar jogo a jogo (por exemplo, o 1º do Grupo A direto na semifinal)? Passe para a montagem por etapas: as fases viram etapas e a chave vira rodadas que você pode mexer.')}
      </p>
      <V2Button type="button" size="sm" variant="ghost" onClick={onConvert}>
        {t('Passar para a montagem por etapas')}
      </V2Button>
    </div>
  );
}

export default function V2TournamentModalitiesTab({ tournament, isAdmin, abrirNova = 0 }) {
  const multiPhaseEnabled = true;
  const teamsEnabled = true;
  const {
    data: modalities = [], isLoading, isError: falhouModalidades, refetch: recarregarModalidades,
  } = useModalities(tournament.id);
  const createMutation = useCreateModality(tournament.id);
  const updateMutation = useUpdateModality(tournament.id);
  const deleteMutation = useDeleteModality(tournament.id);
  const adaptadas = useAdaptedOptions(tournament);
  const [open, setOpen] = useState(false);
  const [editingModality, setEditingModality] = useState(null);
  const [form, setForm] = useState(emptyForm);
  // As listas do torneio (aba Listas, docs/26 §22.4): o que os seletores oferecem.
  const { lists, on: listasOn } = useTournamentLists(tournament);
  const [gerar, setGerar] = useState(false);
  // Sem a lista de modalidades na mão não se gera nada: a prévia diria que nenhuma existe.
  const podeGerar = listasOn && isAdmin && !isLoading && !falhouModalidades;
  // Montagem por etapas (docs/26 §32): a flag decide como NASCE a modalidade
  // nova; a que já foi montada por etapas abre sempre no editor de etapas.
  const etapasOn = useFeatureFlag(FEATURE_FLAG.TOURNAMENT_STAGE_BUILDER);
  const formNovo = () => {
    const f = { ...emptyForm };
    const idade = lists.age[0];
    if (idade && !lists.age.includes(f.age_category)) {
      Object.assign(f, ageChoiceFields(typeof idade === 'string' ? idade : `custom:${idade.key}`, lists.age));
    }
    if (!lists.gender.includes(f.gender_category)) f.gender_category = lists.gender[0];
    const formato = lists.format.find((x) => x !== FORMAT_TEAM);
    if (formato && !lists.format.includes(f.format)) f.format = formato;
    const niveis = lists.level.pickleball;
    if (niveis?.length && !niveis.includes(f.skill_level)) {
      const n = niveis[0];
      Object.assign(f, levelChoiceFields(typeof n === 'string' ? n : `other:${n.key}`, niveis));
    }
    if (etapasOn) f.phases = initialStages(f.format);
    // Com padrão do torneio (docs/26 §21.8), a modalidade nova já nasce
    // seguindo-o; formato específico é escolha explícita no formulário.
    const regra = padroesOn ? defaultRuleFor(padraoDoTorneio, { format: f.format, team_config: f.team_enabled ? f.team_config : null, sport: f.sport }) : null;
    return regra ? withFormatRule(f, regra, 0, true) : f;
  };
  const [deleteTarget, setDeleteTarget] = useState(null);
  // "Sugerir modalidades" no torneio avulso (docs/61 §12.6); o torneio de um
  // evento usa o planejador do evento, em Gerir evento → Jogos.
  const plannerOn = useFeatureFlag(FEATURE_FLAG.FORMAT_PLANNER);
  const [planner, setPlanner] = useState(false);
  const podeSugerir = plannerOn && isAdmin && !tournament.club_event_id;
  // "Novo jogo → Modalidade de torneio" na gestão do evento (docs/59 §12):
  // cada pedido novo abre o formulário de criar.
  useEffect(() => {
    if (!abrirNova || !isAdmin) return;
    setEditingModality(null);
    setForm(formNovo());
    setOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abrirNova, isAdmin]);
  // Auto-correção de grupo único: reaproveita a rotina idempotente que remove
  // marcadores `m.group` e docs de grupo órfãos de fases grupo único. Vinculada
  // à modalidade em edição (a limpeza só roda ao salvar uma edição).
  const clearGroupsMutation = useClearStaleSingleGroupMarkers(editingModality?.id);
  const isEditing = Boolean(editingModality);
  const remapCourts = useRemapModalityCourts(tournament.id);
  const numerosDoForm = normalizeCourtNumbers(form.court_numbers_text);
  const saving = createMutation.isPending || updateMutation.isPending || remapCourts.isPending;
  // O esporte é da MODALIDADE (docs/62 §5H): um torneio pode ter categorias de
  // esportes diferentes. Com um esporte só liberado nada aparece nem é gravado.
  const { choicesFor } = useSports();
  const esporteNovo = useNewSportChoice();
  const esporte = isSport(form.sport) ? form.sport : esporteNovo.sport;
  const esportes = choicesFor([esporte]);
  // Equipes (formato MLP), pickleball adaptado e DUPR são só do pickleball.
  const outroEsporte = !isDefaultSport({ sport: esporte });
  // A categoria é do ESPORTE da modalidade (docs/62 §5I): a que sobrou de
  // outro esporte vale a padrão do atual.
  const doEsporte = { sport: esporte };
  const categoria = outroEsporte && form.skill_level !== 'other' && !modalityLevelOptions(doEsporte).some((o) => o.value === form.skill_level)
    ? defaultModalityLevel(doEsporte)
    : form.skill_level;

  // Padrões de formato (docs/26 §21): a modalidade pode seguir um padrão do
  // torneio ou da plataforma; as fases saem da faixa do número de inscritos.
  const padroesOn = useFeatureFlag(FEATURE_FLAG.TOURNAMENT_FORMAT_PATTERNS);
  // Sacola cobrando pelo número de inscrições: a modalidade da contagem não tem valor próprio (docs/64 §5).
  const sacola = useTournamentBag(tournament);
  const consultaInscricoes = useRegistrations(padroesOn ? editingModality?.id : null);
  // Modalidade nova não tem inscritos; a existente só tem número com a lista
  // carregada (falha não vira "0 inscrições" — o servidor ajusta depois).
  const inscritosAtivos = !editingModality
    ? 0
    : consultaInscricoes.isSuccess
      ? (consultaInscricoes.data || []).filter(isActiveRegistration).length
      : null;
  const seguindoPadrao = padroesOn && Boolean(form.format_rule);
  // O padrão do torneio (docs/26 §21.8). Os da plataforma só são lidos se ele for um deles.
  const padroesDaPlataforma = usePlatformFormatPatterns({ enabled: padroesOn && tournament.format_default?.origin === 'platform' });
  const padraoDoTorneio = padroesOn ? defaultPatternOf(tournament, padroesDaPlataforma.data?.patterns || null) : null;

  function set(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  /**
   * Escolher um padrão traz as fases da faixa e, numa modalidade NOVA, os
   * valores sugeridos dele (vagas, valor, quadras, DUPR, instruções). Editar
   * uma modalidade não troca o que já foi decidido nela.
   */
  function chooseFormatRule(rule) {
    setForm((f) => (rule ? withFormatRule(f, rule, inscritosAtivos ?? 0, !isEditing) : { ...f, format_rule: null }));
  }

  // Troca do modelo de chave. "Fase de grupos" divide os atletas em N grupos
  // (cada um com sua tabela); precisa de ao menos 2 grupos para fazer sentido —
  // então, ao selecioná-la, garante um padrão de 2 em vez de 1 (grupo único).
  function setStageType(value) {
    setForm((f) => {
      const next = { ...f, stage_type: value };
      if (value === TOURNAMENT_STAGE_TYPE.GROUPS && (Number(f.group_count) || 1) < 2) {
        next.group_count = 2;
      }
      return next;
    });
  }

  function setSinglePhaseScoring(patch) {
    setForm((current) => {
      const firstPhase = current.phases?.[0] || defaultPhase(current.format, true);
      const phases = [
        {
          ...firstPhase,
          scoring_override: {
            ...(firstPhase.scoring_override || {}),
            ...patch,
          },
        },
      ];
      return { ...current, phases };
    });
  }

  function setFormat(value) {
    setForm((f) => {
      const allowed = STAGE_TYPES_BY_FORMAT[value] || [];
      const stage_type = allowed.includes(f.stage_type) ? f.stage_type : allowed[0];
      const phases = normalizePhases(
        (f.phases || []).map((p) => ({
          ...p,
          type: allowed.includes(p.type) || p.type === KNOCKOUT_ROUND ? p.type : allowed[0],
        })),
      );
      return { ...f, format: value, stage_type, phases };
    });
  }

  // Seletor de formato unificado: Simples/Duplas/Equipes. "Equipes" (flag) usa
  // internamente a estrutura de duplas (fases 1×1 = confrontos), com team_config.
  function handleFormatSelect(value) {
    // O padrão é de um tipo (simples, duplas, equipes): trocar o tipo pede
    // escolher de novo.
    if (value === 'team') {
      setFormat(MODALITY_FORMAT.DOUBLES);
      setForm((f) => ({ ...f, team_enabled: true, format_rule: null }));
      return;
    }
    setForm((f) => ({ ...f, team_enabled: false, format_rule: null }));
    setFormat(value);
  }

  const stageOptions = Object.fromEntries(
    availableStageTypes(form.format, multiPhaseEnabled).map(
      (key) => [key, TOURNAMENT_STAGE_TYPE_LABELS[key]],
    ),
  );

  function openCreate() {
    setEditingModality(null);
    setForm(formNovo());
    setOpen(true);
  }

  function openEdit(modality) {
    setEditingModality(modality);
    setForm(buildFormState(modality));
    setOpen(true);
  }

  function closeDialog() {
    setOpen(false);
    setEditingModality(null);
    setForm(emptyForm);
  }

  async function handleSave() {
    if (!form.name.trim()) return toast.error(t('Informe um nome.'));
    if (
      form.play_start_time &&
      form.play_end_time &&
      form.play_end_time <= form.play_start_time
    ) {
      return toast.error(t('O horário de término deve ser depois do horário de início.'));
    }

    // Formato de equipes (flag): valida a config antes de montar o payload.
    const teamOn = teamsEnabled && form.team_enabled && !outroEsporte;
    if (teamOn) {
      const teamCheck = normalizeTeamConfig(form.team_config);
      if (!teamCheck.valid) {
        return toast.error(Object.values(teamCheck.errors)[0] || t('Configuração de equipes inválida.'));
      }
    }

    let stages;
    // Seguindo um padrão, as fases são as da faixa do número de inscritos de
    // AGORA (o servidor acompanha daqui em diante, até o sorteio).
    const faixa = seguindoPadrao ? followedBand(form.format_rule.snapshot, inscritosAtivos ?? 0) : null;
    const fasesDoForm = faixa ? normalizePhases(faixa.stages) : form.phases;
    if (multiPhaseEnabled) {
      const { valid, errors } = validatePhases(fasesDoForm, form.format);
      if (!valid) return toast.error(errors[0] || t('Configuração de fases inválida.'));
      // Montagem por etapas: cada lado de cada jogo tem de dizer de onde vem.
      const ligacoes = validateStageLinks(fasesDoForm);
      if (!ligacoes.valid) return toast.error(ligacoes.errors[0]);
      stages = fasesDoForm;
    } else {
      stages = [
        {
          type: form.stage_type,
          group_count: Number(form.group_count) || 1,
          seed_count: Number(form.seed_count) || 0,
          scoring_override: form.phases[0]?.scoring_override || {},
        },
      ];
    }

    const mexeuNasFases = JSON.stringify(normalizePhases(editingModality?.stages)) !== JSON.stringify(normalizePhases(stages));
    let campoDoPadrao = {};
    if (seguindoPadrao) campoDoPadrao = { format_rule: form.format_rule };
    else if (editingModality?.format_rule && (padroesOn || mexeuNasFases)) campoDoPadrao = { format_rule: null };

    const payload = {
      name: form.name.trim(),
      sport: esporte,
      format: form.format,
      skill_level: categoria,
      level_label: categoria === 'other' ? form.level_label : null,
      gender_category: form.gender_category,
      age_category: form.age_category,
      age_label: form.age_label,
      age_min: form.age_min,
      age_max: form.age_max,
      max_entries: form.has_unlimited_entries ? null : (Number(form.max_entries) || DEFAULT_MAX_ENTRIES),
      entry_fee_cents: Math.round(Number(form.entry_fee_brl) * 100) || 0,
      stages,
      // Com os números do local, a contagem é o tamanho da lista (docs/26 §17).
      court_count: normalizeCourtNumbers(form.court_numbers_text)?.length || Number(form.court_count) || DEFAULT_COURT_COUNT,
      court_numbers: normalizeCourtNumbers(form.court_numbers_text),
      match_duration_minutes: faixa?.match_duration_minutes || Number(form.match_duration_minutes) || DEFAULT_MATCH_DURATION_MINUTES,
      play_date: form.play_date || null,
      play_start_time: form.play_start_time || null,
      play_end_time: form.play_end_time || null,
      notes: form.notes.trim() || null,
      // Equipes: grava a config quando marcado; senão null (limpa se desmarcado).
      team_config: teamOn ? form.team_config : null,
      // Pickleball adaptado (federação com o módulo `adapted`): vazio = não é adaptada.
      adapted_class: outroEsporte ? null : form.adapted_class || null,
      adapted_class_label: !outroEsporte && form.adapted_class ? form.adapted_class_label || null : null,
      // Enviar ao DUPR (escolha de quem cria; null = vale o padrão da plataforma).
      dupr_submit: !outroEsporte && typeof form.dupr_submit === 'boolean' ? form.dupr_submit : null,
      // O padrão seguido (docs/26 §21). Com a flag desligada, a modalidade
      // que tinha um padrão só o perde quando alguém muda as fases à mão.
      ...campoDoPadrao,
      // O plano do mínimo (docs/26 §21, Parte 4): só com a flag; null limpa.
      ...(padroesOn ? { minimum_plan: normalizeMinimumPlan(form.minimum_plan) } : {}),
    };

    try {
      if (isEditing) {
        await updateMutation.mutateAsync({ id: editingModality.id, updates: payload });
        toast.success(t('Modalidade atualizada.'));
        // As quadras mudaram: os jogos já marcados vão para as novas (a
        // k-ésima antiga vira a k-ésima nova). Falha aqui não desfaz o salvar.
        if (courtsChanged(editingModality, payload)) {
          try {
            const { moved, kept } = await remapCourts.mutateAsync({ modalityId: editingModality.id, before: editingModality, after: payload });
            if (moved > 0) toast.success(tn(moved, '{n} jogo passou para a quadra nova.', '{n} jogos passaram para as quadras novas.', { n: moved }));
            if (kept > 0) toast.message(tn(kept, '{n} jogo já sorteado continua na quadra antiga: a quantidade de quadras mudou. Re-sorteie para usar as novas.', '{n} jogos já sorteados continuam nas quadras antigas: a quantidade de quadras mudou. Re-sorteie para usar as novas.', { n: kept }));
          } catch {
            toast.message(t('Modalidade salva, mas os jogos já sorteados não mudaram de quadra agora. Salve de novo para tentar.'));
          }
        }
        // Auto-correção (opção "a"): se alguma fase salva é GRUPO ÚNICO, remove
        // resíduos de sorteios antigos (marcadores `m.group` + docs de grupo
        // órfãos) para o dado nunca ficar inconsistente. A rotina é idempotente
        // e no-op quando não há nada a limpar; uma falha aqui não desfaz o
        // salvamento (há o botão "Corrigir grupos" na aba Sorteio como reserva).
        if (hasSingleGroupStage(payload.stages)) {
          try {
            const { cleared, groupsRemoved } = await clearGroupsMutation.mutateAsync({
              ...editingModality,
              ...payload,
            });
            const partes = [];
            if (cleared > 0) partes.push(t('{cleared} confronto(s) alinhado(s) ao grupo único', { cleared }));
            if (groupsRemoved > 0) partes.push(t('{groupsRemoved} grupo(s) órfão(s) removido(s)', { groupsRemoved }));
            if (partes.length > 0) {
              toast.success(t('Grupos corrigidos automaticamente: {v1}.', { v1: fmtLista(partes) }));
            }
          } catch {
            toast.message(t('Modalidade salva. Não foi possível corrigir os grupos agora — use "Corrigir grupos" na aba Sorteio.'));
          }
        }
      } else {
        await createMutation.mutateAsync(payload);
        toast.success(t('Modalidade criada.'));
      }
      closeDialog();
    } catch (err) {
      toast.error(err.message || t('Erro ao salvar modalidade.'));
    }
  }

  async function handleDelete() {
    try {
      await deleteMutation.mutateAsync(deleteTarget.id);
      toast.success(t('Modalidade removida.'));
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err.message || t('Falha ao remover modalidade.'));
    }
  }

  const scheduleSlots = computeWindowSlots(form.play_start_time, form.play_end_time, form.match_duration_minutes, form.court_count);

  if (open) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-xl font-bold text-ink">{isEditing ? t('Editar modalidade') : t('Nova modalidade')}</h3>
          <V2Button variant="ghost" size="sm" onClick={closeDialog}>{t('Cancelar')}</V2Button>
        </div>

        <V2Surface className="p-5 sm:p-6">
          {esportes.length > 1 && (
            <div className="mb-4 space-y-2">
              <span className="text-2xs font-bold uppercase tracking-widest text-gray-500">{t('Esporte')}</span>
              <SportPicker multiple={false} options={esportes} value={esporte} onChange={(id) => setForm((f) => ({ ...f, sport: id, team_enabled: false, skill_level: defaultModalityLevel({ sport: id }) }))} label={t('Esporte da modalidade')} />
              <p className="text-xs text-gray-500">
                {isEditing
                  ? t('Com inscritos ou jogos, o esporte da modalidade não muda mais.')
                  : t('Cada modalidade é de um esporte: o mesmo torneio pode ter categorias de esportes diferentes.')}
                {outroEsporte && ` ${t('Por enquanto, só as modalidades de pickleball vão para o ranking da plataforma e o DUPR, e têm o formato de equipes.')}`}
              </p>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <label className="text-2xs font-bold uppercase tracking-widest text-gray-500">{t('Nome (ex.: Duplas Mistas Inic.) *')}</label>
              <input value={form.name} onChange={(e) => set('name', e.target.value)} maxLength={80} className="w-full rounded-2xl border border-gray-200 bg-paper px-4 py-3 text-sm text-ink outline-none focus-visible:ring-4 focus-visible:ring-acid/30" />
            </div>
            <div className="space-y-2">
              <label className="text-2xs font-bold uppercase tracking-widest text-gray-500">{t('Formato')}</label>
              <select
                value={form.team_enabled && !outroEsporte ? 'team' : form.format}
                onChange={(e) => handleFormatSelect(e.target.value)}
                className="w-full rounded-2xl border border-gray-200 bg-paper px-4 py-3 text-sm text-ink outline-none focus-visible:ring-4 focus-visible:ring-acid/30"
              >
                {formatChoices(lists.format, form.team_enabled && !outroEsporte ? FORMAT_TEAM : form.format)
                  .filter((k) => k !== FORMAT_TEAM || (teamsEnabled && !outroEsporte))
                  .map((k) => <option key={k} value={k}>{k === FORMAT_TEAM ? t('Equipes') : MODALITY_FORMAT_LABELS[k]}</option>)}
              </select>
            </div>
          </div>

          {teamsEnabled && form.team_enabled && !outroEsporte && (
            <div className="mt-4">
              <TeamModalityConfig value={form.team_config} onChange={(tc) => set('team_config', tc)} />
            </div>
          )}
        </V2Surface>

        <V2Surface className="p-5 sm:p-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <label className="text-2xs font-bold uppercase tracking-widest text-gray-500">{outroEsporte ? modalityLevelTerm(doEsporte) : t('Faixa de nível')}</label>
              <select value={levelChoiceValue({ ...form, skill_level: categoria }, lists.level[esporte])} onChange={(e) => setForm((f) => ({ ...f, ...levelChoiceFields(e.target.value, lists.level[esporte], f) }))} className="w-full rounded-2xl border border-gray-200 bg-paper px-4 py-3 text-sm text-ink outline-none focus-visible:ring-4 focus-visible:ring-acid/30">
                {modalityLevelChoices(doEsporte, { list: lists.level[esporte], current: { ...form, skill_level: categoria } }).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </div>
            <div className="space-y-2">
              <label className="text-2xs font-bold uppercase tracking-widest text-gray-500">{t('Gênero')}</label>
              <select value={form.gender_category} onChange={(e) => set('gender_category', e.target.value)} className="w-full rounded-2xl border border-gray-200 bg-paper px-4 py-3 text-sm text-ink outline-none focus-visible:ring-4 focus-visible:ring-acid/30">
                {genderChoices(lists.gender, form.gender_category).map((k) => <option key={k} value={k}>{GENDER_CATEGORY_LABELS[k] || k}</option>)}
              </select>
            </div>
            <div className="space-y-2">
              <label className="text-2xs font-bold uppercase tracking-widest text-gray-500">{t('Faixa Etária')}</label>
              <select value={ageChoiceValue(form, lists.age)} onChange={(e) => setForm((f) => ({ ...f, ...ageChoiceFields(e.target.value, lists.age, f) }))} className="w-full rounded-2xl border border-gray-200 bg-paper px-4 py-3 text-sm text-ink outline-none focus-visible:ring-4 focus-visible:ring-acid/30">
                {ageCategoryChoices({ current: form, list: lists.age }).map((o) => <option key={o.value} value={o.value}>{o.label} · {o.hint}</option>)}
              </select>
            </div>
          </div>
          {!outroEsporte && (adaptadas.length > 0 || form.adapted_class) && (
            <div className="mt-4">
              <AdaptedClassField options={adaptadas} value={form.adapted_class} label={form.adapted_class_label} onChange={(id, label) => setForm((f) => ({ ...f, adapted_class: id, adapted_class_label: label }))} />
            </div>
          )}
        </V2Surface>

        <V2Surface className="p-5 sm:p-6">
          <div className="flex items-center gap-2 mb-4 text-ink font-bold"><Ticket className="h-4 w-4" /> {t('Vagas e Ingresso')}</div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <label className="text-2xs font-bold uppercase tracking-widest text-gray-500 flex justify-between">
                <span>{t('Vagas (inscrições /')} {form.team_enabled ? t('equipes') : (form.format === MODALITY_FORMAT.SINGLES ? t('atletas') : t('duplas'))})</span>
                <label className="flex items-center gap-1.5 text-xs normal-case tracking-normal">
                  <input type="checkbox" checked={form.has_unlimited_entries} onChange={(e) => set('has_unlimited_entries', e.target.checked)} />
                  {t('Sem limite')}
                </label>
              </label>
              <V2NumberInput min={2} max={MAX_REGISTRATIONS_PER_MODALITY} value={form.max_entries} onChange={(e) => set('max_entries', e.target.value)} disabled={form.has_unlimited_entries} rotulo={t('Vagas')} />
            </div>
            {modalityPriceView(sacola, { id: editingModality?.id, team_config: form.team_enabled || null }).kind === 'bag' ? (
              <div className="space-y-2">
                <div className="text-2xs font-bold uppercase tracking-widest text-gray-500">{t('Valor da inscrição')}</div>
                <p className="rounded-2xl border border-gray-200 bg-paper px-4 py-3 text-sm text-gray-600">
                  {t('Este torneio cobra pelo número de inscrições: o valor sai da tabela da sacola, na aba Financeiro.')}
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                <label className="text-2xs font-bold uppercase tracking-widest text-gray-500">{t('Valor da inscrição (R$)')}</label>
                <NumberInput type="number" min="0" step="0.01" value={form.entry_fee_brl} onChange={(e) => set('entry_fee_brl', e.target.value)} className="w-full rounded-2xl border border-gray-200 bg-paper px-4 py-3 text-sm text-ink outline-none focus-visible:ring-4 focus-visible:ring-acid/30" />
              </div>
            )}
          </div>
        </V2Surface>

        <V2Surface className="p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-bold text-ink flex items-center gap-2"><Layers className="h-4 w-4" /> {t('Formato da Competição')}</h3>
          </div>
          {padroesOn && (
            <Suspense fallback={null}>
              <FormatRuleField
                tournament={tournament}
                modality={{ format: form.format, team_config: form.team_enabled && !outroEsporte ? form.team_config : null, sport: esporte }}
                value={form.format_rule}
                activeCount={inscritosAtivos}
                tournamentDefault={padraoDoTorneio}
                onChoose={chooseFormatRule}
              />
              <div className="mb-5">
                <MinimumPlanField
                  modality={{
                    id: editingModality?.id, format: form.format, sport: esporte,
                    team_config: form.team_enabled && !outroEsporte ? form.team_config : null,
                    gender_category: form.gender_category, age_category: form.age_category,
                  }}
                  modalities={modalities.filter((m) => !isModalityClosed(m))}
                  value={form.minimum_plan}
                  patternMinimum={seguindoPadrao ? form.format_rule.snapshot?.minimum : null}
                  onChange={(plano) => set('minimum_plan', plano)}
                />
              </div>
            </Suspense>
          )}
          {seguindoPadrao ? null : multiPhaseEnabled && isStageBuilt(form.phases) ? (
            <StageBuilderEditor
              tournament={tournament}
              sport={esporte}
              format={form.format}
              stages={form.phases}
              onChange={(phases) => set('phases', phases)}
              unit={form.team_enabled ? 'equipes' : 'atletas'}
              expected={form.has_unlimited_entries ? null : Number(form.max_entries) || null}
            />
          ) : multiPhaseEnabled ? (
            <div className="space-y-3">
            {etapasOn && (
              <StageBuilderOffer
                modalityId={editingModality?.id || null}
                onConvert={() => set('phases', toStageBuilt(form.phases, {
                  expected: form.has_unlimited_entries ? undefined : Number(form.max_entries) || undefined,
                }))}
              />
            )}
            <PhasesEditor
              tournament={tournament}
              sport={esporte}
              format={form.format}
              phases={form.phases}
              onChange={(phases) => set('phases', phases)}
              unit={form.team_enabled ? 'equipes' : 'atletas'}
            />
            </div>
          ) : (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-2">
                  <label className="text-2xs font-bold uppercase tracking-widest text-gray-500">{t('Modelo da chave')}</label>
                  <select value={form.stage_type} onChange={(e) => setStageType(e.target.value)} className="w-full rounded-2xl border border-gray-200 bg-paper px-4 py-3 text-sm text-ink outline-none focus-visible:ring-4 focus-visible:ring-acid/30">
                    {Object.entries(stageOptions).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </div>
                {form.stage_type === TOURNAMENT_STAGE_TYPE.GROUPS && (
                  <div className="space-y-2">
                    <label className="text-2xs font-bold uppercase tracking-widest text-gray-500">{t('Qtd. de grupos')}</label>
                    <V2NumberInput min={2} max={16} value={form.group_count} onChange={(e) => set('group_count', e.target.value)} rotulo={t('Qtd. de grupos')} />
                    <p className="text-2xs leading-relaxed text-gray-500">{t('Os atletas são sorteados e divididos entre os grupos; cada grupo tem seus próprios jogos e sua própria classificação.')}</p>
                  </div>
                )}
                {[TOURNAMENT_STAGE_TYPE.SINGLE_ELIMINATION, TOURNAMENT_STAGE_TYPE.DOUBLE_ELIMINATION, TOURNAMENT_STAGE_TYPE.TWO_STAGE].includes(form.stage_type) && (
                  <div className="space-y-2">
                    <label className="text-2xs font-bold uppercase tracking-widest text-gray-500">{t('Cabeças de chave (Seeds)')}</label>
                    <V2NumberInput min={0} max={32} value={form.seed_count} onChange={(e) => set('seed_count', e.target.value)} rotulo={t('Cabeças de chave (Seeds)')} />
                  </div>
                )}
              </div>
              <div className="rounded-2xl border border-gray-100 bg-paper-pure p-4">
                <StageExplanation
                  stageType={form.stage_type}
                  playerCount={PREVIEW_PLAYER_COUNT}
                  groupCount={Number(form.group_count) || 1}
                  seedCount={Number(form.seed_count) || 0}
                  qualifiersPerGroup={Number(form.qualifiers_per_group ?? 2)}
                  legs={Number(form.round_robin_legs) === 2 ? 2 : 1}
                  previewMode
                />
              </div>
            </div>
          )}
          {!outroEsporte && <DuprSubmitChoice
            id="modalidade-dupr"
            className="mt-5 border-t border-gray-100 pt-4"
            bucket={modalityDuprBucket(form)}
            value={form.dupr_submit}
            disabled={saving}
            onChange={(v) => set('dupr_submit', v)}
          />}
        </V2Surface>

        <V2Surface className="p-5 sm:p-6">
          <div className="flex items-center gap-2 mb-4 text-ink font-bold"><CalendarClock className="h-4 w-4" /> {t('Horário e Quadras (Opcional)')}</div>
          <p className="mb-4 text-sm text-gray-500">{t('Se preenchido, os jogos gerados calcularão automaticamente sua estimativa de horário e distribuição nas quadras.')}</p>
          <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-5">
            <div className="space-y-2 md:col-span-1">
              <label className="text-2xs font-bold uppercase tracking-widest text-gray-500">{t('Data Base')}</label>
              <input type="date" value={form.play_date} onChange={(e) => set('play_date', e.target.value)} className="w-full rounded-2xl border border-gray-200 bg-paper px-4 py-3 text-sm text-ink outline-none focus-visible:ring-4 focus-visible:ring-acid/30" />
            </div>
            <div className="space-y-2 md:col-span-1">
              <label className="text-2xs font-bold uppercase tracking-widest text-gray-500">{t('Início')}</label>
              <input type="time" value={form.play_start_time} onChange={(e) => set('play_start_time', e.target.value)} className="w-full rounded-2xl border border-gray-200 bg-paper px-4 py-3 text-sm text-ink outline-none focus-visible:ring-4 focus-visible:ring-acid/30" />
            </div>
            <div className="space-y-2 md:col-span-1">
              <label className="text-2xs font-bold uppercase tracking-widest text-gray-500">{t('Fim (Teto)')}</label>
              <input type="time" value={form.play_end_time} onChange={(e) => set('play_end_time', e.target.value)} className="w-full rounded-2xl border border-gray-200 bg-paper px-4 py-3 text-sm text-ink outline-none focus-visible:ring-4 focus-visible:ring-acid/30" />
            </div>
            <div className="space-y-2 md:col-span-1">
              <label className="text-2xs font-bold uppercase tracking-widest text-gray-500">{t('Quadras')}</label>
              {/* Com os números do local, a contagem é a da lista: os dois nunca divergem. */}
              <NumberInput type="number" min="1" max={MAX_COURT_COUNT} value={numerosDoForm ? numerosDoForm.length : form.court_count} disabled={Boolean(numerosDoForm)} onChange={(e) => set('court_count', e.target.value)} className="w-full rounded-2xl border border-gray-200 bg-paper px-4 py-3 text-sm text-ink outline-none focus-visible:ring-4 focus-visible:ring-acid/30 disabled:text-gray-500" />
            </div>
            <div className="space-y-2 md:col-span-1">
              <label className="text-2xs font-bold uppercase tracking-widest text-gray-500">{t('Min/Jogo')}</label>
              <NumberInput type="number" min="10" max="180" step="5" value={form.match_duration_minutes} onChange={(e) => set('match_duration_minutes', e.target.value)} className="w-full rounded-2xl border border-gray-200 bg-paper px-4 py-3 text-sm text-ink outline-none focus-visible:ring-4 focus-visible:ring-acid/30" />
            </div>
          </div>
          <div className="mt-4">
            <ModalityCourtsField
              value={form.court_numbers_text}
              onChange={(v) => set('court_numbers_text', v)}
              form={{ ...form, id: editingModality?.id, court_count: Number(form.court_count) || DEFAULT_COURT_COUNT }}
              others={modalities.filter((m) => m.id !== editingModality?.id)}
              tournament={tournament}
            />
          </div>
        </V2Surface>

        <V2Surface className="p-5 sm:p-6">
          <label htmlFor="modalidade-observacoes" className="flex items-center gap-2 mb-4 text-ink font-bold"><BookOpen className="h-4 w-4" /> {t('Instruções (Opcional)')}</label>
          <CompetitionTextField id="modalidade-observacoes" rows={4} maxLength={MODALITY_NOTES_MAX} value={form.notes} onChange={(v) => set('notes', v)} placeholder={t('Recomendações visíveis para os atletas na aba Informações desta modalidade.')} />
        </V2Surface>

        <div className="flex justify-end gap-3 pt-4 border-t border-gray-100">
          <V2Button variant="ghost" onClick={closeDialog} disabled={saving}>{t('Cancelar')}</V2Button>
          <V2Button onClick={handleSave} disabled={saving}>{saving ? t('Salvando…') : t('Salvar modalidade')}</V2Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-gray-500">{t('Defina as categorias, perfis, regras e horários de cada bloco de jogos.')}</p>
        {isAdmin && (
          <div className="flex flex-wrap justify-end gap-2">
            {podeSugerir && (
              <V2Button type="button" size="sm" variant="secondary" onClick={() => setPlanner(true)} data-dica="torneio-sugerir-modalidades">
                <Sparkles className="h-4 w-4" aria-hidden="true" /> {t('Sugerir modalidades')}
              </V2Button>
            )}
            {podeGerar && (
              <V2Button type="button" size="sm" variant="secondary" onClick={() => setGerar(true)} data-dica="torneio-gerar-modalidades">
                <Wand2 className="h-4 w-4" aria-hidden="true" /> {t('Gerar modalidades')}
              </V2Button>
            )}
            <V2Button type="button" size="sm" onClick={openCreate}><Plus className="h-4 w-4" /> {t('Nova modalidade')}</V2Button>
          </div>
        )}
      </div>
      {podeGerar && gerar && (
        <Suspense fallback={null}>
          <GenerateModalitiesDialog tournament={tournament} lists={lists} modalities={modalities} open={gerar} onOpenChange={setGerar} />
        </Suspense>
      )}
      {podeSugerir && planner && (
        <Suspense fallback={null}>
          <TournamentPlannerDialog tournament={tournament} open={planner} onOpenChange={setPlanner} />
        </Suspense>
      )}

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {[1, 2].map((i) => <div key={i} className="h-32 animate-pulse rounded-4xl bg-gray-100" />)}
        </div>
      ) : falhouModalidades ? (
        /* ⚠️ "Comece criando a primeira modalidade" numa falha convida quem
           organiza a CRIAR UMA MODALIDADE DUPLICADA, com inscrições abertas. */
        <V2ErrorState
          title={t('As modalidades não carregaram')}
          description={t('Nenhuma modalidade foi perdida — o que falhou foi a consulta.')}
          onRetry={() => recarregarModalidades()}
        />
      ) : modalities.length === 0 ? (
        <V2EmptyState icon={Layers} title={t('Nenhuma modalidade')} description={t('Comece criando a primeira modalidade para abrir inscrições.')} />
      ) : (
        <div className="space-y-4">
        {isAdmin && <ModalityCourtConflicts modalities={modalities} tournament={tournament} />}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {modalities.map((m) => (
            <V2Surface key={m.id} className="flex flex-col p-5 sm:p-6">
              <div className="flex flex-col justify-between flex-1">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5 mb-2">
                    <SportBadges sports={[sportOf(m)]} />
                    <V2Badge tone={m.team_config ? 'acid' : 'neutral'}>{m.team_config ? t('Equipes') : MODALITY_FORMAT_LABELS[m.format]}</V2Badge>
                    <V2Badge tone="neutral">{modalityLevelLabel(m)}</V2Badge>
                    <V2Badge tone="neutral">{GENDER_CATEGORY_LABELS[m.gender_category]}</V2Badge>
                    <AdaptedModalityBadge tournament={tournament} modality={m} canCheck={isAdmin} />
                  </div>
                  <h4 className="font-display text-lg font-bold text-ink">{m.name}</h4>
                  <ModalityClosedNote modality={m} className="mt-2" />
                  {padroesOn && m.format_rule && (
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-gray-500">
                      <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                      {m.format_rule.from_tournament
                        ? t('Segue o padrão do torneio “{nome}”', { nome: m.format_rule.name || t('Padrão') })
                        : t('Segue o padrão “{nome}”', { nome: m.format_rule.name || t('Padrão') })}
                    </p>
                  )}
                  <div className="mt-2 space-y-1">
                    <div className="text-sm text-gray-600">
                      <span className="font-semibold text-ink">
                        {hasUnlimitedEntries(m.max_entries) ? t('Ilimitado') : t('{max_entries} vagas', { max_entries: m.max_entries })}
                      </span>
                      <ModalityPriceText view={modalityPriceView(sacola, m)} />
                    </div>
                    <div className="text-sm text-gray-600">
                      {(m.stages?.length || 0) > 1
                        ? t('{n} fases: {v2}', { n: m.stages.length, v2: m.stages.map((s) => TOURNAMENT_STAGE_TYPE_LABELS[s.type] || '—').join(' → ') })
                        : t('Fase: {v1}', { v1: TOURNAMENT_STAGE_TYPE_LABELS[m.stages?.[0]?.type] || '—' })}
                    </div>
                    <div className="text-xs text-gray-500 mt-1 leading-5">
                      {m.court_count || DEFAULT_COURT_COUNT} {t('quadra(s) ·')} {m.match_duration_minutes || DEFAULT_MATCH_DURATION_MINUTES} {t('min/jogo')}
                      {m.play_start_time ? ` · ${m.play_start_time}` : ''}
                      {m.play_start_time && m.play_end_time ? `–${m.play_end_time}` : ''}
                      {m.play_date ? ` · ${m.play_date}` : ''}
                    </div>
                    <ModalityCourtsBadge modality={m} />
                    {Array.isArray(m.stages) && m.stages.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {m.stages.map((stage, index) => (
                          <V2Badge key={`${m.id}-${index}`} tone="neutral" className="px-2 py-0.5 text-2xs">
                            {t('Fase')} {index + 1}: {formatScoringSummary(resolveStageScoringConfig(m, tournament, index))}
                          </V2Badge>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                {isAdmin && (
                  <div className="flex gap-2 mt-4 pt-4 border-t border-gray-100">
                    <V2Button variant="ghost" size="sm" onClick={() => openEdit(m)}><Pencil className="h-3.5 w-3.5" /> {t('Editar')}</V2Button>
                    <V2Button variant="ghost" size="sm" onClick={() => setDeleteTarget(m)} className="text-red-500 hover:bg-red-50 hover:text-red-600"><Trash2 className="h-3.5 w-3.5" /> {t('Remover')}</V2Button>
                  </div>
                )}
              </div>
            </V2Surface>
          ))}
        </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title={t('Excluir modalidade')}
        description={t('Atenção: inscrições, jogos e resultados atrelados a esta modalidade serão removidos e o processo é irreversível.')}
        confirmLabel={t('Excluir')}
        destructive
        loading={deleteMutation.isPending}
        onConfirm={handleDelete}
      />
    </div>
  );
}
/** O valor no cartão da modalidade: nada quando a sacola cobra pela contagem (docs/64 §5). */
function ModalityPriceText({ view }) {
  if (view.kind === 'bag') return null;
  return <>{' · '}{view.kind === 'fee' ? formatBrlCents(view.cents) : t('Gratuita')}</>;
}
