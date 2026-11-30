/**
 * GESTÃO DO EVENTO DE CLUBE (docs/59 §8) — quem organiza e os ADMINISTRADORES
 * extras que quem criou (ou quem administra o clube) nomeia.
 *
 * `event_admins/club_event_{id}` NÃO tem regra: só este servidor grava (o
 * `firestore.rules` está no teto, e o documento do evento é gravável por quem
 * participa — não serve para guardar poder). Quem conta como organizador para
 * TODAS as ferramentas do evento sai de `eventTargets.js`, que lê esta lista.
 *
 * Ações:
 *   - `role`: o papel de quem chama no evento (organiza, é dono, é tesoureiro)
 *     e, para quem organiza, a lista de administradores com os nomes. Não
 *     depende de flag: a área de gestão do evento existe sem ela.
 *   - `admins_set` (flag `event_admins`): só o DONO (quem criou, quem
 *     administra o clube, o admin da plataforma). Só membro do clube; até 10.
 *     No evento privado o administrador ganha o convite (senão não leria o
 *     evento). Os dias de jogo do evento recebem a lista em `admin_uids`.
 */
const { resolveTarget } = require('./eventTargets.js');
const { tx, textoDoAviso, i18nDoAviso } = require('./avisoI18n.js');
const { FederationError } = require('./federations.js');

const COL = 'event_admins';
const MAX_ADMINS = 10;
const falha = (code, msg) => { throw new FederationError(code, msg); };
const texto = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);

async function flagLigada(ctx) {
  const s = await ctx.db.collection('platform_settings').doc('global').get();
  return Boolean(s.exists && (s.data().feature_flags || {}).event_admins === true);
}

async function pessoa(ctx, uid) {
  const s = await ctx.db.collection('users').doc(uid).get();
  const u = s.exists ? s.data() : {};
  return {
    uid,
    name: texto(u.platform_name || u.full_name || u.display_name || 'Atleta', 80),
    photo: typeof u.photo_url === 'string' && u.photo_url.startsWith('https://') ? u.photo_url : '',
  };
}

async function alvoDoEvento(ctx, actor, data) {
  if (!actor || !actor.uid) falha('unauthenticated', 'Entre na sua conta.');
  return resolveTarget(ctx, actor, { kind: 'club_event', id: data.id });
}

async function role(ctx, actor, data) {
  const alvo = await alvoDoEvento(ctx, actor, data);
  const fin = await ctx.db.collection('event_finance').doc(alvo.key).get();
  const treasurer = Boolean(fin.exists && (fin.data().treasurers || []).includes(actor.uid));
  if (!alvo.canSee && !treasurer) falha('permission-denied', 'Você não tem acesso a este evento.');
  const base = { ok: true, organizer: Boolean(alvo.canModerate), owner: Boolean(alvo.owner), treasurer };
  if (!alvo.canModerate) return base;
  return { ...base, admins: await Promise.all(alvo.adminUids.map((u) => pessoa(ctx, u))) };
}

/**
 * Os dias de jogo do evento seguem a lista: sai quem o EVENTO tinha posto
 * (`event_admin_uids`) e entra a lista nova; quem o dia nomeou por conta
 * própria fica.
 */
function adminsDoDia(gd, novos) {
  const antes = Array.isArray(gd.event_admin_uids) ? gd.event_admin_uids : [];
  const proprios = (Array.isArray(gd.admin_uids) ? gd.admin_uids : []).filter((u) => !antes.includes(u));
  return { admin_uids: [...new Set([...proprios, ...novos])], event_admin_uids: novos };
}

async function sincronizarDias(ctx, eventId, novos) {
  const snap = await ctx.db.collection('game_days').where('club_event_id', '==', String(eventId)).get();
  let w = ctx.db.batch();
  let n = 0;
  for (const d of snap.docs) {
    w.update(d.ref, adminsDoDia(d.data(), novos));
    n += 1;
    if (n % 400 === 0) { await w.commit(); w = ctx.db.batch(); }
  }
  if (n % 400) await w.commit();
  return n;
}

