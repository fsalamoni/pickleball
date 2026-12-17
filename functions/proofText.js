/**
 * O TEXTO de um comprovante (docs/64 §8b), sem nada sair do servidor:
 * - PDF: a camada de texto do próprio arquivo (unpdf/pdf.js), linha a linha;
 * - imagem: leitor de texto de código aberto (Tesseract, modelo português
 *   empacotado no deploy — nenhum download nem serviço de fora).
 *
 * Carregado só por `proofCheck` (import tardio), para não pesar nas outras funções.
 */
const path = require('path');

/** pdf pequeno de banco tem 1 ou 2 páginas; o resto não é comprovante. */
const MAX_PAGINAS = 3;

async function textoDoPdf(bytes) {
  const { getDocumentProxy } = await import('unpdf');
  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  const partes = [];
  for (let i = 1; i <= Math.min(pdf.numPages, MAX_PAGINAS); i += 1) {
    // eslint-disable-next-line no-await-in-loop
    const page = await pdf.getPage(i);
    // eslint-disable-next-line no-await-in-loop
    const { items } = await page.getTextContent();
    partes.push(items.map((it) => `${it.str || ''}${it.hasEOL ? '\n' : ' '}`).join(''));
  }
  return partes.join('\n');
}

async function textoDaImagem(bytes) {
  const { createWorker } = require('tesseract.js');
  const langPath = path.join(path.dirname(require.resolve('@tesseract.js-data/por/package.json')), '4.0.0_best_int');
  const worker = await createWorker('por', 1, { langPath, cachePath: '/tmp/tesseract', gzip: true });
  try {
    const { data } = await worker.recognize(Buffer.from(bytes));
    return data.text || '';
  } finally {
    await worker.terminate();
  }
}

/** @returns {Promise<{ texto: string, method: 'pdf'|'ocr' }>} */
async function extrairTexto(bytes, contentType) {
  if (String(contentType).includes('pdf')) return { texto: await textoDoPdf(bytes), method: 'pdf' };
  return { texto: await textoDaImagem(bytes), method: 'ocr' };
}

module.exports = { extrairTexto };
