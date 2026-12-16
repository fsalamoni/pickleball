/**
 * "Sugerir modalidades" num torneio avulso (docs/61 §12.6): ainda não há
 * inscritos, então quem organiza diz QUANTAS pessoas espera — por categoria,
 * faixa de nível e turno — e o motor recebe pessoas de mentira com esses
 * dados. Nenhuma delas vira inscrição: o torneio nasce só com as modalidades.
 *
 * Puro — sem React, sem Firebase.
 */
import { bracketRange } from '@/core/domain/levelBrackets';
import { ALL_TURNS, LEVEL_BANDS } from './planner.js';

/** Teto por linha e no total — o motor é pensado para eventos de clube. */
export const COUNT_LIMITS = Object.freeze({ PER_ROW: 200, TOTAL: 400 });

/** O nível do meio de uma faixa oficial (2.000-2.999 → 2,5; 4.500+ → 4,75). */
export function bandMidpoint(band) {
  const r = bracketRange(band);
  if (!r) return null;
  const max = r.max ?? r.min + 0.5;
  return Math.round(((r.min + max) / 2) * 1000) / 1000;
}

/**
 * As pessoas de mentira de cada linha.
 *
 * `bands` (outro esporte, docs/62 §5K): quantos níveis o esporte tem — aí
 * `row.band` é a POSIÇÃO do nível e vai em `band`, sem nível de pickleball.
 *
 * @param {Array<{ gender?: 'female'|'male'|''|null, band?: string|null, turn?: string, count: number }>} rows
 * @param {{ bands?: number }} [opts]
 * @returns {Array<{ id: string, name: string, gender: string|null, level: number|null, band?: number|null, turn: string, include: true, extra: true }>}
 */
export function peopleFromCounts(rows = [], { bands = 0 } = {}) {
  const out = [];
  (rows || []).forEach((row, i) => {
    const n = Math.max(0, Math.min(COUNT_LIMITS.PER_ROW, Math.floor(Number(row?.count) || 0)));
    const gender = row?.gender === 'female' || row?.gender === 'male' ? row.gender : null;
    const level = !bands && LEVEL_BANDS.includes(row?.band) ? bandMidpoint(row.band) : null;
    const posicao = bands && row?.band !== '' && row?.band != null ? Number(row.band) : NaN;
    const band = Number.isInteger(posicao) && posicao >= 0 && posicao < bands ? posicao : null;
    for (let k = 0; k < n && out.length < COUNT_LIMITS.TOTAL; k += 1) {
      out.push({
        id: `cnt-${i}-${k}`,
        name: `#${out.length + 1}`,
        gender,
        level,
        ...(bands ? { band } : {}),
        turn: row?.turn || ALL_TURNS,
        include: true,
        extra: true,
      });
    }
  });
  return out;
}

/** Quantas pessoas as linhas somam (com os tetos). */
export const countsTotal = (rows, opts) => peopleFromCounts(rows, opts).length;
