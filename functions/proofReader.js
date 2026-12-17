/**
 * O ROBÔ CONFERIDOR DE COMPROVANTES (docs/64 §8b) — a parte pura: do TEXTO do
 * comprovante (lido do PDF ou pelo leitor de texto da imagem) aos campos e à
 * comparação com o que a pessoa disse ter pago.
 *
 * Decisão do dono (2026-12-17): interno e gratuito, nada sai da plataforma. O
 * robô NUNCA aceita nem recusa: ele diz o que leu e o que não bate; quem decide
 * é a organização. E não prova que o comprovante é verdadeiro.
 *
 * Campos lidos: valor (R$), data, código da transação Pix (E2E, 32 caracteres:
 * "E" + ISPB + AAAAMMDDhhmm + 11), a chave Pix de quem recebeu (quando o
 * comprovante a mostra; CPF e telefone costumam vir mascarados) e o nome.
 */

const VERSAO = 1;
const MESES = { jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6, jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12 };
const PARADAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'ltda', 'me', 'eireli', 'sa', 's/a', 'epp']);

/** Minúsculas e sem acento (para comparar). */
const plano = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** "1.234,56" → 123456 centavos. */
function centavos(txt) {
  const m = /^(\d{1,3}(?:\.\d{3})*|\d+),(\d{2})$/.exec(String(txt).trim());
  if (!m) return null;
  return Number(m[1].replace(/\./g, '')) * 100 + Number(m[2]);
}

