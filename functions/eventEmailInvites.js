/**
 * PESSOAS DE FORA DA PLATAFORMA NO EVENTO DE CLUBE (docs/59 §4.1 e §8.1) —
 * pedido do dono em 2026-12-01: escolher administrador e convidar quem ainda
 * não tem conta, pelo NOME e o E-MAIL, como na inscrição provisória do torneio.
 *
 * Nada aqui manda e-mail: quem organiza envia o convite pelo próprio e-mail ou
 * WhatsApp (a tela monta a mensagem). O servidor guarda o pedido e RECONHECE a
 * pessoa quando ela cria a conta com aquele e-mail:
 *   - convidado: vira o convite de sempre (`event_invites/{evento}_{uid}`,
 *     `source: 'email'`) e é avisado — é só um convite, a pessoa responde;
 *   - administrador: só com o e-mail CONFIRMADO (dá poder no evento). Conta
 *     com e-mail ainda não confirmado ganha o convite (para ler o evento) e
 *     assume ao abrir "Gerir evento" depois de confirmar (`role`).
 * Se o e-mail já tem conta, nada fica pendente: o convidado é convidado na
 * hora, e o administrador com e-mail confirmado é nomeado na hora.
 *
 * Onde mora (SEM regra: só o servidor lê e grava, o `firestore.rules` está no
 * teto — e os e-mails de quem não tem conta nunca chegam a quem participa):
 *   - `event_admins/club_event_{id}`: `pending[]` ({ id, name, email, by,
 *     at_ms }) e `pending_emails[]`, ao lado de `uids`;
 *   - `event_email_invites/club_event_{id}`: `people[]` e `pending_emails[]`.
 * O pedido vale 90 dias; apagar o evento apaga os dois.
 */
const crypto = require('crypto');
const { resolveTarget } = require('./eventTargets.js');
const { tx, textoDoAviso, i18nDoAviso } = require('./avisoI18n.js');
const { FederationError } = require('./federations.js');

const ADMINS = 'event_admins';
const GUESTS = 'event_email_invites';
const MAX_GUESTS = 200;
const VALIDADE_MS = 90 * 24 * 60 * 60 * 1000;
const EMAIL = /^[^\s@/]+@[^\s@/]+\.[^\s@/]{2,}$/;

const falha = (code, msg) => { throw new FederationError(code, msg); };
const texto = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
const lc = (v) => String(v == null ? '' : v).trim().toLowerCase().slice(0, 200);
const novoId = () => crypto.randomBytes(6).toString('hex');
const vivo = (ctx) => (p) => p && Number(p.at_ms) + VALIDADE_MS > ctx.now;

async function flag(ctx, chave) {
  const s = await ctx.db.collection('platform_settings').doc('global').get();
  return Boolean(s.exists && (s.data().feature_flags || {})[chave] === true);
}

/** Nome e e-mail do pedido, conferidos. */
function pedido(data) {
  const name = texto(data.name, 80);
  const email = lc(data.email);
  if (!name) falha('invalid-argument', 'Escreva o nome da pessoa.');
  if (!EMAIL.test(email)) falha('invalid-argument', 'Escreva um e-mail válido.');
  return { name, email };
}

/**
 * A conta (se houver) daquele e-mail, pelo Auth — nunca pelo `users`, que a
 * pessoa edita. O login é dividido com outro aplicativo (CLAUDE.md §11): sem
 * o cadastro DAQUI (`users/{uid}`), conta como "ainda não tem conta" — o
 * gatilho do cadastro a reconhece quando ela entrar.
 */
async function contaDoEmail(ctx, email) {
  if (!ctx.auth) return null;
  let u;
  try {
    u = await ctx.auth.getUserByEmail(email);
  } catch (_) {
    return null;
  }
  if (!u || u.disabled) return null;
  const cadastro = await ctx.db.collection('users').doc(u.uid).get();
  return cadastro.exists ? { uid: u.uid, verified: u.emailVerified === true } : null;
}

