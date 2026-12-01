/**
 * Service: Members & Packages (Arena V3 — sprint 2).
 *
 * CRUD para:
 * - arena_members (relação atleta-arena)
 * - arena_packages (pacotes pré-pagos)
 * - arena_wallets (saldo do atleta na arena)
 * - arena_subscriptions (mensalidades)
 * - arena_tier_configs (config de tiers)
 *
 * ADITIVO. Não mexe em arenas/{id} nem em nenhuma coleção existente.
 */

import {
  collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc,
  query, where, orderBy, serverTimestamp, writeBatch, increment, limit,
} from 'firebase/firestore';
import { db } from '@/core/config/firebase';
import { logger } from '@/core/lib/logger';
import { createAuditLog } from '@/core/services/auditService';
import { notifyUsers, NOTIFICATION_TYPE } from '@/core/services/notificationService';
import {
  normalizeMemberInput, normalizePackageInput, computeTier, addPoints,
  isPackageValid, getPackageRemainingHours, consumePackageHours,
  calculateCashbackPct, calculateCashback, DEFAULT_TIERS, MEMBER_TIER,
} from '../domain/members.js';
import {
  SUBSCRIPTION_STATUS, normalizeSubscriptionInput, todayISO,
} from '../domain/subscription.js';
import { redeemPoints, DEFAULT_POINTS_PER_REAL } from '../domain/marketing.js';
import { applyPackageUse } from '../domain/memberBenefit.js';
import { t, tx } from '@/core/i18n';

const COL_MEMBERS = 'arena_members';
const COL_PACKAGES = 'arena_packages';
const COL_WALLETS = 'arena_wallets';
const COL_SUBSCRIPTIONS = 'arena_subscriptions';
const COL_TIER_CONFIGS = 'arena_tier_configs';

function memberId(arenaId, userId) { return `${arenaId}_${userId}`; }
function walletId(arenaId, userId) { return `${arenaId}_${userId}`; }
function str(v) { return String(v ?? '').trim(); }
function displayName(u, p) {
  return p?.platform_name || p?.full_name || u?.displayName || u?.email || 'Atleta';
}

/* ----------------------- O que é MEU, em todas as arenas ----------------------- */

/**
 * Os meus documentos de membro, carteira e mensalidade — de TODAS as arenas.
 *
 * Consultam por `user_id`, que é exatamente o campo que a regra confere
 * (`resource.data.user_id == request.auth.uid`): o Firestore só aceita a
 * consulta se conseguir provar a regra para tudo o que ela pode devolver.
 * Uma igualdade só — sem índice composto. Todo documento destas três coleções
 * nasce com `user_id` (conferido no histórico do serviço).
 */
