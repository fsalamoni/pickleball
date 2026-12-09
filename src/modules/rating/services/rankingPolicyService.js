/**
 * Regra do W.O. no ranking (`platform_settings/ranking_policy`, campo
 * `walkover`; docs/18 §11). Legível por todos (`platform_settings` é
 * `read: if true`), escrita só pelo admin. Gravar dispara o recálculo no
 * servidor (`recomputeRankingOnPolicyChange`).
 */
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '@/core/config/firebase';
import { createAuditLog } from '@/core/services/auditService';
import { normalizeWalkoverPolicy, matchingWoPreset } from '@/modules/rating/domain/walkoverPolicy';

const ref = () => doc(db, 'platform_settings', 'ranking_policy');

/** A regra do W.O. (normalizada). Sem documento vale o de sempre: conta inteiro. */
export async function getWalkoverPolicy() {
  if (!db) return normalizeWalkoverPolicy(null);
  const snap = await getDoc(ref());
  return normalizeWalkoverPolicy(snap.exists() ? (snap.data() || {}).walkover : null);
}

/** Grava a regra (normalizada) e registra na auditoria com o antes e o depois. */
export async function saveWalkoverPolicy(policy, actor, antes = null) {
  const p = normalizeWalkoverPolicy(policy);
  await setDoc(ref(), {
    walkover: p,
    walkover_preset: matchingWoPreset(p),
    updated_at: serverTimestamp(),
    updated_by: actor?.uid || null,
  }, { merge: true });
  await createAuditLog({
    action: 'ranking_walkover_policy_changed',
    actor,
    details: { antes: antes ? normalizeWalkoverPolicy(antes) : null, depois: p },
  });
  return p;
}
