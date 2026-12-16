/**
 * As LISTAS do torneio (faixa etária e outras) lidas por um lugar só.
 *
 * Hoje as funções só leem o catálogo da plataforma (`AGE_CATEGORY`). A frente
 * "listas do torneio" (faixas próprias, como Sub-10 e 90+) acrescenta aqui a
 * linha própria fotografada na modalidade (`age_label`/`age_min`/`age_max`):
 * quem lê a faixa de uma modalidade passa por estas funções, nunca por
 * `AGE_CATEGORY_LABELS` direto, e acompanha sozinho.
 *
 * Lógica pura.
 */
import { AGE_CATEGORY, AGE_CATEGORY_LABELS } from './constants.js';

const AGE_LIMITS = Object.freeze({
  [AGE_CATEGORY.OPEN]: { min: null, max: null },
  [AGE_CATEGORY.U19]: { min: null, max: 18 },
  [AGE_CATEGORY.A35]: { min: 35, max: null },
  [AGE_CATEGORY.A50]: { min: 50, max: null },
  [AGE_CATEGORY.A60]: { min: 60, max: null },
  [AGE_CATEGORY.A70]: { min: 70, max: null },
});

/**
 * A faixa etária da modalidade: `{ id, label, min, max }`. Sem faixa gravada,
 * vale Open. Valor desconhecido aparece como foi gravado, sem limites.
 */
export function ageCategoryOf(modality) {
  const id = modality?.age_category || AGE_CATEGORY.OPEN;
  const limites = AGE_LIMITS[id] || { min: null, max: null };
  return { id, label: AGE_CATEGORY_LABELS[id] || String(id), ...limites };
}

/** O nome da faixa etária ("Open", "Sub-19", "50+"). */
export const ageCategoryText = (modality) => ageCategoryOf(modality).label;

/** A chave para agrupar e filtrar pela faixa etária. */
export const ageCategoryKey = (modality) => ageCategoryOf(modality).id;
