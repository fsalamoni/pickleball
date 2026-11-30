import { describe, expect, it } from 'vitest';
import { plainTextExcerpt, preserveLineBreaks } from './richText.js';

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
