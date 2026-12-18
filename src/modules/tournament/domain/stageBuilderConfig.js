/**
 * MONTAGEM POR ETAPAS — a parte LEVE (o modelo gravado), sem dependências,
 * para `phases.js` normalizar sem puxar o resto (docs/26 §29).
 *
 * A modalidade montada por etapas continua sendo a lista `stages[]` de
 * sempre. Duas coisas são novas, ambas opcionais:
 *
 *  - toda etapa pode dizer a que FASE pertence (`phase_no`, `phase_name`) —
 *    só agrupamento para mostrar ("Fase 2 · Eliminatória");
 *  - a etapa `knockout_round` é UMA rodada de mata-mata, com os jogos
 *    (`slots`) e a ORIGEM de cada lado (`a`, `b`). É ela que permite "o 1º do
 *    Grupo A entra direto na semifinal" e "2º do A × 1º do C".
 *
 * Origens (os ids são GRAVADOS — nunca renomeie):
 *  - `group`  `{ stage, group, pos }`  o `pos`º do grupo `group` da etapa `stage`
 *  - `best`   `{ stage, pos, rank }`   o `rank`º melhor entre os `pos`º colocados
 *                                      que não foram citados um a um
 *  - `winner` `{ stage, game }`        quem venceu o jogo `game` da etapa `stage`
 *  - `loser`  `{ stage, game }`        quem perdeu (o 3º lugar)
 *  - `seed`   `{ seed }`               o cabeça nº `seed` da inscrição
 *  - `pick`   `{ id }`                 escolhido a dedo (id do inscrito; `null`
 *                                      = ainda a escolher)
 *
 * `stage` é o índice na lista `stages[]` e `game` a posição do jogo na etapa
 * (1, 2, …) — a mesma `position` do jogo gravado.
 *
 * PURO. Sem React, sem Firebase, sem import.
 */

export const KNOCKOUT_ROUND = 'knockout_round';

export const SOURCE_KIND = Object.freeze({
  GROUP: 'group',
  BEST: 'best',
  WINNER: 'winner',
  LOSER: 'loser',
  SEED: 'seed',
  PICK: 'pick',
});

/** Jogos numa rodada de mata-mata (32 avos). */
export const MAX_SLOTS_PER_ROUND = 32;

const inteiro = (v, min) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n >= min ? n : null;
};

/** Uma origem válida, ou `null`. Nunca devolve campo `undefined`. */
export function normalizeSource(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const stage = inteiro(raw.stage, 0);
  switch (raw.kind) {
    case SOURCE_KIND.GROUP: {
      const group = inteiro(raw.group, 0);
      const pos = inteiro(raw.pos, 1);
      return stage != null && group != null && pos != null ? { kind: raw.kind, stage, group, pos } : null;
    }
    case SOURCE_KIND.BEST: {
      const pos = inteiro(raw.pos, 1);
      const rank = inteiro(raw.rank, 1);
      return stage != null && pos != null && rank != null ? { kind: raw.kind, stage, pos, rank } : null;
    }
    case SOURCE_KIND.WINNER:
    case SOURCE_KIND.LOSER: {
      const game = inteiro(raw.game, 1);
      return stage != null && game != null ? { kind: raw.kind, stage, game } : null;
    }
    case SOURCE_KIND.SEED: {
      const seed = inteiro(raw.seed, 1);
      return seed != null ? { kind: raw.kind, seed } : null;
    }
    case SOURCE_KIND.PICK:
      return { kind: raw.kind, id: typeof raw.id === 'string' && raw.id ? raw.id : null };
    default:
      return null;
  }
}

/** Um jogo da rodada: os dois lados e, se for, a marca de final ou de 3º. */
export function normalizeSlot(raw = {}) {
  return {
    a: normalizeSource(raw?.a),
    b: normalizeSource(raw?.b),
    ...(raw?.final ? { final: true } : {}),
    ...(raw?.third_place ? { third_place: true } : {}),
  };
}

/**
 * Os campos da montagem por etapas de uma etapa, já limpos. Etapa sem nada
 * disso não ganha campo nenhum — modalidade antiga sai igual.
 */
export function stageBuilderFields(raw = {}, type) {
  const out = {};
  const phaseNo = inteiro(raw.phase_no, 1);
  if (phaseNo != null) out.phase_no = phaseNo;
  if (typeof raw.phase_name === 'string' && raw.phase_name.trim()) {
    out.phase_name = raw.phase_name.trim().slice(0, 60);
  }
  if (type === KNOCKOUT_ROUND) {
    out.slots = (Array.isArray(raw.slots) ? raw.slots : []).slice(0, MAX_SLOTS_PER_ROUND).map(normalizeSlot);
    // Ligação automática é o padrão: só `false` gravado desliga.
    out.auto_links = raw.auto_links !== false;
  }
  return out;
}

/** A modalidade foi montada por etapas? */
export function isStageBuilt(stages) {
  return (Array.isArray(stages) ? stages : [])
    .some((s) => s?.type === KNOCKOUT_ROUND || inteiro(s?.phase_no, 1) != null);
}
