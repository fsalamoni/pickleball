/**
 * MONTAGEM POR ETAPAS — o que o EDITOR faz com a lista de etapas (docs/26 §32).
 *
 * Toda operação recebe a lista `stages[]` e devolve uma lista NOVA. Quem
 * insere ou tira uma etapa ou um jogo também corrige as origens que apontam
 * para eles (`stage` é índice e `game` é posição): nenhuma ligação fica
 * apontando para a etapa errada calada.
 *
 * Mexer à mão num jogo desliga a ligação automática daquela rodada
 * (`auto_links: false`) — o sorteio não refaz o que o admin escreveu.
 *
 * PURO. Sem React, sem Firebase.
 */
import { t, tk } from '@/core/i18n';
import {
  MAX_STAGES_PER_MODALITY, PHASE_DIVISION_MODE, STAGE_TYPES_BY_FORMAT,
  TOURNAMENT_STAGE_TYPE as T, TOURNAMENT_STAGE_TYPE_LABELS,
} from './constants.js';
import { normalizePhase, normalizePhases, plannedGroupCount } from './phases.js';
import {
  KNOCKOUT_ROUND, MAX_SLOTS_PER_ROUND, SOURCE_KIND, normalizeSource,
} from './stageBuilderConfig.js';
import {
  describeSource, eliminationFromFeeder, gameNumbers, knownGroupCount, linkFromPrevious,
} from './stageBuilder.js';

const isKo = (s) => s?.type === KNOCKOUT_ROUND;
const comEtapa = (src) => src && src.kind !== SOURCE_KIND.SEED && src.kind !== SOURCE_KIND.PICK;

/* -------------------------------------------------------------------------- */
/* Tipos                                                                      */
/* -------------------------------------------------------------------------- */

const PRINCIPAIS = [T.GROUPS, KNOCKOUT_ROUND, T.AMERICANO];
const MAIS = [T.SWISS, T.MEXICANO, T.DOUBLE_KNOCKOUT, T.AMERICANO_ETAPAS];

/** Os nomes curtos da lista de escolha do editor. */
const NOMES = {
  [T.GROUPS]: tk('Grupos'),
  [KNOCKOUT_ROUND]: tk('Mata-mata (uma rodada)'),
  [T.AMERICANO]: tk('Americano (rotação)'),
};

export function stageTypeLabel(type) {
  return t(NOMES[type] || TOURNAMENT_STAGE_TYPE_LABELS[type] || type);
}

/**
 * A lista de escolha: os três tipos principais e "Mais formatos". O tipo que
 * a etapa JÁ tem entra sempre (escolher tira opção, nunca o que está gravado).
 * Pontos corridos são "Grupos" com um grupo só.
 */
export function stageTypeChoices(format, current) {
  const compat = new Set([...(STAGE_TYPES_BY_FORMAT[format] || []), KNOCKOUT_ROUND]);
  const main = PRINCIPAIS.filter((k) => compat.has(k));
  const more = MAIS.filter((k) => compat.has(k));
  if (current && !main.includes(current) && !more.includes(current)) more.push(current);
  return { main, more };
}

/* -------------------------------------------------------------------------- */
/* Fases                                                                      */
/* -------------------------------------------------------------------------- */

const faseDe = (s, i) => (Number(s?.phase_no) >= 1 ? Number(s.phase_no) : i + 1);

/** As fases na ordem: `{ no, name, indices }` (etapas seguidas da mesma fase). */
export function phasesOf(stages) {
  const out = [];
  (stages || []).forEach((s, i) => {
    const no = faseDe(s, i);
    const ult = out[out.length - 1];
    if (ult && ult.no === no) ult.indices.push(i);
    else out.push({ no, name: s?.phase_name || '', indices: [i] });
  });
  return out;
}

/** Fases numeradas 1, 2, 3… na ordem em que aparecem. */
function renumerar(stages) {
  const mapa = new Map();
  return stages.map((s, i) => {
    const no = faseDe(s, i);
    if (!mapa.has(no)) mapa.set(no, mapa.size + 1);
    return { ...s, phase_no: mapa.get(no) };
  });
}

