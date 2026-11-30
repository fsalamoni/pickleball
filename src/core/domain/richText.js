/**
 * Texto formatado (Markdown) dos eventos — o que é puro, sem React.
 *
 * O texto é guardado como Markdown e desenhado por `MarkdownContent`
 * (`skipHtml`, sem `rehype-raw`): HTML embutido e links `javascript:` não
 * passam, então a segurança contra XSS é do renderizador, não daqui.
 */

/** Teto do texto formatado de um evento (o texto simples tinha 1.000). */
export const RICH_TEXT_MAX = 5000;

const CERCA = /^\s*(```|~~~)/;

/**
 * Preserva as quebras de linha SIMPLES de um texto antigo.
 *
 * No Markdown uma quebra simples vira espaço; a descrição escrita antes da
 * formatação, com uma linha por item, viraria um parágrafo corrido. Aqui cada
 * quebra simples vira quebra "dura" (dois espaços no fim da linha), fora dos
 * blocos de código, de linhas vazias e das linhas de tabela, que dependem da
 * quebra para existir.
 */
export function preserveLineBreaks(text) {
  const linhas = String(text ?? '').split('\n');
  let emCodigo = false;
  return linhas.map((linha, i) => {
    if (CERCA.test(linha)) { emCodigo = !emCodigo; return linha; }
    const proxima = linhas[i + 1];
    if (emCodigo || proxima === undefined || !linha.trim() || !proxima.trim()) return linha;
    if (/^\s*\|/.test(linha) || /\s{2}$/.test(linha)) return linha;
    return `${linha}  `;
  }).join('\n');
}

/**
 * Um resumo de uma linha, sem a marcação (para a capa e as listas).
 * @param {string} text Markdown
 * @param {number} [max]
 */
export function plainTextExcerpt(text, max = 200) {
  const limpo = String(text ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s*(#{1,6}|>|[-*+]|\d+\.)\s+/gm, '')
    .replace(/^\s*([-*_]\s*){3,}$/gm, ' ')
    .replace(/^\s*\|?[\s:-]+\|[\s|:-]*$/gm, ' ')
    .replace(/[*_~`|]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (limpo.length <= max) return limpo;
  return `${limpo.slice(0, max - 1).trimEnd()}…`;
}
