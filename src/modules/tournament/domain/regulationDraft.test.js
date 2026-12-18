import { describe, expect, it } from 'vitest';
import { applyDraft, regulationAck, draftContent, draftPayload, sectionToText, textToBlocks } from './regulationDraft';

const secoes = [
  { id: 'apresentacao', title: '1. Apresentação', fingerprint: 'aa', blocks: [{ kind: 'p', text: 'Torneio X.' }] },
  { id: 'regras', title: '2. Regras', fingerprint: 'bb', blocks: [{ kind: 'p', text: 'USA Pickleball.' }, { kind: 'list', items: ['Um', 'Dois'] }] },
];

describe('regulationDraft', () => {
  it('texto ↔ blocos: parágrafo e lista de ida e volta', () => {
    const tx = sectionToText(secoes[1]);
    expect(tx).toBe('USA Pickleball.\n\n• Um\n• Dois');
    expect(textToBlocks(tx)).toEqual(secoes[1].blocks);
    expect(textToBlocks('- a\n- b\n\nfim')).toEqual([{ kind: 'list', items: ['a', 'b'] }, { kind: 'p', text: 'fim' }]);
  });

  it('a edição troca os blocos e mantém a impressão da configuração', () => {
    const out = applyDraft(secoes, { edits: { regras: 'Outro texto.' } });
    expect(out[1]).toMatchObject({ id: 'regras', edited: true, fingerprint: 'bb', blocks: [{ kind: 'p', text: 'Outro texto.' }] });
    expect(out[0]).toBe(secoes[0]);
  });

  it('seção própria entra depois da escolhida; sem âncora (ou âncora sumida) vai para o fim', () => {
    const out = applyDraft(secoes, { custom: [
      { id: 'c1', title: 'Hidratação', text: 'Água grátis.', after: 'apresentacao' },
      { id: 'c2', title: 'Estacionamento', text: 'No local.', after: '' },
      { id: 'c3', title: 'Velha', text: 'x', after: 'sumiu' },
    ] });
    expect(out.map((s) => s.id)).toEqual(['apresentacao', 'c1', 'regras', 'c2', 'c3']);
    expect(out[1]).toMatchObject({ custom: true, blocks: [{ kind: 'p', text: 'Água grátis.' }] });
  });

  it('o conteúdo enviado depende da origem e o rascunho só leva o que o servidor aceita', () => {
    expect(draftContent({ origin: 'external_text', title: 'T', externalText: 'abc' })).toEqual({ title: 'T', subtitle: undefined, text: 'abc' });
    expect(draftContent({ origin: 'external_pdf', title: 'T' })).toEqual({ title: 'T', subtitle: undefined });
    const g = draftContent({ origin: 'generated', title: 'T', sections: applyDraft(secoes, { edits: { regras: 'y' } }) });
    expect(g.sections[1]).toEqual({ id: 'regras', title: '2. Regras', blocks: [{ kind: 'p', text: 'y' }], fingerprint: 'bb', edited: true });
    expect(draftPayload({ status: 'x', custom: [{ id: 'c1', title: 'a', text: 'b' }] })).toEqual({
      origin: 'generated', day_rules: {}, edits: {}, custom: [{ id: 'c1', title: 'a', text: 'b', after: '' }],
      external_text: '', external_file: null, require_second: false,
    });
  });
});

describe('regulationAck', () => {
  const tor = { regulation_public: { version: 3 } };
  it('grava a versão em vigor para quem se inscreve', () => {
    expect(regulationAck(tor, 3, { now: 5 })).toEqual({ version: 3, at_ms: 5 });
  });
  it('versão velha é recusada; equipe e sem aceite não gravam', () => {
    expect(regulationAck(tor, 2)).toEqual({ stale: true });
    expect(regulationAck(tor, 3, { byStaff: true })).toBeNull();
    expect(regulationAck(tor, undefined)).toBeNull();
  });
});