/** Uma etapa nova do tipo pedido, já na fase. */
export function newStage(type, { phaseNo = 1, phaseName = '', isFirst = false } = {}) {
  const fase = { phase_no: phaseNo, ...(phaseName ? { phase_name: phaseName } : {}) };
  if (type === KNOCKOUT_ROUND) {
    return normalizePhase({ type, ...fase, slots: [{ a: null, b: null }], auto_links: false }, { isFirst });
  }
  // Grupos nascem com 2 grupos: o número conhecido deixa ligar a eliminatória.
  const grupos = type === T.GROUPS ? { division_mode: PHASE_DIVISION_MODE.GROUP_COUNT, group_count: 2 } : {};
  return normalizePhase({ type, ...fase, ...grupos, scoring_override: {} }, { isFirst });
}

/* -------------------------------------------------------------------------- */
/* Índices: inserir e tirar sem quebrar as ligações                           */
/* -------------------------------------------------------------------------- */

/** Passa `fn` em toda origem de todo jogo. `fn` devolve a origem nova (ou `null`). */
function remapear(stages, fn) {
  return stages.map((s) => (isKo(s)
    ? { ...s, slots: (s.slots || []).map((slot) => ({ ...slot, a: fn(normalizeSource(slot?.a)), b: fn(normalizeSource(slot?.b)) })) }
    : s));
}

/** Insere a etapa na posição `at`; quem apontava para `at` em diante anda uma casa. */
export function insertStage(stages, at, stage) {
  const list = stages || [];
  if (list.length >= MAX_STAGES_PER_MODALITY) return list;
  const pos = Math.max(0, Math.min(list.length, at));
  const ajustadas = remapear(list, (src) => (comEtapa(src) && src.stage >= pos ? { ...src, stage: src.stage + 1 } : src));
  return [...ajustadas.slice(0, pos), stage, ...ajustadas.slice(pos)];
}

/** Tira a etapa; quem apontava para ela fica "a definir". */
export function removeStage(stages, at) {
  const list = stages || [];
  if (at < 0 || at >= list.length) return list;
  const ajustadas = remapear(list, (src) => {
    if (!comEtapa(src)) return src;
    if (src.stage === at) return null;
    return src.stage > at ? { ...src, stage: src.stage - 1 } : src;
  });
  return renumerar(ajustadas.filter((_, i) => i !== at));
}

/** Acrescenta uma fase nova no fim, com uma etapa. */
export function addPhase(stages, type) {
  const list = stages || [];
  const no = Math.max(0, ...list.map(faseDe)) + 1;
  return insertStage(list, list.length, newStage(type, { phaseNo: no, isFirst: list.length === 0 }));
}

/** Acrescenta uma etapa no fim da fase `no`. */
export function addStageToPhase(stages, no, type) {
  const list = stages || [];
  const fase = phasesOf(list).find((f) => f.no === no);
  if (!fase) return addPhase(list, type);
  const at = fase.indices[fase.indices.length - 1] + 1;
  return insertStage(list, at, newStage(type, { phaseNo: no, phaseName: fase.name, isFirst: at === 0 }));
}

/** Tira a fase inteira. */
export function removePhase(stages, no) {
  const fase = phasesOf(stages).find((f) => f.no === no);
  if (!fase) return stages;
  return [...fase.indices].reverse().reduce((acc, i) => removeStage(acc, i), stages);
}

/** O nome da fase vale para todas as etapas dela. */
export function setPhaseName(stages, no, name) {
  const limpo = String(name || '').slice(0, 60);
  return (stages || []).map((s, i) => {
    if (faseDe(s, i) !== no) return s;
    const { phase_name: _antigo, ...resto } = s;
    return limpo.trim() ? { ...resto, phase_name: limpo } : resto;
  });
}

/** Troca o tipo da etapa (as ligações que apontavam para ela deixam de valer). */
export function setStageType(stages, at, type) {
  const list = stages || [];
  const atual = list[at];
  if (!atual || atual.type === type) return list;
  const nova = newStage(type, { phaseNo: faseDe(atual, at), phaseName: atual.phase_name, isFirst: at === 0 });
  const comNome = atual.name ? { ...nova, name: atual.name } : nova;
  const soltas = remapear(list, (src) => (comEtapa(src) && src.stage === at ? null : src));
  return soltas.map((s, i) => (i === at ? comNome : s));
}

