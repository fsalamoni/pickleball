/**
 * Inscrições em modalidades.
 *
 * Para Simples → 1 jogador por inscrição.
 * Para Duplas  → 2 jogadores (pode ser convidado por nome se ainda não tem conta).
 * Para Americana → 1 jogador por inscrição (as duplas são geradas por rotação).
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { db, functions } from '@/core/config/firebase';
import { httpsCallable } from 'firebase/functions';
import { logger } from '@/core/lib/logger';
import { publicDisplayName } from '@/core/lib/displayName';
import { createAuditLog } from '@/core/services/auditService';
import {
  REGISTRATION_STATUS,
  MODALITY_FORMAT,
  TOURNAMENT_VISIBILITY,
} from '../domain/constants.js';
import { countOccupiedRegistrations, isRegistrationCapacityReached } from '../domain/capacity.js';
import {
  saveRegistrationContact, findProvisionalClaims, fetchRegistrationsForClaims,
  markClaimsClaimed, deleteProvisionalClaim,
} from './registrationContactService.js';
import { hasLegacyPublicEmail } from '../domain/registrationContact.js';
import { saveRegistrationAnswers } from './registrationAnswersService.js';
import { registrationBlockReason } from '../domain/registrationWindow.js';
import { buildPlaceholderRegistrationFields, neededPlaceholderCount } from '../domain/placeholders.js';
import {
  buildOfficialPlayer,
  buildRegistrationMigrationDiff,
  claimSideAllowed,
  filterRegistrationsByEmails,
  normalizeEmail,
  recomputeRegistrationFlags,
} from '../domain/claimMigration.js';
import { getModality } from './modalityService.js';
import { getTournament, isTournamentAdmin, listTournamentAdmins } from './tournamentService.js';
import { notifyUsers, NOTIFICATION_TYPE } from '@/core/services/notificationService';
import {
  PARTNER_INVITE_STATUS,
  buildPartnerInviteFields,
  buildPartnerInviteNotificationData,
  canRespondToPartnerInvite,
} from '../domain/partnerInvite.js';
import { isActiveRegistration, selfCheckInState } from '../domain/checkin.js';
import { matchesWithRegistration } from '../domain/drawSafety.js';
import { t, tk, tx } from '@/core/i18n';
import { declaredLevelIn, sportField, sportOf } from '@/core/domain/sports';

import { bagOf, modalityKind } from '@/modules/tournament/domain/bag';
import { isModalityClosed } from '@/modules/tournament/domain/modalityMinimum';
import { regulationAck } from '../domain/regulationDraft.js';
import { checkTransfer, registrationUids } from '../domain/registrationTransfer.js';

const COL = 'tournament_registrations';
const SAFE_BATCH_WRITE_SIZE = 450; // abaixo do limite de 500 operações por batch do Firestore

/**
 * A inscrição nova custa algo? Com a sacola no valor por número de inscrições
 * (docs/64) o preço sai da tabela, não da modalidade; o servidor confere de
 * novo (`tournamentBagSync` devolve a "confirmada" sem pagamento à fila).
 */
function registrationCosts(tournament, modality) {
  const sacola = bagOf(tournament);
  if (sacola?.mode === 'count' && !modality.team_config) {
    const tipo = modalityKind(sacola, modality.id);
    if (tipo === 'free') return false;
    if (tipo === 'count') return sacola.tiers.some((c) => c > 0);
  }
  return (modality.entry_fee_cents || 0) > 0;
}

function buildRegistrationLabel(reg, format) {
  if (format === MODALITY_FORMAT.DOUBLES) {
    return `${reg.player_a_name || '—'} / ${reg.player_b_name || '—'}`;
  }
  return reg.player_a_name || '—';
}

function officialPlayerData(user, profile = {}) {
  // P1-02: nunca cair no e-mail completo — a inscrição vai para uma coleção
  // de leitura PÚBLICA. Ver core/lib/displayName.js.
  const name = publicDisplayName({
    platformName: profile.platform_name,
    fullName: profile.full_name,
    displayName: user?.displayName,
    email: user?.email || profile.email,
  });
  return {
    user_id: user?.uid || null,
    name,
    email: user?.email || profile.email || '',
    level: profile.level || profile.leveling_level || null,
    competition_gender: profile.competition_gender || null,
    photo_url: profile.photo_url || user?.photoURL || null,
  };
}

