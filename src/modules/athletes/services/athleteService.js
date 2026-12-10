/**
 * Serviço do diretório de atletas.
 *
 * Mantém uma projeção pública e controlada do perfil em
 * `athlete_profiles/{uid}`. A privacidade é aplicada em tempo de escrita:
 * telefone, e-mail e endereço só são gravados quando o atleta os marca como
 * públicos. Assim, mesmo com leitura liberada para usuários autenticados,
 * dados privados nunca chegam ao documento público.
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  writeBatch,
  query,
  where,
  serverTimestamp,
  deleteField,
} from 'firebase/firestore';
import { db } from '@/core/config/firebase';
import { logger } from '@/core/lib/logger';
import { createAuditLog } from '@/core/services/auditService';
import { ATHLETE_DIRECTORY_COLLECTION } from '../domain/constants.js';
import { buildAthletePublicProfile, filterEmptyStringFields, privateContactsToClear } from '../domain/publicProfile.js';
import { groupClubsByUser, buildAthleteProfilesResyncPlan } from '../domain/directoryResync.js';
import { t } from '@/core/i18n';

const CLUB_MEMBERS_COLLECTION = 'club_members';

export { buildAthletePublicProfile };

/** Apaga do documento público os contatos que a pessoa deixou privados. */
function comContatosPrivadosApagados(payload, publicProfile) {
  const out = { ...payload };
  privateContactsToClear(publicProfile).forEach((campo) => { out[campo] = deleteField(); });
  return out;
}

/**
 * Busca os clubes de um usuário (best-effort) para enriquecer o diretório.
 * Falhas aqui nunca devem impedir a sincronização do perfil.
 */
async function listUserClubsSummary(uid) {
  try {
    const snap = await getDocs(query(collection(db, CLUB_MEMBERS_COLLECTION), where('user_id', '==', uid)));
    const clubs = snap.docs
      .map((d) => d.data())
      .filter((m) => m.club_id && m.club_name)
      .map((m) => ({ id: m.club_id, name: m.club_name, role: m.role || 'member' }));
    return clubs;
  } catch (err) {
    logger.error('Falha ao listar clubes do atleta para o diretório:', err);
    return [];
  }
}

/**
 * Sincroniza o documento público do atleta. Defensivo: nunca lança erro para
 * não interromper fluxos críticos (login, salvar perfil).
 *
 * Não sobrescreve campos com string vazia (ver `filterEmptyStringFields`):
 * isso evita perder dados válidos do Firestore quando o `users/{uid}` não tem
 * um campo (ex.: `photo_url`), o spread trazia `undefined`, e o build
 * convertia em `''` antes do `setDoc({ merge: true })` — bug que apagava a
 * foto do atleta na primeira oportunidade.
 */
export async function syncAthleteProfile(user, profile = {}) {
  if (!db || !user?.uid) return;
  try {
    // O `users/{uid}` gravado é a fonte de verdade e vence o perfil recebido:
    // quem chama costuma passar o perfil da MEMÓRIA da tela, e um perfil velho
    // ali (ex.: o cadastro criado sem nome) regravava o espelho com o nome do
    // e-mail. Leitura que falha cai no perfil recebido, como antes.
    const gravado = await getDoc(doc(db, 'users', user.uid))
      .then((s) => (s.exists() ? s.data() : {}))
      .catch(() => ({}));
    const merged = { email: user.email, photo_url: user.photoURL || '', ...profile, ...gravado };
    const clubs = await listUserClubsSummary(user.uid);
    const publicProfile = buildAthletePublicProfile(user.uid, merged, clubs);
    const payload = filterEmptyStringFields({
      ...publicProfile,
      updated_at: serverTimestamp(),
    });
    if (Object.keys(payload).length <= 1) {
      // só updated_at — nada para sincronizar; evita no-op Firestore write
      return;
    }
    await setDoc(doc(db, ATHLETE_DIRECTORY_COLLECTION, user.uid), comContatosPrivadosApagados(payload, publicProfile), { merge: true });
  } catch (err) {
    logger.error('Falha ao sincronizar perfil de atleta no diretório:', err);
  }
}

/**
 * Restaura o `athlete_profiles/{uid}` a partir do `users/{uid}` (fonte de
 * verdade operacional). Útil quando o espelho público foi sobrescrito com
 * dados vazios/errados (ex.: bug antigo do `syncAthleteProfile`).
 *
 * Permissão: apenas `platform_admin` (a Firestore rule de
 * `athlete_profiles/{uid}.update` precisa incluir `isPlatformAdmin()` para
 * essa função funcionar). Audit log incluído.
 *
 * @param {string} uid
 * @param {object} actor
 * @returns {Promise<{ ok: true, uid: string, fieldsWritten: number } | { ok: false, reason: string }>}
 */