async function listarMeus(colecao, uid, lim = 50) {
  if (!db || !uid) return [];
  const snap = await getDocs(query(collection(db, colecao), where('user_id', '==', uid), limit(lim)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
export const listMyArenaMemberships = (uid) => listarMeus(COL_MEMBERS, uid);
export const listMyArenaWallets = (uid) => listarMeus(COL_WALLETS, uid);
export const listMyArenaSubscriptions = (uid) => listarMeus(COL_SUBSCRIPTIONS, uid);

/* -------------------------- Members --------------------------- */

export async function listArenaMembers(arenaId) {
  if (!db || !arenaId) return [];
  // Sem orderBy no Firestore (o índice de arena_members é por tier, não points)
  // → ordena por pontos em memória para não falhar. Sem `limit`: a lista
  // cortada em 200 escondia membros e o "Incluir membro" oferecia quem já era.
  const snap = await getDocs(query(collection(db, COL_MEMBERS), where('arena_id', '==', arenaId)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => Number(b.points || 0) - Number(a.points || 0));
}

export async function getArenaMember(arenaId, userId) {
  if (!arenaId || !userId) return null;
  const snap = await getDoc(doc(db, COL_MEMBERS, memberId(arenaId, userId)));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

export async function addArenaMember(arenaId, target, actor) {
  if (!arenaId) throw new Error(t('arenaId obrigatório.'));
  if (!target?.user_id) throw new Error(t('user_id obrigatório.'));
  const norm = normalizeMemberInput(target);
  const id = memberId(arenaId, target.user_id);
  const ref = doc(db, COL_MEMBERS, id);
  const walletRef = doc(db, COL_WALLETS, walletId(arenaId, target.user_id));
  // 🐞 Os dois `setDoc` eram SEM `merge`: incluir de novo quem já era membro
  // zerava pontos, nível e data de entrada, e a carteira era regravada ZERADA
  // — levando o saldo e as horas de pacote que a pessoa já tinha pago (quem
  // saiu e voltou, ou quem ganhou crédito de indicação antes de ser membro).
  const [mSnap, wSnap] = await Promise.all([getDoc(ref), getDoc(walletRef)]);
  if (mSnap.exists()) {
    await updateDoc(ref, {
      ...(norm.user_name ? { user_name: norm.user_name } : {}),
      ...(norm.user_photo ? { user_photo: norm.user_photo } : {}),
      updated_at: serverTimestamp(),
    });
    return id;
  }
  await setDoc(ref, {
    id,
    arena_id: arenaId,
    ...norm,
    joined_at: serverTimestamp(),
    created_at: serverTimestamp(),
    updated_at: serverTimestamp(),
  });
  // A carteira zerada só nasce se ainda não houver uma.
  if (!wSnap.exists()) {
    await setDoc(walletRef, {
      id: walletId(arenaId, target.user_id),
      arena_id: arenaId,
      user_id: target.user_id,
      user_name: norm.user_name,
      balance: 0,
      points: 0,
      total_spent: 0,
      transactions: [],
      created_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    });
  }
  try {
    notifyUsers([target.user_id], {
      title: tx('Você é membro!'),
      message: tx('Agora você faz parte do programa de membros da arena.'),
      type: NOTIFICATION_TYPE.GENERIC,
      link: `/arenas/${arenaId}/membros`,
      actor,
    });
  } catch (err) { logger.info('notify add member failed', { err: err?.code }); }
  await createAuditLog({ action: 'arena_member_added', actor, details: { arena_id: arenaId, user_id: target.user_id } });
  return id;
}

export async function removeArenaMember(arenaId, userId, actor) {
  if (!arenaId || !userId) return;
  await deleteDoc(doc(db, COL_MEMBERS, memberId(arenaId, userId)));
  await createAuditLog({ action: 'arena_member_removed', actor, details: { arena_id: arenaId, user_id: userId } });
}

export async function addPointsToMember(arenaId, userId, points, actor) {
  if (!arenaId || !userId) return null;
  const m = await getArenaMember(arenaId, userId);
  if (!m) return null;
  const { points: total, tier } = addPoints(m.points || 0, points);
  await updateDoc(doc(db, COL_MEMBERS, memberId(arenaId, userId)), {
    points: total,
    tier: tier.id,
    updated_at: serverTimestamp(),
  });
  return { points: total, tier };
}

/* -------------------------- Packages -------------------------- */

export async function listArenaPackages(arenaId, { onlyActive = true, lim = 100 } = {}) {
  if (!db || !arenaId) return [];
  // Índice de arena_packages é por active, não price → ordena em memória.
  const snap = await getDocs(query(collection(db, COL_PACKAGES), where('arena_id', '==', arenaId), limit(lim)));
  let list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  if (onlyActive) list = list.filter((p) => p.active !== false);
  return list.sort((a, b) => Number(a.price || 0) - Number(b.price || 0));
}

export async function createArenaPackage(arenaId, input, actor) {
  if (!arenaId) throw new Error(t('arenaId obrigatório.'));
  const { valid, errors, value } = normalizePackageInput(input);
  if (!valid) throw new Error(Object.values(errors)[0] || t('Dados inválidos.'));
  const id = doc(collection(db, COL_PACKAGES)).id;
  await setDoc(doc(db, COL_PACKAGES, id), {
    id, arena_id: arenaId, ...value, sold_count: 0, created_at: serverTimestamp(), updated_at: serverTimestamp(),
  });
  await createAuditLog({ action: 'arena_package_created', actor, details: { arena_id: arenaId, name: value.name } });
  return id;
}

export async function updateArenaPackage(pkgId, updates, actor) {
  if (!pkgId) return;
  await updateDoc(doc(db, COL_PACKAGES, pkgId), { ...updates, updated_at: serverTimestamp() });
  await createAuditLog({ action: 'arena_package_updated', actor, details: { pkg_id: pkgId } });
}

export async function deleteArenaPackage(pkgId, actor) {
  if (!pkgId) return;
  await deleteDoc(doc(db, COL_PACKAGES, pkgId));
  await createAuditLog({ action: 'arena_package_deleted', actor, details: { pkg_id: pkgId } });
}

/**
 * Atleta compra um pacote (sandbox: registra intent).
 * Cria registro em arena_wallets/{user_id}.packages[].
 */
/**
 * @deprecated O ATLETA não consegue comprar sozinho: esta função grava a
 * carteira (`arena_wallets`), e a regra só deixa a ARENA escrever carteira —
 * de propósito, senão qualquer pessoa se daria horas sem pagar. O botão
 * "Comprar" chamava isto e falhava sempre. Use `requestPackagePurchase` (o
 * atleta pede) e `sellPackageToMember` (a arena confirma e credita).
 */
export async function purchasePackage(arenaId, pkgId, user, profile) {
  if (!arenaId || !pkgId) throw new Error(t('arenaId/pkgId obrigatórios.'));
  if (!user?.uid) throw new Error(t('Faça login.'));

  const pkgSnap = await getDoc(doc(db, COL_PACKAGES, pkgId));
  if (!pkgSnap.exists()) throw new Error(t('Pacote não encontrado.'));
  const pkg = { id: pkgSnap.id, ...pkgSnap.data() };
  if (!pkg.active) throw new Error(t('Pacote indisponível.'));

  const expiresMs = Date.now() + (pkg.validity_days || 60) * 86_400_000;
  const walletRef = doc(db, COL_WALLETS, walletId(arenaId, user.uid));
  const walletSnap = await getDoc(walletRef);

  const purchase = {
    pkg_id: pkgId,
    pkg_name: pkg.name,
    total_hours: pkg.hours,
    used_hours: 0,
    purchased_at: serverTimestamp(),
    expires_at: new Date(expiresMs),
  };

  if (walletSnap.exists()) {
    const w = walletSnap.data();
    const packages = [...(w.packages || []), purchase];
    await updateDoc(walletRef, {
      packages,
      updated_at: serverTimestamp(),
    });
  } else {
    await setDoc(walletRef, {
      id: walletId(arenaId, user.uid),
      arena_id: arenaId,
      user_id: user.uid,
      user_name: displayName(user, profile),
      balance: 0,
      points: 0,
      total_spent: pkg.price,
      packages: [purchase],
      transactions: [{
        type: 'package_purchase',
        amount: pkg.price,
        pkg_id: pkgId,
        pkg_name: pkg.name,
        at: serverTimestamp(),
      }],
      created_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    });
  }

  // Cria member se não existir
  const member = await getArenaMember(arenaId, user.uid);
  if (!member) {
    await addArenaMember(arenaId, { user_id: user.uid, user_name: displayName(user, profile), user_photo: profile?.photo_url || user.photoURL || '' }, user);
  } else {
    // soma pontos (1 ponto por R$)
    const points = Math.floor(pkg.price);
    await addPointsToMember(arenaId, user.uid, points, user);
  }

  await createAuditLog({ action: 'arena_package_purchased', actor: user, details: { arena_id: arenaId, pkg_id: pkgId, price: pkg.price } });
  return purchase;
}

/** Consome horas de um pacote ativo do user. */
export async function consumePackage(arenaId, userId, hours, actor) {
  if (!arenaId || !userId || !hours) return null;
  const walletRef = doc(db, COL_WALLETS, walletId(arenaId, userId));
  const snap = await getDoc(walletRef);
  if (!snap.exists()) return null;
  const w = snap.data();
  const now = Date.now();
  const packages = (w.packages || []).map((p) => {
    if (isPackageValid(p, now) && getPackageRemainingHours(p) >= hours) {
      return consumePackageHours(p, hours);
    }
    return p;
  });
  await updateDoc(walletRef, { packages, updated_at: serverTimestamp() });
  await createAuditLog({ action: 'arena_package_consumed', actor, details: { arena_id: arenaId, hours } });
}

/* -------------------------- Wallet -------------------------- */

/**
 * As carteiras da ARENA — para as métricas (pacotes vendidos no mês).
 * Por `arena_id`: é o campo que a regra confere para a arena ler.
 */
export async function listArenaWallets(arenaId) {
  if (!db || !arenaId) return [];
  const snap = await getDocs(query(collection(db, COL_WALLETS), where('arena_id', '==', arenaId)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function getArenaWallet(arenaId, userId) {
  if (!arenaId || !userId) return null;
  const snap = await getDoc(doc(db, COL_WALLETS, walletId(arenaId, userId)));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

export async function creditWallet(arenaId, userId, amount, source, actor) {
  if (!arenaId || !userId || !Number.isFinite(amount) || amount <= 0) return;
  const walletRef = doc(db, COL_WALLETS, walletId(arenaId, userId));
  const snap = await getDoc(walletRef);
  // `serverTimestamp()` não entra em vetor — a data do lançamento é a do
  // cliente, como nos outros lançamentos da carteira.
  const tx = {
    type: 'credit',
    amount,
    source: str(source).slice(0, 60),
    at: new Date(),
  };
  // 🐞 A carteira NOVA era gravada sem `arena_id` nem `user_id`: a regra de
  // criação confere `arena_id`, e o primeiro crédito de quem ainda não tinha
  // carteira era recusado (indicação, resgate de pontos, crédito manual). Os
  // dois campos vão sempre — numa carteira existente são os mesmos valores.
  await setDoc(walletRef, {
    id: walletId(arenaId, userId),
    arena_id: arenaId,
    user_id: userId,
    balance: increment(amount),
    transactions: [...(snap.exists() ? (snap.data()?.transactions || []) : []), tx].slice(-200),
    updated_at: serverTimestamp(),
    ...(snap.exists() ? {} : { points: 0, packages: [], created_at: serverTimestamp() }),
  }, { merge: true });
  await createAuditLog({ action: 'arena_wallet_credited', actor, details: { arena_id: arenaId, user_id: userId, amount, source } });
}

export async function applyCashback(arenaId, userId, amount, actor) {
  if (!arenaId || !userId || !Number.isFinite(amount) || amount <= 0) return null;
  const walletRef = doc(db, COL_WALLETS, walletId(arenaId, userId));
  const snap = await getDoc(walletRef);
  if (!snap.exists()) return null;
  const w = snap.data();
  const totalSpent = (w.total_spent || 0) + amount;
  const cashback = calculateCashback(amount, w.total_spent || 0);
  if (cashback <= 0) {
    await updateDoc(walletRef, { total_spent: totalSpent, updated_at: serverTimestamp() });
    return null;
  }
  const tx = {
    type: 'cashback',
    amount: cashback,
    pct: calculateCashbackPct(w.total_spent || 0),
    source: 'booking',
    at: serverTimestamp(),
  };
  await updateDoc(walletRef, {
    total_spent: totalSpent,
    balance: increment(cashback),
    transactions: [...(w.transactions || []), tx],
    updated_at: serverTimestamp(),
  });
  return cashback;
}

/* ================================================================== */
/*  O benefício do membro chegando à RESERVA                           */
/* ================================================================== */

/**
 * Tudo o que a conta do membro precisa, em UMA ida ao banco por coleção.
 *
 * Existe porque o benefício é lido em dois momentos — na tela (estimativa) e
 * no serviço (o valor que é GRAVADO) — e as duas leituras precisam ver
 * exatamente o mesmo estado. Falha em qualquer parte devolve o neutro: sem
 * membro, sem pacote, sem saldo. Benefício é bônus; nunca pode derrubar uma
 * reserva.
 *
 * @param {string} arenaId
 * @param {string} userId
 * @returns {Promise<{ member: object|null, wallet: object|null, packages: Array, tiers: Array }>}
 */
export async function getMemberContext(arenaId, userId) {
  const neutro = { member: null, wallet: null, packages: [], tiers: DEFAULT_TIERS };
  if (!db || !arenaId || !userId) return neutro;
  try {
    const [member, wallet, settings] = await Promise.all([
      getArenaMember(arenaId, userId).catch(() => null),
      getArenaWallet(arenaId, userId).catch(() => null),
      getDoc(doc(db, 'arena_settings', arenaId)).catch(() => null),
    ]);
    // Os níveis desta arena moram em `arena_settings` (que a arena PODE
    // escrever), não em `arena_tier_configs` (só o admin da plataforma
    // escreve). Ausentes, valem os padrões.
    const tiers = settings?.exists?.() ? settings.data()?.member_tiers : null;
    return {
      member: member || null,
      wallet: wallet || null,
      packages: Array.isArray(wallet?.packages) ? wallet.packages : [],
      tiers: Array.isArray(tiers) && tiers.length > 0 ? tiers : DEFAULT_TIERS,
    };
  } catch {
    return neutro;
  }
}

/**
 * Aplica o que a reserva consumiu do membro: horas de pacote, saldo da
 * carteira e os pontos ganhos. UMA escrita.
 *
 * Chamada na CONFIRMAÇÃO, nunca no pedido: queimar horas de um pedido que a
 * arena ainda pode recusar seria cobrar por um jogo que não vai acontecer.
 *
 * Idempotência é responsabilidade de quem chama (a confirmação só acontece
 * uma vez por reserva, e a transição de status é validada antes).
 *
 * 🐞 As horas eram baixadas por um plano feito no PEDIDO, casado por
 * `p.id` — campo que o pacote da carteira não tem (ele tem `pkg_id`): o plano
 * era descartado e nada era baixado. Agora chega só QUANTAS horas a reserva
 * abateu, e a baixa é refeita aqui, sobre a carteira como está AGORA, pacote a
 * pacote pela posição (`applyPackageUse`) — duas compras do mesmo pacote têm o
 * mesmo `pkg_id`, e baixar por ele debitaria as duas.
 *
 * @param {string} arenaId
 * @param {string} userId
 * @param {{ packageHours?: number, packagePlan?: Array<{hours: number}>, walletAmount?: number, points?: number, reference?: string }} uso
 *   `packagePlan` é o formato antigo: vale a soma das horas.
 * @param {object|null} actor
 */
export async function consumeMemberBenefit(arenaId, userId, uso = {}, actor = null) {
  if (!db || !arenaId || !userId) return;
  const horasPedidas = Number(uso.packageHours) > 0
    ? Number(uso.packageHours)
    : (Array.isArray(uso.packagePlan) ? uso.packagePlan : [])
      .reduce((a, p) => a + Math.max(0, Number(p?.hours) || 0), 0);
  const valorCarteira = Math.max(0, Number(uso.walletAmount) || 0);
  const pontos = Math.max(0, Math.round(Number(uso.points) || 0));
  if (horasPedidas === 0 && valorCarteira === 0 && pontos === 0) return;

  const wRef = doc(db, COL_WALLETS, walletId(arenaId, userId));
  const wSnap = await getDoc(wRef);
  const wallet = wSnap.exists() ? wSnap.data() : null;

  const baixa = wallet && horasPedidas > 0
    ? applyPackageUse(wallet.packages, horasPedidas)
    : { packages: wallet?.packages || [], used: 0 };

  const batch = writeBatch(db);
  const escreveCarteira = Boolean(wallet) && (baixa.used > 0 || valorCarteira > 0);

  if (escreveCarteira) {
    const pacotes = baixa.packages;
    const lancamentos = [...(wallet.transactions || [])];
    if (valorCarteira > 0) {
      lancamentos.push({
        type: 'debit',
        amount: valorCarteira,
        source: str(uso.reference) || 'reserva',
        at: new Date(),
      });
    }
    if (baixa.used > 0) {
      lancamentos.push({
        type: 'package_use',
        hours: baixa.used,
        source: str(uso.reference) || 'reserva',
        at: new Date(),
      });
    }
    batch.set(wRef, {
      packages: pacotes,
      transactions: lancamentos.slice(-200),
      ...(valorCarteira > 0 ? { balance: increment(-valorCarteira) } : {}),
      updated_at: serverTimestamp(),
    }, { merge: true });
  }

  // Pontos só para quem JÁ é membro. 🐞 O `set` com `merge` criava um
  // documento de membro sem `arena_id` para quem não era — a regra recusava, e
  // o lote inteiro caía junto (a baixa de pacote e de saldo inclusive). Virar
  // membro é decisão da arena ("Tornar membro"), não efeito de uma reserva.
  const mRef = doc(db, COL_MEMBERS, memberId(arenaId, userId));
  const ehMembro = pontos > 0 ? (await getDoc(mRef)).exists() : false;
  if (ehMembro) {
    batch.set(mRef, {
      points: increment(pontos),
      updated_at: serverTimestamp(),
    }, { merge: true });
  }
  if (!escreveCarteira && !ehMembro) return;

  await batch.commit();
  await createAuditLog({
    action: 'arena_member_benefit_applied',
    actor,
    details: {
      arena_id: arenaId,
      user_id: userId,
      package_hours: baixa.used,
      wallet_amount: escreveCarteira ? valorCarteira : 0,
      points: ehMembro ? pontos : 0,
      reference: uso.reference || null,
    },
  });
  logger.info('arena_member_benefit_applied', { arenaId, userId, pontos: ehMembro ? pontos : 0 });
}

/* ================================================================== */
/*  Mensalidade                                                        */
/* ================================================================== */

/**
 * A mensalidade de UMA pessoa nesta arena. Doc id determinístico
 * (`{arenaId}_{userId}`): uma pessoa tem no máximo um plano por arena, e id
 * determinístico é o que impede dois documentos concorrentes para a mesma
 * relação.
 */
function subscriptionId(arenaId, userId) { return `${arenaId}_${userId}`; }

/** Todas as mensalidades da arena. Um `where` só — sem índice novo. */
export async function listArenaSubscriptions(arenaId) {
  if (!db || !arenaId) return [];
  const snap = await getDocs(query(collection(db, COL_SUBSCRIPTIONS), where('arena_id', '==', arenaId)));
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => String(a.user_name || '').localeCompare(String(b.user_name || ''), 'pt-BR'));
}

export async function getMemberSubscription(arenaId, userId) {
  if (!db || !arenaId || !userId) return null;
  const snap = await getDoc(doc(db, COL_SUBSCRIPTIONS, subscriptionId(arenaId, userId)));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

/**
 * Cria ou ajusta o plano de um membro.
 *
 * Preserva `paid_months` e `started_on` de um plano que já existia: mudar o
 * valor não pode apagar o histórico de quem já pagou.
 */
export async function setMemberSubscription(arenaId, userId, input, actor) {
  if (!arenaId || !userId) throw new Error(t('arenaId e userId são obrigatórios.'));
  const { valid, errors, value } = normalizeSubscriptionInput(input);
  if (!valid) throw new Error(Object.values(errors)[0] || t('Dados inválidos.'));

  const id = subscriptionId(arenaId, userId);
  const ref = doc(db, COL_SUBSCRIPTIONS, id);
  const anterior = await getDoc(ref);
  const antes = anterior.exists() ? anterior.data() : null;

  await setDoc(ref, {
    id,
    arena_id: arenaId,
    user_id: userId,
    user_name: str(input.user_name) || antes?.user_name || '',
    ...value,
    status: SUBSCRIPTION_STATUS.ACTIVE,
    started_on: antes?.started_on || str(input.started_on) || todayISO(),
    paid_months: Array.isArray(antes?.paid_months) ? antes.paid_months : [],
    created_at: antes?.created_at || serverTimestamp(),
    updated_at: serverTimestamp(),
  }, { merge: true });

  await createAuditLog({
    action: antes ? 'arena_subscription_updated' : 'arena_subscription_created',
    actor,
    details: { arena_id: arenaId, user_id: userId, price: value.price, billing_day: value.billing_day },
  });
  return id;
}

/**
 * Registra (ou desfaz) o pagamento de um mês.
 *
 * `paid` false serve para o engano — a arena marcou o mês errado e precisa
 * voltar atrás sem apagar o plano.
 */
export async function setSubscriptionMonthPaid(arenaId, userId, month, paid, actor) {
  if (!arenaId || !userId || !/^\d{4}-\d{2}$/.test(String(month || ''))) {
    throw new Error(t('Informe o mês no formato AAAA-MM.'));
  }
  const ref = doc(db, COL_SUBSCRIPTIONS, subscriptionId(arenaId, userId));
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new Error(t('Este membro não tem mensalidade.'));
  const atual = new Set(snap.data()?.paid_months || []);
  if (paid) atual.add(month); else atual.delete(month);

  await updateDoc(ref, {
    paid_months: [...atual].sort(),
    last_payment_at: paid ? serverTimestamp() : (snap.data()?.last_payment_at || null),
    updated_at: serverTimestamp(),
  });

  if (paid) {
    try {
      notifyUsers([userId], {
        title: tx('Mensalidade recebida'),
        message: tx('A arena registrou o pagamento de {mes}.', { mes: month }),
        type: NOTIFICATION_TYPE.GENERIC,
        link: `/arenas/${arenaId}/membros`,
        actor,
      });
    } catch (err) { logger.info('notify subscription paid failed', { err: err?.code }); }
  }

  await createAuditLog({
    action: paid ? 'arena_subscription_month_paid' : 'arena_subscription_month_unpaid',
    actor,
    details: { arena_id: arenaId, user_id: userId, month },
  });
}

/** Encerra a mensalidade. O histórico de pagamentos permanece. */
export async function cancelMemberSubscription(arenaId, userId, actor) {
  if (!arenaId || !userId) return;
  await updateDoc(doc(db, COL_SUBSCRIPTIONS, subscriptionId(arenaId, userId)), {
    status: SUBSCRIPTION_STATUS.CANCELLED,
    cancelled_at: serverTimestamp(),
    updated_at: serverTimestamp(),
  });
  await createAuditLog({
    action: 'arena_subscription_cancelled',
    actor,
    details: { arena_id: arenaId, user_id: userId },
  });
}

/* ------------------------ Resgate de pontos -------------------------- */

/**
 * Troca pontos do membro por crédito na carteira.
 *
 * **Quem executa é a ARENA**, não o atleta — e isso não é uma escolha de
 * produto, é o que a regra do Firestore permite: `arena_members` e
 * `arena_wallets` só aceitam escrita do gestor da arena. Deixar o botão na
 * tela do atleta produziria um "permissão negada" que ele não tem como
 * resolver. Na tela dele o resgate aparece como VALOR ("seus 420 pontos valem
 * R$ 21,00"), com o caminho: pedir na recepção.
 *
 * A conta é do domínio (`redeemPoints`), que arredonda para baixo em reais
 * inteiros e devolve o resto ao atleta em vez de sumir com ele.
 *
 * @param {string} arenaId
 * @param {string} userId
 * @param {number} points quantos pontos trocar
 * @param {{ pointsPerReal?: number }} [opts]
 * @param {object|null} [actor]
 * @returns {Promise<{ points: number, credit: number }>}
 */
export async function redeemMemberPoints(arenaId, userId, points, opts = {}, actor = null) {
  if (!arenaId || !userId) throw new Error(t('Arena e atleta são obrigatórios.'));
  const membro = await getArenaMember(arenaId, userId);
  if (!membro) throw new Error(t('Esta pessoa não é membro da arena.'));

  const taxa = Number(opts.pointsPerReal) || DEFAULT_POINTS_PER_REAL;
  const { points: gastos, credit, error } = redeemPoints(points, {
    available: Number(membro.points) || 0,
    pointsPerReal: taxa,
  });
  if (error) throw new Error(error);

  // Debita os pontos ANTES de creditar: se a carteira falhar, o atleta fica
  // com pontos a menos e crédito nenhum — reclamável e corrigível. Na ordem
  // inversa ele ficaria com o crédito E os pontos, o que a arena não descobre.
  await updateDoc(doc(db, COL_MEMBERS, memberId(arenaId, userId)), {
    points: increment(-gastos),
    updated_at: serverTimestamp(),
  });
  await creditWallet(arenaId, userId, credit, `resgate de ${gastos} pontos`, actor);
  await createAuditLog({
    action: 'arena_points_redeemed',
    actor,
    details: { arena_id: arenaId, user_id: userId, points: gastos, credit },
  });
  return { points: gastos, credit };
}

/* ================================================================== */
/*  Pacote: o atleta PEDE, a arena CONFIRMA                            */
/* ================================================================== */

/**
 * O atleta pede um pacote — a arena é avisada, com o caminho para confirmar.
 *
 * 🐞 O botão "Comprar" gravava a carteira pelo atleta, e a regra (com razão)
 * só deixa a arena escrever carteira: a compra falhava SEMPRE. O modelo certo
 * é o da reserva: pedido → a arena recebe o pagamento → confirma. O aviso leva
 * a arena direto à confirmação (`?aba=membros&pacote=&para=`) — nenhuma
 * coleção nova.
 *
 * @returns {Promise<{ notified: number }>}
 */
export async function requestPackagePurchase(arenaId, pkgId, user, profile) {
  if (!arenaId || !pkgId) throw new Error(t('Pacote inválido.'));
  if (!user?.uid) throw new Error(t('Faça login.'));
  const pkgSnap = await getDoc(doc(db, COL_PACKAGES, pkgId));
  if (!pkgSnap.exists()) throw new Error(t('Pacote não encontrado.'));
  const pkg = pkgSnap.data();
  if (pkg.active === false) throw new Error(t('Este pacote saiu da vitrine.'));

  // 🐞 Usava `listArenaManagers`, que devolve os DOCUMENTOS de gestor, não
  // os uids: o aviso era gravado para "[object Object]" e o pedido de pacote
  // nunca chegava a ninguém da arena.
  const { listArenaManagerIds } = await import('./arenaService.js');
  const gestores = await listArenaManagerIds(arenaId).catch(() => []);
  if (gestores.length === 0) throw new Error(t('A arena ainda não tem quem receba o pedido. Fale com ela.'));
  const nome = displayName(user, profile);
  await notifyUsers(gestores, {
    title: tx('Pedido de pacote de horas'),
    message: tx('{nome} quer o pacote "{pacote}" ({horas}h · R$ {valor}). Confirme quando receber o pagamento.', { nome, pacote: str(pkg.name).slice(0, 60), horas: pkg.hours, valor: Number(pkg.price || 0).toFixed(2).replace('.', ',') }),
    type: NOTIFICATION_TYPE.GENERIC,
    link: `/arenas/${arenaId}/gerir?aba=membros&pacote=${encodeURIComponent(pkgId)}&para=${encodeURIComponent(user.uid)}`,
    actor: user,
  });
  await createAuditLog({
    action: 'arena_package_requested', actor: user,
    details: { arena_id: arenaId, pkg_id: pkgId, price: pkg.price },
  });
  return { notified: gestores.length };
}

/**
 * A ARENA vende o pacote a alguém: credita as horas na carteira, registra o
 * valor, torna a pessoa membro (se ainda não for), soma os pontos e avisa.
 *
 * Serve ao pedido que chegou pelo aviso E à venda de balcão.
 *
 * @param {string} arenaId
 * @param {string} pkgId
 * @param {{ user_id: string, user_name?: string, user_photo?: string }} target
 * @param {object} actor  o gestor
 */
export async function sellPackageToMember(arenaId, pkgId, target, actor) {
  if (!arenaId || !pkgId) throw new Error(t('Pacote inválido.'));
  if (!target?.user_id) throw new Error(t('Escolha para quem é o pacote.'));
  const pkgSnap = await getDoc(doc(db, COL_PACKAGES, pkgId));
  if (!pkgSnap.exists()) throw new Error(t('Pacote não encontrado.'));
  const pkg = { id: pkgSnap.id, ...pkgSnap.data() };
  const preco = Math.max(0, Number(pkg.price) || 0);

  // Membro primeiro: incluir cria a carteira zerada, onde o pacote entra.
  const membro = await getArenaMember(arenaId, target.user_id);
  if (!membro) await addArenaMember(arenaId, target, actor);

  const agoraMs = Date.now();
  const compra = {
    pkg_id: pkgId,
    pkg_name: pkg.name,
    total_hours: Number(pkg.hours) || 0,
    used_hours: 0,
    purchased_at: new Date(agoraMs),
    expires_at: new Date(agoraMs + (Number(pkg.validity_days) || 60) * 86_400_000),
    sold_by: actor?.uid || null,
  };
  const walletRef = doc(db, COL_WALLETS, walletId(arenaId, target.user_id));
  const walletSnap = await getDoc(walletRef);
  const w = walletSnap.exists() ? walletSnap.data() : {};
  await setDoc(walletRef, {
    id: walletId(arenaId, target.user_id),
    arena_id: arenaId,
    user_id: target.user_id,
    user_name: w.user_name || str(target.user_name),
    packages: [...(Array.isArray(w.packages) ? w.packages : []), compra],
    total_spent: (Number(w.total_spent) || 0) + preco,
    transactions: [
      ...(Array.isArray(w.transactions) ? w.transactions : []),
      { type: 'package_purchase', amount: preco, pkg_id: pkgId, pkg_name: pkg.name, at: new Date(agoraMs) },
    ].slice(-200),
    updated_at: serverTimestamp(),
    ...(walletSnap.exists() ? {} : { balance: 0, points: 0, created_at: serverTimestamp() }),
  }, { merge: true });

  // Pontos (1 por real) e a contagem de vendidos do pacote. Conveniências:
  // falhar aqui não pode desfazer as horas já creditadas.
  try {
    if (membro && preco > 0) await addPointsToMember(arenaId, target.user_id, Math.floor(preco), actor);
    await updateDoc(doc(db, COL_PACKAGES, pkgId), { sold_count: increment(1), updated_at: serverTimestamp() });
  } catch (err) {
    logger.info('Pacote vendido; pontos/contagem não atualizaram', { err: err?.code });
  }

  try {
    notifyUsers([target.user_id], {
      title: tx('Pacote de horas creditado'),
      message: tx('{horas}h do pacote "{pacote}" já estão na sua carteira.', { horas: compra.total_hours, pacote: str(pkg.name).slice(0, 60) }),
      type: NOTIFICATION_TYPE.GENERIC,
      // Direto em "Planos" na página da arena, onde as horas aparecem.
      link: `/arenas/${arenaId}#arena-planos`,
      actor,
    });
  } catch (err) { logger.info('notify package sold failed', { err: err?.code }); }

  await createAuditLog({
    action: 'arena_package_sold', actor,
    details: { arena_id: arenaId, pkg_id: pkgId, user_id: target.user_id, price: preco },
  });
  return compra;
}