async function perfil(ctx, uid) {
  const s = await ctx.db.collection('users').doc(uid).get();
  const u = s.exists ? s.data() : {};
  return {
    name: texto(u.platform_name || u.full_name || u.display_name || 'Atleta', 80) || 'Atleta',
    photo: typeof u.photo_url === 'string' && u.photo_url.startsWith('https://') ? u.photo_url.slice(0, 1000) : '',
  };
}

function aviso(ctx, w, uid, title, message, link) {
  const i18n = i18nDoAviso({ title, message });
  w.set(ctx.db.collection('notifications').doc(), {
    user_id: uid, title: textoDoAviso(title), message: textoDoAviso(message), ...(i18n ? { i18n } : {}),
    type: 'generic', link, read: false, archived: false, origin: 'server', created_at: ctx.Timestamp.fromMillis(ctx.now),
  });
}

function auditar(ctx, w, action, actorUid, eventId, details) {
  w.set(ctx.db.collection('audit_logs').doc(), {
    log_number: Number(`${ctx.now}${Math.floor(Math.random() * 900 + 100)}`),
    action, entity_type: 'club_event', entity_id: String(eventId), actor_uid: actorUid || 'system',
    details, created_at: ctx.Timestamp.fromMillis(ctx.now),
  });
}

/**
 * O convite de sempre para `uid` (se ainda não houver), no lote `w`. Devolve
 * se gravou. `source: 'email'` diz como a pessoa chegou.
 */
async function convidar(ctx, w, ev, eventId, uid, invitedBy, source = 'email') {
  const ref = ctx.db.collection('event_invites').doc(`${eventId}_${uid}`);
  if ((await ref.get()).exists) return false;
  const p = await perfil(ctx, uid);
  w.set(ref, {
    id: ref.id, event_id: String(eventId), club_id: ev.club_id || null, user_id: uid, user_name: p.name, user_photo: p.photo,
    status: 'invited', source, invited_by: invitedBy || null,
    created_at: ctx.Timestamp.fromMillis(ctx.now), created_at_ms: ctx.now, updated_at: ctx.Timestamp.fromMillis(ctx.now),
  });
  return true;
}

const eventLink = (ev, id) => `/clubes/${ev.club_id}/eventos/${id}`;
const tituloDe = (ev) => texto(ev.title || 'Evento', 80) || 'Evento';

/**
 * O e-mail dos ACOMPANHANTES sem conta (docs/59 §5.1): mora no mesmo pedido
 * dos convidados de fora (`event_email_invites`), com `host` (quem levou) e
 * `party_id` (o acompanhante) — nunca no convite, que quem participa lê.
 * Quando a pessoa cria a conta com aquele e-mail, ela é convidada e o
 * acompanhante passa a ser a conta dela (`onUserCreated`). Conta que JÁ
 * existe não é procurada: dizer a quem participa que um e-mail tem conta seria
 * descobrir quem está na plataforma — para essa, escolhe-se a pessoa na lista.
 *
 * `entries` é o grupo que vale (sem conta), `emails` os e-mails novos por id e
 * `keep` os ids cujo e-mail guardado continua. Devolve os ids com e-mail.
 */
async function syncPartyEmails(ctx, { eventId, clubId, host, entries, emails = {}, keep = new Set() }) {
  const ref = ctx.db.collection(GUESTS).doc(`club_event_${eventId}`);
  const s = await ref.get();
  const doc = s.exists ? s.data() : {};
  const pessoas = (Array.isArray(doc.people) ? doc.people : []).filter(vivo(ctx));
  const semConta = new Map((entries || []).filter((e) => e && !e.uid).map((e) => [e.id, e]));
  const vale = (p) => p.host !== host || (semConta.has(p.party_id) && (keep.has(p.party_id) || emails[p.party_id] === p.email));
  let fica = pessoas.filter(vale);
  for (const [id, email] of Object.entries(emails)) {
    const e = semConta.get(id);
    if (!e) continue;
    fica = fica.filter((p) => !(p.host === host && p.party_id === id));
    const igual = fica.find((p) => p.email === email);
    if (igual) {
      igual.host = host;
      igual.party_id = id;
      continue;
    }
    if (fica.length >= MAX_GUESTS) falha('resource-exhausted', 'O evento já tem 200 pessoas esperando cadastro.');
    fica.push({ id: novoId(), name: e.name || 'Acompanhante', email, by: host, at_ms: ctx.now, host, party_id: id });
  }
  const mudou = JSON.stringify(fica) !== JSON.stringify(pessoas);
  if (mudou) {
    await ref.set({
      kind: 'club_event', event_id: String(eventId), club_id: clubId || null,
      people: fica, pending_emails: fica.map((p) => p.email), updated_ms: ctx.now,
    }, { merge: true });
  }
  return new Set(fica.filter((p) => p.host === host).map((p) => p.party_id));
}