async function adminsSet(ctx, actor, data) {
  if (!(await flagLigada(ctx))) falha('failed-precondition', 'Administradores de evento não estão disponíveis.');
  const alvo = await alvoDoEvento(ctx, actor, data);
  if (!alvo.owner) falha('permission-denied', 'Só quem criou o evento ou administra o clube escolhe os administradores.');
  const pedidos = [...new Set((Array.isArray(data.uids) ? data.uids : []).map((u) => String(u || '').slice(0, 128)).filter(Boolean))];
  if (pedidos.length > MAX_ADMINS) falha('invalid-argument', 'No máximo 10 administradores.');
  const ev = alvo.doc;
  const novos = pedidos.filter((u) => u !== ev.created_by);
  const membros = await Promise.all(novos.map((u) => ctx.db.collection('club_members').doc(`${ev.club_id}_${u}`).get()));
  if (membros.some((m) => !m.exists)) falha('invalid-argument', 'Administrador do evento precisa ser membro do clube.');

  const antes = alvo.adminUids;
  const entraram = novos.filter((u) => !antes.includes(u));
  const sairam = antes.filter((u) => !novos.includes(u));
  const w = ctx.db.batch();
  w.set(ctx.db.collection(COL).doc(alvo.key), {
    kind: 'club_event', event_id: alvo.id, club_id: ev.club_id || null, uids: novos, updated_ms: ctx.now, updated_by: actor.uid,
  });
  const privado = (ev.visibility || 'public') === 'private';
  const fichas = await Promise.all(entraram.map((u) => pessoa(ctx, u)));
  for (const p of fichas) {
    // Evento privado: sem o convite o administrador nem leria o evento.
    if (privado) {
      const ref = ctx.db.collection('event_invites').doc(`${alvo.id}_${p.uid}`);
      if (!(await ref.get()).exists) {
        w.set(ref, {
          id: ref.id, event_id: alvo.id, club_id: ev.club_id || null, user_id: p.uid, user_name: p.name, user_photo: p.photo,
          status: 'invited', source: 'club', invited_by: actor.uid,
          created_at: ctx.Timestamp.fromMillis(ctx.now), created_at_ms: ctx.now, updated_at: ctx.Timestamp.fromMillis(ctx.now),
        });
      }
    }
    const title = tx('Você agora administra o evento "{evento}"', { evento: alvo.title });
    const message = tx('Abra "Gerir evento" para cuidar dos participantes, das datas e do financeiro.');
    const i18n = i18nDoAviso({ title, message });
    w.set(ctx.db.collection('notifications').doc(), {
      user_id: p.uid, title: textoDoAviso(title), message: textoDoAviso(message), ...(i18n ? { i18n } : {}),
      type: 'generic', link: `${alvo.link}/gerir`, read: false, archived: false, origin: 'server', created_at: ctx.Timestamp.fromMillis(ctx.now),
    });
  }
  w.set(ctx.db.collection('audit_logs').doc(), {
    log_number: Number(`${ctx.now}${Math.floor(Math.random() * 900 + 100)}`),
    action: 'event_admins_set', entity_type: 'club_event', entity_id: alvo.id, actor_uid: actor.uid,
    details: { added: entraram, removed: sairam, total: novos.length }, created_at: ctx.Timestamp.fromMillis(ctx.now),
  });
  await w.commit();
  const dias = await sincronizarDias(ctx, alvo.id, novos);
  return { ok: true, admins: await Promise.all(novos.map((u) => pessoa(ctx, u))), game_days: dias };
}

// A operação do evento (presença, avisos, lembretes, tarefas, duplicar) mora em `eventOps.js`.
const ACOES = { role, admins_set: adminsSet, ...require('./eventOps.js').ACOES };

async function manage(ctx, actor, data = {}) {
  const fn = Object.hasOwn(ACOES, data.action) ? ACOES[data.action] : undefined;
  if (!fn) falha('invalid-argument', 'Ação desconhecida.');
  return fn(ctx, actor, data);
}

/** Gatilho: dia de jogo NOVO de um evento de clube já nasce com os administradores do evento. */
async function onGameDayCreated(ctx, gameDayId, gd) {
  if (!gd || !gd.club_event_id) return false;
  const s = await ctx.db.collection(COL).doc(`club_event_${gd.club_event_id}`).get();
  const uids = s.exists && Array.isArray(s.data().uids) ? s.data().uids : [];
  if (!uids.length) return false;
  await ctx.db.collection('game_days').doc(String(gameDayId)).update(adminsDoDia(gd, uids));
  return true;
}

/** O evento foi APAGADO: a lista sai junto. */
async function cleanupAdmins(ctx, eventId) {
  await ctx.db.collection(COL).doc(`club_event_${eventId}`).delete();
}

module.exports = { manage, onGameDayCreated, cleanupAdmins, adminsDoDia, COL, MAX_ADMINS };
