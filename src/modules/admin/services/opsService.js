/**
 * Ocorrências do servidor e interruptores de emergência — callable
 * `opsIncidents` (só o admin da plataforma; `functions/ops.js`).
 */
import { httpsCallable } from 'firebase/functions';
import { functions } from '@/core/config/firebase';
import { deletionErrorMessage } from './accountDeletionService';
import { t } from '@/core/i18n';

async function chamar(payload) {
  if (!functions) throw new Error(t('Firebase não está configurado neste ambiente.'));
  try {
    const { data } = await httpsCallable(functions, 'opsIncidents', { timeout: 30_000 })(payload);
    return data;
  } catch (err) {
    const e = new Error(deletionErrorMessage(err));
    e.code = err?.code;
    throw e;
  }
}

/** @returns {Promise<{ open: object[], resolved: object[], paused: Record<string, boolean> }>} */
export const listOpsIncidents = () => chamar({ action: 'list' });

/** @param {{ id: string, note?: string }} p */
export const resolveOpsIncident = ({ id, note }) => chamar({ action: 'resolve', id, note });

/** @param {{ key: string, on: boolean, reason: string }} p */
export const setOpsPause = ({ key, on, reason }) => chamar({ action: 'pause', key, on, reason });