export async function createRegistration(input, actor) {
  const { tournament_id, modality_id, player_a, player_b } = input;
  const modality = await getModality(modality_id);
  if (!modality) throw new Error(t('Modalidade não encontrada.'));
  if (modality.tournament_id !== tournament_id) throw new Error(t('Modalidade não pertence ao torneio.'));
  // Cancelada ou juntada (docs/26 §21): ninguém entra, nem a equipe — reabrir/desfazer primeiro.
  if (isModalityClosed(modality)) throw new Error(t('Esta modalidade foi cancelada ou juntada com outra e não recebe inscrições.'));
  const tournament = await getTournament(tournament_id);
  if (!tournament) throw new Error(t('Torneio não encontrado.'));
  const actorIsAdmin = await isTournamentAdmin(tournament_id, actor?.uid);
  // Fora da janela de inscrição só a equipe do torneio inscreve. A regra
  // (`tRegOpen`) recusa igual; aqui a pessoa recebe o motivo em vez de
  // "permissão negada".
  const bloqueio = actorIsAdmin ? null : registrationBlockReason(tournament);
  if (bloqueio) throw new Error(t(bloqueio));
  if (
    tournament.visibility === TOURNAMENT_VISIBILITY.PRIVATE &&
    !actorIsAdmin &&
    String(input.invite_code || '').trim().toUpperCase() !== String(tournament.invite_code || '').toUpperCase()
  ) {
    throw new Error(t('Este torneio é privado. Informe o código de acesso para se inscrever.'));
  }

  const existing = await listRegistrations(modality_id);
  const occupiedCount = countOccupiedRegistrations(existing);
  const capacityReached = isRegistrationCapacityReached(occupiedCount, modality.max_entries);
  // Lotada: bloqueia, salvo quando o fluxo de lista de espera é permitido
  // explicitamente (flag tournament_waitlist), caso em que entra como WAITLIST.
  if (capacityReached && !input.allow_waitlist) {
    throw new Error(t('Modalidade lotada.'));
  }

  const id = doc(collection(db, COL)).id;
  // A organização inscrevendo OUTRA pessoa pela conta (sem e-mail) não pode
  // virar o contato dela com o e-mail de quem inscreve.
  const playerAEmail = normalizeEmail(player_a?.email || (actorIsAdmin ? '' : actor?.email));
  const playerBEmail = normalizeEmail(player_b?.email);
  const playerAUserId = player_a?.user_id || (!actorIsAdmin ? actor?.uid : null) || null;
  const playerBUserId = player_b?.user_id || null;
  const payload = {
    id,
    tournament_id,
    modality_id,
    format: modality.format,
    // A CÓPIA do esporte da modalidade (pickleball não grava): é por ela que
    // quem só tem a inscrição em mãos sabe de que esporte é o nível (§5I).
    ...sportField(sportOf(modality)),
    created_by: actor?.uid || null,
    created_by_role: actorIsAdmin ? 'admin' : 'player',
    is_provisional: Boolean(
      (playerAEmail && !playerAUserId) ||
      (selectedModalityIsDoubles(modality.format) && playerBEmail && !playerBUserId),
    ),
    user_id: playerAUserId,
    player_a_user_id: playerAUserId,
    player_a_name: String(player_a?.name || '').trim() || publicDisplayName({
      displayName: actor?.displayName,
      email: actor?.email,
    }),
    // P0-02: `player_a_email`/`player_b_email` NÃO entram mais aqui. Este
    // documento é lido sem login (quadro, impressão, telão). O contato vai
    // para `{id}/private/contact`, logo abaixo.
    player_a_level: player_a?.level || null,
    player_a_competition_gender: player_a?.competition_gender || null,
    player_a_photo: player_a?.photo_url || null,
    player_a_provisional: Boolean(playerAEmail && !playerAUserId),
    player_b_user_id: playerBUserId,
    player_b_name: player_b?.name?.trim() || '',
    player_b_level: player_b?.level || null,
    player_b_competition_gender: player_b?.competition_gender || null,
    player_b_photo: player_b?.photo_url || null,
    player_b_provisional: Boolean(playerBEmail && !playerBUserId),
    status: capacityReached
      ? REGISTRATION_STATUS.WAITLIST
      : (registrationCosts(tournament, modality) ? REGISTRATION_STATUS.PENDING_PAYMENT : REGISTRATION_STATUS.CONFIRMED),
    seed: null,
    created_at: serverTimestamp(),
    updated_at: serverTimestamp(),
  };
  payload.label = buildRegistrationLabel(payload, modality.format);
  // Aceite do regulamento (docs/26 §28.3), só a versão em vigor.
  const aceite = regulationAck(tournament, input.regulation_ack_version, { byStaff: actorIsAdmin });
  if (aceite?.stale) {
    throw new Error(t('O regulamento foi atualizado. Feche e abra a inscrição de novo para ler a versão nova.'));
  }
  if (aceite) payload.regulation_ack = aceite;

  // Convite de dupla (flag partner_invites): quando o inscrito escolheu um
  // parceiro cadastrado, a inscrição nasce com o convite pendente.
  const withPartnerInvite = Boolean(input.partner_invite && playerBUserId && playerBUserId !== actor?.uid);
  if (withPartnerInvite) {
    Object.assign(payload, buildPartnerInviteFields(playerBUserId));
  }

  await setDoc(doc(db, COL, id), payload);
  // O contato vai para a subcoleção privada DEPOIS do pai existir — a regra
  // do Firestore consulta o documento-pai para decidir quem pode escrever.
  // Se isto falhar, a inscrição já está criada e visível; o organizador pode
  // reeditar para informar o e-mail. Preferimos isso a perder a inscrição.
  try {
    await saveRegistrationContact({
      registrationId: id,
      tournamentId: tournament_id,
      modalityId: modality_id,
      playerAEmail, playerAUserId, playerBEmail, playerBUserId,
    });
  } catch (e) {
    logger.error('falha ao gravar o contato da inscrição', { id, erro: e?.code || e?.message });
  }
  // Respostas às perguntas do torneio (docs/26 §22.5): a mesma subcoleção
  // privada, conferidas pelas perguntas LIDAS DO BANCO, não pelas da tela.
  if (input.answers && Array.isArray(tournament.registration_questions)) {
    try {
      await saveRegistrationAnswers(id, tournament.registration_questions, input.answers);
    } catch (e) {
      logger.error('falha ao gravar as respostas da inscrição', { id, erro: e?.code || e?.message });
    }
  }
  await createAuditLog({
    action: 'registration_created',
    actor,
    details: { tournament_id, modality_id, registration_id: id },
  });

  if (withPartnerInvite) {
    try {
      await notifyUsers([playerBUserId], {
        title: tx('Convite de dupla'),
        message: tx('{nome} te inscreveu como dupla em "{torneio}". Abra o torneio para confirmar ou recusar.', { nome: payload.player_a_name || tx('Um atleta'), torneio: tournament.name }),
        type: NOTIFICATION_TYPE.PARTNER_INVITE,
        link: `/torneios/${tournament_id}`,
        // Payload que habilita confirmar/recusar direto no sino (flag
        // partner_invite_quick_confirm). Aditivo: sem a flag, é apenas um link.
        data: buildPartnerInviteNotificationData({
          registrationId: id,
          tournamentId: tournament_id,
          modalityId: modality_id,
        }),
        actor,
      });
    } catch (err) {
      // Best-effort: a inscrição vale mesmo se a notificação falhar.
      logger.error('Falha ao notificar o parceiro convidado:', err);
    }
  }
  return id;
}

/**
 * O parceiro convidado responde ao convite de dupla (flag partner_invites).
 * Só o próprio convidado, e só enquanto o convite está pendente. Não altera
 * o status da inscrição — apenas o status do convite.
 */
export async function respondPartnerInvite(id, accept, actor) {
  const registration = await getRegistration(id);
  if (!registration) throw new Error(t('Inscrição não encontrada.'));
  if (!canRespondToPartnerInvite(registration, actor?.uid)) {
    throw new Error(t('Este convite não está mais disponível para resposta.'));
  }
  const status = accept ? PARTNER_INVITE_STATUS.ACCEPTED : PARTNER_INVITE_STATUS.DECLINED;
  await updateDoc(doc(db, COL, id), {
    partner_invite_status: status,
    partner_invite_responded_at: serverTimestamp(),
    updated_at: serverTimestamp(),
  });
  await createAuditLog({
    action: accept ? 'partner_invite_accepted' : 'partner_invite_declined',
    actor,
    details: { registration_id: id, tournament_id: registration.tournament_id },
  });
  try {
    const recipients = [registration.created_by, registration.player_a_user_id].filter(Boolean);
    await notifyUsers(recipients, {
      title: accept ? tx('Dupla confirmada') : tx('Convite de dupla recusado'),
      message: accept
        ? tx('{nome} confirmou a dupla em "{inscricao}".', { nome: registration.player_b_name || tx('Seu parceiro'), inscricao: registration.label || tx('sua inscrição') })
        : tx('{nome} recusou o convite de dupla. Ajuste ou cancele a inscrição.', { nome: registration.player_b_name || tx('Seu parceiro') }),
      type: NOTIFICATION_TYPE.PARTNER_RESPONSE,
      link: `/torneios/${registration.tournament_id}`,
      actor,
    });
  } catch (err) {
    logger.error('Falha ao notificar a resposta do convite de dupla:', err);
  }
}