// --------------------------------------------------------------- administradores

/** Os administradores que esperam cadastro (para quem organiza ver e tirar). */
async function adminsPendentes(ctx, key) {
  const s = await ctx.db.collection(ADMINS).doc(key).get();
  const lista = s.exists && Array.isArray(s.data().pending) ? s.data().pending : [];
  return lista.filter(vivo(ctx)).map((p) => ({ id: p.id, name: p.name, email: p.email }));
}

/** Tira do pedido de administrador quem já assumiu (ou venceu). */
function semEstes(doc, ctx, emails) {
  const fica = (Array.isArray(doc.pending) ? doc.pending : []).filter(vivo(ctx)).filter((p) => !emails.includes(p.email));
  return { pending: fica, pending_emails: fica.map((p) => p.email) };
}

/**
 * Quem chama (`role`) foi chamado para administrar pelo e-mail e já o
 * confirmou: assume agora. Sem nada pendente, não grava nada.
 */
async function assumirAdmin(ctx, actor, eventId, { gravarAdmins }) {
  if (!actor || !actor.uid || actor.emailVerified !== true || !eventId) return false;
  const email = lc(actor.email);
  if (!email) return false;
  const ref = ctx.db.collection(ADMINS).doc(`club_event_${String(eventId).slice(0, 128)}`);
  const s = await ref.get();
  if (!s.exists || !(s.data().pending_emails || []).includes(email)) return false;
  if (!(await flag(ctx, 'event_admins'))) return false;
  const alvo = await resolveTarget(ctx, actor, { kind: 'club_event', id: eventId });
  await ref.set(semEstes(s.data(), ctx, [email]), { merge: true });
  if (!alvo.adminUids.includes(actor.uid) && alvo.doc.created_by !== actor.uid) {
    await gravarAdmins(ctx, actor, alvo, [...alvo.adminUids, actor.uid]);
  }
  return true;
}

