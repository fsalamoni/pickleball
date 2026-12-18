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
 *     administra o clube, o admin da plataforma). Qualquer conta da
 *     plataforma, do clube ou não; até 10 (contando os que esperam cadastro).
 *     No evento privado, e para quem não é do clube, o administrador ganha o
 *     convite (senão não leria o evento). Os dias de jogo do evento recebem a
 *     lista em `admin_uids` e em `member_uids` (para quem é de fora ler o dia).
 *   - `admin_email_add`/`admin_email_remove`: a pessoa DE FORA da plataforma,
 *     por nome e e-mail (`eventEmailInvites.js`).
 *   - `games_tournament`: o torneio do evento, com as modalidades (`eventGames.js`).
 *   - `planner_*`: o rascunho do "Sugerir modalidades" e a pergunta do turno
 *     a quem participa (`eventPlanner.js`, flag `format_planner`).
 *   - `pe_*`: o evento de PESSOA, que qualquer conta cria (`personEvents.js`,
 *     flag `events_for_all`, docs/65 §2), e o torneio dentro dele
 *     (`pe_tournament`, `pe_attach_tournament`, `pe_detach_tournament`,
 *     `personEventGames.js`, docs/65 §3).
 */
const { resolveTarget } = require('./eventTargets.js');
const { tx, textoDoAviso, i18nDoAviso } = require('./avisoI18n.js');
const { FederationError } = require('./federations.js');
const Email = require('./eventEmailInvites.js');
const Guest = require('./eventGuestAccess.js');
const Games = require('./eventGames.js');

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
  // Quem foi chamado pelo e-mail e já confirmou o e-mail assume aqui, ao abrir
  // o evento (docs/59 §8.1).
  if (actor && actor.uid) await Email.assumirAdmin(ctx, actor, data.id, { gravarAdmins });
  const alvo = await alvoDoEvento(ctx, actor, data);
  const fin = await ctx.db.collection('event_finance').doc(alvo.key).get();
  const Team = require('./eventTeam.js');
  // Quem é da equipe (docs/65 §4) entra na gestão, na Equipe e nas Tarefas; e no
  // que a função dele libera (docs/65 §8.4): presença e, como tesoureiro, o financeiro.
  const membro = await Team.daEquipe(ctx, alvo.key, actor.uid);
  const staff = membro ? membro.status : null;
  const grants = membro ? await Team.grantsDaPessoa(ctx, alvo.key, actor.uid) : [];
  const treasurer = Boolean(fin.exists && (fin.data().treasurers || []).includes(actor.uid)) || grants.includes('finance');
  if (!alvo.canSee && !treasurer && !staff) falha('permission-denied', 'Você não tem acesso a este evento.');
  // Convidado de fora do clube: ao abrir o evento, garante a leitura dos dias
  // de jogo dele (o convite anterior a essa regra se conserta aqui, sem
  // migração; docs/59 §4.2). Falhar aqui não pode fechar o evento.
  if (!alvo.canModerate) {
    try {
      const convite = await ctx.db.collection('event_invites').doc(`${alvo.id}_${actor.uid}`).get();
      if (convite.exists) await Guest.conceder(ctx, alvo.id, actor.uid, alvo.doc);
    } catch (err) {
      if (ctx.logger) ctx.logger.warn('eventManage.role: acesso do convidado aos dias de jogo falhou', { id: alvo.id, err: String(err) });
    }
  }
  const base = { ok: true, organizer: Boolean(alvo.canModerate), owner: Boolean(alvo.owner), treasurer, staff, grants, title: alvo.title };
  if (!alvo.canModerate) return base;
  return {
    ...base,
    admins: await Promise.all(alvo.adminUids.map((u) => pessoa(ctx, u))),
    pending_admins: await Email.adminsPendentes(ctx, alvo.key),
  };
}

/**
 * Os dias de jogo do evento seguem a lista: sai quem o EVENTO tinha posto
 * (`event_admin_uids`) e entra a lista nova; quem o dia nomeou por conta
 * própria fica.
 */
function adminsDoDia(gd, novos) {
  const antes = Array.isArray(gd.event_admin_uids) ? gd.event_admin_uids : [];
  const proprios = (Array.isArray(gd.admin_uids) ? gd.admin_uids : []).filter((u) => !antes.includes(u));
  // Quem é de fora do clube só lê o dia estando em `member_uids` (como o
  // organizador nomeado no próprio dia). Sair da lista não tira dali: a
  // pessoa pode estar jogando, e ler não dá poder nenhum.
  const membros = Array.isArray(gd.member_uids) ? gd.member_uids : [];
  return {
    admin_uids: [...new Set([...proprios, ...novos])],
    event_admin_uids: novos,
    member_uids: [...new Set([...membros, ...novos])],
  };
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
  const ev = alvo.doc;
  const novos = pedidos.filter((u) => u !== ev.created_by && !u.includes('/'));
  const pendentes = (await Email.adminsPendentes(ctx, alvo.key)).length;
  if (novos.length + pendentes > MAX_ADMINS) falha('invalid-argument', 'No máximo 10 administradores.');
  // Qualquer conta da plataforma, do clube ou não (pedido do dono, 2026-12-01).
  const contas = await Promise.all(novos.filter((u) => !alvo.adminUids.includes(u)).map((u) => ctx.db.collection('users').doc(u).get()));
  if (contas.some((c) => !c.exists)) falha('invalid-argument', 'Escolha uma conta da plataforma.');
  return gravarAdmins(ctx, actor, alvo, novos);
}

