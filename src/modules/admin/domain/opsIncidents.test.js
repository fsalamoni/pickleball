import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { GRAVIDADE_META, INTERRUPTOR_META, ordenarOcorrencias, contarUrgentes } from './opsIncidents';

const require = createRequire(import.meta.url);
const ops = require('../../../../functions/ops.js');

describe('ocorrências no painel', () => {
  it('interruptores e gravidades são os mesmos do servidor', () => {
    expect(Object.keys(INTERRUPTOR_META).sort()).toEqual([...ops.INTERRUPTORES].sort());
    expect(Object.keys(GRAVIDADE_META)).toEqual(ops.GRAVIDADES);
  });

  it('ordena por gravidade e depois pela mais recente', () => {
    const l = ordenarOcorrencias([
      { id: 'a', gravidade: 'P3', last_ms: 9 },
      { id: 'b', gravidade: 'P1', last_ms: 1 },
      { id: 'c', gravidade: 'P2', last_ms: 2 },
      { id: 'd', gravidade: 'P2', last_ms: 5 },
    ]);
    expect(l.map((o) => o.id)).toEqual(['b', 'd', 'c', 'a']);
    expect(contarUrgentes(l)).toBe(3);
  });
});