function selectedModalityIsDoubles(format) {
  return format === MODALITY_FORMAT.DOUBLES;
}

/**
 * Aplica os dados oficiais de um usuário nas inscrições provisórias que
 * combinam com algum dos emails fornecidos.
 *
 * Email principal: o do usuário (auth + profile). Emails extras: passados em
 * `options.aliasEmails` — útil quando o usuário foi cadastrado pelo admin
 * sob outros emails (erros de digitação, vários inscrições provisórias ao
 * longo do tempo, etc.) e o claim automático pelo email atual não os alcança.
 *
 * Cada email vira uma query paralela; o resultado é deduplicado por
 * `registrationId` para não aplicar o mesmo registro duas vezes. Retorna
 * `{ claimed, byEmail }` onde `byEmail[email] = count` para diagnóstico.
 *
 * @param {object} user auth user (precisa ter `uid` e `email`)
 * @param {object} [profile] perfil do Firestore (opcional)
 * @param {{ aliasEmails?: string[] }} [options]
 * @returns {Promise<{ claimed: number, byEmail: Record<string, number> }>}
 */
export async function claimProvisionalRegistrationsForUser(user, profile = {}, options = {}) {
  const primaryEmail = normalizeEmail(user?.email || profile.email);
  const aliasEmails = (options.aliasEmails || [])
    .map((e) => normalizeEmail(e))
    .filter(Boolean);
  const allEmails = Array.from(new Set([primaryEmail, ...aliasEmails])).filter(Boolean);
  if (!user?.uid || allEmails.length === 0) {
    return { claimed: 0, byEmail: {} };
  }

  // Query paralela por email (player_a e player_b). Cada email tem 2 queries.
  const queries = [];
  allEmails.forEach((em) => {
    queries.push(getDocs(query(collection(db, COL), where('player_a_email_lc', '==', em))));
    queries.push(getDocs(query(collection(db, COL), where('player_b_email_lc', '==', em))));
  });
  const snaps = await Promise.all(queries);
  // Cada email contribui com 2 snapshots; mapeia email → {aDocs, bDocs}.
  const byEmail = {};
  allEmails.forEach((em, idx) => {
    byEmail[em] = {
      a: snaps[idx * 2]?.docs || [],
      b: snaps[idx * 2 + 1]?.docs || [],
    };
  });

  // P0-02 · SEGUNDA FONTE. As inscrições criadas depois da correção não têm
  // e-mail no documento público, então as consultas acima não as encontram.
  // Elas são achadas por `provisional_claims`, que a regra só deixa a pessoa
  // ler para o PRÓPRIO e-mail. As duas fontes convivem: a de cima acha o
  // legado, esta acha o novo, e a deduplicação por id impede aplicar duas
  // vezes o mesmo documento.
  let provasUsadas = [];
  try {
    const provas = await findProvisionalClaims(allEmails);
    if (provas.length > 0) {
      const encontrados = await fetchRegistrationsForClaims(provas);
      const porId = new Map(encontrados.map((r) => [r.id, r]));
      provas.forEach((prova) => {
        const alvo = porId.get(prova.registration_id);
        if (!alvo) return;
        const em = normalizeEmail(prova.email_lc);
        if (!byEmail[em]) return;
        const lado = prova.slot === 'b' ? 'b' : 'a';
        // Mesma forma de um snapshot do Firestore, para o restante do fluxo
        // não precisar saber de onde o documento veio.
        const adaptado = { id: alvo.id, ref: alvo.ref, data: () => alvo.data };
        if (byEmail[em][lado].some((d) => d.id === alvo.id)) return;
        byEmail[em][lado].push(adaptado);
        provasUsadas.push(prova);
      });
    }
  } catch (e) {
    // A correção não pode derrubar o login. Sem a segunda fonte, o claim
    // continua funcionando exatamente como antes, para o legado.
    logger.error('falha ao consultar as provas de inscrição provisória', { erro: e?.code || e?.message });
    provasUsadas = [];
  }

  const player = officialPlayerData(user, profile);
  const updatesById = new Map();
  const viaProva = new Set(provasUsadas.map((p) => `${p.registration_id}_${p.slot === 'b' ? 'b' : 'a'}`));
  const podeReivindicar = (reg, side, id) => claimSideAllowed({
    reg, side, uid: user.uid, viaProof: viaProva.has(`${id}_${side}`), emailVerified: user.emailVerified,
  });

  // Para cada email, atualiza player_a e player_b dos docs encontrados.
  allEmails.forEach((em) => {
    byEmail[em].a.forEach((docSnap) => {
      const reg = docSnap.data();
      // Outra conta, já desta conta ou prova que a regra recusaria: pula
      // (uma recusa derrubava o lote inteiro — ver `claimSideAllowed`).
      if (!podeReivindicar(reg, 'a', docSnap.id)) return;
      const updates = updatesById.get(docSnap.id) || { ref: docSnap.ref, data: { ...reg } };
      updates.data.player_a_user_id = user.uid;
      updates.data.user_id = user.uid;
      updates.data.player_a_name = player.name;
      // P0-02: só reescreve o e-mail em documento LEGADO (que já o expõe).
      // Em documento novo, escrever isso recriaria o vazamento que a
      // correção acabou de fechar.
      if (hasLegacyPublicEmail(reg)) {
        updates.data.player_a_email = player.email;
        updates.data.player_a_email_lc = em;
      }
      updates.data.player_a_level = declaredLevelIn(profile, reg, player.level);
      // Não apaga o gênero já informado (ex.: admin inseriu) se o perfil não tiver.
      updates.data.player_a_competition_gender = player.competition_gender || reg.player_a_competition_gender || null;
      updates.data.player_a_photo = player.photo_url;
      updates.data.player_a_provisional = false;
      updatesById.set(docSnap.id, updates);
    });
    byEmail[em].b.forEach((docSnap) => {
      const reg = docSnap.data();
      if (!podeReivindicar(reg, 'b', docSnap.id)) return;
      const updates = updatesById.get(docSnap.id) || { ref: docSnap.ref, data: { ...reg } };
      updates.data.player_b_user_id = user.uid;
      updates.data.player_b_name = player.name;
      if (hasLegacyPublicEmail(reg)) {
        updates.data.player_b_email = player.email;
        updates.data.player_b_email_lc = em;
      }
      updates.data.player_b_level = declaredLevelIn(profile, reg, player.level);
      updates.data.player_b_competition_gender = player.competition_gender || reg.player_b_competition_gender || null;
      updates.data.player_b_photo = player.photo_url;
      updates.data.player_b_provisional = false;
      updatesById.set(docSnap.id, updates);
    });
  });

  // Contagem por email de origem (para diagnóstico e audit).
  const byEmailCounts = Object.fromEntries(allEmails.map((em) => [em, 0]));
  updatesById.forEach((entry, id) => {
    // Conta 1 por registro (não por campo) — diz quantos registrations foram
    // reivindicados com origem em cada email.
    allEmails.forEach((em) => {
      const aIds = new Set(byEmail[em].a.map((d) => d.id));
      const bIds = new Set(byEmail[em].b.map((d) => d.id));
      if (aIds.has(id) || bIds.has(id)) byEmailCounts[em] += 1;
    });
  });

  if (updatesById.size === 0) {
    return { claimed: 0, byEmail: byEmailCounts };
  }

  const batchUpdates = [];
  updatesById.forEach(({ ref, data }) => {
    data.is_provisional = Boolean(data.player_a_provisional || data.player_b_provisional);
    data.label = buildRegistrationLabel(data, data.format);
    batchUpdates.push({
      ref,
      payload: {
        ...data,
        claimed_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      },
    });
  });

  for (let i = 0; i < batchUpdates.length; i += SAFE_BATCH_WRITE_SIZE) {
    const batch = writeBatch(db);
    batchUpdates.slice(i, i + SAFE_BATCH_WRITE_SIZE).forEach(({ ref, payload }) => {
      batch.update(ref, payload);
    });
    await batch.commit();
  }
  await markClaimsClaimed(provasUsadas, user.uid);
  await createAuditLog({
    action: 'provisional_registrations_claimed',
    actor: user,
    details: {
      user_id: user.uid,
      email: primaryEmail,
      alias_emails: aliasEmails,
      count: updatesById.size,
      by_email: byEmailCounts,
    },
  });
  return { claimed: updatesById.size, byEmail: byEmailCounts };
}