function acoes({ gravarAdmins, alvoDoEvento, flagAdmins, MAX_ADMINS }) {
  async function dono(ctx, actor, data) {
    if (!(await flagAdmins(ctx))) falha('failed-precondition', 'Administradores de evento não estão disponíveis.');
    const alvo = await alvoDoEvento(ctx, actor, data);
    if (!alvo.owner) falha('permission-denied', 'Só quem criou o evento ou administra o clube escolhe os administradores.');
    return alvo;
  }

  /** Administrador de fora da plataforma: nome e e-mail. */
  async function adminEmailAdd(ctx, actor, data) {
    const alvo = await dono(ctx, actor, data);
    const { name, email } = pedido(data);
    const ref = ctx.db.collection(ADMINS).doc(alvo.key);
    const s = await ref.get();
    const doc = s.exists ? s.data() : {};
    const pendentes = (Array.isArray(doc.pending) ? doc.pending : []).filter(vivo(ctx));
    if (pendentes.some((p) => p.email === email)) falha('already-exists', 'Essa pessoa já foi chamada para administrar.');
    if (alvo.adminUids.length + pendentes.length >= MAX_ADMINS) falha('invalid-argument', 'No máximo 10 administradores.');
    const conta = await contaDoEmail(ctx, email);
    if (conta && (conta.uid === alvo.doc.created_by || alvo.adminUids.includes(conta.uid))) {
      falha('already-exists', 'Essa pessoa já organiza o evento.');
    }
    // E-mail confirmado de uma conta: é escolher a conta, como na lista.
    if (conta && conta.verified) {
      await gravarAdmins(ctx, actor, alvo, [...alvo.adminUids, conta.uid]);
      return { ok: true, status: 'admin' };
    }
    const item = { id: novoId(), name, email, by: actor.uid, at_ms: ctx.now };
    const w = ctx.db.batch();
    w.set(ref, {
      kind: 'club_event', event_id: alvo.id, club_id: alvo.doc.club_id || null,
      ...(Array.isArray(doc.uids) ? {} : { uids: [] }),
      pending: [...pendentes, item], pending_emails: [...pendentes.map((p) => p.email), email],
      updated_ms: ctx.now, updated_by: actor.uid,
    }, { merge: true });
    // Conta com o e-mail ainda não confirmado: o convite deixa ler o evento, e
    // ela assume ao abrir "Gerir evento" depois de confirmar.
    if (conta) {
      await convidar(ctx, w, alvo.doc, alvo.id, conta.uid, actor.uid);
      aviso(ctx, w, conta.uid,
        tx('Chamaram você para administrar o evento "{evento}"', { evento: alvo.title }),
        tx('Confirme o seu e-mail e abra "Gerir evento" para assumir.'),
        `${alvo.link}/gerir`);
    }
    auditar(ctx, w, 'event_admin_email_added', actor.uid, alvo.id, { id: item.id, account: Boolean(conta) });
    await w.commit();
    return { ok: true, status: 'pending', id: item.id };
  }

  async function adminEmailRemove(ctx, actor, data) {
    const alvo = await dono(ctx, actor, data);
    const ref = ctx.db.collection(ADMINS).doc(alvo.key);
    const s = await ref.get();
    const id = texto(data.pendingId, 40);
    const antes = s.exists && Array.isArray(s.data().pending) ? s.data().pending : [];
    const alvoItem = antes.find((p) => p.id === id);
    if (!alvoItem) falha('not-found', 'Esse chamado não existe mais.');
    const w = ctx.db.batch();
    w.set(ref, semEstes(s.data(), ctx, [alvoItem.email]), { merge: true });
    auditar(ctx, w, 'event_admin_email_removed', actor.uid, alvo.id, { id });
    await w.commit();
    return { ok: true };
  }

  // ------------------------------------------------------------- convidados

  /**
   * Quem ORGANIZA convida pelo e-mail (como quem cria o link de convite): a
   * resposta diz se o e-mail já tem conta, e isso não é para qualquer
   * participante descobrir.
   */
  async function organizador(ctx, actor, data) {
    if (!actor || !actor.uid) falha('unauthenticated', 'Entre na sua conta.');
    const alvo = await resolveTarget(ctx, actor, { kind: 'club_event', id: data.id });
    if (!alvo.canModerate) falha('permission-denied', 'Só quem organiza o evento convida pelo e-mail.');
    return alvo;
  }

  async function convite(ctx, actor, data) {
    if (!(await flag(ctx, 'event_invite_links'))) falha('failed-precondition', 'O convite por e-mail não está disponível.');
    return organizador(ctx, actor, data);
  }

  /** Convidado de fora da plataforma: nome e e-mail. */
  async function guestEmailAdd(ctx, actor, data) {
    const alvo = await convite(ctx, actor, data);
    if (alvo.doc.status === 'cancelled') falha('failed-precondition', 'O evento foi cancelado.');
    const { name, email } = pedido(data);
    const conta = await contaDoEmail(ctx, email);
    if (conta) {
      // Já tem conta: é o convite de sempre, na hora.
      const w = ctx.db.batch();
      const gravou = await convidar(ctx, w, alvo.doc, alvo.id, conta.uid, actor.uid);
      if (!gravou) return { ok: true, status: 'already' };
      aviso(ctx, w, conta.uid,
        tx('Você foi convidado para o evento "{evento}"', { evento: alvo.title }),
        tx('Abra o evento para dizer se vai.'),
        alvo.link);
      auditar(ctx, w, 'event_email_invite_added', actor.uid, alvo.id, { account: true });
      await w.commit();
      return { ok: true, status: 'invited' };
    }
    const ref = ctx.db.collection(GUESTS).doc(alvo.key);
    const s = await ref.get();
    const doc = s.exists ? s.data() : {};
    const pessoas = (Array.isArray(doc.people) ? doc.people : []).filter(vivo(ctx));
    if (pessoas.some((p) => p.email === email)) return { ok: true, status: 'already' };
    if (pessoas.length >= MAX_GUESTS) falha('resource-exhausted', 'O evento já tem 200 convites esperando cadastro.');
    const item = { id: novoId(), name, email, by: actor.uid, at_ms: ctx.now };
    const w = ctx.db.batch();
    w.set(ref, {
      kind: 'club_event', event_id: alvo.id, club_id: alvo.doc.club_id || null,
      people: [...pessoas, item], pending_emails: [...pessoas.map((p) => p.email), email], updated_ms: ctx.now,
    });
    auditar(ctx, w, 'event_email_invite_added', actor.uid, alvo.id, { id: item.id, account: false });
    await w.commit();
    return { ok: true, status: 'pending', id: item.id };
  }

  /** Quem foi convidado pelo e-mail e ainda não tem conta — só quem organiza vê. */
  async function guestEmailList(ctx, actor, data) {
    const alvo = await organizador(ctx, actor, data);
    const s = await ctx.db.collection(GUESTS).doc(alvo.key).get();
    const pessoas = (s.exists && Array.isArray(s.data().people) ? s.data().people : []).filter(vivo(ctx));
    return { people: pessoas.map((p) => ({ id: p.id, name: p.name, email: p.email, at_ms: p.at_ms })) };
  }

  async function guestEmailRemove(ctx, actor, data) {
    const alvo = await organizador(ctx, actor, data);
    const ref = ctx.db.collection(GUESTS).doc(alvo.key);
    const s = await ref.get();
    const id = texto(data.pendingId, 40);
    const pessoas = s.exists && Array.isArray(s.data().people) ? s.data().people : [];
    const item = pessoas.find((p) => p.id === id);
    if (!item) falha('not-found', 'Esse convite não existe mais.');
    const fica = pessoas.filter(vivo(ctx)).filter((p) => p.id !== id);
    const w = ctx.db.batch();
    w.set(ref, { people: fica, pending_emails: fica.map((p) => p.email), updated_ms: ctx.now }, { merge: true });
    auditar(ctx, w, 'event_email_invite_removed', actor.uid, alvo.id, { id });
    await w.commit();
    return { ok: true };
  }

  return {
    admin_email_add: adminEmailAdd,
    admin_email_remove: adminEmailRemove,
    guest_email_add: guestEmailAdd,
    guest_email_list: guestEmailList,
    guest_email_remove: guestEmailRemove,
  };
}

