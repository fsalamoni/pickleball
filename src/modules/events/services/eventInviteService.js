/**
 * Convite por link do evento (docs/59 §4): tudo passa pela função
 * `eventInvite` (`functions/eventInvite.js`). A coleção dos links não tem
 * regra: o navegador nunca a lê direto. `peek` funciona até sem conta.
 */
import { httpsCallable } from 'firebase/functions';
import { functions } from '@/core/config/firebase';
import { t } from '@/core/i18n';

function mensagem(err) {
  const code = String(err?.code || '');
  if (code.endsWith('unauthenticated')) return t('Entre na sua conta.');
  if (code.endsWith('unavailable') || code.endsWith('deadline-exceeded')) return t('Sem conexão com o servidor. Tente de novo.');
  if (code.endsWith('internal')) return t('Não foi possível concluir. Tente de novo.');
  return err?.message ? t(err.message) : t('Não foi possível concluir. Tente de novo.');
}

export async function inviteAction(action, payload = {}) {
  if (!functions) throw new Error(t('Firebase não está configurado neste ambiente.'));
  try {
    const { data } = await httpsCallable(functions, 'eventInvite', { timeout: 60_000 })({ action, ...payload });
    return data;
  } catch (err) {
    const e = new Error(mensagem(err));
    e.code = err?.code;
    throw e;
  }
}
