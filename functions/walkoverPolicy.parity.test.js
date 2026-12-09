/**
 * PARIDADE cliente × servidor da regra do W.O. no ranking (docs/18 §11).
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import {
  WO_REASONS, WO_PRESETS, DEFAULT_WALKOVER_POLICY, normalizeWoReason, normalizeWalkoverPolicy, walkoverTreatment,
} from '@/modules/rating/domain/walkoverPolicy.js';

const require = createRequire(import.meta.url);
const s = require('./walkoverPolicy.js');

const casos = [
  undefined, null, {}, 'x',
  { no_show: { elo: 'half' } },
  { injury: { elo: 'none', doubles: 'none' }, other: { elo: 'bogus', doubles: 'nope' } },
  WO_PRESETS.recommended, WO_PRESETS.dupr_like,
];
const motivos = [...WO_REASONS, undefined, null, 'constructor', 'lesao'];

describe('paridade da regra do W.O.', () => {
  it('motivos, modelos e padrão iguais', () => {
    expect(s.WO_REASONS).toEqual([...WO_REASONS]);
    expect(s.WO_PRESETS).toEqual(WO_PRESETS);
    expect(s.DEFAULT_WALKOVER_POLICY).toEqual(DEFAULT_WALKOVER_POLICY);
  });

  it('normalização e tratamento iguais em todo caso', () => {
    motivos.forEach((m) => expect(s.normalizeWoReason(m)).toBe(normalizeWoReason(m)));
    casos.forEach((c) => {
      expect(s.normalizeWalkoverPolicy(c)).toEqual(normalizeWalkoverPolicy(c));
      motivos.forEach((m) => expect(s.walkoverTreatment(c, m)).toEqual(walkoverTreatment(c, m)));
    });
  });
});
