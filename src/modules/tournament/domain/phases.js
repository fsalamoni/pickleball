/**
 * Modelo de múltiplas fases de uma modalidade.
 *
 * Uma modalidade tem um array `stages` executado em ordem. Cada fase descreve:
 *  - o FORMATO de jogo (pontos corridos, americano, mata-mata, dupla
 *    eliminação, suíço, grupos);
 *  - como os atletas são DIVIDIDOS em grupos (único, nº de grupos, ou máximo
 *    por grupo) — sempre equilibrados (ver `grouping.js`);
 *  - quem se CLASSIFICA para a fase seguinte (quantos por grupo e por qual
 *    critério: geral ou por gênero);
 *  - como os classificados ALIMENTAM a próxima fase (por grupo, fundindo
 *    grupos, ou juntando todos) e se formam DUPLAS (mista por grupo, etc.).
 *
 * Estas funções são puras: normalizam, validam e descrevem fases, sem I/O.
 * Tudo é retrocompatível com as fases simples já existentes (`{ type,
 * group_count, seed_count }`) — campos novos ganham padrões inertes.
 */

import {
  MODALITY_FORMAT,
  TOURNAMENT_STAGE_TYPE,
  STAGE_TYPES_BY_FORMAT,
  PHASE_DIVISION_MODE,
  PHASE_QUALIFIER_MODE,
  PHASE_FEED_MODE,
  PHASE_PAIRING_MODE,
  PHASE_BRACKET_SEEDING,
  MAX_STAGES_PER_MODALITY,
} from './constants.js';
import { normalizeStageScoringOverride } from './scoring.js';
import { normalizeDirectEntry } from './directEntry.js';
import { normalizeTiebreakOrder } from './tiebreak.js';
import { normalizeCrossGroupMethod } from './crossGroup.js';
import { normalizeEtapaCount, normalizeEtapaGroupSize } from './americanoEtapasConfig.js';
import { exceptionsForType } from './americanoExceptions.js';
import { KNOCKOUT_ROUND, stageBuilderFields } from './stageBuilderConfig.js';
import { compositionFields } from './groupCompositionConfig.js';
import { t } from '@/core/i18n';

/** Formatos que se dividem naturalmente em grupos paralelos. */
const GROUPED_FORMATS = new Set([
  TOURNAMENT_STAGE_TYPE.ROUND_ROBIN,
  TOURNAMENT_STAGE_TYPE.AMERICANO,
  TOURNAMENT_STAGE_TYPE.GROUPS,
]);

/** Formatos de chave (eliminatórios): jogam todos numa só chave. */
export const BRACKET_FORMATS = new Set([
  TOURNAMENT_STAGE_TYPE.KNOCKOUT,
  TOURNAMENT_STAGE_TYPE.DOUBLE_KNOCKOUT,
]);

/** Um formato suporta divisão em vários grupos? */
export function supportsGroups(stageType) {
  return GROUPED_FORMATS.has(stageType);
}

/**
 * Normaliza uma fase, preenchendo os campos novos com padrões seguros e
 * mantendo compatibilidade com o formato antigo.
 *
 * @param {object} raw
 * @param {{ isFirst?: boolean }} [ctx]
 * @returns {object} fase normalizada
 */