/**
 * Preenche as vagas faltantes de uma modalidade com atletas fictícios
 * ("Atleta N"), até o número exato de participantes (`max_entries`). Idempotente:
 * remove os fictícios existentes e recria a quantidade certa a partir da
 * contagem atual de inscritos reais confirmados. Só faz sentido quando a
 * modalidade tem um número exato de participantes definido.
 *
 * @param {object} modality modalidade (precisa ter max_entries finito)
 * @param {object} actor
 * @returns {Promise<{ created: number, cleared: number, total: number }>}
 */
export async function migrateProvisionalData(options = {}, actor) {
  if (!actor?.uid) throw new Error(t('Usuário não autenticado.'));
  const callerIsAdmin = await checkIsPlatformAdmin(actor.uid);
  if (!callerIsAdmin) {
    throw new Error(t('Apenas o admin da plataforma pode executar migração de dados provisórios.'));
  }

  const {
    targetUid,
    fromEmails = [],
    dryRun = false,
    resyncProfile = true,
    note = null,
  } = options;

  if (!targetUid) throw new Error(t('Informe o UID do atleta definitivo.'));
  if (!Array.isArray(fromEmails) || fromEmails.length === 0) {
    throw new Error(t('Informe ao menos um email de origem para migrar.'));
  }
  const aliasEmails = Array.from(new Set(fromEmails.map(normalizeEmail).filter(Boolean)));
  if (aliasEmails.length === 0) {
    throw new Error(t('Nenhum email válido para migrar.'));
  }

  // 1) Lê o usuário-alvo.
  const targetUserSnap = await getDoc(doc(db, 'users', targetUid));
  if (!targetUserSnap.exists()) {
    throw new Error(t('Usuário alvo (users/{targetUid}) não encontrado.', { targetUid }));
  }
  const targetProfile = { uid: targetUid, ...targetUserSnap.data() };
  const player = buildOfficialPlayer(
    {
      uid: targetUid,
      email: targetProfile.email,
      displayName: targetProfile.full_name || targetProfile.platform_name,
    },
    targetProfile,
  );

  // 2) Varrre registrations por cada email. Firestore não tem OR nativo,
  //    então fazemos N queries paralelas (2 por email: player_a + player_b)
  //    e deduplicamos por registrationId.
  const queries = [];
  aliasEmails.forEach((em) => {
    queries.push(getDocs(query(collection(db, COL), where('player_a_email_lc', '==', em))));
    queries.push(getDocs(query(collection(db, COL), where('player_b_email_lc', '==', em))));
  });
  const snaps = await Promise.all(queries);
  const seen = new Set();
  const matched = [];
  snaps.forEach((snap) => {
    snap.docs.forEach((d) => {
      if (seen.has(d.id)) return;
      seen.add(d.id);
      matched.push({ id: d.id, ref: d.ref, data: d.data() });
    });
  });
  // P0-02 · as inscrições criadas depois da correção não têm e-mail no
  // documento público; as consultas acima não as alcançam. O admin as encontra
  // por `provisional_claims`. Sem isto a ferramenta diria "nada encontrado"
  // para uma inscrição que existe — pior do que não existir.
  // O e-mail dessas inscrições está na PROVA, não no documento: ele é posto
  // numa cópia em memória (nunca gravado no público) só para o diff casar.
  const emailDaProva = new Map(); // id → { a?: email, b?: email }
  try {
    const provas = await findProvisionalClaims(aliasEmails);
    provas.forEach((pv) => {
      const lado = pv.slot === 'b' ? 'b' : 'a';
      emailDaProva.set(pv.registration_id, { ...(emailDaProva.get(pv.registration_id) || {}), [lado]: normalizeEmail(pv.email_lc) });
    });
    const extras = await fetchRegistrationsForClaims(provas);
    extras.forEach((r) => {
      if (seen.has(r.id)) return;
      seen.add(r.id);
      matched.push(r);
    });
  } catch (e) {
    logger.error('falha ao consultar provas na migração por e-mail', { erro: e?.code || e?.message });
  }

  // 3) Calcula o diff puro para cada registration.
  const diffs = [];
  matched.forEach(({ id, ref, data }) => {
    const daProva = emailDaProva.get(id) || {};
    const paraCasar = { ...data };
    ['a', 'b'].forEach((lado) => {
      if (daProva[lado] && !paraCasar[`player_${lado}_email_lc`]) paraCasar[`player_${lado}_email_lc`] = daProva[lado];
    });
    const diff = buildRegistrationMigrationDiff(paraCasar, aliasEmails, player);
    if (!diff) return;
    // P0-02: só documento LEGADO (que já expõe o e-mail) recebe o e-mail no
    // público; nos novos o oficial vai para o contato privado, logo abaixo.
    if (!hasLegacyPublicEmail(data)) {
      ['player_a_email', 'player_a_email_lc', 'player_b_email', 'player_b_email_lc'].forEach((k) => delete diff[k]);
    }
    const next = { ...data, ...diff };
    const flags = recomputeRegistrationFlags(next);
    diffs.push({
      id,
      ref,
      diff,
      next,
      flags,
      tournamentId: data.tournament_id,
      modalityId: data.modality_id,
    });
  });

  const tournamentsAffected = Array.from(
    new Set(diffs.map((d) => d.tournamentId).filter(Boolean)),
  );

  // 4) Aplica (se não for dry-run).
  if (!dryRun && diffs.length > 0) {
    for (let i = 0; i < diffs.length; i += SAFE_BATCH_WRITE_SIZE) {
      const batch = writeBatch(db);
      diffs.slice(i, i + SAFE_BATCH_WRITE_SIZE).forEach(({ ref, diff, flags }) => {
        batch.update(ref, {
          ...diff,
          is_provisional: flags.is_provisional,
          label: flags.label,
          migrated_at: serverTimestamp(),
          migrated_from_emails: aliasEmails,
          migrated_by: actor.uid,
          updated_at: serverTimestamp(),
        });
      });
      await batch.commit();
    }
    // O contato privado passa a ter o e-mail OFICIAL e a prova do e-mail
    // antigo sai — senão o e-mail provisório seguia valendo para reivindicar.
    for (const { id, diff, tournamentId, modalityId } of diffs) {
      const lados = ['a', 'b'].filter((l) => diff[`player_${l}_user_id`]);
      try {
        // eslint-disable-next-line no-await-in-loop
        await saveRegistrationContact({
          registrationId: id, tournamentId, modalityId,
          playerAEmail: player.email, playerAUserId: targetUid,
          playerBEmail: player.email, playerBUserId: targetUid,
          slots: lados,
        });
        // eslint-disable-next-line no-await-in-loop
        await Promise.all(lados.map((l) => deleteProvisionalClaim(id, l)));
      } catch (e) {
        logger.error('migração: falha ao atualizar o contato da inscrição', { id, erro: e?.code || e?.message });
      }
    }
  }

  // 5) Re-sync do athlete_profiles (best-effort).
  if (!dryRun && resyncProfile) {
    try {
      const { syncAthleteProfile } = await import('@/modules/athletes/services/athleteService');
      await syncAthleteProfile(
        { uid: targetUid, email: targetProfile.email, photoURL: targetProfile.photo_url },
        targetProfile,
      );
    } catch (err) {
      logger.warn('migrateProvisionalData: falha ao re-sync athlete_profiles:', err);
    }
  }

  // 6) Audit log (sempre, inclusive em dry-run, pra rastreabilidade).
  await createAuditLog({
    action: 'provisional_registrations_migrated',
    actor,
    userId: targetUid,
    userName: targetProfile.platform_name || targetProfile.full_name,
    userEmail: targetProfile.email,
    details: {
      target_uid: targetUid,
      alias_emails: aliasEmails,
      scanned: matched.length,
      claimed: diffs.length,
      skipped: matched.length - diffs.length,
      tournaments_affected: tournamentsAffected,
      dry_run: dryRun,
      note: note || null,
    },
  });

  return {
    scanned: matched.length,
    claimed: diffs.length,
    skipped: matched.length - diffs.length,
    tournamentsAffected,
    dryRun,
    aliasEmails,
    targetUid,
    details: diffs.map(({ id, diff, next, tournamentId, modalityId }) => ({
      registrationId: id,
      slot: diff.player_a_user_id ? 'player_a' : 'player_b',
      tournamentId,
      modalityId,
      after: {
        player_a_user_id: diff.player_a_user_id || next.player_a_user_id,
        player_b_user_id: diff.player_b_user_id || next.player_b_user_id,
        player_a_email_lc: diff.player_a_email_lc || next.player_a_email_lc,
        player_b_email_lc: diff.player_b_email_lc || next.player_b_email_lc,
        is_provisional: Boolean(next.player_a_provisional || next.player_b_provisional),
      },
    })),
  };
}

