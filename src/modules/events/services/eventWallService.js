/**
 * Mural do evento (docs/59 §3): toda leitura e escrita passa pela função
 * `eventWall` (`functions/eventWall.js`). As coleções do mural não têm regra:
 * o navegador nunca as lê direto.
 */
import { httpsCallable } from 'firebase/functions';
import { functions } from '@/core/config/firebase';
import { t, tk } from '@/core/i18n';

function mensagem(err) {
  const code = String(err?.code || '');
  if (code.endsWith('unauthenticated')) return t('Entre na sua conta.');
  if (code.endsWith('unavailable') || code.endsWith('deadline-exceeded')) return t('Sem conexão com o servidor. Tente de novo.');
  if (code.endsWith('internal')) return t('Não foi possível concluir. Tente de novo.');
  return err?.message ? t(err.message) : t('Não foi possível concluir. Tente de novo.');
}

/** Uma ação do mural sobre um alvo `{ kind, id }`. */
export async function wallAction(action, payload = {}) {
  if (!functions) throw new Error(t('Firebase não está configurado neste ambiente.'));
  try {
    const { data } = await httpsCallable(functions, 'eventWall', { timeout: 60_000 })({ action, ...payload });
    return data;
  } catch (err) {
    const e = new Error(mensagem(err));
    e.code = err?.code;
    throw e;
  }
}

/** Exportação de dados (LGPD): o que a pessoa escreveu em murais de evento. */
export async function collectEventWallExport() {
  try {
    const r = await wallAction('mine');
    return { eventWall: { posts: r.posts || [], comments: r.comments || [] }, incomplete: [] };
  } catch (_) {
    return { eventWall: undefined, incomplete: [tk('Murais de evento')] };
  }
}
