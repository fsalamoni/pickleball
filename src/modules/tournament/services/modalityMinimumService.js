/**
 * Mínimo de inscritos e junção de modalidades (docs/26 §21, Parte 4): toda
 * mudança passa pelo servidor (callable `tournamentFormats`), que confere a
 * flag, quem organiza e o plano, e grava inscrições, modalidades e avisos.
 */
import { functions } from '@/core/config/firebase';
import { httpsCallable } from 'firebase/functions';

export async function modalityMinimumAction(payload) {
  const { data } = await httpsCallable(functions, 'tournamentFormats', { timeout: 300_000 })(payload);
  return data;
}