/** O valor: o da linha que diz "valor" (sem tarifa/saldo/limite); senão o que mais aparece; senão o primeiro. */
function lerValor(texto) {
  const linhas = String(texto).split(/\r?\n/);
  const re = /R\s?\$\s*(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})/gi;
  const todos = [];
  const rotulados = [];
  linhas.forEach((linha, i) => {
    const l = plano(linha);
    const achados = [...linha.matchAll(re)].map((m) => centavos(m[1])).filter((v) => v != null);
    // "Valor" numa linha e o número na seguinte (layout em duas linhas).
    const prox = !achados.length && /\bvalor\b/.test(l) && linhas[i + 1] ? [...linhas[i + 1].matchAll(re)].map((m) => centavos(m[1])).filter((v) => v != null) : [];
    const ruim = /tarifa|saldo|limite|juros|multa|desconto/.test(l);
    achados.forEach((v) => todos.push(v));
    if (!ruim && /\bvalor\b|\btotal\b|\bpago\b|\btransferid/.test(l)) achados.forEach((v) => rotulados.push(v));
    if (!ruim) prox.forEach((v) => { rotulados.push(v); todos.push(v); });
    // "Valor: 80,00" sem R$.
    if (!achados.length && !ruim && /\bvalor\b/.test(l)) {
      const m = /(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})/.exec(linha);
      const v = m ? centavos(m[1]) : null;
      if (v != null) { rotulados.push(v); todos.push(v); }
    }
  });
  if (rotulados.length) return rotulados[0];
  if (!todos.length) return null;
  const conta = new Map();
  todos.forEach((v) => conta.set(v, (conta.get(v) || 0) + 1));
  return [...conta.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

const doisDig = (n) => String(n).padStart(2, '0');
function dataValida(a, m, d) {
  if (!(a >= 2000 && a <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
  const dt = new Date(Date.UTC(a, m - 1, d));
  return dt.getUTCDate() === d ? `${a}-${doisDig(m)}-${doisDig(d)}` : null;
}

/** A data: dd/mm/aaaa, dd-mm-aaaa, "17 DEZ 2026", "17 de dezembro de 2026", "17/dez/2026". */
function lerData(texto) {
  const t = plano(texto);
  const num = /\b(\d{2})[/.-](\d{2})[/.-](\d{4})\b/.exec(t);
  if (num) {
    const d = dataValida(Number(num[3]), Number(num[2]), Number(num[1]));
    if (d) return d;
  }
  const ext = /\b(\d{1,2})(?:\s+de\s+|\s*[/.-]\s*|\s+)(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-z]*\.?(?:\s+de\s+|\s*[/.-]\s*|\s+)(\d{4})\b/.exec(t);
  if (ext) return dataValida(Number(ext[3]), MESES[ext[2]], Number(ext[1]));
  return null;
}

/** O código E2E do Pix (as letras O/o lidas no lugar de 0 nos dígitos são corrigidas). */
function lerE2E(texto) {
  const junto = String(texto).replace(/\s+/g, '');
  const m = /E[0-9O]{20}[A-Za-z0-9]{11}/.exec(junto);
  if (!m) return null;
  const id = `E${m[0].slice(1, 21).replace(/O/g, '0')}${m[0].slice(21)}`;
  const mes = Number(id.slice(13, 15));
  const dia = Number(id.slice(15, 17));
  return mes >= 1 && mes <= 12 && dia >= 1 && dia <= 31 ? id.toUpperCase() : null;
}

/**
 * A chave Pix que o comprovante mostra: só um formato de chave (e-mail, chave
 * aleatória, CPF, CNPJ ou telefone, com ou sem máscara) logo depois de "Chave".
 * Qualquer outra coisa ali (data, código) não vira chave: sem chave não há comparação.
 */
const CHAVE_RE = new RegExp(`(?<![\\w*@.])(?:${[
  '[\\w.+*-]+@[\\w-]+(?:\\.[\\w-]+)+',
  '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}',
  '[\\d*]{2}\\.[\\d*]{3}\\.[\\d*]{3}/[\\d*]{4}-[\\d*]{2}',
  '[\\d*]{3}\\.[\\d*]{3}\\.[\\d*]{3}-[\\d*]{2}',
  '\\+?(?:55\\s?)?\\(?[\\d*]{2}\\)?\\s?[\\d*]{4,5}-?[\\d*]{4}',
  '\\b\\d{14}\\b|\\b\\d{11}\\b',
].join('|')})(?![\\w*])`, 'i');

function lerChave(texto) {
  const t = String(texto);
  const re = /chave(?:\s+pix)?\s*:?/gi;
  let m;
  while ((m = re.exec(t))) {
    // Só a linha do rótulo e a seguinte: mais longe já é outro campo.
    const resto = t.slice(m.index + m[0].length).split(/\r?\n/).filter((l) => l.trim()).slice(0, 2).join('\n');
    const k = CHAVE_RE.exec(resto);
    if (k) return k[0].trim();
  }
  return null;
}

/** Distância de edição (curta: chaves têm até 77 caracteres). */
function distancia(a, b) {
  let ant = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    const cur = [i];
    for (let j = 1; j <= b.length; j += 1) cur[j] = Math.min(ant[j] + 1, cur[j - 1] + 1, ant[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    ant = cur;
  }
  return ant[b.length];
}
const quase = (a, b) => distancia(a, b) <= Math.max(1, Math.floor(Math.max(a.length, b.length) / 10));

const soDigitos = (s) => String(s || '').replace(/\D/g, '');

/**
 * A chave lida bate com a do torneio? `true` / `false` / `null` (o comprovante
 * não mostra). Chave mascarada ("***.456.789-**") bate se os dígitos visíveis
 * estão no lugar certo da chave do torneio.
 */
function chaveConfere(lida, nossa) {
  if (!lida || !nossa) return null;
  const a = plano(lida).replace(/\s+/g, '');
  const b = plano(nossa).replace(/\s+/g, '');
  if (a === b) return true;
  if (b.includes('@') || a.includes('@')) {
    if (!a.includes('*')) return quase(a, b);
    const [ua, da] = a.split('@');
    const [ub, db] = b.split('@');
    const vis = ua.replace(/\*+/g, '');
    return Boolean(da === db && ub.startsWith(vis.slice(0, 2)));
  }
  if (/[0-9a-f]{8}-[0-9a-f]{4}/.test(b)) return quase(a, b);
  // Números (CPF, CNPJ, telefone): com máscara, os dígitos visíveis em sequência na nossa.
  const da = soDigitos(a);
  const db = soDigitos(b.replace(/^\+?55/, ''));
  if (!da) return null;
  if (!a.includes('*')) return da.endsWith(db) || db.endsWith(da) || (da.length === db.length && quase(da, db));
  return da.length >= 3 && db.includes(da);
}

/** A nossa chave escrita em algum lugar do texto (sem chave lida, só confirma; nunca diverge). */
function chaveNoTexto(texto, nossa) {
  const k = plano(nossa).replace(/\s+/g, '');
  return k.length >= 6 && plano(texto).replace(/\s+/g, '').includes(k) ? true : null;
}

/** O nome de quem recebe aparece? `true` / `false` / `null` sem nome cadastrado. */
function nomeConfere(texto, nome) {
  const partes = plano(nome).split(/[^a-z0-9/]+/).filter((p) => p.length >= 3 && !PARADAS.has(p));
  if (!partes.length) return null;
  const t = plano(texto);
  const achou = partes.filter((p) => t.includes(p)).length;
  return achou >= Math.ceil(partes.length / 2);
}

/**
 * O que o robô leu do texto. A chave e o nome já saem comparados com os do
 * torneio/evento (eles não mudam entre a leitura e o envio).
 */
function ler(texto, esperado = {}) {
  const limpo = String(texto || '');
  const e2e = lerE2E(limpo);
  // Sem data escrita, a do código E2E (AAAAMMDD em UTC: pode adiantar um dia à noite).
  const date = lerData(limpo) || (e2e ? dataValida(Number(e2e.slice(9, 13)), Number(e2e.slice(13, 15)), Number(e2e.slice(15, 17))) : null);
  const keyRead = lerChave(limpo);
  return {
    version: VERSAO,
    method: esperado.method || 'text',
    amount_cents: lerValor(limpo),
    date,
    e2e,
    key_read: keyRead,
    key_match: keyRead ? chaveConfere(keyRead, esperado.pix_key) : chaveNoTexto(limpo, esperado.pix_key),
    name_match: nomeConfere(limpo, esperado.receiver_name),
  };
}

/**
 * Compara o que foi lido com o que a pessoa disse (valor) e com o resto da
 * plataforma (E2E já usado). Roda de novo no envio, com o valor final.
 * Nunca decide: `ok` / `partial` / `diverge` / `unreadable` + os motivos.
 */
function avaliar(lido, { informed_cents: informado = 0, now = 0, reused = false } = {}) {
  if (lido.amount_cents == null && !lido.date && !lido.e2e) return { ...lido, status: 'unreadable', issues: ['unreadable'] };
  const issues = [];
  const valor = Number(informado) || 0;
  if (lido.amount_cents == null) issues.push('amount_unread');
  else if (valor && lido.amount_cents !== valor) issues.push('amount_differs');
  if (lido.key_match === false) issues.push('key_differs');
  if (lido.name_match === false && lido.key_match !== true) issues.push('name_differs');
  if (lido.date && now) {
    const hoje = new Date(now - 3 * 3600000).toISOString().slice(0, 10);
    if (lido.date > hoje) issues.push('date_future');
    else if (Date.parse(`${lido.date}T12:00:00-03:00`) < now - 180 * 86400000) issues.push('date_old');
  }
  if (!lido.e2e) issues.push('e2e_unread');
  if (reused) issues.push('e2e_reused');
  const graves = issues.filter((i) => !['e2e_unread', 'amount_unread'].includes(i));
  return { ...lido, status: graves.length ? 'diverge' : lido.amount_cents == null ? 'partial' : 'ok', issues };
}

/**
 * @param {string} texto o texto do comprovante
 * @param {{ informed_cents?: number, pix_key?: string, receiver_name?: string, now?: number, method?: string, reused?: boolean }} esperado
 */
const conferir = (texto, esperado = {}) => avaliar(ler(texto, esperado), esperado);

/** O que a pessoa precisa ver na hora (o resto fica para a organização). */
const AVISA_QUEM_ENVIA = ['unreadable', 'amount_differs', 'key_differs', 'e2e_reused', 'date_future'];

module.exports = { conferir, ler, avaliar, lerValor, lerData, lerE2E, lerChave, chaveConfere, nomeConfere, centavos, AVISA_QUEM_ENVIA, VERSAO };
