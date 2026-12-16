/**
 * As listas PADRÃO do torneio, do admin da plataforma
 * (`platform_settings/tournament_lists`, docs/26 §22.4). Legível por todos
 * (`platform_settings` é `read: if true`), escrita só do admin — regra que já
 * existe. Só faixa etária e nível: gênero e formato são do torneio.
 * Sem documento vale o de sempre. Mudar o padrão não reescreve nenhuma
 * modalidade: muda só o que o seletor oferece a quem usa o padrão.
 */
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '@/core/config/firebase';
import { createAuditLog } from '@/core/services/auditService';
import { normalizeTournamentLists } from '../domain/tournamentLists.js';

const ref = () => doc(db, 'platform_settings', 'tournament_lists');

const soPadrao = (lists) => {
  const n = normalizeTournamentLists(lists);
  return { v: n.v, ...(n.age ? { age: n.age } : {}), ...(n.level ? { level: n.level } : {}) };
};

/** O padrão gravado (normalizado), ou `null`. */
export async function getPlatformTournamentLists() {
  if (!db) return null;
  const snap = await getDoc(ref());
  return snap.exists() ? soPadrao(snap.data()) : null;
}

/** Grava o padrão inteiro (lista vazia = volta ao de sempre) e registra na auditoria. */
export async function savePlatformTournamentLists(lists, actor) {
  const p = soPadrao(lists);
  await setDoc(ref(), { ...p, updated_at: serverTimestamp(), updated_by: actor?.uid || null });
  await createAuditLog({ action: 'tournament_lists_default_changed', actor, details: { depois: p } });
  return p;
}