export function normalizePhase(raw = {}, ctx = {}) {
  const type = raw.type || TOURNAMENT_STAGE_TYPE.ROUND_ROBIN;
  const isGrouped = supportsGroups(type);
  // Americano em etapas: SEMPRE em grupos (refeitos a cada etapa), do tamanho
  // escolhido (4, 5, 8 ou 9 — os que fecham um Americano). Nunca "grupo
  // único": a rotina que limpa marcas de grupo das fases de grupo único
  // apagaria a etapa de cada jogo.
  const isEtapas = type === TOURNAMENT_STAGE_TYPE.AMERICANO_ETAPAS;

  // Modo de divisão: herda do legado (group_count > 1 → por nº de grupos).
  let divisionMode = raw.division_mode;
  if (!divisionMode) {
    if (!isGrouped) divisionMode = PHASE_DIVISION_MODE.SINGLE;
    else if (Number(raw.group_count) > 1) divisionMode = PHASE_DIVISION_MODE.GROUP_COUNT;
    else divisionMode = PHASE_DIVISION_MODE.SINGLE;
  }
  if (!isGrouped) divisionMode = PHASE_DIVISION_MODE.SINGLE;
  if (isEtapas) divisionMode = PHASE_DIVISION_MODE.MAX_PER_GROUP;

  const groupCount = Math.max(1, Math.floor(Number(raw.group_count)) || 1);
  const maxPerGroup = isEtapas
    ? normalizeEtapaGroupSize(raw.max_per_group)
    : Math.max(2, Math.floor(Number(raw.max_per_group)) || 4);

  const qualifierMode = Object.values(PHASE_QUALIFIER_MODE).includes(raw.qualifier_mode)
    ? raw.qualifier_mode
    : PHASE_QUALIFIER_MODE.OVERALL;
  // Padrão 2 classificados por grupo quando não informado (cobre o caso comum
  // de alimentar uma próxima fase — inclusive Americano, que exige ≥ 4). Um 0
  // explícito é preservado (validado adiante para fases não-finais).
  const qualifiersPerGroup = raw.qualifiers_per_group == null
    ? 2
    : Math.max(0, Math.floor(Number(raw.qualifiers_per_group)) || 0);

  // REPESCAGEM (campo ADITIVO, padrão 0): vagas extras para os melhores da
  // colocação seguinte ao corte — os "melhores terceiros" quando passam 2 por
  // grupo. Ausente ou 0 ⇒ comportamento idêntico ao de sempre, e nenhuma fase
  // já gravada muda.
  const wildcardSlots = Math.max(0, Math.floor(Number(raw.wildcard_slots)) || 0);

  // IDA E VOLTA dentro do grupo / dos pontos corridos (campo ADITIVO, padrão
  // 1 = só ida). Existe para o grupo pequeno: com 3 atletas, a ida dá 2 jogos
  // e a ida e volta dá 4.
  const legs = Math.max(1, Math.min(2, Math.floor(Number(raw.round_robin_legs)) || 1));

  // TAMANHOS MANUAIS dos grupos (campo ADITIVO, vazio ⇒ equilíbrio automático).
  // Existe porque nem toda divisão boa é equilibrada: às vezes o organizador
  // quer 6+5+5 em vez de 6+6+4, ou quer um grupo maior numa quadra coberta.
  const customSizes = Array.isArray(raw.custom_group_sizes)
    ? raw.custom_group_sizes
      .map((v) => Math.max(0, Math.floor(Number(v)) || 0))
      .filter((v) => v > 0)
    : [];

  // CLASSIFICADOS POR GRUPO, um a um (campo ADITIVO, vazio ⇒ o mesmo número
  // para todos). Com grupos de tamanhos diferentes é comum passar 2 do grupo
  // de 5 e 1 do de 3.
  const qualifiersByGroup = Array.isArray(raw.qualifiers_by_group)
    ? raw.qualifiers_by_group.map((v) => Math.max(0, Math.floor(Number(v)) || 0))
    : [];

  // De que COLOCAÇÃO saem os repescados (0 ⇒ a seguinte ao corte).
  const wildcardFrom = Math.max(0, Math.floor(Number(raw.wildcard_from_position)) || 0);

  // Critérios de desempate DENTRO do grupo e método de comparação ENTRE grupos.
  const tiebreakOrder = Array.isArray(raw.tiebreak_order) && raw.tiebreak_order.length > 0
    ? normalizeTiebreakOrder(raw.tiebreak_order)
    : [];
  const crossGroupMethod = normalizeCrossGroupMethod(raw.cross_group_method);

  // Quem entra DIRETO nesta fase, pulando as anteriores.
  const directEntry = normalizeDirectEntry(raw.direct_entry);

  const feedMode = Object.values(PHASE_FEED_MODE).includes(raw.feed_mode)
    ? raw.feed_mode
    : PHASE_FEED_MODE.POOL_ALL;
  const mergeSize = Math.max(2, Math.floor(Number(raw.merge_size)) || 2);

  const pairingMode = Object.values(PHASE_PAIRING_MODE).includes(raw.pairing_mode)
    ? raw.pairing_mode
    : PHASE_PAIRING_MODE.NONE;

  const exceptions = exceptionsForType(type, raw.exceptions);

  const bracketSeeding = Object.values(PHASE_BRACKET_SEEDING).includes(raw.bracket_seeding)
    ? raw.bracket_seeding
    : PHASE_BRACKET_SEEDING.STANDARD;

  return {
    type,
    name: raw.name || '',
    scoring_override: normalizeStageScoringOverride(raw.scoring_override || {}),
    division_mode: divisionMode,
    group_count: groupCount,
    max_per_group: maxPerGroup,
    wildcard_slots: wildcardSlots,
    wildcard_from_position: wildcardFrom,
    round_robin_legs: legs,
    custom_group_sizes: customSizes,
    qualifiers_by_group: qualifiersByGroup,
    tiebreak_order: tiebreakOrder,
    cross_group_method: crossGroupMethod,
    direct_entry: directEntry,
    seed_count: Math.max(0, Math.floor(Number(raw.seed_count)) || 0),
    // Classificação para a próxima fase (ignorado na última fase).
    qualifiers_per_group: qualifiersPerGroup,
    qualifier_mode: qualifierMode,
    // Alimentação desta fase a partir da anterior (ignorado na primeira fase).
    feed_mode: ctx.isFirst ? PHASE_FEED_MODE.POOL_ALL : feedMode,
    merge_size: mergeSize,
    pairing_mode: pairingMode,
    // Como uma fase de chave monta os confrontos a partir dos classificados.
    bracket_seeding: bracketSeeding,
    // Disputa de 3º lugar (só faz sentido em mata-mata simples).
    third_place: Boolean(raw.third_place),
    // Quantas etapas (só no Americano em etapas — nas outras fases o campo nem
    // aparece, para nenhuma modalidade ganhar um campo que não usa).
    ...(isEtapas ? { etapa_count: normalizeEtapaCount(raw.etapa_count) } : {}),
    // EXCEÇÕES À REGRA escolhidas por quem organiza (`americanoExceptions.js`,
    // `phaseExceptions.js`).
    // Só aparece quando há alguma — fase sem exceção não ganha o campo.
    ...(exceptions.length > 0 ? { exceptions } : {}),
    // MONTAGEM POR ETAPAS (docs/26 §32): a fase a que a etapa pertence e, na
    // rodada de mata-mata, os jogos com a origem de cada lado. Ausentes ⇒
    // nada muda.
    ...stageBuilderFields(raw, type),
    // DE ONDE VEM quem forma os grupos desta fase (docs/26 §34): só quando
    // foge do sorteio equilibrado de sempre.
    ...compositionFields(raw, ctx),
  };
}

