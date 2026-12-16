/**
 * O RASCUNHO do planejamento (docs/61 §12.5): o que a tela do "Sugerir
 * modalidades" guarda no servidor (`event_planner`, pela `eventManage`) e
 * como volta para a tela. Puro.
 */
import { DEFAULT_SPORT, isSport, sportField } from '@/core/domain/sports';
import { ALL_TURNS } from './planner';

/** Limites — cópia em `functions/eventPlanner.js` (paridade em `functions/eventPlanner.test.js`). */
export const PLANNER_DRAFT_LIMITS = Object.freeze({ TURNS_MAX: 3, LABEL_MAX: 40, COURTS_MAX: 30, PEOPLE_MAX: 600, EXTRAS_MAX: 60, NAME_MAX: 60, IDS_MAX: 12 });

/** O estado da tela → o rascunho que vai ao servidor. Quem é só da simulação vai em `extras`. */
export function draftFromState({ turns = [], pace, customMinutes, priorities = [], formats = [], overrides = {}, extras = [], sport, singles }) {
  return {
    // O esporte do planejamento (docs/62 §5K): pickleball não grava nada.
    ...sportField(sport),
    ...(singles ? { singles: true } : {}),
    turns: turns.map((x) => ({ id: x.id, label: x.label, start: x.start, end: x.end, courts: Number(x.courts) || 1 })),
    pace,
    custom_minutes: Number(customMinutes) || 20,
    priorities: [...priorities],
    formats: [...formats],
    overrides,
    extras: extras.map((x) => ({ id: x.id, name: x.name, include: x.include !== false, gender: x.gender || '', turn: x.turn || ALL_TURNS })),
  };
}

/** O rascunho guardado → o estado da tela (`null` quando não há nada guardado). */
export function stateFromDraft(draft) {
  if (!draft || !Array.isArray(draft.turns) || !draft.turns.length) return null;
  return {
    sport: isSport(draft.sport) ? draft.sport : DEFAULT_SPORT,
    singles: draft.singles === true,
    turns: draft.turns.map((x) => ({ ...x })),
    pace: draft.pace,
    customMinutes: String(draft.custom_minutes || 20),
    priorities: Array.isArray(draft.priorities) ? draft.priorities : [],
    formats: Array.isArray(draft.formats) ? draft.formats : [],
    overrides: draft.overrides && typeof draft.overrides === 'object' ? draft.overrides : {},
    extras: (Array.isArray(draft.extras) ? draft.extras : []).map((x) => ({ ...x, status: 'sim', level: null, extra: true })),
  };
}

/**
 * O turno de uma pessoa: o que quem organiza marcou vence; sem marca, vale o
 * que ela respondeu no convite; sem resposta, o dia todo.
 */
export function personTurn(override, answer) {
  return override?.turn ?? answer ?? ALL_TURNS;
}
