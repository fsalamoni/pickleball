/**
 * O MODELO DO REGULAMENTO da plataforma (docs/26 §28.3): as regras do dia e o
 * texto das seções que a configuração do torneio não preenche (conduta,
 * imagem, casos omissos), escritos pelo admin em Painel admin → Torneios →
 * Modelo do regulamento (`platform_settings/tournament_regulation_model`).
 *
 * É PONTO DE PARTIDA: o torneio que ainda não tem rascunho começa com ele, e
 * ele é COPIADO no primeiro "Salvar". Mudar o modelo nunca reescreve o
 * regulamento de um torneio que já foi salvo. Puro.
 */
import { DAY_RULES_DEFAULTS } from './regulation.js';
import { DRAFT_LIMITS } from './regulationDraft.js';

/** As seções de texto livre que o modelo da plataforma pode trazer (ids gravados). */
export const MODEL_SECTIONS = Object.freeze(['conduta', 'imagem', 'alteracoes']);

const TEXTO_MAX = 160;

/** Só as chaves conhecidas; número inteiro ≥ 0, texto curto ou `null` ("não dizer nada"). */
function regrasDoDia(v) {
  const out = {};
  if (!v || typeof v !== 'object') return out;
  Object.keys(DAY_RULES_DEFAULTS).forEach((k) => {
    if (!(k in v)) return;
    const x = v[k];
    if (x === null) out[k] = null;
    else if (typeof DAY_RULES_DEFAULTS[k] === 'number' && Number.isFinite(Number(x)) && x !== '') out[k] = Math.max(0, Math.round(Number(x)));
    else if (typeof DAY_RULES_DEFAULTS[k] === 'string' && typeof x === 'string') out[k] = x.trim().slice(0, TEXTO_MAX);
  });
  return out;
}

/** O documento gravado (ou nada) → `{ day_rules, edits }`, só o que vale. */
export function normalizeRegulationModel(doc) {
  const edits = {};
  const e = doc && typeof doc.edits === 'object' ? doc.edits || {} : {};
  MODEL_SECTIONS.forEach((id) => {
    const txt = typeof e[id] === 'string' ? e[id].trim().slice(0, DRAFT_LIMITS.sectionText) : '';
    if (txt) edits[id] = txt;
  });
  return { day_rules: regrasDoDia(doc && doc.day_rules), edits };
}

/** O admin já escreveu alguma coisa? (sem nada, vale o gerado da plataforma). */
export function hasRegulationModel(model) {
  const m = normalizeRegulationModel(model);
  return Object.keys(m.day_rules).length > 0 || Object.keys(m.edits).length > 0;
}

/**
 * O rascunho de um torneio que ainda não tem nenhum: o vazio com o modelo
 * por cima (regras do dia e as seções de texto livre editadas).
 */
export function draftFromModel(empty, model) {
  const m = normalizeRegulationModel(model);
  return { ...empty, day_rules: { ...(empty.day_rules || {}), ...m.day_rules }, edits: { ...(empty.edits || {}), ...m.edits } };
}