export async function ensurePlaceholderRegistrations(modality, actor) {
  if (!db || !modality?.id) return { created: 0, cleared: 0, total: 0 };
  const max = Number(modality.max_entries);
  if (!Number.isFinite(max) || max <= 0) {
    throw new Error(t('Defina um número exato de participantes na modalidade para preencher as vagas.'));
  }
  const all = await listRegistrations(modality.id);
  const existingPlaceholders = all.filter((r) => r.is_placeholder);
  const realConfirmed = all.filter((r) => !r.is_placeholder && isActiveRegistration(r));
  const need = neededPlaceholderCount(realConfirmed.length, max);

  const ops = [];
  existingPlaceholders.forEach((p) => ops.push({ type: 'delete', ref: doc(db, COL, p.id) }));
  for (let i = 0; i < need; i += 1) {
    const id = doc(collection(db, COL)).id;
    ops.push({
      type: 'set',
      ref: doc(db, COL, id),
      payload: {
        id,
        tournament_id: modality.tournament_id,
        modality_id: modality.id,
        created_by: actor?.uid || null,
        created_by_role: 'admin',
        ...buildPlaceholderRegistrationFields(modality, realConfirmed.length + i + 1),
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      },
    });
  }

  for (let i = 0; i < ops.length; i += SAFE_BATCH_WRITE_SIZE) {
    const batch = writeBatch(db);
    ops.slice(i, i + SAFE_BATCH_WRITE_SIZE).forEach((op) => {
      if (op.type === 'delete') batch.delete(op.ref);
      else batch.set(op.ref, op.payload);
    });
    await batch.commit();
  }

  await createAuditLog({
    action: 'placeholder_registrations_filled',
    actor,
    details: { modality_id: modality.id, created: need, cleared: existingPlaceholders.length },
  });
  return { created: need, cleared: existingPlaceholders.length, total: need };
}

/**
 * Remove todos os atletas fictícios de uma modalidade.
 * @param {string} modalityId
 * @param {object} actor
 * @returns {Promise<{ cleared: number }>}
 */
export async function clearPlaceholderRegistrations(modalityId, actor) {
  if (!db || !modalityId) return { cleared: 0 };
  const all = await listRegistrations(modalityId);
  const placeholders = all.filter((r) => r.is_placeholder);
  for (let i = 0; i < placeholders.length; i += SAFE_BATCH_WRITE_SIZE) {
    const batch = writeBatch(db);
    placeholders.slice(i, i + SAFE_BATCH_WRITE_SIZE).forEach((p) => batch.delete(doc(db, COL, p.id)));
    await batch.commit();
  }
  if (placeholders.length > 0) {
    await createAuditLog({
      action: 'placeholder_registrations_cleared',
      actor,
      details: { modality_id: modalityId, cleared: placeholders.length },
    });
  }
  return { cleared: placeholders.length };
}

export async function updateRegistration(id, updates, actor) {
  await updateDoc(doc(db, COL, id), { ...updates, updated_at: serverTimestamp() });
  await createAuditLog({ action: 'registration_updated', actor, details: { registration_id: id, fields: Object.keys(updates) } });
}

/**
 * Edita os DADOS dos jogadores de uma inscrição (nome, e-mail, nível, gênero),
 * recompondo o rótulo. Os nomes aparecem por referência (id da inscrição) nos
 * grupos, jogos e ranking, então a edição reflete automaticamente em todos.
 *
 * @param {string} id
 * @param {{ format: string, player_a: object, player_b?: object|null }} input
 * @param {object} actor
 */
