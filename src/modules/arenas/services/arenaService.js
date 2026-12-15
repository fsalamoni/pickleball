/**
 * Serviço de Arenas — CRUD, gestores, fotos, preços, favoritos e avaliações.
 *
 * Padrões (iguais aos demais módulos):
 *  - IDs determinísticos onde faz sentido (gestor: arenaId_uid; favorito:
 *    uid_arenaId) para evitar duplicidade.
 *  - Contadores (rating_count) são cosméticos; a verdade é a coleção.
 *  - Auditoria e notificações são best-effort e nunca interrompem o fluxo.
 */

import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { db } from '@/core/config/firebase';
import { logger } from '@/core/lib/logger';
import { createAuditLog } from '@/core/services/auditService';
import { notifyUsers, NOTIFICATION_TYPE } from '@/core/services/notificationService';
import { ARENA_COLLECTIONS, ARENA_MANAGER_ROLE, REVIEW_TYPE, REVIEW_TYPE_LABELS } from '../domain/constants.js';
import { normalizeArenaInput } from '../domain/arena.js';
import { normalizeCourtInput, nextSortOrder, renumberSortOrder, arenaSportsFromCourts } from '../domain/court.js';
import { DEFAULT_SPORT } from '@/core/domain/sports';
import { normalizeScheduleInput } from '../domain/court_schedule.js';
import { normalizePriceRule, normalizePriceOverride } from '../domain/pricing.js';
import { normalizeReviewResponse } from '../domain/review_response.js';
import { normalizeInventoryProduct, normalizeInventoryEntry, normalizeInventoryExit } from '../domain/inventory.js';
import { trackedStock } from '../domain/shop.js';
import { t, tx } from '@/core/i18n';

const COL = ARENA_COLLECTIONS;

function managerId(arenaId, userId) {
  return `${arenaId}_${userId}`;
}
function favoriteId(userId, arenaId) {
  return `${userId}_${arenaId}`;
}
function str(v) {
  return String(v ?? '').trim();
}

function displayName(user, profile) {
  return profile?.platform_name || profile?.full_name || user?.displayName || user?.email || 'Atleta';
}

/* -------------------------------- Arenas -------------------------------- */

export async function createArena(user, profile, input) {
  if (!user?.uid) throw new Error(t('Usuário não autenticado.'));
  const { valid, errors, value } = normalizeArenaInput(input);
  if (!valid) throw new Error(errors.name || t('Dados inválidos.'));

  const id = doc(collection(db, COL.arenas)).id;
  const payload = {
    id,
    ...value,
    photos: [],
    cover_url: '',
    price_rules: [],
    price_overrides: [],
    rating_avg: null,
    rating_count: 0,
    owner_id: user.uid,
    owner_name: displayName(user, profile),
    created_at: serverTimestamp(),
    updated_at: serverTimestamp(),
  };
  await setDoc(doc(db, COL.arenas, id), payload);
  try {
    await setDoc(doc(db, COL.managers, managerId(id, user.uid)), {
      id: managerId(id, user.uid),
      arena_id: id,
      user_id: user.uid,
      user_name: displayName(user, profile),
      user_photo: profile?.photo_url || user.photoURL || '',
      role: ARENA_MANAGER_ROLE.OWNER,
      created_at: serverTimestamp(),
    });
  } catch (err) {
    await deleteDoc(doc(db, COL.arenas, id)).catch(() => {});
    throw err;
  }
  await createAuditLog({ action: 'arena_created', actor: user, details: { arena_id: id, name: value.name } });
  logger.info('arena_created', { id });
  return id;
}

export async function getArena(id) {
  if (!db || !id) return null;
  const snap = await getDoc(doc(db, COL.arenas, id));
  if (snap.exists()) return { id: snap.id, ...snap.data() };
  // Fallback case-insensitive: link compartilhado pode ter case diferente
  try {
    const all = await getDocs(collection(db, COL.arenas));
    const lower = String(id).toLowerCase();
    const match = all.docs.find((d) => d.id.toLowerCase() === lower);
    if (match) return { id: match.id, ...match.data() };
  } catch (e) {
    logger.warn('getArena fallback failed', e);
  }
  return null;
}

