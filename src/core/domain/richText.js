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
  const limpo = semMarcas(text).replace(/\s+/g, ' ').trim();
  return cortar(limpo, max);
}

/**
 * O texto inteiro sem a marcação, COM as quebras de linha (calendário .ics,
 * texto para copiar).
 */
export function stripMarkdown(text) {
  return semMarcas(text).split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim()).join('\n')
    .replace(/\n{3,}/g, '\n\n').trim();
}

/** Tira a marcação do Markdown, mantendo as quebras de linha. */
function semMarcas(text) {
  return String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^[ \t]*(#{1,6}|>|[-*+]|\d+\.)[ \t]+/gm, '')
    .replace(/^[ \t]*([-*_][ \t]*){3,}$/gm, ' ')
    .replace(/^[ \t]*\|?[ \t:-]+\|[ \t|:-]*$/gm, ' ')
    .replace(/[*_~`|]/g, '');
}

function cortar(texto, max) {
  if (texto.length <= max) return texto;
  return `${texto.slice(0, max - 1).trimEnd()}…`;
}

/**
 * O resumo da CAPA (torneio, liga): o primeiro parágrafo de verdade, sem a
 * marcação e COM as quebras de linha simples (uma linha por item continua uma
 * linha por item), até `maxLines` linhas e `maxChars` caracteres. Um título
 * sozinho ("## Sobre") não vira resumo: vale o bloco seguinte.
 *
 * `more` diz se há mais texto do que o resumo — a capa então leva ao texto
 * inteiro.
 * @param {string} text Markdown ou texto simples
 * @returns {{ summary: string, more: boolean }}
 */
export function textSummary(text, { maxChars = 280, maxLines = 4 } = {}) {
  const bruto = String(text ?? '').replace(/\r\n?/g, '\n').trim();
  if (!bruto) return { summary: '', more: false };
  const blocos = bruto.split(/\n[ \t]*\n/).filter((b) => b.trim());
  const soTitulo = (b) => b.trim().split('\n').every((l) => /^\s*(#{1,6}\s|([-*_]\s*){3,}$)/.test(l));
  const inicio = Math.max(0, blocos.findIndex((b) => !soTitulo(b)));
  const linhas = semMarcas(blocos[inicio] || '').split('\n')
    .map((l) => l.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean);
  const resumo = cortar(linhas.slice(0, maxLines).join('\n'), maxChars);
  const more = inicio > 0 || blocos.length > inicio + 1 || linhas.length > maxLines || resumo.endsWith('…');
  return { summary: resumo, more };
}