// ------------------------------------------------------------- conta nova

/**
 * Gatilho da conta NOVA: quem foi chamado por aquele e-mail vira convidado (e
 * é avisado) ou administrador (só com o e-mail confirmado; senão, convidado e
 * aviso para confirmar). O e-mail vem do Auth; o do `users` só se faltar.
 */
async function vincularAcompanhante(ctx, w, eventId, item, uid) {
  const ref = ctx.db.collection('event_invites').doc(`${eventId}_${item.host}`);
  const s = await ref.get();
  if (!s.exists) return;
  const party = Array.isArray(s.data().party) ? s.data().party : [];
  if (party.some((p) => p && p.uid === uid)) return;
  const p = await perfil(ctx, uid);
  const nova = party.map((e) => (e && e.id === item.party_id && !e.uid
    ? { id: e.id, kind: e.kind, name: p.name || e.name, ...(e.cat ? { cat: e.cat } : {}), ...(typeof e.plays === 'boolean' ? { plays: e.plays } : {}), uid }
    : e));
  if (JSON.stringify(nova) !== JSON.stringify(party)) w.set(ref, { party: nova, updated_at_ms: ctx.now }, { merge: true });
}

async function onUserCreated(ctx, uid, user, { gravarAdmins }) {
  if (!uid) return { invited: 0, admins: 0 };
  let email = '';
  let verified = false;
  if (ctx.auth) {
    try {
      const u = await ctx.auth.getUser(uid);
      email = lc(u.email);
      verified = u.emailVerified === true;
    } catch (_) { /* sem o Auth, vale o e-mail do cadastro, sem confirmação */ }
  }
  if (!email) email = lc(user && user.email);
  if (!EMAIL.test(email)) return { invited: 0, admins: 0 };
  const actor = { uid, email, emailVerified: verified };
  let invited = 0;
  let admins = 0;

  if (await flag(ctx, 'event_invite_links')) {
    const snap = await ctx.db.collection(GUESTS).where('pending_emails', 'array-contains', email).get();
    for (const d of snap.docs) {
      const doc = d.data();
      const item = (doc.people || []).find((p) => p.email === email);
      const fica = (doc.people || []).filter(vivo(ctx)).filter((p) => p.email !== email);
      // eslint-disable-next-line no-await-in-loop
      const evSnap = await ctx.db.collection('club_events').doc(String(doc.event_id)).get();
      const w = ctx.db.batch();
      w.set(d.ref, { people: fica, pending_emails: fica.map((p) => p.email), updated_ms: ctx.now }, { merge: true });
      if (evSnap.exists && item && vivo(ctx)(item)) {
        const ev = evSnap.data();
        // Acompanhante: com o e-mail CONFIRMADO, a conta passa a ser ele no
        // grupo de quem o levou (sem confirmação, segue pelo nome).
        if (item.host && item.party_id && verified) {
          // eslint-disable-next-line no-await-in-loop
          await vincularAcompanhante(ctx, w, doc.event_id, item, uid);
        }
        // eslint-disable-next-line no-await-in-loop
        if (await convidar(ctx, w, ev, doc.event_id, uid, item.by, item.host ? 'party' : 'email')) {
          aviso(ctx, w, uid,
            tx('Você foi convidado para o evento "{evento}"', { evento: tituloDe(ev) }),
            tx('Abra o evento para dizer se vai.'),
            eventLink(ev, doc.event_id));
          invited += 1;
        }
      }
      // eslint-disable-next-line no-await-in-loop
      await w.commit();
    }
  }

  if (await flag(ctx, 'event_admins')) {
    const snap = await ctx.db.collection(ADMINS).where('pending_emails', 'array-contains', email).get();
    for (const d of snap.docs) {
      const doc = d.data();
      const item = (doc.pending || []).find((p) => p.email === email);
      // eslint-disable-next-line no-await-in-loop
      const evSnap = await ctx.db.collection('club_events').doc(String(doc.event_id)).get();
      if (!evSnap.exists || !item || !vivo(ctx)(item)) {
        // eslint-disable-next-line no-await-in-loop
        await d.ref.set(semEstes(doc, ctx, [email]), { merge: true });
        continue;
      }
      const ev = evSnap.data();
      if (verified) {
        // eslint-disable-next-line no-await-in-loop
        await assumirAdmin(ctx, actor, doc.event_id, { gravarAdmins });
        admins += 1;
      } else {
        // Sem o e-mail confirmado: o convite (para ler o evento) e o pedido
        // de confirmar; assume ao abrir "Gerir evento" (`role`).
        const w = ctx.db.batch();
        // eslint-disable-next-line no-await-in-loop
        await convidar(ctx, w, ev, doc.event_id, uid, item.by);
        aviso(ctx, w, uid,
          tx('Chamaram você para administrar o evento "{evento}"', { evento: tituloDe(ev) }),
          tx('Confirme o seu e-mail e abra "Gerir evento" para assumir.'),
          `${eventLink(ev, doc.event_id)}/gerir`);
        // eslint-disable-next-line no-await-in-loop
        await w.commit();
      }
    }
  }
  return { invited, admins };
}

/** O evento foi apagado: os convites por e-mail saem junto. */
async function cleanup(ctx, eventId) {
  await ctx.db.collection(GUESTS).doc(`club_event_${eventId}`).delete();
}

module.exports = { acoes, adminsPendentes, assumirAdmin, onUserCreated, cleanup, syncPartyEmails, GUESTS, VALIDADE_MS, MAX_GUESTS };
