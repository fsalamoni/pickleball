/**
 * Padrões de formato da PLATAFORMA (`platform_settings/tournament_formats`,
 * campo `patterns`; docs/26 §21). Legível por todos (`platform_settings` é
 * `read: if true`), escrita só do admin — nenhuma regra nova. Os do TORNEIO
 * moram em `tournaments.format_patterns` e são gravados por `updateTournament`.
 */
import { doc, getDoc, setDoc, deleteField, serverTimestamp } from 'firebase/firestore';
import { db } from '@/core/config/firebase';
import { createAuditLog } from '@/core/services/auditService';
import { normalizePatterns, platformPatterns } from '@/modules/tournament/domain/formatPatterns';

const ref = () => doc(db, 'platform_settings', 'tournament_formats');

/**
 * Os padrões da plataforma. `custom`: o admin já gravou uma lista (sem ela,
 * valem os de fábrica).
 * @returns {Promise<{ patterns: object[], custom: boolean }>}
 */
export async function getPlatformFormatPatterns() {
  if (!db) return { patterns: platformPatterns(null), custom: false };
  const snap = await getDoc(ref());
  const data = snap.exists() ? snap.data() : null;
  return { patterns: platformPatterns(data), custom: Array.isArray(data?.patterns) };
}

/**
 * Grava a lista (normalizada). `null` apaga a lista: voltam os de fábrica.
 * Registra na auditoria quantos padrões ficaram e os nomes.
 */
export async function savePlatformFormatPatterns(list, actor) {
  const patterns = list == null ? null : normalizePatterns(list);
  await setDoc(ref(), {
    patterns: patterns == null ? deleteField() : patterns,
    updated_at: serverTimestamp(),
    updated_by: actor?.uid || null,
  }, { merge: true });
  await createAuditLog({
    action: 'tournament_format_patterns_changed',
    actor,
    details: { escopo: 'plataforma', de_fabrica: patterns == null, nomes: (patterns || []).map((p) => p.name) },
  });
  return { patterns: platformPatterns(patterns == null ? null : { patterns }), custom: patterns != null };
}
