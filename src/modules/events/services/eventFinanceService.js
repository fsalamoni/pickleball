/**
 * Financeiro do evento (docs/59 §6): toda leitura e escrita passa pela função
 * `eventFinance` (`functions/eventFinance.js`). `event_finance` e `event_dues`
 * não têm regra: o navegador nunca as lê direto. A única escrita do navegador
 * é o arquivo do comprovante, na pasta PRIVADA de quem paga.
 */
import { httpsCallable } from 'firebase/functions';
import { deleteObject, ref as storageRef, uploadBytes } from 'firebase/storage';
import { functions, storage } from '@/core/config/firebase';
import { validateDocumentFile } from '@/modules/federations/domain/privateData';
import { t, tk } from '@/core/i18n';

function mensagem(err) {
  const code = String(err?.code || '');
  if (code.endsWith('unauthenticated')) return t('Entre na sua conta.');
  if (code.endsWith('unavailable') || code.endsWith('deadline-exceeded')) return t('Sem conexão com o servidor. Tente de novo.');
  if (code.endsWith('internal')) return t('Não foi possível concluir. Tente de novo.');
  return err?.message ? t(err.message) : t('Não foi possível concluir. Tente de novo.');
}

/** Uma ação do financeiro sobre um alvo `{ kind, id }`. */
export async function financeAction(action, payload = {}) {
  if (!functions) throw new Error(t('Firebase não está configurado neste ambiente.'));
  try {
    const { data } = await httpsCallable(functions, 'eventFinance', { timeout: 60_000 })({ action, ...payload });
    return data;
  } catch (err) {
    const e = new Error(mensagem(err));
    e.code = err?.code;
    throw e;
  }
}

const EXT = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** Sobe o comprovante para `uploads/{uid}/private/evento/` (só o dono lê pelo Storage). */
export async function uploadProof(uid, file) {
  const erro = validateDocumentFile(file);
  if (erro) throw new Error(erro);
  if (!storage || !uid) throw new Error(t('Firebase não está configurado neste ambiente.'));
  const nome = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const path = `uploads/${uid}/private/evento/${nome}.${EXT[file.type]}`;
  await uploadBytes(storageRef(storage, path), file, { contentType: file.type });
  return { path, name: String(file.name || '').slice(0, 120) };
}

/**
 * O robô conferidor (docs/64 §8b): lê o comprovante já enviado à pasta privada
 * e devolve o que leu e o que não bate. Falhar aqui nunca impede o envio.
 */
export async function checkProof(alvo, path, amountCents) {
  if (!functions) throw new Error(t('Firebase não está configurado neste ambiente.'));
  try {
    const { data } = await httpsCallable(functions, 'eventProofCheck', { timeout: 120_000 })({ kind: alvo.kind, id: alvo.id, path, amount_cents: amountCents || 0 });
    return data?.check || null;
  } catch (err) {
    const e = new Error(mensagem(err));
    e.code = err?.code;
    throw e;
  }
}

/** Tira da pasta privada o arquivo que a pessoa trocou antes de enviar (melhor esforço). */
export async function discardProofUpload(path) {
  if (!storage || !path) return;
  await deleteObject(storageRef(storage, path)).catch(() => {});
}

/** Exportação de dados (LGPD): as participações da pessoa em financeiros de evento. */
export async function collectEventFinanceExport() {
  try {
    const r = await financeAction('mine');
    return { eventFinance: r.dues || [], incomplete: [] };
  } catch (_) {
    return { eventFinance: undefined, incomplete: [tk('Pagamentos de evento')] };
  }
}
