import { describe, expect, it } from 'vitest';
import { plainTextExcerpt, preserveLineBreaks, stripMarkdown, textSummary } from './richText.js';

describe('textSummary (resumo da capa)', () => {
  it('texto antigo de uma linha por item mantém as quebras', () => {
    expect(textSummary('Local: Clube X\nData: sábado')).toEqual({ summary: 'Local: Clube X\nData: sábado', more: false });
  });

  it('só o primeiro parágrafo, e avisa que há mais', () => {
    expect(textSummary('Primeiro.\n\nSegundo.')).toEqual({ summary: 'Primeiro.', more: true });
  });

  it('pula o título sozinho e tira a marcação', () => {
    expect(textSummary('## Sobre\n\n**Premiação** em _dinheiro_\n- troféu')).toEqual({ summary: 'Premiação em dinheiro\ntroféu', more: true });
  });

  it('corta por linhas e por caracteres', () => {
    expect(textSummary('a\nb\nc\nd\ne')).toEqual({ summary: 'a\nb\nc\nd', more: true });
    expect(textSummary('x'.repeat(400)).summary).toHaveLength(280);
  });

  it('stripMarkdown mantém linhas e parágrafos', () => {
    expect(stripMarkdown('## Título\n\n**a**  \n- b\n\n\n\nc')).toBe('Título\n\na\nb\n\nc');
  });

  it('vazio', () => {
    expect(textSummary('   ')).toEqual({ summary: '', more: false });
    expect(textSummary(null)).toEqual({ summary: '', more: false });
  });
});

describe('preserveLineBreaks', () => {
  it('quebra simples vira quebra dura; parágrafo continua parágrafo', () => {
    expect(preserveLineBreaks('Levar raquete\nLevar água\n\nAté lá')).toBe('Levar raquete  \nLevar água\n\nAté lá');
  });

  it('não mexe em bloco de código nem em tabela', () => {
    const codigo = '```\na\nb\n```';
    expect(preserveLineBreaks(codigo)).toBe(codigo);
    const tabela = '| A | B |\n| --- | --- |\n| 1 | 2 |';
    expect(preserveLineBreaks(tabela)).toBe(tabela);
  });

  it('texto vazio ou nulo', () => {
    expect(preserveLineBreaks('')).toBe('');
    expect(preserveLineBreaks(null)).toBe('');
  });
});

describe('plainTextExcerpt', () => {
  it('tira a marcação', () => {
    expect(plainTextExcerpt('## Programação\n\n**Sábado**: jogo e [churrasco](https://x.y)\n\n---\n\n- bolas\n- água')).toBe('Programação Sábado: jogo e churrasco bolas água');
  });

  it('corta com reticências', () => {
    expect(plainTextExcerpt('a'.repeat(50), 10)).toBe(`${'a'.repeat(9)}…`);
  });
});