export async function restoreAthleteProfileFromUserDoc(uid, actor) {
  if (!db || !uid) return { ok: false, reason: t('UID inválido.') };
  if (!actor?.uid) return { ok: false, reason: t('Usuário não autenticado.') };
  const userSnap = await getDoc(doc(db, 'users', uid));
  if (!userSnap.exists()) return { ok: false, reason: t('Cadastro {uid} não encontrado.', { uid }) };
  const userProfile = { uid, ...userSnap.data() };
  // Com `[]` o espelho perdia a lista de clubes a cada correção do admin.
  const publicProfile = buildAthletePublicProfile(uid, userProfile, await listUserClubsSummary(uid));
  const payload = filterEmptyStringFields({
    ...publicProfile,
    updated_at: serverTimestamp(),
    restored_at: serverTimestamp(),
    restored_by: actor.uid,
  });
  await setDoc(doc(db, ATHLETE_DIRECTORY_COLLECTION, uid), comContatosPrivadosApagados(payload, publicProfile), { merge: true });
  // Audit log
  try {
    const { createAuditLog } = await import('@/core/services/auditService');
    await createAuditLog({
      action: 'athlete_profile_restored',
      actor,
      userId: uid,
      userName: userProfile.platform_name || userProfile.full_name,
      userEmail: userProfile.email,
      details: {
        target_collection: ATHLETE_DIRECTORY_COLLECTION,
        target_id: uid,
        fields_written: Object.keys(payload).length,
      },
    });
  } catch (err) {
    logger.warn('Audit log não pôde ser gravado em restoreAthleteProfileFromUserDoc:', err);
  }
  return { ok: true, uid, fieldsWritten: Object.keys(payload).length };
}

/**
 * Re-sincroniza EM LOTE o espelho público `athlete_profiles/{uid}` a partir da
 * fonte de verdade `users/{uid}`. Serve para propagar dados inseridos
 * manualmente no `users` (ex.: `dupr_id`, `gender`, `competition_gender`,
 * `court_side`) que não passaram por `syncAthleteProfile` e, por isso, não
 * apareciam no diretório.
 *
 * Segurança/robustez:
 * - Só atualiza espelhos que JÁ EXISTEM (interseção `users` ∩ `athlete_profiles`),
 *   então nunca cria entradas novas no diretório.
 * - Escreve com `{ merge: true }`, preservando campos fora da projeção pública
 *   (ex.: `hidden`, `hidden_at`, `restored_at`, `restored_by`).
 * - `filterEmptyStringFields` evita sobrescrever valores válidos (ex.: foto) com
 *   string vazia — mesma proteção do `syncAthleteProfile`.
 * - Telefone, e-mail e endereço que a pessoa não deixou públicos são APAGADOS
 *   do espelho (perfis antigos ainda podem guardá-los) — rodar a
 *   re-sincronização é o que limpa o diretório inteiro de uma vez.
 * - `dryRun` apenas conta o que seria feito, sem escrever nada.
 * - Um único `audit_log` de resumo (não um por atleta).
 *
 * Permissão: apenas `platform_admin` (rule de `athlete_profiles/{uid}` já
 * inclui `isPlatformAdmin()`).
 *
 * @param {object} actor
 * @param {{ dryRun?: boolean }} [options]
 * @returns {Promise<{ ok: true, dryRun: boolean, scanned: number, mirrors: number, written: number, summary: object } | { ok: false, reason: string }>}
 */