export async function updateRegistrationDetails(id, input, actor) {
  const { format, player_a = null, player_b = null } = input;
  // Lado `null` não é tocado: é o que o lápis manda para o jogador que está
  // sendo LIGADO à conta — os dados dele vêm do cadastro oficial, e regravar
  // o nome e o e-mail provisórios do formulário desfaria a troca.
  const lados = { a: player_a, b: format === MODALITY_FORMAT.DOUBLES ? player_b : null };
  const updates = {};
  const emails = {};
  Object.entries(lados).forEach(([lado, p]) => {
    if (!p) return;
    updates[`player_${lado}_name`] = String(p.name || '').trim();
    updates[`player_${lado}_level`] = p.level || null;
    updates[`player_${lado}_competition_gender`] = p.competition_gender || null;
    emails[lado] = normalizeEmail(p.email);
  });
  if (Object.keys(updates).length === 0) return;
  const antes = await getDoc(doc(db, COL, id));
  const dadosAntes = antes.exists() ? antes.data() : {};
  updates.label = buildRegistrationLabel({ ...dadosAntes, ...updates }, format);
  await updateDoc(doc(db, COL, id), { ...updates, updated_at: serverTimestamp() });
  // P0-02: e-mail NÃO volta para o documento público. Vai para a subcoleção
  // privada, junto com a prova de reivindicação se o slot for provisório.
  try {
    await saveRegistrationContact({
      registrationId: id,
      tournamentId: dadosAntes.tournament_id || null,
      modalityId: dadosAntes.modality_id || null,
      playerAEmail: emails.a, playerAUserId: dadosAntes.player_a_user_id || null,
      playerBEmail: emails.b, playerBUserId: dadosAntes.player_b_user_id || null,
      slots: Object.keys(emails),
    });
  } catch (e) {
    logger.error('falha ao gravar o contato ao editar a inscrição', { id, erro: e?.code || e?.message });
  }
  await createAuditLog({ action: 'registration_edited', actor, details: { registration_id: id } });
}

/**
 * VINCULA um jogador SEM CONTA de uma inscrição à conta do atleta na
 * plataforma (organizador do torneio).
 *
 * É o conserto de "lancei os jogos e o atleta não aparece no ranking": a
 * partida com alguém sem conta fica fora do ranking para TODOS da partida, e
 * quase sempre o jogador tem conta — o nome foi digitado em vez de escolhido.
 * Gravando o uid, o gatilho de inscrição do servidor
 * (`recomputeRankingOnTournamentRegistration`) recalcula os rankings sozinho, e
 * todas as partidas da inscrição passam a contar.
 *
 * Travas: só preenche lado VAZIO (nunca troca a conta de quem já tem uma — isso
 * seria transferir resultados de uma pessoa para outra) e a conta não pode já
 * estar em outra inscrição da mesma modalidade. O mesmo poder que o
 * organizador já tem ao inscrever escolhendo da lista. O atleta é avisado.
 *
 * @param {string} id inscrição
 * @param {'a'|'b'} slot
 * @param {{ user_id: string, name?: string, photo_url?: string }} athlete
 * @param {object} actor
 */
export async function linkRegistrationPlayerToAccount(id, slot, athlete, actor) {
  const uid = athlete?.user_id;
  if (!id || !uid || (slot !== 'a' && slot !== 'b')) throw new Error(t('Escolha o atleta da plataforma.'));
  // A troca é do SERVIDOR: o e-mail oficial mora no cadastro do atleta, que o
  // organizador não lê. Lá a inscrição recebe conta + dados oficiais, o
  // contato privado recebe o e-mail oficial e a prova do e-mail inventado é
  // apagada — num lote só. Ver functions/registrationLink.js.
  const res = await callRegistrationLink({ registrationId: id, slot, userId: uid });

  await createAuditLog({
    action: res.refresh ? 'registration_player_refreshed' : 'registration_player_linked',
    actor,
    details: {
      registration_id: id, tournament_id: res.tournament_id, slot, user_id: uid,
      previous_name: res.previous_name || null, name: res.name || null,
    },
  });
  if (!res.refresh && actor?.uid && uid !== actor.uid) {
    try {
      const nome = res.previous_name || 'jogador';
      await notifyUsers([uid], {
        title: tx('Sua inscrição foi ligada à sua conta'),
        message: tx('Você estava inscrito como "{nome}" num torneio. A inscrição agora usa os dados do seu cadastro, e os resultados são seus e entram no ranking.', { nome }),
        type: NOTIFICATION_TYPE.GENERIC,
        link: res.tournament_id ? `/torneios/${res.tournament_id}` : '/torneios',
        actor,
      });
    } catch (err) {
      logger.warn('Aviso do vínculo de inscrição falhou:', err);
    }
  }
  return { linked: true, refresh: Boolean(res.refresh), name: res.name, hasEmail: Boolean(res.has_email) };
}

async function callRegistrationLink(payload) {
  if (!functions) throw new Error(t('Firebase não está configurado neste ambiente.'));
  try {
    const { data } = await httpsCallable(functions, 'tournamentLinkRegistrationAccount', { timeout: 60_000 })(payload);
    return data || {};
  } catch (err) {
    const code = err?.code || '';
    if (['functions/failed-precondition', 'functions/permission-denied', 'functions/invalid-argument'].includes(code)) {
      throw new Error(err.message);
    }
    if (code === 'functions/not-found') throw new Error(t('A troca ainda não está disponível no servidor. Tente de novo em alguns minutos.'));
    throw new Error(t('Não foi possível ligar à conta agora. Tentar de novo é seguro.'));
  }
}

export async function confirmRegistrationPayment(id, actor) {
  await updateRegistration(id, { status: REGISTRATION_STATUS.CONFIRMED, payment_confirmed_at: serverTimestamp() }, actor);
}

/** Promove uma inscrição da lista de espera para confirmada (admin do torneio). */
export async function promoteFromWaitlist(id, actor) {
  await updateRegistration(id, { status: REGISTRATION_STATUS.CONFIRMED, promoted_at: serverTimestamp() }, actor);
}

export async function cancelRegistration(id, actor) {
  await updateRegistration(id, { status: REGISTRATION_STATUS.CANCELLED }, actor);
}

/**
 * TRANSFERE a inscrição (atleta, dupla ou equipe) para outra modalidade do
 * mesmo torneio (docs/26 §23) — só quem organiza. Relê do banco a inscrição,
 * as duas modalidades, as inscrições do destino, os jogos do torneio e os
 * grupos da origem e refaz a conta da tela (`checkTransfer`): o que a impede
 * vira erro, nunca é gravado pela metade. Grava a modalidade nova, zera o
 * cabeça de chave e, com o destino lotado, põe na lista de espera. Avisa os
 * jogadores com conta. Com a sacola, o servidor recalcula o valor sozinho
 * (`tournamentBagSync` olha `modality_id`).
 *
 * @returns {Promise<{ status: string, warnings: string[] }>}
 */