/**
 * Normaliza um array de fases. Garante ao menos 1 fase e aplica os padrões de
 * primeira/última fase. Trunca ao limite de segurança.
 *
 * @param {Array<object>} stages
 * @returns {Array<object>}
 */
export function normalizePhases(stages) {
  const list = Array.isArray(stages) && stages.length > 0
    ? stages
    : [{ type: TOURNAMENT_STAGE_TYPE.ROUND_ROBIN }];
  return list
    .slice(0, MAX_STAGES_PER_MODALITY)
    .map((s, i) => normalizePhase(s, { isFirst: i === 0 }));
}

/**
 * Fábrica de uma fase padrão para um dado formato de inscrição.
 * @param {string} format MODALITY_FORMAT
 * @param {boolean} isFirst
 */
export function defaultPhase(format = MODALITY_FORMAT.DOUBLES, isFirst = true) {
  const allowed = STAGE_TYPES_BY_FORMAT[format] || [TOURNAMENT_STAGE_TYPE.ROUND_ROBIN];
  return normalizePhase({ type: allowed[0], scoring_override: {} }, { isFirst });
}

/**
 * Valida a configuração de fases de uma modalidade.
 *
 * @param {Array<object>} stages
 * @param {string} format MODALITY_FORMAT
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validatePhases(stages, format) {
  const errors = [];
  const phases = normalizePhases(stages);
  const allowed = new Set(STAGE_TYPES_BY_FORMAT[format] || []);

  phases.forEach((p, i) => {
    const human = t('Fase {v1}', { v1: i + 1 });
    // A rodada de mata-mata vale em toda inscrição; não está na lista do
    // seletor antigo de propósito (só o editor por etapas a oferece).
    if (!allowed.has(p.type) && p.type !== KNOCKOUT_ROUND) {
      errors.push(t('{human}: formato incompatível com a inscrição ({format}).', { human, format }));
    }
    if (p.division_mode === PHASE_DIVISION_MODE.GROUP_COUNT && p.group_count < 1) {
      errors.push(t('{human}: número de grupos inválido.', { human }));
    }
    if (p.division_mode === PHASE_DIVISION_MODE.MAX_PER_GROUP && p.max_per_group < 2) {
      errors.push(t('{human}: máximo por grupo deve ser ao menos 2.', { human }));
    }
    const manuais2 = Array.isArray(p.custom_group_sizes) ? p.custom_group_sizes : [];
    if (manuais2.length > 0 && manuais2.some((v) => v < 2)) {
      errors.push(t('{human}: um grupo escrito à mão ficou com menos de 2 — grupo de 1 não tem jogo.', { human }));
    }
    if (Array.isArray(p.qualifiers_by_group) && p.qualifiers_by_group.length > 0) {
      const gruposPrevistos = manuais2.length || (p.division_mode === PHASE_DIVISION_MODE.GROUP_COUNT ? p.group_count : 0);
      if (gruposPrevistos > 0 && p.qualifiers_by_group.length !== gruposPrevistos) {
        errors.push(t('{human}: a lista de classificados por grupo tem {n} número(s) para {gruposPrevistos} grupo(s).', { human, n: p.qualifiers_by_group.length, gruposPrevistos }));
      }
    }
    if (i === 0 && p.direct_entry && p.direct_entry.mode !== 'none') {
      errors.push(t('{human}: entrada direta não faz sentido na 1ª fase — todos já entram nela.', { human }));
    }

    // Toda fase, exceto a última, precisa classificar alguém.
    const isLast = i === phases.length - 1;
    if (!isLast && p.qualifiers_per_group < 1) {
      errors.push(t('{human}: defina quantos classificados avançam para a próxima fase.', { human }));
    }
    // Coerência da formação de duplas mistas.
    if (
      p.pairing_mode === PHASE_PAIRING_MODE.MIXED_BY_GROUP
      && p.qualifier_mode !== PHASE_QUALIFIER_MODE.BY_GENDER
    ) {
      errors.push(t('{human}: formar dupla mista por grupo exige classificação por gênero (M e F).', { human }));
    }
  });

  return { valid: errors.length === 0, errors };
}

/**
 * Quantidade de grupos prevista para uma fase, dado o total de atletas.
 * @param {object} phase fase normalizada
 * @param {number} total
 * @returns {number}
 */