/**
 * Grava a lista de administradores do evento (já conferida) e o que vem junto:
 * convite para quem precisa, aviso a quem entrou, auditoria e os dias de jogo.
 * Usada pelo `admins_set` e por quem chega pelo e-mail (`eventEmailInvites.js`).
 */
async function gravarAdmins(ctx, actor, alvo, novos) {
  const ev = alvo.doc;
  const antes = alvo.adminUids;
  const entraram = novos.filter((u) => !antes.includes(u));
  const sairam = antes.filter((u) => !novos.includes(u));
  const w = ctx.db.batch();
  w.set(ctx.db.collection(COL).doc(alvo.key), {
    kind: 'club_event', event_id: alvo.id, club_id: ev.club_id || null, uids: novos, updated_ms: ctx.now, updated_by: actor.uid,
  }, { merge: true });
  const privado = (ev.visibility || 'public') === 'private';
  const fichas = await Promise.all(entraram.map((u) => pessoa(ctx, u)));
  const doClube = await Promise.all(fichas.map((p) => ctx.db.collection('club_members').doc(`${ev.club_id}_${p.uid}`).get()));
  for (const [i, p] of fichas.entries()) {
    // Evento privado, ou quem não é do clube: sem o convite o administrador
    // nem leria o evento.
    if (privado || !doClube[i].exists) {
      const ref = ctx.db.collection('event_invites').doc(`${alvo.id}_${p.uid}`);
      if (!(await ref.get()).exists) {
        w.set(ref, {
          id: ref.id, event_id: alvo.id, club_id: ev.club_id || null, user_id: p.uid, user_name: p.name, user_photo: p.photo,
          status: 'invited', source: doClube[i].exists ? 'club' : 'platform', invited_by: actor.uid,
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
  // O torneio do evento (docs/59 §12) segue a mesma lista de quem organiza.
  try {
    await Games.aposAdmins(ctx, actor, alvo.id);
  } catch (err) {
    if (ctx.logger) ctx.logger.warn('eventManage: equipe do torneio do evento não acertada', { id: alvo.id, err: String(err) });
  }
  return { ok: true, admins: await Promise.all(novos.map((u) => pessoa(ctx, u))), game_days: dias };
}

// A operação do evento (presença, avisos, lembretes, tarefas, duplicar) mora em `eventOps.js`.
const ACOES = {
  role,
  admins_set: adminsSet,
  // Administrador e convidado de FORA da plataforma, por nome e e-mail.
  ...Email.acoes({ gravarAdmins, alvoDoEvento, flagAdmins: flagLigada, MAX_ADMINS }),
  ...require('./eventOps.js').ACOES,
  // Os jogos do evento: o torneio com as modalidades (`eventGames.js`, docs/59 §12).
  ...Games.ACOES,
  // O rascunho do "Sugerir modalidades" e a pergunta do turno (`eventPlanner.js`, docs/61 §12.5).
  ...require('./eventPlanner.js').ACOES,
  // O evento de PESSOA: qualquer conta cria (`personEvents.js`, docs/65 §2).
  ...require('./personEvents.js').ACOES,
  // O torneio dentro do evento de pessoa (`personEventGames.js`, docs/65 §3).
  ...require('./personEventGames.js').ACOES,
  // A equipe e as tarefas (quadro ou lista) dos dois eventos (`eventTeam.js`, docs/65 §4).
  ...require('./eventTeam.js').ACOES,
  // Parceiros e contratos dos dois eventos (`eventPartners.js`, docs/65 §5).
  ...require('./eventPartners.js').ACOES,
  // O local e o pedido de quadras à arena (`eventVenue.js`, docs/65 §6).
  ...require('./eventVenue.js').ACOES,
  // A premiação e os brindes do torneio (`tournamentAwards.js`, docs/65 §11).
  ...require('./tournamentAwards.js').ACOES,
  // O regulamento do torneio: rascunho, aprovação, versões e errata (`tournamentRegulation.js`, docs/26 §28).
  ...require('./tournamentRegulation.js').ACOES,
};

async function manage(ctx, actor, data = {}) {
  const fn = Object.hasOwn(ACOES, data.action) ? ACOES[data.action] : undefined;
  if (!fn) falha('invalid-argument', 'Ação desconhecida.');
  return fn(ctx, actor, data);
}

/**
 * Gatilho: dia de jogo NOVO de um evento de clube já nasce com os
 * administradores do evento e com os convidados de fora do clube (que só
 * leem o dia estando nele; `eventGuestAccess.js`).
 */
async function onGameDayCreated(ctx, gameDayId, gd) {
  if (!gd || !gd.club_event_id) return false;
  const s = await ctx.db.collection(COL).doc(`club_event_${gd.club_event_id}`).get();
  const uids = s.exists && Array.isArray(s.data().uids) ? s.data().uids : [];
  if (uids.length) await ctx.db.collection('game_days').doc(String(gameDayId)).update(adminsDoDia(gd, uids));
  const convidados = await Guest.onGameDayCreated(ctx, gameDayId, gd);
  return uids.length > 0 || convidados;
}

/** O evento foi APAGADO: a lista sai junto. */
async function cleanupAdmins(ctx, eventId) {
  await ctx.db.collection(COL).doc(`club_event_${eventId}`).delete();
  // Os convites por e-mail (com os e-mails de quem não tem conta) saem junto.
  await Email.cleanup(ctx, eventId);
}

/** Conta nova: quem foi chamado pelo e-mail vira convidado ou administrador (`eventEmailInvites.js`). */
const onUserCreated = (ctx, uid, user) => Email.onUserCreated(ctx, uid, user, { gravarAdmins, alvoDoEvento });

module.exports = { manage, onGameDayCreated, cleanupAdmins, onUserCreated, adminsDoDia, COL, MAX_ADMINS };
