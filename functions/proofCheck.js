/**
 * O ROBÔ CONFERIDOR (docs/64 §8b, flag `payment_proof_check`): logo que a
 * pessoa escolhe o arquivo do comprovante, a tela pede a leitura. O servidor
 * lê o texto (PDF pela camada de texto, imagem pelo Tesseract — nada sai da
 * plataforma), compara com o valor digitado, a chave Pix e o nome de quem
 * recebe, procura o mesmo código E2E em outro comprovante e GUARDA a leitura na
 * própria participação, para o envio levar junto. Nunca aceita nem recusa.
 *
 * Só quem paga lê o próprio arquivo, da própria pasta (as mesmas portas do
 * financeiro: `contexto`, `PROOF_RE`, tamanho). Limite de leituras por
 * participação, para ninguém usar o leitor de graça.
 */
const F = require('./eventFinance');
const R = require('./proofReader');
const { FederationError } = require('./federations');

const falha = (code, msg) => { throw new FederationError(code, msg); };
const LEITURAS_MAX = 30;
const GUARDADAS_MAX = 10;

async function roboLigado(ctx) {
  const s = await ctx.db.collection('platform_settings').doc('global').get();
  return Boolean(s.exists && (s.data().feature_flags || {}).payment_proof_check === true);
}

async function check(ctx, actor, data, { extrair } = {}) {
  if (!(await roboLigado(ctx))) falha('failed-precondition', 'A conferência automática não está disponível.');
  const { alvo, cfg } = await F.contexto(ctx, actor, data);
  const { ref, due } = await F.lerDue(ctx, alvo, F.dueId(alvo, actor.uid));
  const path = String(data.path || '');
  if (!F.PROOF_RE(actor.uid).test(path)) falha('invalid-argument', 'Comprovante inválido.');
  if (!ctx.bucket) falha('unavailable', 'Arquivos indisponíveis no momento.');
  const n = Number(due.proof_checks_n) || 0;
  // Passou do limite: segue sem leitura (o envio continua valendo, a organização confere).
  if (n >= LEITURAS_MAX) return { ok: true, check: null, limit: true };
  const file = ctx.bucket.file(path);
  const [meta] = await file.getMetadata().catch(() => [null]);
  if (!meta) falha('not-found', 'O arquivo do comprovante não chegou. Envie de novo.');
  if (Number(meta.size) > F.PROOF_MAX_BYTES) falha('invalid-argument', 'Arquivo maior que o permitido.');
  const [bytes] = await file.download();
  let texto = '';
  let method = /\.pdf$/.test(path) ? 'pdf' : 'ocr';
  try {
    const r = await (extrair || require('./proofText').extrairTexto)(bytes, meta.contentType || (method === 'pdf' ? 'application/pdf' : 'image/jpeg'));
    texto = r.texto;
    method = r.method;
  } catch {
    // Arquivo que o leitor não abre conta como "não deu para ler".
  }
  const lido = R.ler(texto, { pix_key: cfg.pix_key, receiver_name: cfg.receiver_name, method });
  let reused = false;
  if (lido.e2e) {
    reused = (due.e2e_ids || []).includes(lido.e2e)
      || !(await ctx.db.collection(F.DUES).where('e2e_ids', 'array-contains', lido.e2e).limit(1).get()).empty;
  }
  const resultado = R.avaliar(lido, { informed_cents: Math.trunc(Number(data.amount_cents)) || 0, now: ctx.now, reused });
  // Guarda a LEITURA (sem o valor digitado: ele é reavaliado no envio).
  const antigas = Object.entries(due.proof_checks || {}).sort((a, b) => (b[1].at_ms || 0) - (a[1].at_ms || 0)).slice(0, GUARDADAS_MAX - 1);
  const leituras = Object.fromEntries([...antigas, [F.chaveDaLeitura(path), { ...lido, reused, at_ms: ctx.now }]]);
  await ref.update({ proof_checks: leituras, proof_checks_n: n + 1 });
  return { ok: true, check: { ...F.robo({ ...resultado, at_ms: ctx.now }), key_read: lido.key_read || null } };
}

module.exports = { check, LEITURAS_MAX };