export async function resyncAllAthleteProfilesFromUsers(actor, options = {}) {
  if (!db) return { ok: false, reason: t('Firestore indisponível.') };
  if (!actor?.uid) return { ok: false, reason: t('Usuário não autenticado.') };
  const dryRun = options.dryRun === true;

  // Leituras de coleção (fonte de verdade, espelhos existentes e vínculos de
  // clube). Uma leitura de `club_members` substitui N consultas por usuário.
  const [usersSnap, mirrorsSnap, membersSnap] = await Promise.all([
    getDocs(collection(db, 'users')),
    getDocs(collection(db, ATHLETE_DIRECTORY_COLLECTION)),
    getDocs(collection(db, CLUB_MEMBERS_COLLECTION)),
  ]);

  const users = usersSnap.docs.map((d) => ({ uid: d.id, ...d.data() }));
  const mirrorIds = new Set(mirrorsSnap.docs.map((d) => d.id));
  const clubsByUser = groupClubsByUser(membersSnap.docs.map((d) => d.data()));

  const { writes, summary } = buildAthleteProfilesResyncPlan({ users, mirrorIds, clubsByUser });

  if (dryRun) {
    return { ok: true, dryRun: true, scanned: users.length, mirrors: mirrorIds.size, written: 0, summary };
  }

  // Escrita em lotes (writeBatch aceita até 500 ops; usamos 400 por segurança).
  const CHUNK = 400;
  let written = 0;
  for (let i = 0; i < writes.length; i += CHUNK) {
    const slice = writes.slice(i, i + CHUNK);
    const batch = writeBatch(db);
    for (const { uid, payload } of slice) {
      // Apaga o contato que a pessoa não deixou público: com `merge`, o
      // telefone antigo ficaria no documento (e a regra recusaria o lote).
      batch.set(
        doc(db, ATHLETE_DIRECTORY_COLLECTION, uid),
        comContatosPrivadosApagados({ ...payload, updated_at: serverTimestamp() }, payload),
        { merge: true },
      );
    }
    await batch.commit();
    written += slice.length;
  }

  try {
    await createAuditLog({
      action: 'athlete_profiles_resynced',
      actor,
      details: { scanned: users.length, mirrors: mirrorIds.size, written, ...summary },
    });
  } catch (err) {
    logger.warn('Audit log não pôde ser gravado em resyncAllAthleteProfilesFromUsers:', err);
  }

  return { ok: true, dryRun: false, scanned: users.length, mirrors: mirrorIds.size, written, summary };
}

/** Lista atletas visíveis no diretório (somente quem optou por aparecer). */
export async function listAthletes() {
  if (!db) return [];
  const snap = await getDocs(
    query(collection(db, ATHLETE_DIRECTORY_COLLECTION), where('directory_listed', '==', true)),
  );
  // Exclui atletas ocultados pela moderação (contas de teste/falsas). O filtro é
  // no cliente para não exigir índice composto novo; sem docs ocultos, é no-op.
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((a) => a.hidden !== true);
}

/**
 * Oculta/reexibe um atleta (moderação — flag athlete_moderation). Marca `hidden`
 * no `users/{uid}` (fonte usada pelo seletor admin) e no `athlete_profiles/{uid}`
 * (espelho usado pelo diretório/seletor de parceiro). Reversível — não apaga
 * nada. Registra em `audit_logs`.
 *
 * @param {string} uid
 * @param {boolean} hidden
 * @param {object} actor
 */
export async function setAthleteHidden(uid, hidden, actor) {
  if (!db) throw new Error(t('Firestore indisponível.'));
  if (!uid) throw new Error(t('UID do atleta é obrigatório.'));
  const flag = hidden === true;
  const meta = {
    hidden: flag,
    hidden_at: flag ? serverTimestamp() : null,
    hidden_by: flag ? (actor?.uid || null) : null,
    updated_at: serverTimestamp(),
  };
  // Espelho público primeiro (platform_admin já tem permissão de escrita);
  // depois a fonte operacional. merge:true nunca sobrescreve outros campos.
  await setDoc(doc(db, ATHLETE_DIRECTORY_COLLECTION, uid), meta, { merge: true });
  await setDoc(doc(db, 'users', uid), meta, { merge: true });
  await createAuditLog({
    action: flag ? 'athlete_hidden' : 'athlete_unhidden',
    actor,
    details: { uid },
  });
}

/**
 * Lista TODOS os perfis de atleta da plataforma (sem o filtro de diretório).
 * Como `syncAthleteProfile` roda no login de todo usuário, isto equivale ao
 * conjunto de usuários da plataforma — usado para o admin escolher quem
 * convidar para um clube (inclusive quem optou por não aparecer no diretório).
 */
export async function listAllAthleteProfiles() {
  if (!db) return [];
  const snap = await getDocs(collection(db, ATHLETE_DIRECTORY_COLLECTION));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/** Obtém um atleta do diretório pelo uid. */
export async function getAthlete(uid) {
  if (!db || !uid) return null;
  const snap = await getDoc(doc(db, ATHLETE_DIRECTORY_COLLECTION, uid));
  if (!snap.exists()) return null;
  return { id: snap.id, ...snap.data() };
}

/** Remove a presença do atleta no diretório (uso pelo próprio usuário). */
export async function removeAthleteProfile(uid) {
  if (!db || !uid) return;
  await deleteDoc(doc(db, ATHLETE_DIRECTORY_COLLECTION, uid));
}
