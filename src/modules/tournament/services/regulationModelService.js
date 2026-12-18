/**
 * O MODELO DO REGULAMENTO da plataforma (`platform_settings/tournament_regulation_model`,
 * docs/26 §28.3). Legível por todos (`platform_settings` é `read: if true`),
 * escrita só do admin — nenhuma regra nova. Copiado para o rascunho do
 * torneio no primeiro "Salvar"; mudar aqui não reescreve torneio nenhum.
 */
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '@/core/config/firebase';
import { createAuditLog } from '@/core/services/auditService';
import { normalizeRegulationModel } from '@/modules/tournament/domain/regulationModel';

const ref = () => doc(db, 'platform_settings', 'tournament_regulation_model');

/** → `{ day_rules, edits }` (vazio quando o admin ainda não escreveu nada). */
export async function getRegulationModel() {
  if (!db) return normalizeRegulationModel(null);
  const snap = await getDoc(ref());
  return normalizeRegulationModel(snap.exists() ? snap.data() : null);
}

/** Grava o modelo inteiro (normalizado); `null` volta ao gerado da plataforma. */
export async function saveRegulationModel(model, actor) {
  const m = normalizeRegulationModel(model);
  await setDoc(ref(), { ...m, updated_at: serverTimestamp(), updated_by: actor?.uid || null });
  await createAuditLog({
    action: 'tournament_regulation_model_changed',
    actor,
    details: { regras: Object.keys(m.day_rules), secoes: Object.keys(m.edits) },
  });
  return m;
}
