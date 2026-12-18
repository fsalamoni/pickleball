import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const P = require('./tournamentRegulationPolicy.js');

describe('régua do regulamento', () => {
  it('regras do dia: só as conhecidas, nos limites; vazio = não dizer nada', () => {
    expect(P.normalizeDayRules({ wo_minutes: 10, refereeing: 'finals', ball: '  Franklin  ', xpto: 1 }).value)
      .toEqual({ wo_minutes: 10, refereeing: 'finals', ball: 'Franklin' });
    expect(P.normalizeDayRules({ wo_minutes: null, ball: null }).value).toEqual({ wo_minutes: null, ball: '' });
    expect(P.normalizeDayRules({ wo_minutes: 500 }).error).toBeTruthy();
    expect(P.normalizeDayRules({ refereeing: 'robô' }).error).toBeTruthy();
  });

  it('rascunho: edição só de seção conhecida, seção própria com título e texto, externo exige o conteúdo', () => {
    const r = P.normalizeDraft({ edits: { apresentacao: ' Oi ', zz: 'fora' }, custom: [{ title: 'Uniforme', text: 'Camisa', after: 'regras' }] }, { generateId: () => 'novo' });
    expect(r.value).toMatchObject({ origin: 'generated', edits: { apresentacao: 'Oi' }, custom: [{ id: 'novo', title: 'Uniforme', text: 'Camisa', after: 'regras' }], require_second: false });
    expect(P.normalizeDraft({ custom: [{ title: 'Sem texto' }] }).error).toBeTruthy();
    expect(P.normalizeDraft({ origin: 'external_text' }).error).toBeTruthy();
    expect(P.normalizeDraft({ origin: 'external_pdf', external_file: { path: 'uploads/x.pdf' } }).error).toBeTruthy();
    expect(P.normalizeDraft({ custom: Array.from({ length: 11 }, () => ({ title: 'a', text: 'b' })) }).error).toBeTruthy();
  });

  it('conteúdo: só blocos conhecidos; vazio é recusado', () => {
    const r = P.normalizeContent({ title: 'T', sections: [{ id: 'regras', title: 'Regras', blocks: [{ kind: 'p', text: 'x' }, { kind: 'script', text: 'y' }] }] }, 'generated');
    expect(r.value.sections[0].blocks).toEqual([{ kind: 'p', text: 'x' }]);
    expect(P.normalizeContent({ sections: [] }, 'generated').error).toBeTruthy();
    expect(P.normalizeContent({}, 'external_text').error).toBeTruthy();
  });

  it('o que mudou: acrescentada, alterada, retirada e a forma', () => {
    const a = { origin: 'generated', sections: [{ id: 'a', title: 'A', blocks: [1] }, { id: 'b', title: 'B', blocks: [1] }] };
    const b = { origin: 'generated', sections: [{ id: 'a', title: 'A', blocks: [2] }, { id: 'c', title: 'C', blocks: [1] }] };
    expect(P.changesBetween(a, b)).toEqual([
      { id: 'a', title: 'A', kind: 'changed' }, { id: 'c', title: 'C', kind: 'added' }, { id: 'b', title: 'B', kind: 'removed' },
    ]);
    expect(P.changesBetween(null, b)).toEqual([]);
    expect(P.changesBetween(a, { origin: 'external_text', text: 'x' })[0]).toEqual({ id: 'origem', title: 'Forma do regulamento', kind: 'changed' });
  });

  it('aprovações: sempre o dono; com a segunda, duas pessoas', () => {
    expect(P.approvalsComplete([{ uid: 'a', owner: false }], false)).toBe(false);
    expect(P.approvalsComplete([{ uid: 'd', owner: true }], false)).toBe(true);
    expect(P.approvalsComplete([{ uid: 'd', owner: true }], true)).toBe(false);
    expect(P.approvalsComplete([{ uid: 'a', owner: false }, { uid: 'd', owner: true }], true)).toBe(true);
    // Torneio chancelado: falta a federação; e ela não conta como a segunda pessoa.
    expect(P.approvalsComplete([{ uid: 'd', owner: true }], false, true)).toBe(false);
    expect(P.approvalsComplete([{ uid: 'd', owner: true }, { uid: 'f', federation: true }], false, true)).toBe(true);
    expect(P.approvalsComplete([{ uid: 'd', owner: true }, { uid: 'f', federation: true }], true, true)).toBe(false);
    expect(P.approvalsComplete([{ uid: 'f', federation: true }], false, true)).toBe(false);
  });
});
