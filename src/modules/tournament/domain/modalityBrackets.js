/**
 * As CHAVES de uma modalidade, prontas para desenhar — a mesma resposta em
 * toda tela (resultados, página pública, `/p/:id`, impressão, telão, Minha
 * participação), para nenhuma desenhar diferente da outra.
 *
 * - Modalidade comum: uma chave por fase de mata-mata, com os jogos dela.
 * - Montada por etapas (docs/26 §32): UMA chave com todas as rodadas de
 *   mata-mata ligadas (`stageDiagramFromMatches`), mesmo antes de os jogos
 *   existirem — cada vaga diz de onde vem ("1º do Grupo A", "Vencedor do J2").
 *
 * PURO. Sem React, sem Firebase.
 */
import { normalizePhases } from './phases.js';
import { isKnockoutStage } from './bracketLayout.js';
import { KNOCKOUT_ROUND, isStageBuilt } from './stageBuilderConfig.js';
import { stageDiagramFromMatches } from './stageBuilder.js';

/**
 * @param {object[]} stages `modality.stages` (cru ou normalizado)
 * @param {object[]} matches todos os jogos da modalidade
 * @returns {Array<{ key: string, stageIndexes: number[], matches: object[], phase: object|null, diagram: object|null }>}
 */
export function modalityBrackets(stages, matches = []) {
  const fases = normalizePhases(stages || []);
  const lista = matches || [];
  if (isStageBuilt(stages)) {
    const ko = fases.map((f, i) => (f.type === KNOCKOUT_ROUND ? i : -1)).filter((i) => i >= 0);
    const diagram = stageDiagramFromMatches(fases, lista);
    if (!diagram) return [];
    const set = new Set(ko);
    return [{
      key: 'montado',
      stageIndexes: ko,
      matches: lista.filter((m) => set.has(Number(m.stage_index ?? 0))),
      phase: fases[ko[0]] || null,
      diagram,
    }];
  }
  const porFase = new Map();
  lista.forEach((m) => {
    const k = Number(m.stage_index ?? 0);
    if (!porFase.has(k)) porFase.set(k, []);
    porFase.get(k).push(m);
  });
  return [...porFase.entries()]
    .sort((a, b) => a[0] - b[0])
    .filter(([k, jogos]) => isKnockoutStage(fases[k] || { type: jogos[0]?.stage_type }, jogos))
    .map(([k, jogos]) => ({ key: String(k), stageIndexes: [k], matches: jogos, phase: fases[k] || null, diagram: null }));
}

/** As fases que viram chave desenhada (o resto vira lista/tabela). */
export function bracketStageSet(brackets) {
  return new Set((brackets || []).flatMap((b) => b.stageIndexes));
}