/* -------------------------------------------------------------------------- */
/* Quantos chegam a cada etapa (estimativa para montar e conferir)            */
/* -------------------------------------------------------------------------- */

/**
 * Quantos grupos a etapa deve ter com `expected` inscritos no torneio. É só a
 * estimativa do editor: no sorteio vale o número real.
 */
export function estimatedGroupCounts(stages, expected) {
  const out = {};
  let n = Math.max(0, Math.floor(Number(expected)) || 0);
  (stages || []).forEach((s, i) => {
    if (isKo(s)) return;
    const g = knownGroupCount(s) ?? plannedGroupCount(normalizePhase(s), n);
    out[i] = g;
    const por = Math.max(0, Number(s.qualifiers_per_group) || 0);
    n = Math.min(n, g * por + Math.max(0, Number(s.wildcard_slots) || 0));
  });
  return out;
}

/* -------------------------------------------------------------------------- */
/* Eliminatória e ligações automáticas                                        */
/* -------------------------------------------------------------------------- */

/** O placar de cada rodada removida volta na rodada de mesma distância da final. */
function comPlacarDe(antigas, novas) {
  return novas.map((s, k) => {
    const velha = antigas[antigas.length - novas.length + k] || antigas[antigas.length - 1];
    const placar = velha?.scoring_override && Object.keys(velha.scoring_override).length
      ? { scoring_override: velha.scoring_override }
      : {};
    return normalizePhase({ ...s, ...placar });
  });
}

/**
 * "Montar eliminatória completa": troca as rodadas de mata-mata do fim por
 * uma chave inteira, até a final, ligada à última etapa que não é mata-mata
 * (ou aos cabeças, quando o mata-mata é a 1ª etapa).
 *
 * @param {object[]} stages
 * @param {{ thirdPlace?: boolean, expected?: number }} [opts]
 * @returns {{ stages: object[], issue: string|null }}
 */
export function buildFullElimination(stages, opts = {}) {
  const list = stages || [];
  let fim = list.length;
  while (fim > 0 && isKo(list[fim - 1])) fim -= 1;
  const base = list.slice(0, fim);
  const antigas = list.slice(fim);
  const f = base.length - 1;
  const terceiro = opts.thirdPlace ?? antigas.some((s) => (s.slots || []).some((x) => x?.third_place));
  const phaseNo = f >= 0 ? faseDe(base[f], f) + 1 : 1;
  const nomeFase = antigas[0]?.phase_name || t('Eliminatória');
  const { stages: rodadas, issue } = eliminationFromFeeder({
    feeder: f >= 0 ? base[f] : null,
    feederIndex: f,
    // No sorteio vale o número REAL de grupos (`opts.groupCount`).
    groupCount: f >= 0 ? (opts.groupCount ?? estimatedGroupCounts(base, opts.expected)[f]) : null,
    entrants: opts.expected,
    startIndex: base.length,
    thirdPlace: terceiro,
    phaseNo,
    phaseName: nomeFase,
  });
  if (issue) return { stages: list, issue };
  if (base.length + rodadas.length > MAX_STAGES_PER_MODALITY) {
    return { stages: list, issue: t('A chave passaria de {n} etapas por modalidade.', { n: MAX_STAGES_PER_MODALITY }) };
  }
  return { stages: renumerar([...base, ...comPlacarDe(antigas, rodadas)]), issue: null };
}

/**
 * Mudou a etapa que alimenta o mata-mata (grupos, classificados): as rodadas
 * ligadas automaticamente são refeitas pela mesma regra. Os nomes que o admin
 * deu às rodadas ficam quando o número de rodadas não muda. Se alguma rodada
 * foi mexida à mão (`auto_links: false`), nada é tocado.
 */
export function refreshAutoRounds(stages, { expected, groupCount, koFirst = false } = {}) {
  const list = stages || [];
  let fim = list.length;
  while (fim > 0 && isKo(list[fim - 1])) fim -= 1;
  const antigas = list.slice(fim);
  // `koFirst`: o mata-mata é a 1ª etapa e o sorteio sabe quantos cabeças há.
  if ((fim === 0 && !koFirst) || antigas.length === 0 || antigas.some((s) => s.auto_links === false)) return list;
  const { stages: novas, issue } = buildFullElimination(list, { expected, groupCount });
  if (issue) return list;
  if (novas.length - fim !== antigas.length) return novas;
  return novas.map((s, i) => (i < fim || !antigas[i - fim].name ? s : { ...s, name: antigas[i - fim].name }));
}