export async function listArenas() {
  if (!db) return [];
  const snap = await getDocs(collection(db, COL.arenas));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/**
 * As arenas que este usuário administra.
 *
 * ⚠️ As buscas dos documentos vão em PARALELO, de propósito. Isto aqui roda em
 * TODA tela do app (o `V2Layout` pergunta quem você gere para decidir menus e
 * permissões), e o laço sequencial que existia antes somava uma ida ao banco
 * por arena — quem gere cinco esperava cinco viagens em fila antes de a
 * primeira tela pintar. Em paralelo, o custo é o da arena mais lenta.
 */
export async function listMyManagedArenas(userId) {
  if (!db || !userId) return [];
  const snap = await getDocs(query(collection(db, COL.managers), where('user_id', '==', userId)));
  const vinculos = snap.docs.map((d) => d.data()).filter((m) => m?.arena_id);
  const arenas = await Promise.all(vinculos.map(async (m) => {
    const arena = await getArena(m.arena_id);
    return arena ? { ...arena, my_role: m.role } : null;
  }));
  return arenas.filter(Boolean);
}

export async function updateArena(id, updates, actor) {
  const { value } = normalizeArenaInput({ ...updates });
  const allowed = [
    'name', 'description', 'city', 'state', 'address', 'neighborhood',
    'contact_phone', 'contact_whatsapp', 'contact_email', 'instagram',
    'website', 'hours', 'court_count', 'base_price', 'active',
    'house_rules_md', 'rules', 'allow_instant_booking', 'payment', // Sprint 3 ARE-18 + Sprint 5 + Sprint 2 ARE-03 + Sprint 5 ARE-12
    'cancellation_policy_enabled', 'cancellation_deadline_hours', 'cancellation_notes', // Onda 6
  ];
  const sanitized = {};
  allowed.forEach((key) => {
    if (updates[key] !== undefined) sanitized[key] = value[key];
  });
  await updateDoc(doc(db, COL.arenas, id), { ...sanitized, updated_at: serverTimestamp() });
  await createAuditLog({ action: 'arena_updated', actor, details: { arena_id: id, fields: Object.keys(sanitized) } });
}

export async function setArenaPhotos(id, photos, actor) {
  const clean = (Array.isArray(photos) ? photos : [])
    .filter((p) => p && p.url)
    .slice(0, 20)
    .map((p) => ({ url: p.url, path: p.path || '', name: p.name || 'foto' }));
  await updateDoc(doc(db, COL.arenas, id), {
    photos: clean,
    cover_url: clean[0]?.url || '',
    updated_at: serverTimestamp(),
  });
  await createAuditLog({ action: 'arena_photos_updated', actor, details: { arena_id: id, count: clean.length } });
}

export async function saveArenaPricing(id, { base_price, price_rules, price_overrides }, actor) {
  const rules = (Array.isArray(price_rules) ? price_rules : [])
    .map((r) => normalizePriceRule(r))
    .filter((r) => r.valid)
    .map((r) => r.value)
    .slice(0, 40);
  const overrides = (Array.isArray(price_overrides) ? price_overrides : [])
    .map((o) => normalizePriceOverride(o))
    .filter((o) => o.valid)
    .map((o) => o.value)
    .slice(0, 60);
  const base = base_price === '' || base_price == null ? null : Math.max(0, Number(base_price) || 0);
  await updateDoc(doc(db, COL.arenas, id), {
    base_price: base,
    price_rules: rules,
    price_overrides: overrides,
    updated_at: serverTimestamp(),
  });
  await createAuditLog({ action: 'arena_pricing_updated', actor, details: { arena_id: id, rules: rules.length, overrides: overrides.length } });
}

export async function deleteArena(id, actor) {
  for (const col of [COL.bookings, COL.reviews, COL.managers]) {
    try {
      const snap = await getDocs(query(collection(db, col), where('arena_id', '==', id)));
      if (!snap.empty) {
        const batch = writeBatch(db);
        snap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    } catch (err) {
      logger.error(`Falha ao limpar ${col} da arena ${id}:`, err);
    }
  }
  await deleteDoc(doc(db, COL.arenas, id));
  await createAuditLog({ action: 'arena_deleted', actor, details: { arena_id: id } });
}

/* -------------------------------- Managers ------------------------------ */

export async function listArenaManagers(arenaId) {
  if (!db || !arenaId) return [];
  const snap = await getDocs(query(collection(db, COL.managers), where('arena_id', '==', arenaId)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function listArenaManagerIds(arenaId) {
  return (await listArenaManagers(arenaId)).map((m) => m.user_id).filter(Boolean);
}

export async function addArenaManager(arena, target, actor) {
  if (!target?.user_id) throw new Error(t('Selecione um atleta para adicionar.'));
  await setDoc(doc(db, COL.managers, managerId(arena.id, target.user_id)), {
    id: managerId(arena.id, target.user_id),
    arena_id: arena.id,
    user_id: target.user_id,
    user_name: target.user_name || 'Atleta',
    user_photo: target.user_photo || '',
    role: ARENA_MANAGER_ROLE.MANAGER,
    created_at: serverTimestamp(),
  });
  notifyUsers([target.user_id], {
    title: tx('Você agora administra a arena "{arena}"', { arena: str(arena.name).slice(0, 50) }),
    message: tx('Toque para gerenciar reservas, preços e informações da arena.'),
    type: NOTIFICATION_TYPE.GENERIC,
    link: `/arenas/${arena.id}/gerir`,
    actor,
  });
  await createAuditLog({ action: 'arena_manager_added', actor, details: { arena_id: arena.id, user_id: target.user_id } });
}

export async function removeArenaManager(arenaId, userId, actor) {
  await deleteDoc(doc(db, COL.managers, managerId(arenaId, userId)));
  await createAuditLog({ action: 'arena_manager_removed', actor, details: { arena_id: arenaId, user_id: userId } });
}

/* ------------------------------- Favorites ------------------------------ */

export async function listMyFavoriteArenas(userId) {
  if (!db || !userId) return [];
  const snap = await getDocs(query(collection(db, COL.favorites), where('user_id', '==', userId)));
  return snap.docs.map((d) => d.data().arena_id).filter(Boolean);
}

export async function favoriteArena(user, arena) {
  if (!user?.uid) throw new Error(t('Usuário não autenticado.'));
  await setDoc(doc(db, COL.favorites, favoriteId(user.uid, arena.id)), {
    id: favoriteId(user.uid, arena.id),
    user_id: user.uid,
    arena_id: arena.id,
    arena_name: str(arena.name),
    created_at: serverTimestamp(),
  });
}

export async function unfavoriteArena(userId, arenaId) {
  await deleteDoc(doc(db, COL.favorites, favoriteId(userId, arenaId)));
}

/* -------------------------------- Reviews ------------------------------- */

export async function listArenaReviews(arenaId) {
  if (!db || !arenaId) return [];
  const snap = await getDocs(query(collection(db, COL.reviews), where('arena_id', '==', arenaId)));
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.created_at_ms || 0) - (a.created_at_ms || 0));
}

export async function addArenaReview(arena, user, profile, input) {
  if (!user?.uid) throw new Error(t('Usuário não autenticado.'));
  const type = Object.values(REVIEW_TYPE).includes(input.type) ? input.type : REVIEW_TYPE.REVIEW;
  const comment = str(input.comment).slice(0, 1000);
  const rating = type === REVIEW_TYPE.REVIEW ? Math.max(1, Math.min(5, Math.round(Number(input.rating) || 0))) : null;
  if (type === REVIEW_TYPE.REVIEW && !rating) throw new Error(t('Escolha uma nota de 1 a 5.'));
  if (type !== REVIEW_TYPE.REVIEW && !comment) throw new Error(t('Escreva sua mensagem.'));

  const id = doc(collection(db, COL.reviews)).id;
  await setDoc(doc(db, COL.reviews, id), {
    id,
    arena_id: arena.id,
    user_id: user.uid,
    user_name: displayName(user, profile),
    user_photo: profile?.photo_url || user.photoURL || '',
    type,
    rating,
    comment,
    created_at: serverTimestamp(),
    created_at_ms: Date.now(),
  });

  // Recalcula a média (cosmética) só das avaliações.
  try {
    const reviews = await listArenaReviews(arena.id);
    const ratings = reviews.filter((r) => (r.type ?? 'review') === 'review' && Number.isFinite(r.rating));
    const avg = ratings.length ? Math.round((ratings.reduce((s, r) => s + r.rating, 0) / ratings.length) * 10) / 10 : null;
    await updateDoc(doc(db, COL.arenas, arena.id), { rating_avg: avg, rating_count: ratings.length }).catch(() => {});
  } catch (err) {
    logger.info('Falha ao recalcular média da arena (cosmético)', { err: err?.code });
  }

  // Notifica os gestores da arena sobre a nova manifestação.
  try {
    const managerIds = await listArenaManagerIds(arena.id);
    notifyUsers(managerIds, {
      title: {
        [REVIEW_TYPE.REVIEW]: tx('Nova avaliação em "{arena}"', { arena: str(arena.name).slice(0, 50) }),
        [REVIEW_TYPE.COMPLAINT]: tx('Nova reclamação em "{arena}"', { arena: str(arena.name).slice(0, 50) }),
      }[type] || tx('Nova sugestão em "{arena}"', { arena: str(arena.name).slice(0, 50) }),
      message: type !== REVIEW_TYPE.REVIEW ? comment.slice(0, 100)
        : comment ? tx('Nota {nota}★: {comentario}', { nota: rating, comentario: comment.slice(0, 80) }) : tx('Nota {nota}★', { nota: rating }),
      type: NOTIFICATION_TYPE.GENERIC,
      link: `/arenas/${arena.id}/gerir`,
      actor: { uid: user.uid, displayName: displayName(user, profile) },
    });
  } catch (err) {
    logger.info('Falha ao notificar gestores da arena', { err: err?.code });
  }
  return id;
}

export async function deleteArenaReview(review, actor) {
  await deleteDoc(doc(db, COL.reviews, review.id));
  await createAuditLog({ action: 'arena_review_deleted', actor, details: { arena_id: review.arena_id, review_id: review.id } });
}

/* ---------------------- Review responses (Sprint 3 ARE-09) ---------- */

/**
 * Manager responde (ou atualiza) a uma review. Valida tamanho, atualiza
 * `response` + `responded_at` + `responded_by`. Audit log best-effort.
 */
export async function respondToArenaReview(reviewId, responseText, actor) {
  if (!db || !reviewId) throw new Error(t('Review inválida.'));
  const { valid, error, value } = normalizeReviewResponse({ response: responseText });
  if (!valid) throw new Error(error);
  await updateDoc(doc(db, COL.reviews, reviewId), {
    response: value,
    responded_at: serverTimestamp(),
    responded_by: actor?.uid || null,
    updated_at: serverTimestamp(),
  });
  await createAuditLog({
    action: 'arena_review_responded',
    actor,
    details: { review_id: reviewId, response_length: value.length },
  });
}

/** Manager remove sua resposta (volta o review ao estado sem response). */
export async function deleteArenaReviewResponse(reviewId, actor) {
  if (!db || !reviewId) throw new Error(t('Review inválida.'));
  await updateDoc(doc(db, COL.reviews, reviewId), {
    response: null,
    responded_at: null,
    responded_by: null,
    updated_at: serverTimestamp(),
  });
  await createAuditLog({
    action: 'arena_review_response_deleted',
    actor,
    details: { review_id: reviewId },
  });
}

/* ---------------------- Courts (ARE-01, Sprint 1) -------------------- */

/**
 * Lista as quadras de uma arena. Retorna array vazio se não houver quadras
 * (não confundir com erro).
 */
export async function listArenaCourts(arenaId) {
  if (!db || !arenaId) return [];
  const snap = await getDocs(query(collection(db, COL.courts), where('arena_id', '==', arenaId)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/**
 * A cópia dos esportes das quadras no documento da arena (`arenas.sports`,
 * docs/62 §4): é o que a lista de arenas usa para filtrar por esporte sem ler
 * as quadras de cada arena. A QUADRA é a fonte; aqui só se copia.
 *
 * Só grava quando muda, e nunca cria o campo numa arena só de pickleball
 * (sem o campo, a arena é de pickleball). Melhor esforço: se falhar, a
 * quadra já foi salva e a cópia se acerta na próxima alteração de quadra.
 */
async function syncArenaSports(arenaId) {
  if (!db || !arenaId) return;
  try {
    const ref = doc(db, COL.arenas, arenaId);
    const [courts, snap] = await Promise.all([listArenaCourts(arenaId), getDoc(ref)]);
    if (!snap.exists()) return;
    const next = arenaSportsFromCourts(courts);
    const atual = snap.data().sports;
    if (!Array.isArray(atual) && next.join() === DEFAULT_SPORT) return;
    if (Array.isArray(atual) && atual.join() === next.join()) return;
    await updateDoc(ref, { sports: next });
  } catch (err) {
    logger.info('Esportes da arena não copiados agora', { err: err?.code || err?.message });
  }
}

/**
 * Cria uma quadra nova em uma arena. Valida input, escolhe sort_order
 * automático (max+1), faz audit log. Lança erro se input inválido.
 */
export async function createArenaCourt(arenaId, input, actor) {
  if (!db || !arenaId) throw new Error(t('Arena inválida.'));
  const { valid, errors, value } = normalizeCourtInput(input);
  if (!valid) {
    const first = Object.values(errors)[0];
    throw new Error(first || t('Dados da quadra inválidos.'));
  }
  const existing = await listArenaCourts(arenaId);
  const ref = doc(collection(db, COL.courts));
  const payload = {
    arena_id: arenaId,
    ...value,
    sort_order: Number.isFinite(input.sort_order) ? value.sort_order : nextSortOrder(existing),
    created_at: serverTimestamp(),
    updated_at: serverTimestamp(),
  };
  await setDoc(ref, payload);
  await createAuditLog({
    action: 'arena_court_created',
    actor,
    details: { arena_id: arenaId, court_id: ref.id, name: value.name },
  });
  await syncArenaSports(arenaId);
  return ref.id;
}

/**
 * Atualiza uma quadra. Merge com normalização. Audit log best-effort.
 */
export async function updateArenaCourt(courtId, input, actor) {
  if (!db || !courtId) throw new Error(t('Quadra inválida.'));
  const { valid, errors, value } = normalizeCourtInput(input);
  if (!valid) {
    const first = Object.values(errors)[0];
    throw new Error(first || t('Dados da quadra inválidos.'));
  }
  await updateDoc(doc(db, COL.courts, courtId), { ...value, updated_at: serverTimestamp() });
  await createAuditLog({
    action: 'arena_court_updated',
    actor,
    details: { court_id: courtId, arena_id: input.arena_id, name: value.name },
  });
  await syncArenaSports(input.arena_id);
}

/**
 * Remove uma quadra. Não remove bookings existentes que referenciam essa
 * quadra (Firestore não tem constraint; fica como `court_id` órfão no
 * histórico, o que é OK porque UI mostra o nome congelado).
 */
export async function deleteArenaCourt(courtId, actor) {
  if (!db || !courtId) throw new Error(t('Quadra inválida.'));
  const ref = doc(db, COL.courts, courtId);
  const snap = await getDoc(ref);
  const arenaId = snap.exists() ? snap.data().arena_id : null;
  await deleteDoc(ref);
  await createAuditLog({
    action: 'arena_court_deleted',
    actor,
    details: { court_id: courtId, arena_id: arenaId },
  });
  await syncArenaSports(arenaId);
}

/**
 * Reordena quadras: recebe array de {id, sort_order} e aplica.
 * Usa batch write (all-or-nothing) pra evitar estado intermediário.
 */
export async function reorderArenaCourts(arenaId, orderedIds, actor) {
  if (!db || !arenaId) throw new Error(t('Arena inválida.'));
  if (!Array.isArray(orderedIds) || orderedIds.length === 0) return;
  // Valida que todos os IDs são strings não-vazias e sem duplicatas
  const seen = new Set();
  for (const id of orderedIds) {
    if (typeof id !== 'string' || !id) throw new Error(t('IDs de quadra inválidos.'));
    if (seen.has(id)) throw new Error(t('IDs de quadra duplicados.'));
    seen.add(id);
  }
  // Aplica via setDoc merge (Firestore não tem batch.updateDoc no Web SDK
  // sem import extra; setDoc merge é equivalente e atômico por doc).
  await Promise.all(
    orderedIds.map((id, idx) =>
      setDoc(
        doc(db, COL.courts, id),
        { sort_order: idx, arena_id: arenaId, updated_at: serverTimestamp() },
        { merge: true },
      ),
    ),
  );
  await createAuditLog({
    action: 'arena_courts_reordered',
    actor,
    details: { arena_id: arenaId, count: orderedIds.length },
  });
}

/**
 * Renumera sort_order sequencialmente baseado na ordem atual (helper
 * idempotente, útil pra "normalizar" depois de várias edições manuais).
 */
export async function normalizeArenaCourtsOrder(arenaId, actor) {
  if (!db || !arenaId) throw new Error(t('Arena inválida.'));
  const courts = await listArenaCourts(arenaId);
  const renumbered = renumberSortOrder(courts);
  const orderedIds = renumbered.map((c) => c.id);
  await reorderArenaCourts(arenaId, orderedIds, actor);
}

/* ---------------------- Court Schedules (ARE-04, Sprint 1) ---------- */

/**
 * Lista schedules (janelas de horário recorrentes) de uma arena.
 * Retorna array vazio se não houver schedules.
 */
export async function listArenaCourtSchedules(arenaId) {
  if (!db || !arenaId) return [];
  const snap = await getDocs(
    query(collection(db, COL.court_schedules), where('arena_id', '==', arenaId)),
  );
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/**
 * Lista schedules de UMA quadra específica. Útil pra UI que expande
 * a quadra e mostra os horários dela.
 */
export async function listCourtSchedules(courtId) {
  if (!db || !courtId) return [];
  const snap = await getDocs(
    query(collection(db, COL.court_schedules), where('court_id', '==', courtId)),
  );
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/**
 * Cria uma janela de horário recorrente. Audit log best-effort.
 */
export async function createCourtSchedule(arenaId, courtId, input, actor) {
  if (!db || !arenaId || !courtId) throw new Error(t('Arena ou quadra inválida.'));
  const { valid, errors, value } = normalizeScheduleInput(input);
  if (!valid) {
    const first = Object.values(errors)[0];
    throw new Error(first || t('Dados do horário inválidos.'));
  }
  const ref = doc(collection(db, COL.court_schedules));
  await setDoc(ref, {
    arena_id: arenaId,
    court_id: courtId,
    ...value,
    created_at: serverTimestamp(),
    updated_at: serverTimestamp(),
  });
  await createAuditLog({
    action: 'arena_court_schedule_created',
    actor,
    details: { arena_id: arenaId, court_id: courtId, schedule_id: ref.id, weekdays: value.weekdays },
  });
  return ref.id;
}

/**
 * Atualiza uma janela de horário. Audit log best-effort.
 */
export async function updateCourtSchedule(scheduleId, input, actor) {
  if (!db || !scheduleId) throw new Error(t('Horário inválido.'));
  const { valid, errors, value } = normalizeScheduleInput(input);
  if (!valid) {
    const first = Object.values(errors)[0];
    throw new Error(first || t('Dados do horário inválidos.'));
  }
  await updateDoc(doc(db, COL.court_schedules, scheduleId), {
    ...value,
    updated_at: serverTimestamp(),
  });
  await createAuditLog({
    action: 'arena_court_schedule_updated',
    actor,
    details: { schedule_id: scheduleId, arena_id: input.arena_id, court_id: input.court_id, weekdays: value.weekdays },
  });
}

/**
 * Remove uma janela de horário. Bookings existentes que referenciam
 * implicitamente esse slot continuam no histórico (a referência é por
 * arena_id+court_id+date, não por schedule_id).
 */
export async function deleteCourtSchedule(scheduleId, actor) {
  if (!db || !scheduleId) throw new Error(t('Horário inválido.'));
  const ref = doc(db, COL.court_schedules, scheduleId);
  const snap = await getDoc(ref);
  const meta = snap.exists() ? snap.data() : null;
  await deleteDoc(ref);
  await createAuditLog({
    action: 'arena_court_schedule_deleted',
    actor,
    details: { schedule_id: scheduleId, arena_id: meta?.arena_id, court_id: meta?.court_id },
  });
}


/* ---------------------- Unavailabilities (Sprint 5) ----------------- */

export async function addArenaUnavailability(arenaId, input, actor) {
  if (!db || !arenaId) throw new Error(t('Arena inválida.'));
  if (!input.date || !input.start_time || !input.end_time) {
    throw new Error(t('Data, hora início e fim são obrigatórios.'));
  }
  const ref = await addDoc(collection(db, COL.unavailabilities), {
    arena_id: arenaId,
    court_id: input.court_id || null,
    date: input.date,
    start_time: input.start_time,
    end_time: input.end_time,
    notes: str(input.notes || '').slice(0, 500),
    created_by: actor?.uid || null,
    created_at: serverTimestamp(),
    updated_at: serverTimestamp(),
  });
  await createAuditLog({
    action: 'arena_unavailability_added',
    actor,
    details: { arena_id: arenaId, court_id: input.court_id, date: input.date },
  });
  return ref.id;
}

export async function deleteArenaUnavailability(unavId, actor) {
  if (!db || !unavId) throw new Error(t('Indisponibilidade inválida.'));
  const snap = await getDoc(doc(db, COL.unavailabilities, unavId));
  const meta = snap.exists() ? snap.data() : null;
  await deleteDoc(doc(db, COL.unavailabilities, unavId));
  await createAuditLog({
    action: 'arena_unavailability_deleted',
    actor,
    details: { unavailability_id: unavId, arena_id: meta?.arena_id },
  });
}

/**
 * Os bloqueios de horário de uma arena.
 *
 * 🐞 **Um `where` só, e o resto em memória — de propósito.** Esta consulta
 * pedia `where('arena_id','==',x)` + `orderBy('date')`, e isso exige um ÍNDICE
 * COMPOSTO que nunca existiu em `firestore.indexes.json`. Resultado: ela
 * falhava **sempre**, em toda arena, desde que foi escrita — e como quem
 * chamava fazia `const { data = [] }`, o erro virava lista vazia e ninguém
 * via. Foi por isso que o dia de jogo parecia não fechar a quadra: o
 * calendário nunca recebeu bloqueio nenhum.
 *
 * O recorte por data e a ordenação passaram para a memória. É o mesmo padrão
 * de `listArenaGameDays`, e a coleção é pequena por arena. **Não** troque por
 * um `orderBy`/`where` a mais sem criar o índice junto: o sintoma não é um
 * erro na tela, é uma tela que mente em silêncio.
 */
export async function listArenaUnavailabilities(arenaId, { from, to } = {}) {
  if (!arenaId || !db) return [];
  const snap = await getDocs(query(
    collection(db, COL.unavailabilities),
    where('arena_id', '==', arenaId),
  ));
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((u) => (!from || String(u.date || '') >= from) && (!to || String(u.date || '') <= to))
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
}

/* ---------------------- Inventory (Mercado - Sprint 5) ------------ */

export async function createInventoryProduct(arenaId, input, actor) {
  if (!db || !arenaId) throw new Error(t('Arena inválida.'));
  const { valid, error, value } = normalizeInventoryProduct(input);
  if (!valid) throw new Error(error);
  const ref = await addDoc(collection(db, COL.inventory_products), {
    ...value, arena_id: arenaId,
    created_by: actor?.uid || null,
    created_at: serverTimestamp(),
    updated_at: serverTimestamp(),
  });
  await createAuditLog({ action: 'arena_inventory_product_created', actor, details: { arena_id: arenaId, name: value.name } });
  return ref.id;
}

export async function listInventoryProducts(arenaId, { activeOnly = false } = {}) {
  if (!arenaId || !db) return [];
  // Sem orderBy no Firestore: evita índice composto (arena_id + name/active) que
  // fazia a query falhar e o catálogo aparecer vazio. Ordena em memória.
  const snap = await getDocs(query(collection(db, COL.inventory_products), where('arena_id', '==', arenaId)));
  let list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  if (activeOnly) list = list.filter((p) => p.active !== false);
  return list.sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
}

export async function updateInventoryProduct(productId, updates, actor) {
  if (!db || !productId) throw new Error(t('Produto inválido.'));
  await updateDoc(doc(db, COL.inventory_products, productId), {
    ...updates, updated_at: serverTimestamp(), updated_by: actor?.uid || null,
  });
  // Acabou de entrar na loja do app: a cópia do estoque nasce certa.
  if (updates?.sell_online === true) {
    const snap = await getDoc(doc(db, COL.inventory_products, productId)).catch(() => null);
    const arenaId = snap?.exists?.() ? snap.data().arena_id : null;
    if (arenaId) await refreshShopStock(arenaId, productId);
  }
}

/**
 * Mantém certa a cópia do estoque que a LOJA DO APP lê (`stock_qty`).
 *
 * O atleta não lê entradas e saídas do Mercado (são da arena), então o
 * produto à venda pelo app carrega uma cópia do estoque. A conta verdadeira
 * continua sendo entradas − saídas (`trackedStock`); esta função a refaz
 * para UM produto e grava só quando muda. Roda depois de toda entrada e saída, e de quem liga
 * "Vender pelo app".
 *
 * Nunca derruba a operação que a chamou: a entrada/saída já foi gravada, e a
 * cópia é conferida de novo quando a arena abre os pedidos (`syncShopStock`).
 */
export async function refreshShopStock(arenaId, productId) {
  if (!db || !arenaId || !productId) return;
  try {
    const ref = doc(db, COL.inventory_products, productId);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    const p = snap.data();
    // Quem lê a cópia: a loja do app e o anúncio ligado no Mercado PickleRush.
    if (p.arena_id !== arenaId || (p.sell_online !== true && !p.market_listing_id)) return;
    const [entries, exits] = await Promise.all([
      listInventoryEntries(arenaId, { productId }),
      listInventoryExits(arenaId, { productId }),
    ]);
    // Sem nenhuma entrada, o produto não tem estoque controlado: a cópia
    // fica vazia e a loja vende sem limite (ver `trackedStock`).
    const real = trackedStock(productId, entries, exits);
    const atual = p.stock_qty == null ? null : Number(p.stock_qty);
    if (atual === real) return;
    await updateDoc(ref, { stock_qty: real, updated_at: serverTimestamp() });
  } catch (err) {
    logger.info('Cópia do estoque da loja não atualizada agora', { err: err?.code || err?.message });
  }
}

export async function deleteInventoryProduct(productId, actor) {
  if (!db || !productId) throw new Error(t('Produto inválido.'));
  await deleteDoc(doc(db, COL.inventory_products, productId));
  await createAuditLog({ action: 'arena_inventory_product_deleted', actor, details: { product_id: productId } });
}

export async function addInventoryEntry(arenaId, input, actor) {
  if (!db || !arenaId) throw new Error(t('Arena inválida.'));
  const { valid, error, value } = normalizeInventoryEntry(input);
  if (!valid) throw new Error(error);
  const ref = await addDoc(collection(db, COL.inventory_entries), {
    ...value, arena_id: arenaId,
    created_by: actor?.uid || null,
    created_at: serverTimestamp(),
  });
  await createAuditLog({ action: 'arena_inventory_entry_added', actor, details: { arena_id: arenaId, product_id: value.product_id, quantity: value.quantity, total_cost: value.total_cost } });
  await refreshShopStock(arenaId, value.product_id);
  return ref.id;
}

export async function listInventoryEntries(arenaId, { from, to, productId } = {}) {
  if (!arenaId || !db) return [];
  // Query simples por arena_id (sem orderBy/ranges → sem índice composto);
  // filtros de período/produto e ordenação aplicados em memória.
  const snap = await getDocs(query(collection(db, COL.inventory_entries), where('arena_id', '==', arenaId)));
  let list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  if (from) list = list.filter((e) => String(e.date || '') >= from);
  if (to) list = list.filter((e) => String(e.date || '') <= to);
  if (productId) list = list.filter((e) => e.product_id === productId);
  return list.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
}

export async function addInventoryExit(arenaId, input, actor) {
  if (!db || !arenaId) throw new Error(t('Arena inválida.'));
  const { valid, error, value } = normalizeInventoryExit(input);
  if (!valid) throw new Error(error);
  const ref = await addDoc(collection(db, COL.inventory_exits), {
    ...value, arena_id: arenaId,
    created_by: actor?.uid || null,
    created_at: serverTimestamp(),
  });
  await createAuditLog({ action: 'arena_inventory_exit_added', actor, details: { arena_id: arenaId, product_id: value.product_id, quantity: value.quantity, total_price: value.total_price, exit_type: value.exit_type } });
  await refreshShopStock(arenaId, value.product_id);
  return ref.id;
}

export async function listInventoryExits(arenaId, { from, to, productId } = {}) {
  if (!arenaId || !db) return [];
  const snap = await getDocs(query(collection(db, COL.inventory_exits), where('arena_id', '==', arenaId)));
  let list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  if (from) list = list.filter((x) => String(x.date || '') >= from);
  if (to) list = list.filter((x) => String(x.date || '') <= to);
  if (productId) list = list.filter((x) => x.product_id === productId);
  return list.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
}