export function plannedGroupCount(phase, total) {
  if (!supportsGroups(phase.type)) return 1;
  // Tamanhos escritos à mão mandam no número de grupos: quem escreveu
  // "6, 5, 5" pediu três grupos, e o modo de divisão não tem o que discutir.
  const manuais = Array.isArray(phase.custom_group_sizes) ? phase.custom_group_sizes : [];
  if (manuais.length > 0) {
    return Math.max(1, Math.min(Math.max(1, Math.floor(total / 2) || 1), manuais.length));
  }
  if (phase.division_mode === PHASE_DIVISION_MODE.SINGLE) return 1;
  if (phase.division_mode === PHASE_DIVISION_MODE.MAX_PER_GROUP) {
    const cap = Math.max(1, phase.max_per_group);
    return Math.max(1, Math.min(total || 1, Math.ceil((total || 0) / cap) || 1));
  }
  return Math.max(1, Math.min(total || 1, phase.group_count));
}

/**
 * IDs dos jogos que ainda carregam um marcador de grupo (`m.group`) numa fase
 * definida como GRUPO ÚNICO (`division_mode: 'single'`). São resquícios de um
 * sorteio antigo, feito quando a fase tinha vários grupos (ou com um
 * `group_count` obsoleto): devem ser limpos para alinhar os dados ao que a
 * modalidade define.
 *
 * Usa o modo DECLARADO explicitamente (`stages[i].division_mode === 'single'`),
 * não o inferido — uma fase de grupos legada sem o campo mantém seus grupos.
 * Puro e idempotente: sem marcadores obsoletos, devolve lista vazia.
 *
 * @param {Array<object>} matches jogos (com `id`, `group`, `stage_index`)
 * @param {Array<object>} stages  fases da modalidade
 * @returns {string[]} ids dos jogos cujo `group` deve ser removido
 */