/** O número do jogo (J1, J2…) de um jogo de uma rodada, na numeração do torneio. */
export function gameNumberOf(stages, at, game) {
  return gameNumbers(stages || []).get(`${at}:${game}`) ?? null;
}

/** "Ligar à rodada anterior": vencedor do J1 × vencedor do J2… */
export function relinkRound(stages, at) {
  const list = stages || [];
  const atual = list[at];
  const ant = list[at - 1];
  if (!isKo(atual) || !isKo(ant)) return list;
  const terceiro = (atual.slots || []).some((x) => x?.third_place);
  const slots = linkFromPrevious(ant, at - 1, { thirdPlace: terceiro });
  return list.map((s, i) => (i === at ? { ...s, slots, auto_links: true } : s));
}

/* -------------------------------------------------------------------------- */
/* Jogos                                                                      */
/* -------------------------------------------------------------------------- */

const mexer = (stages, at, fn) => (stages || []).map((s, i) => (i === at && isKo(s)
  ? { ...s, slots: fn((s.slots || []).map((x) => ({ ...x }))), auto_links: false }
  : s));

export function addSlot(stages, at) {
  return mexer(stages, at, (slots) => (slots.length >= MAX_SLOTS_PER_ROUND ? slots : [...slots, { a: null, b: null }]));
}

/** Tira o jogo; quem dependia dele (vencedor/perdedor) fica "a definir". */
export function removeSlot(stages, at, game) {
  const sem = mexer(stages, at, (slots) => slots.filter((_, i) => i !== game - 1));
  return remapear(sem, (src) => {
    if (src?.kind !== SOURCE_KIND.WINNER && src?.kind !== SOURCE_KIND.LOSER) return src;
    if (src.stage !== at) return src;
    if (src.game === game) return null;
    return src.game > game ? { ...src, game: src.game - 1 } : src;
  });
}

export function setSlotSide(stages, at, game, side, src) {
  return mexer(stages, at, (slots) => slots.map((x, i) => (i === game - 1 ? { ...x, [side]: normalizeSource(src) } : x)));
}

/** Marca (ou desmarca) a final ou a disputa de 3º. Só existe UMA final. */
export function setSlotFlag(stages, at, game, flag, on) {
  let list = stages || [];
  if (flag === 'final' && on) {
    list = list.map((s) => (isKo(s) && (s.slots || []).some((x) => x?.final)
      ? { ...s, slots: s.slots.map(({ final: _f, ...x }) => x) }
      : s));
  }
  const outra = flag === 'final' ? 'third_place' : 'final';
  return mexer(list, at, (slots) => slots.map((x, i) => {
    if (i !== game - 1) return x;
    const { [flag]: _a, ...resto } = x;
    if (!on) return resto;
    const { [outra]: _b, ...limpo } = resto;
    return { ...limpo, [flag]: true };
  }));
}

/* -------------------------------------------------------------------------- */
/* De onde pode vir cada lado                                                  */
/* -------------------------------------------------------------------------- */

/** Uma chave de texto estável para a origem (valor do `<select>`). */
export function sourceKey(src) {
  const s = normalizeSource(src);
  if (!s) return '';
  return JSON.stringify(s);
}

export function sourceFromKey(key) {
  if (!key) return null;
  try { return normalizeSource(JSON.parse(key)); } catch { return null; }
}

/**
 * As origens que um lado de um jogo da etapa `at` pode ter, em grupos para o
 * `<select>`: colocações das etapas de grupos anteriores, vencedores e
 * perdedores dos jogos anteriores, cabeças (quando o mata-mata abre o
 * torneio) e "a dedo".
 *
 * @param {object[]} stages
 * @param {number} at
 * @param {{ groupCounts?: Record<number, number>, expected?: number }} [opts]
 * @returns {Array<{ label: string, options: Array<{ key: string, label: string }> }>}
 */
