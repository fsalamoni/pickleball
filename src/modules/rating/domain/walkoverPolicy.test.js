import { describe, it, expect } from 'vitest';
import {
  WO_PRESETS, normalizeWoReason, normalizeWalkoverPolicy, walkoverTreatment, matchingWoPreset,
} from './walkoverPolicy.js';

describe('regra do W.O. no ranking', () => {
  it('sem documento vale o de sempre: conta inteiro', () => {
    expect(walkoverTreatment(undefined, 'injury')).toEqual({ eloWeight: 1, doubles: true });
    expect(matchingWoPreset(undefined)).toBe('as_today');
  });

  it('motivo ausente ou desconhecido vale "outro"', () => {
    expect(normalizeWoReason(undefined)).toBe('other');
    expect(normalizeWoReason('constructor')).toBe('other');
    const p = { other: { elo: 'none', doubles: 'none' } };
    expect(walkoverTreatment(p, undefined)).toEqual({ eloWeight: 0, doubles: false });
  });

  it('modelo recomendado: não comparecer pesa metade; lesão e desistência não contam', () => {
    expect(walkoverTreatment(WO_PRESETS.recommended, 'no_show')).toEqual({ eloWeight: 0.5, doubles: true });
    expect(walkoverTreatment(WO_PRESETS.recommended, 'injury')).toEqual({ eloWeight: 0, doubles: false });
    expect(walkoverTreatment(WO_PRESETS.recommended, 'withdrawal')).toEqual({ eloWeight: 0, doubles: false });
    expect(matchingWoPreset(WO_PRESETS.recommended)).toBe('recommended');
  });

  it('valor fora da lista volta ao padrão; personalizado não casa modelo', () => {
    const p = normalizeWalkoverPolicy({ no_show: { elo: 'triple', doubles: 'none' } });
    expect(p.no_show).toEqual({ elo: 'full', doubles: 'none' });
    expect(matchingWoPreset(p)).toBeNull();
  });
});