export async function transferRegistration(id, toModalityId, { bagOn = false } = {}, actor) {
  const reg = await getRegistration(id);
  if (!reg) throw new Error(t('Inscrição não encontrada.'));
  if (!(await isTournamentAdmin(reg.tournament_id, actor?.uid)) && !(await checkIsPlatformAdmin(actor?.uid))) {
    throw new Error(t('Só a organização do torneio transfere inscrições.'));
  }
  const [from, to] = await Promise.all([getModality(reg.modality_id), getModality(toModalityId)]);
  const [destino, jogos, grupos] = await Promise.all([
    listRegistrations(toModalityId),
    getDocs(query(collection(db, 'tournament_matches'), where('tournament_id', '==', reg.tournament_id))),
    from ? getDocs(query(collection(db, 'tournament_groups'), where('modality_id', '==', from.id))) : null,
  ]);
  const { blocked, warnings, status } = checkTransfer(reg, from, to, {
    registrations: destino,
    matches: jogos.docs.map((d) => d.data()),
    groups: (grupos?.docs || []).map((d) => {
      const g = d.data();
      const participantes = Array.isArray(g.participants) && g.participants.length
        ? g.participants
        : (g.entrants || []).flatMap((e) => e.members || [e.id]);
      return { modality_id: g.modality_id, participants: participantes };
    }),
    bagOn,
  });
  if (blocked.length > 0) throw new Error(blocked[0]);

  await updateDoc(doc(db, COL, id), {
    modality_id: to.id,
    seed: null,
    status,
    updated_at: serverTimestamp(),
  });
  await createAuditLog({
    action: 'registration_transferred',
    actor,
    details: { tournament_id: reg.tournament_id, registration_id: id, from_modality_id: from.id, to_modality_id: to.id, status },
  });
  const avisar = registrationUids(reg).filter((uid) => uid !== actor?.uid);
  if (avisar.length > 0) {
    try {
      const torneio = await getTournament(reg.tournament_id);
      await notifyUsers(avisar, {
        title: tx('Inscrição transferida'),
        message: status === REGISTRATION_STATUS.WAITLIST && reg.status !== REGISTRATION_STATUS.WAITLIST
          ? tx('A organização de "{torneio}" transferiu sua inscrição de {de} para {para}, na lista de espera.', { torneio: torneio?.name || '', de: from.name || '', para: to.name || '' })
          : tx('A organização de "{torneio}" transferiu sua inscrição de {de} para {para}.', { torneio: torneio?.name || '', de: from.name || '', para: to.name || '' }),
        link: `/torneios/${reg.tournament_id}`,
        actor,
      });
    } catch (err) {
      // A transferência vale mesmo se o aviso falhar.
      logger.error('Falha ao avisar da transferência de inscrição:', err);
    }
  }
  return { status, warnings };
}

/**
 * O inscrito declara que efetuou o pagamento da inscrição (flag
 * payment_instructions). Não muda o status — apenas registra o carimbo e
 * avisa os admins do torneio para conciliarem e confirmarem.
 */
export async function declareRegistrationPayment(id, actor) {
  const registration = await getRegistration(id);
  if (!registration) throw new Error(t('Inscrição não encontrada.'));
  await updateRegistration(id, { payment_declared_at: serverTimestamp() }, actor);
  try {
    const admins = await listTournamentAdmins(registration.tournament_id);
    const adminIds = admins.map((a) => a.user_id).filter(Boolean);
    await notifyUsers(adminIds, {
      title: tx('Pagamento informado'),
      message: tx('{nome} informou o pagamento da inscrição. Confira e confirme.', { nome: registration.label || registration.player_a_name || tx('Um inscrito') }),
      type: NOTIFICATION_TYPE.GENERIC,
      link: `/torneios/${registration.tournament_id}/admin`,
      actor,
    });
  } catch (err) {
    // Best-effort: a declaração vale mesmo se a notificação falhar.
    logger.error('Falha ao notificar admins sobre pagamento informado:', err);
  }
}

/**
 * Marca o check-in de uma inscrição confirmada (admin do torneio). O status
 * "Check-in feito" já era aceito pelo sorteio como equivalente a confirmado;
 * aqui apenas o registramos com carimbo de horário.
 */
export async function checkInRegistration(id, actor) {
  await updateRegistration(id, { status: REGISTRATION_STATUS.CHECKED_IN, checked_in_at: serverTimestamp() }, actor);
}

/** Desfaz o check-in, devolvendo a inscrição ao status confirmado. */
export async function undoRegistrationCheckIn(id, actor) {
  await updateRegistration(id, { status: REGISTRATION_STATUS.CONFIRMED, checked_in_at: null }, actor);
}

/** O que dizer a quem tentou o próprio check-in e não pode (`selfCheckInState`). */
const SELF_CHECKIN_RECUSA = Object.freeze({
  feito: tk('O check-in desta inscrição já foi feito.'),
  fora_do_dia: tk('O check-in abre quando o torneio começa.'),
  nao_confirmada: tk('O check-in vale para inscrição confirmada.'),
  outra_pessoa: tk('Esta inscrição foi feita por outra pessoa: o check-in é com ela ou com a organização, na mesa do torneio.'),
  nao_e_minha: tk('Esta inscrição não é sua.'),
});

/**
 * Check-in feito pelo próprio atleta: válido com o torneio em andamento e a
 * inscrição confirmada, por QUEM CRIOU a inscrição — o mesmo que a regra do
 * banco aceita. Recusa dizendo o motivo, em vez de deixar o banco recusar com
 * um "permissão negada" que parece dizer que a pessoa não está inscrita.
 */
export async function selfCheckInRegistration(id, actor) {
  const registration = await getRegistration(id);
  if (!registration) throw new Error(t('Inscrição não encontrada.'));
  const tournament = await getTournament(registration.tournament_id);
  const estado = selfCheckInState({ tournament, registration, uid: actor?.uid });
  if (!estado.pode) {
    throw new Error(t(SELF_CHECKIN_RECUSA[estado.motivo] || 'O check-in não está disponível para esta inscrição.'));
  }
  await updateRegistration(id, {
    status: REGISTRATION_STATUS.CHECKED_IN,
    checked_in_at: serverTimestamp(),
    checked_in_by: 'athlete',
  }, actor);
}

/**
 * Apaga a inscrição de vez. Recusa a que já está em jogos do sorteio (os jogos
 * ficariam apontando para ninguém — cancelar é o caminho, docs/26) e leva
 * junto o contato privado e as provas de inscrição provisória: o Firestore não
 * apaga subcoleção sozinho, e o e-mail ficaria guardado sem inscrição.
 */