export function sourceOptions(stages, at, opts = {}) {
  const list = stages || [];
  const numbers = gameNumbers(list);
  const ctx = { stages: list, numbers, groupCounts: opts.groupCounts };
  const op = (src) => ({ key: sourceKey(src), label: describeSource(src, ctx) });
  const blocos = [];
  let temAlimentadora = false;
  for (let si = 0; si < at; si += 1) {
    const s = list[si];
    const nome = s.name || t('Etapa {n}', { n: si + 1 });
    if (isKo(s)) {
      const jogos = (s.slots || []).map((_, gi) => gi + 1);
      if (!jogos.length) continue;
      blocos.push({
        label: t('{etapa} — vencedores', { etapa: nome }),
        options: jogos.map((game) => op({ kind: SOURCE_KIND.WINNER, stage: si, game })),
      });
      blocos.push({
        label: t('{etapa} — perdedores', { etapa: nome }),
        options: jogos.map((game) => op({ kind: SOURCE_KIND.LOSER, stage: si, game })),
      });
      continue;
    }
    temAlimentadora = true;
    const g = knownGroupCount(s, opts.groupCounts?.[si]);
    // Até a 4ª colocação, ou até onde a etapa classifica, se for mais.
    const ate = Math.max(4, Number(s.qualifiers_per_group) || 0, Number(s.wildcard_from_position) || 0);
    if (g != null) {
      const opcoes = [];
      for (let gi = 0; gi < g; gi += 1) {
        for (let pos = 1; pos <= ate; pos += 1) opcoes.push(op({ kind: SOURCE_KIND.GROUP, stage: si, group: gi, pos }));
      }
      blocos.push({ label: t('{etapa} — colocação no grupo', { etapa: nome }), options: opcoes });
    }
    if (g == null || g > 1) {
      const n = g ?? 4;
      const opcoes = [];
      for (let pos = 1; pos <= ate; pos += 1) {
        for (let rank = 1; rank <= n; rank += 1) opcoes.push(op({ kind: SOURCE_KIND.BEST, stage: si, pos, rank }));
      }
      blocos.push({ label: t('{etapa} — melhores entre os grupos', { etapa: nome }), options: opcoes });
    }
  }
  if (!temAlimentadora) {
    const n = Math.max(2, Math.min(64, Math.floor(Number(opts.expected)) || 8));
    blocos.push({
      label: t('Cabeças de chave'),
      options: Array.from({ length: n }, (_, i) => op({ kind: SOURCE_KIND.SEED, seed: i + 1 })),
    });
  }
  blocos.push({ label: t('Outros'), options: [op({ kind: SOURCE_KIND.PICK, id: null })] });
  return blocos;
}

/* -------------------------------------------------------------------------- */
/* Converter uma modalidade antiga                                            */
/* -------------------------------------------------------------------------- */

/**
 * "Passar para a montagem por etapas": cada fase vira uma fase com uma etapa;
 * a chave inteira (`knockout`) vira as rodadas de mata-mata ligadas à fase
 * anterior. O que não dá para converter fica como está (a chave inteira
 * continua sendo montada no sorteio).
 */
export function toStageBuilt(stages, { expected } = {}) {
  let out = [];
  normalizePhases(stages).forEach((s, i) => {
    const phaseNo = i + 1;
    if (s.type === T.KNOCKOUT) {
      const { stages: comChave, issue } = buildFullElimination(out, { thirdPlace: s.third_place, expected });
      if (!issue) {
        const novas = comChave.slice(out.length).map((r) => normalizePhase({
          ...r,
          phase_no: phaseNo,
          ...(Object.keys(s.scoring_override || {}).length ? { scoring_override: s.scoring_override } : {}),
        }));
        out = [...out, ...novas];
        return;
      }
    }
    out = [...out, normalizePhase({ ...s, phase_no: phaseNo }, { isFirst: i === 0 })];
  });
  return renumerar(out);
}

/** Uma modalidade nova no editor por etapas: Fase 1 com Grupos (ou o 1º tipo aceito). */
export function initialStages(format) {
  const { main } = stageTypeChoices(format);
  const tipo = main.includes(T.GROUPS) ? T.GROUPS : main[0];
  return [newStage(tipo, { phaseNo: 1, isFirst: true })];
}