export function matchesWithStaleSingleGroup(matches = [], stages = []) {
  return (Array.isArray(matches) ? matches : [])
    .filter((m) => {
      if (!m?.group) return false;
      const si = Number(m?.stage_index ?? 0);
      // A etapa de cada jogo do Americano em etapas mora no nome do grupo.
      if (stages?.[si]?.type === TOURNAMENT_STAGE_TYPE.AMERICANO_ETAPAS) return false;
      return stages?.[si]?.division_mode === PHASE_DIVISION_MODE.SINGLE;
    })
    .map((m) => m.id)
    .filter(Boolean);
}

/**
 * IDs dos documentos de grupo (`tournament_groups`) que sobraram de um sorteio
 * numa fase definida como GRUPO ÚNICO (`division_mode: 'single'`). Como o motor
 * de sorteio sempre nomeia ao menos um grupo ("Grupo A"), até uma fase de grupo
 * único grava 1 doc de grupo; a exibição já o ignora (o ranking colapsa antes de
 * lê-lo), mas o dado limpo evita metadados órfãos.
 *
 * Usa o modo DECLARADO explicitamente (`stages[i].division_mode === 'single'`),
 * não o inferido — uma fase de grupos legada sem o campo mantém seus grupos.
 * Puro e idempotente: sem docs em fase de grupo único, devolve lista vazia.
 *
 * @param {Array<object>} groupDocs docs de grupo (com `id` e `stage_index`)
 * @param {Array<object>} stages    fases da modalidade
 * @returns {string[]} ids dos docs de grupo que devem ser apagados
 */
export function groupDocsInSingleGroupStages(groupDocs = [], stages = []) {
  return (Array.isArray(groupDocs) ? groupDocs : [])
    .filter((g) => {
      const si = Number(g?.stage_index ?? 0);
      return stages?.[si]?.division_mode === PHASE_DIVISION_MODE.SINGLE;
    })
    .map((g) => g?.id)
    .filter(Boolean);
}

/**
 * A modalidade tem ao menos uma fase de GRUPO ÚNICO num formato que comporta
 * grupos (`division_mode: 'single'` numa fase de pontos corridos, americano ou
 * grupos)? Serve de porta (gate) para disparar a limpeza de resíduos de grupo
 * único ao SALVAR as fases: só faz sentido corrigir marcadores/docs de grupo em
 * formatos que se dividem em grupos — chaves (mata-mata) nunca geram esses
 * resíduos.
 *
 * Usa o modo DECLARADO explicitamente (`division_mode === 'single'`), não o
 * inferido, coerente com `matchesWithStaleSingleGroup` e
 * `groupDocsInSingleGroupStages`. Puro e idempotente.
 *
 * @param {Array<object>} stages fases da modalidade
 * @returns {boolean}
 */
export function hasSingleGroupStage(stages = []) {
  return (Array.isArray(stages) ? stages : []).some(
    (s) => supportsGroups(s?.type) && s?.division_mode === PHASE_DIVISION_MODE.SINGLE,
  );
}