export async function deleteRegistration(id, actor) {
  const reg = await getRegistration(id);
  if (reg?.modality_id) {
    const jogos = await getDocs(query(collection(db, 'tournament_matches'), where('modality_id', '==', reg.modality_id)));
    if (matchesWithRegistration(id, jogos.docs.map((d) => d.data())).length > 0) {
      throw new Error(t('Esta inscrição já está nos jogos do sorteio. Cancele a inscrição em vez de remover: os jogos e os placares ficam.'));
    }
  }
  // As provas antes da inscrição: a regra delas confere a inscrição que existe.
  await Promise.all(['a', 'b'].map((lado) => deleteProvisionalClaim(id, lado)));
  await deleteDoc(doc(db, COL, id, 'private', 'contact'));
  await deleteDoc(doc(db, COL, id));
  await createAuditLog({ action: 'registration_deleted', actor, details: { registration_id: id } });
}

/**
 * Remove em lote inscrições provisórias e/ou placeholder, com filtros finos.
 * Use com cuidado: o audit log é gerado UMA VEZ (com a contagem), não por
 * registration deletada, para não inundar `audit_logs` em operações grandes.
 *
 * Permissão: `platform_admin` (Firestore rule atual de `tournament_registrations`
 * já permite `delete` por admin OU tournament_admin; aqui restringimos no
 * service para evitar que admins de torneio limpem atletas de outros).
 *
 * @param {object} options
 * @param {string} [options.tournamentId] — escopo (null = todos os torneios)
 * @param {string} [options.modalityId] — escopo adicional
 * @param {boolean} [options.onlyProvisional=true] — `is_provisional: true`
 * @param {boolean} [options.onlyPlaceholder=false] — `is_placeholder: true`
 * @param {RegExp|string} [options.namePattern] — regex ou string; bate em
 *   `player_a_name` e `player_b_name` (case-insensitive). Útil pra remover
 *   "A", "B", "C" etc.
 * @param {string} [options.email] — remove só registrations com esse email
 *   (em player_a_email_lc ou player_b_email_lc). Use pra desvincular o seu
 *   próprio email de registrations provisórias que você cadastrou.
 * @param {boolean} [options.dryRun=false] — se true, não deleta; só conta
 * @param {object} actor
 * @returns {Promise<{ scanned: number, deleted: number, dryRun: boolean,
 *                     ids: string[] }>}
 */
export async function bulkRemoveProvisionalRegistrations(options = {}, actor) {
  const {
    tournamentId = null,
    modalityId = null,
    onlyProvisional = true,
    onlyPlaceholder = false,
    namePattern = null,
    email = null,
    dryRun = false,
  } = options;

  if (!actor?.uid) throw new Error(t('Usuário não autenticado.'));
  const callerIsAdmin = await checkIsPlatformAdmin(actor.uid);
  if (!callerIsAdmin) {
    throw new Error(t('Apenas o admin da plataforma pode executar limpeza em massa.'));
  }

  const filters = [];
  if (tournamentId) filters.push(where('tournament_id', '==', tournamentId));
  if (modalityId) filters.push(where('modality_id', '==', modalityId));
  // Firestore não aceita `OR` em campos diferentes; tratamos `is_provisional`
  // OU `is_placeholder` no client (filtro adicional). Para `namePattern` e
  // `email` também é client-side.
  if (onlyProvisional && !onlyPlaceholder) {
    filters.push(where('is_provisional', '==', true));
  } else if (onlyPlaceholder && !onlyProvisional) {
    filters.push(where('is_placeholder', '==', true));
  } else if (onlyProvisional && onlyPlaceholder) {
    // AND entre campos; se quiser OU, faz 2 queries. Por enquanto, ambos
    // verdadeiros = placeholder (geralmente são exclusivos; é o suficiente).
    filters.push(where('is_placeholder', '==', true));
  }

  const snap = await getDocs(query(collection(db, COL), ...filters));
  let docsToDelete = snap.docs;

  if (namePattern) {
    const re = namePattern instanceof RegExp ? namePattern : new RegExp(namePattern, 'i');
    docsToDelete = docsToDelete.filter((d) => {
      const data = d.data();
      return re.test(data.player_a_name || '') || re.test(data.player_b_name || '');
    });
  }
  if (email) {
    const target = String(email).trim().toLowerCase();
    docsToDelete = docsToDelete.filter((d) => {
      const data = d.data();
      return data.player_a_email_lc === target || data.player_b_email_lc === target;
    });
  }

  const ids = docsToDelete.map((d) => d.id);
  if (dryRun) {
    return { scanned: snap.size, deleted: 0, dryRun: true, ids };
  }

  // Batches respeitando o limite do Firestore (500 operações por batch).
  let deleted = 0;
  for (let i = 0; i < docsToDelete.length; i += SAFE_BATCH_WRITE_SIZE) {
    const slice = docsToDelete.slice(i, i + SAFE_BATCH_WRITE_SIZE);
    const batch = writeBatch(db);
    slice.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    deleted += slice.length;
  }

  await createAuditLog({
    action: 'registrations_bulk_removed',
    actor,
    details: {
      scanned: snap.size,
      deleted,
      filters: {
        tournamentId, modalityId, onlyProvisional, onlyPlaceholder,
        namePattern: namePattern ? String(namePattern) : null,
        email: email ? String(email).trim().toLowerCase() : null,
      },
    },
  });

  return { scanned: snap.size, deleted, dryRun: false, ids };
}

async function checkIsPlatformAdmin(uid) {
  if (!uid || !db) return false;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    return snap.exists() && snap.data()?.role === 'platform_admin';
  } catch (err) {
    logger.error('Falha ao verificar role do caller em bulkRemoveProvisionalRegistrations:', err);
    return false;
  }
}

export async function listRegistrations(modalityId) {
  const q = query(
    collection(db, COL),
    where('modality_id', '==', modalityId),
    orderBy('created_at', 'asc'),
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => d.data());
}

export async function listRegistrationsByTournament(tournamentId) {
  const q = query(collection(db, COL), where('tournament_id', '==', tournamentId));
  const snap = await getDocs(q);
  return snap.docs.map((d) => d.data());
}

export async function listMyRegistrations(userId) {
  const registrationQueries = [
    query(collection(db, COL), where('user_id', '==', userId)),
    query(collection(db, COL), where('player_a_user_id', '==', userId)),
    query(collection(db, COL), where('player_b_user_id', '==', userId)),
  ];
  const snaps = await Promise.all(registrationQueries.map((regQ) => getDocs(regQ)));
  const byId = new Map();
  snaps.forEach((snap) => {
    snap.docs.forEach((d) => byId.set(d.id, d.data()));
  });
  return Array.from(byId.values());
}

export async function setRegistrationSeed(id, seed) {
  await updateDoc(doc(db, COL, id), { seed: Number(seed) || null, updated_at: serverTimestamp() });
}

export async function getRegistration(id) {
  const snap = await getDoc(doc(db, COL, id));
  return snap.exists() ? snap.data() : null;
}
