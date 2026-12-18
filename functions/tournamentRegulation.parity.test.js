/**
 * PARIDADE do regulamento: os ids das seções e as chaves das regras do dia
 * são os mesmos na tela (`regulation.js`) e no servidor
 * (`tournamentRegulationPolicy.js`). São gravados: mexer num lado só quebra aqui.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { REGULATION_SECTIONS, DAY_RULES_DEFAULTS } from '@/modules/tournament/domain/regulation.js';
import { DRAFT_LIMITS } from '@/modules/tournament/domain/regulationDraft.js';

const require = createRequire(import.meta.url);
const P = require('./tournamentRegulationPolicy.js');

describe('paridade do regulamento', () => {
  it('as mesmas seções, na mesma ordem', () => {
    expect([...P.SECTION_IDS]).toEqual(REGULATION_SECTIONS.map((s) => s.id));
  });

  it('as mesmas regras do dia, e os padrões passam pela régua do servidor', () => {
    expect(Object.keys(P.DAY_RULES).sort()).toEqual(Object.keys(DAY_RULES_DEFAULTS).sort());
    expect(P.normalizeDayRules(DAY_RULES_DEFAULTS).error).toBeUndefined();
  });

  it('os mesmos limites de texto', () => {
    expect(DRAFT_LIMITS).toEqual({
      sectionText: P.LIMITS.sectionText, customSections: P.LIMITS.customSections, externalText: P.LIMITS.externalText,
      title: P.LIMITS.title, note: P.LIMITS.note, errataText: P.LIMITS.errataText, pdfBytes: P.LIMITS.pdfBytes,
    });
  });
});
