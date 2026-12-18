import { describe, it, expect } from 'vitest';
import { normalizeRegulationModel, hasRegulationModel, draftFromModel, MODEL_SECTIONS } from './regulationModel';
import { buildRegulation } from './regulation';

describe('modelo do regulamento da plataforma', () => {
  it('guarda só o que vale: chaves conhecidas, números inteiros, textos das seções livres', () => {
    const m = normalizeRegulationModel({
      day_rules: { wo_minutes: '10.4', ball: '  Franklin X-40 ', refereeing: null, inventada: 3, warmup_minutes: 'abc' },
      edits: { conduta: '  Respeito acima de tudo. ', modalidades: 'não pode', imagem: '' },
    });
    expect(m).toEqual({ day_rules: { wo_minutes: 10, ball: 'Franklin X-40', refereeing: null }, edits: { conduta: 'Respeito acima de tudo.' } });
    expect(normalizeRegulationModel(null)).toEqual({ day_rules: {}, edits: {} });
    expect(hasRegulationModel(null)).toBe(false);
    expect(hasRegulationModel({ edits: { imagem: 'x' } })).toBe(true);
  });

  it('o torneio sem rascunho começa com o modelo por cima do vazio', () => {
    const vazio = { origin: 'generated', day_rules: {}, edits: {}, custom: [] };
    const d = draftFromModel(vazio, { day_rules: { wo_minutes: 10 }, edits: { alteracoes: 'A organização decide.' } });
    expect(d).toEqual({ origin: 'generated', day_rules: { wo_minutes: 10 }, edits: { alteracoes: 'A organização decide.' }, custom: [] });
    expect(draftFromModel(vazio, null)).toEqual(vazio);
  });

  it('as seções livres do modelo existem no regulamento gerado, mesmo sem configuração', () => {
    const ids = buildRegulation({ tournament: {}, modalities: [] }).sections.map((s) => s.id);
    MODEL_SECTIONS.forEach((id) => expect(ids).toContain(id));
  });
});
