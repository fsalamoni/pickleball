/**
 * Gestão do evento de clube (docs/59 §8): o papel de quem chama e os
 * administradores extras passam pela função `eventManage`
 * (`functions/eventManage.js`). `event_admins` não tem regra: o navegador
 * nunca a lê direto.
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

/** Uma ação da gestão sobre o evento `eventId`. */
export async function manageAction(action, payload = {}) {
  if (!functions) throw new Error(t('Firebase não está configurado neste ambiente.'));
  try {
    const { data } = await httpsCallable(functions, 'eventManage', { timeout: 60_000 })({ action, ...payload });
    return data;
  } catch (err) {
    const e = new Error(mensagem(err));
    e.code = err?.code;
    throw e;
  }
}
