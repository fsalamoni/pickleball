/**
 * EVENTO DE PESSOA (docs/65 §2; flag `events_for_all`): qualquer conta cria
 * um evento, sem precisar de clube, arena, professor ou federação. O padrão é
 * "Organizado por: você"; marcar um clube que administra, uma arena que gere,
 * o próprio perfil de professor ou uma federação em que tem a permissão é SÓ
 * atribuição na página (não dá poder a ninguém).
 *
 * `person_events` e `person_event_people` NÃO têm regra (o `firestore.rules`
 * está no teto): só este servidor lê e grava, e a tela recebe só o que pode
 * ver. Quem vê e quem organiza sai de `eventTargets.js` (`alvoPessoa`), o
 * mesmo lugar das outras ferramentas de evento.
 *
 * Ações (pela função `eventManage`, prefixo `pe_`):
 *   - `pe_create` (com a flag): nasce RASCUNHO, só quem organiza vê.
 *   - `pe_update`, `pe_publish`, `pe_unpublish` (volta a rascunho só sem
 *     ninguém confirmado), `pe_cancel` (com motivo, avisa quem ia),
 *     `pe_delete` (só sem ninguém confirmado).
 *   - `pe_get`, `pe_list` (`mine`, `going`, `region`), `pe_people`.
 *   - `pe_attend` ("Vou" / "Não vou", com as vagas numa transação),
 *     `pe_invite`, `pe_remove`.
 *   - `pe_admins_set`: só o DONO escolhe até 10 administradores (organizam
 *     tudo, menos trocar a lista e excluir o evento; docs/65 §4.3).
 *   - `pe_report` (denúncia) e, do admin da plataforma, `pe_admin_list` e
 *     `pe_admin_hide` (ocultar/voltar ao ar, com motivo; avisa o dono).
 * O que já foi criado segue funcionando com a flag desligada: ela só barra
 * evento NOVO.
 */
const P = require('./personEventPolicy.js');
const { resolveTarget } = require('./eventTargets.js');
const Wall = require('./eventWall.js');
const Invite = require('./eventInvite.js');
const Fin = require('./eventFinance.js');
const Games = require('./personEventGames.js');
const Program = require('./personEventProgram.js');
const Team = require('./eventTeam.js');
const { tx, textoDoAviso, i18nDoAviso } = require('./avisoI18n.js');
const { FederationError } = require('./federations.js');

const COL = 'person_events';
const PEOPLE = 'person_event_people';
const MAX_INVITE = 50;
const MAX_LIST = 500;
const MAX_PEOPLE = 300;
const LOTE = 400;
const KINDS = ['person_event'];
const ADMINS = 'event_admins';
const MAX_ADMINS = 10;

const falha = (code, msg) => { throw new FederationError(code, msg); };
const texto = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
const nomeDe = (u) => texto((u && (u.platform_name || u.full_name || u.display_name)) || 'Atleta', 80);
const fotoDe = (u) => (u && typeof u.photo_url === 'string' && u.photo_url.startsWith('https://') ? u.photo_url.slice(0, 1000) : '');
const ts = (ctx) => ctx.Timestamp.fromMillis(ctx.now);

function exigeConta(actor) {
  if (!actor || !actor.uid) falha('unauthenticated', 'Entre na sua conta.');
}

async function flagLigada(ctx) {
  const s = await ctx.db.collection('platform_settings').doc('global').get();
  return Boolean(s.exists && (s.data().feature_flags || {}).events_for_all === true);
}

async function usuario(ctx, uid) {
  const s = await ctx.db.collection('users').doc(uid).get();
  return s.exists ? s.data() : null;
}

const alvoDe = (ctx, actor, id) => resolveTarget(ctx, actor, { kind: 'person_event', id }, KINDS);

async function alvoQueOrganiza(ctx, actor, id) {
  exigeConta(actor);
  const alvo = await alvoDe(ctx, actor, id);
  if (!alvo.canModerate) falha('permission-denied', 'Só quem organiza o evento pode fazer isso.');
  return alvo;
}

function auditoria(ctx, w, actor, action, entityId, details = {}) {
  w.set(ctx.db.collection('audit_logs').doc(), {
    log_number: Number(`${ctx.now}${Math.floor(Math.random() * 900 + 100)}`),
    action, entity_type: 'person_event', entity_id: entityId, actor_uid: actor.uid, details, created_at: ts(ctx),
  });
}

function aviso(ctx, w, uid, { title, message, link }) {
  const i18n = i18nDoAviso({ title, message });
  w.set(ctx.db.collection('notifications').doc(), {
    user_id: uid, title: textoDoAviso(title), message: textoDoAviso(message), ...(i18n ? { i18n } : {}),
    type: 'generic', link, read: false, archived: false, origin: 'server', created_at: ts(ctx),
  });
}

/** Grava em lotes de 400 (o teto do lote é 500). */
async function emLotes(ctx, itens, fn) {
  for (let i = 0; i < itens.length; i += LOTE) {
    const w = ctx.db.batch();
    itens.slice(i, i + LOTE).forEach((x) => fn(w, x));
    // eslint-disable-next-line no-await-in-loop
    await w.commit();
  }
}

/** "Organizado por": em nome de quem a pessoa pode marcar (a mesma conta das ligas). */
async function organizadorDe(ctx, actor, raw, dono) {
  const org = raw && typeof raw === 'object' ? raw : {};
  const type = P.ORGANIZER_TYPES.includes(org.type) ? org.type : 'athlete';
  if (type === 'athlete') return { type, id: actor.uid, name: dono };
  const L = require('./leagues.js');
  const id = type === 'coach' ? actor.uid : texto(org.id, 128);
  if (!id || id.includes('/') || !(await L.respondePor(ctx, actor, type, id))) falha('permission-denied', 'Você não responde por quem organiza.');
  return { type, id, name: await L.nomeDoOrganizador(ctx, actor, type, id) };
}

/** O que a tela recebe do evento (nunca a lista de quem denunciou). */
function vista(id, ev, alvo = null) {
  const v = {
    id,
    title: ev.title || '',
    description: ev.description || '',
    starts_ms: ev.starts_ms || null,
    ends_ms: ev.ends_ms || null,
    venue: ev.venue || '',
    city: ev.city || '',
    state: ev.state || '',
    visibility: ev.visibility || 'public',
    status: ev.status || 'draft',
    capacity: Number(ev.capacity) || 0,
    going_count: Number(ev.going_count) || 0,
    organizer: ev.organizer || null,
    owner_name: ev.owner_name || '',
    page: ev.page || { color: '', show_people: true },
    cancel_reason: ev.status === 'cancelled' ? (ev.cancel_reason || '') : '',
    hidden: ev.hidden === true,
    // As ferramentas ligadas (sinais gravados pelo mural e pelo financeiro).
    wall_on: ev.wall_on === true,
    finance_on: ev.finance_on === true,
    // O torneio dentro do evento (docs/65 §3); o resumo vem em `pe_get`.
    tournament_id: ev.tournament_id || null,
    // Os patrocinadores que vão a público (`eventPartners.syncSponsors`, docs/65 §5.3).
    sponsors: Array.isArray(ev.sponsors) ? ev.sponsors : [],
    sponsor_offers: Array.isArray(ev.sponsor_offers) ? ev.sponsor_offers : [],
    // O local que vai à página (`eventVenue`, só com "Mostrar na página", docs/65 §6).
    venue_public: ev.venue_public || null,
    // A programação (docs/65 §3.4): quem organiza vê tudo; os outros, só o que vai para a página.
    schedule: alvo && alvo.canModerate ? (Array.isArray(ev.schedule) ? ev.schedule : []) : P.publicSchedule(ev.schedule),
    game_day_count: Array.isArray(ev.game_day_ids) ? ev.game_day_ids.length : 0,
  };
  if (alvo && alvo.canModerate) {
    v.hidden_reason = ev.hidden_reason || '';
    v.reports_count = Array.isArray(ev.reports) ? ev.reports.length : 0;
  }
  return v;
}

/* ------------------------------------------------------------- ações -- */

async function create(ctx, actor, data) {
  exigeConta(actor);
  if (!actor.isPlatformAdmin && !(await flagLigada(ctx))) falha('failed-precondition', 'A criação de eventos ainda não está liberada.');
  const v = P.normalizeEventInput({ visibility: 'public', capacity: 0, page: {}, ...data.event });
  if (v.error) falha('invalid-argument', v.error);
  const u = await usuario(ctx, actor.uid);
  const dono = nomeDe(u);
  const organizer = await organizadorDe(ctx, actor, data.organizer, dono);
  const ref = ctx.db.collection(COL).doc();
  const w = ctx.db.batch();
  const ev = {
    ...v.value, organizer, owner_uid: actor.uid, owner_name: dono,
    status: 'draft', listed: false, hidden: false, going_count: 0,
    created_ms: ctx.now, updated_ms: ctx.now, created_at: ts(ctx),
  };
  w.set(ref, ev);
  auditoria(ctx, w, actor, 'person_event_created', ref.id, { organizer: organizer.type });
  await w.commit();
  return { ok: true, id: ref.id };
}

async function update(ctx, actor, data) {
  const alvo = await alvoQueOrganiza(ctx, actor, data.id);
  const v = P.normalizeEventInput(data.event, { partial: true });
  if (v.error) falha('invalid-argument', v.error);
  const ev = alvo.doc;
  const patch = { ...v.value, updated_ms: ctx.now };
  // O fim é conferido contra o começo que vale DEPOIS da troca.
  const inicio = patch.starts_ms ?? ev.starts_ms;
  const fim = 'ends_ms' in patch ? patch.ends_ms : ev.ends_ms;
  if (fim && inicio && fim < inicio) falha('invalid-argument', 'O fim do evento vem depois do começo.');
  if (patch.capacity && patch.capacity < (Number(ev.going_count) || 0)) falha('invalid-argument', 'Já há mais gente confirmada que essas vagas.');
  if (data.organizer) patch.organizer = await organizadorDe(ctx, actor, data.organizer, ev.owner_name || '');
  patch.listed = P.isListed({ ...ev, ...patch });
  await ctx.db.collection(COL).doc(alvo.id).update(patch);
  if (patch.title && patch.title !== ev.title) await Games.renomearEspelho(ctx, alvo.id, ev, patch.title);
  return { ok: true };
}

async function publish(ctx, actor, data) {
  const alvo = await alvoQueOrganiza(ctx, actor, data.id);
  const ev = alvo.doc;
  if (ev.status !== 'draft') falha('failed-precondition', 'Só um rascunho pode ser publicado.');
  if (!ev.starts_ms) falha('failed-precondition', 'Diga quando o evento começa antes de publicar.');
  const w = ctx.db.batch();
  const novo = { ...ev, status: 'published' };
  w.update(ctx.db.collection(COL).doc(alvo.id), { status: 'published', listed: P.isListed(novo), published_ms: ctx.now, updated_ms: ctx.now });
  auditoria(ctx, w, actor, 'person_event_published', alvo.id);
  await w.commit();
  // Quem foi convidado enquanto era rascunho só fica sabendo agora.
  const convidados = await ctx.db.collection(PEOPLE).where('event_id', '==', alvo.id).get();
  const uids = convidados.docs.map((d) => d.data()).filter((p) => p.status === 'invited').map((p) => p.user_id);
  await emLotes(ctx, uids, (b, uid) => aviso(ctx, b, uid, {
    title: tx('Você foi convidado para "{evento}"', { evento: alvo.title }),
    message: tx('Abra o evento para dizer se vai.'),
    link: alvo.link,
  }));
  return { ok: true, notified: uids.length };
}

async function unpublish(ctx, actor, data) {
  const alvo = await alvoQueOrganiza(ctx, actor, data.id);
  const ev = alvo.doc;
  if (ev.status !== 'published') falha('failed-precondition', 'O evento não está publicado.');
  if ((Number(ev.going_count) || 0) > 0) falha('failed-precondition', 'Já tem gente confirmada: cancele o evento em vez de voltar a rascunho.');
  await ctx.db.collection(COL).doc(alvo.id).update({ status: 'draft', listed: false, updated_ms: ctx.now });
  return { ok: true };
}

async function quemAvisar(ctx, id) {
  const snap = await ctx.db.collection(PEOPLE).where('event_id', '==', id).get();
  return snap.docs.map((d) => d.data()).filter((p) => p.status === 'going' || p.status === 'invited').map((p) => p.user_id).filter(Boolean);
}

async function cancel(ctx, actor, data) {
  const alvo = await alvoQueOrganiza(ctx, actor, data.id);
  const motivo = texto(data.reason, 300);
  if (motivo.length < 5) falha('invalid-argument', 'Diga o motivo do cancelamento (quem ia vai receber).');
  if (alvo.doc.status === 'cancelled') falha('failed-precondition', 'O evento já foi cancelado.');
  const w = ctx.db.batch();
  w.update(ctx.db.collection(COL).doc(alvo.id), { status: 'cancelled', listed: false, cancel_reason: motivo, cancelled_ms: ctx.now, updated_ms: ctx.now });
  auditoria(ctx, w, actor, 'person_event_cancelled', alvo.id, { reason: motivo });
  await w.commit();
  // Rascunho cancelado: ninguém soube dele, ninguém é avisado.
  const uids = alvo.doc.status === 'published' ? (await quemAvisar(ctx, alvo.id)).filter((u) => u !== actor.uid) : [];
  await emLotes(ctx, uids, (b, uid) => aviso(ctx, b, uid, {
    title: tx('O evento "{evento}" foi cancelado', { evento: alvo.title }),
    message: tx('Motivo: {motivo}', { motivo }),
    link: alvo.link,
  }));
  return { ok: true, notified: uids.length };
}

async function remove(ctx, actor, data) {
  const alvo = await alvoQueOrganiza(ctx, actor, data.id);
  // Apagar é só de quem criou; os administradores escolhidos organizam, não somem com o evento.
  if (!alvo.owner) falha('permission-denied', 'Só quem criou o evento pode excluí-lo.');
  if ((Number(alvo.doc.going_count) || 0) > 0) falha('failed-precondition', 'Já tem gente confirmada: cancele o evento em vez de apagar.');
  // Dinheiro registrado não some com o evento: com participação ou lançamento, só cancelar.
  const [dues, lanc] = await Promise.all([
    ctx.db.collection(Fin.DUES).where('target_key', '==', alvo.key).limit(1).get(),
    ctx.db.collection(Fin.LEDGER).where('target_key', '==', alvo.key).limit(1).get(),
  ]);
  if (!dues.empty || !lanc.empty) falha('failed-precondition', 'O financeiro deste evento já tem registros: cancele o evento em vez de apagar.');
  // Parcela de parceiro já paga também é dinheiro registrado (docs/65 §5).
  const contratos = await require('./eventPartners.js').entradasDasContas(ctx, alvo.key);
  if (contratos.some((e) => !e.planned)) falha('failed-precondition', 'Há parcela de parceiro já paga: cancele o evento em vez de apagar.');
  const pessoas = await ctx.db.collection(PEOPLE).where('event_id', '==', alvo.id).get();
  await emLotes(ctx, pessoas.docs, (b, d) => b.delete(d.ref));
  // As ferramentas do evento (docs/65 §2.4) saem junto: mural, link de convite e ajustes do financeiro.
  await Wall.cleanupWall(ctx, alvo.key);
  await Invite.cleanupLinks(ctx, alvo.key);
  await Fin.cleanupFinance(ctx, alvo.key);
  // A equipe (no `event_ops`) e as tarefas (docs/65 §4) também.
  await Team.cleanupTasks(ctx, alvo.key);
  // Os parceiros e contratos (docs/65 §5) também.
  await require('./eventPartners.js').cleanupPartners(ctx, alvo.key);
  await require('./eventVenue.js').cleanupVenue(ctx, alvo.key);
  await ctx.db.collection('event_ops').doc(alvo.key).delete();
  await ctx.db.collection(ADMINS).doc(alvo.key).delete();
  // O torneio do evento NÃO é apagado: volta a ser um torneio básico (docs/65 §3).
  const { w } = await Games.soltarTorneio(ctx, alvo.id, alvo.doc);
  w.delete(ctx.db.collection(COL).doc(alvo.id));
  auditoria(ctx, w, actor, 'person_event_deleted', alvo.id, { title: alvo.title });
  await w.commit();
  return { ok: true };
}

async function get(ctx, actor, data) {
  exigeConta(actor);
  const alvo = await alvoDe(ctx, actor, data.id);
  // Quem é da equipe (docs/65 §4) abre o evento mesmo em rascunho, para a Equipe e as Tarefas.
  const membro = alvo.canModerate ? null : await Team.daEquipe(ctx, alvo.key, actor.uid);
  if (!alvo.canSee && !membro) falha('permission-denied', 'Este evento não está aberto para você.');
  const ev = alvo.doc;
  const out = {
    ok: true,
    event: vista(alvo.id, ev, alvo),
    role: {
      organizer: Boolean(alvo.canModerate), owner: Boolean(alvo.owner), staff: membro ? membro.status : null,
      // O que a função da pessoa libera além de Equipe e Tarefas (docs/65 §8.4).
      grants: membro ? await Team.grantsDaPessoa(ctx, alvo.key, actor.uid) : [],
    },
    me: alvo.me ? { status: alvo.me.status } : null,
    reported: Array.isArray(ev.reports) && ev.reports.some((r) => r && r.uid === actor.uid),
    // O torneio do evento: rascunho só quem organiza vê (como a regra do torneio).
    tournament: await Games.resumoDoTorneio(ctx, alvo.id, ev)
      .then((x) => (x && (x.status !== 'draft' || alvo.canModerate) ? x : null)),
    // Os dias de jogo do evento (docs/65 §3.5): os outros veem só os ativos e públicos.
    game_days: await Program.diasDoEvento(ctx, ev, Boolean(alvo.canModerate)),
  };
  // Quem vai: para quem organiza sempre; para os outros, se a página mostra.
  if (alvo.canModerate || (ev.page || {}).show_people !== false) {
    const snap = await ctx.db.collection(PEOPLE).where('event_id', '==', alvo.id).get();
    out.people = snap.docs.map((d) => d.data()).filter((p) => p.status === 'going')
      .slice(0, MAX_PEOPLE).map((p) => ({ uid: p.user_id, name: p.name || 'Atleta', photo: p.photo || '' }));
  }
  // Quem organiza vê os administradores escolhidos (docs/65 §4.3), com o nome.
  if (alvo.canModerate) out.role.admins = await fichasDe(ctx, alvo.adminUids);
  return out;
}

async function fichasDe(ctx, uids) {
  if (!uids.length) return [];
  const docs = await ctx.db.getAll(...uids.map((u) => ctx.db.collection('users').doc(u)));
  return docs.map((s, i) => ({ uid: uids[i], name: nomeDe(s.exists ? s.data() : null), photo: fotoDe(s.exists ? s.data() : null) }));
}

/**
 * Os ADMINISTRADORES do evento de pessoa (docs/65 §4.3): só o dono escolhe,
 * até 10 contas da plataforma. Organizam tudo, menos trocar a lista e excluir
 * o evento. `event_admins/person_event_{id}` não tem regra: só aqui se grava.
 */
async function adminsSet(ctx, actor, data) {
  exigeConta(actor);
  if (!(await flagLigada(ctx))) falha('failed-precondition', 'Administradores de evento não estão disponíveis.');
  const alvo = await alvoDe(ctx, actor, data.id);
  if (!alvo.owner) falha('permission-denied', 'Só quem criou o evento escolhe os administradores.');
  const novos = [...new Set((Array.isArray(data.uids) ? data.uids : []).map((u) => String(u || '').slice(0, 128)))]
    .filter((u) => u && !u.includes('/') && u !== alvo.doc.owner_uid);
  if (novos.length > MAX_ADMINS) falha('invalid-argument', 'No máximo 10 administradores.');
  const entraram = novos.filter((u) => !alvo.adminUids.includes(u));
  const contas = entraram.length ? await ctx.db.getAll(...entraram.map((u) => ctx.db.collection('users').doc(u))) : [];
  if (contas.some((c) => !c.exists)) falha('invalid-argument', 'Escolha uma conta da plataforma.');
  const w = ctx.db.batch();
  w.set(ctx.db.collection(ADMINS).doc(alvo.key), {
    kind: 'person_event', event_id: alvo.id, club_id: null, uids: novos, updated_ms: ctx.now, updated_by: actor.uid,
  });
  entraram.forEach((u) => aviso(ctx, w, u, {
    title: tx('Você agora administra o evento "{evento}"', { evento: alvo.title }),
    message: tx('Abra "Gerir evento" para cuidar dos participantes, da programação e do financeiro.'),
    link: `${alvo.link}/gerir`,
  }));
  auditoria(ctx, w, actor, 'event_admins_set', alvo.id, { added: entraram, removed: alvo.adminUids.filter((u) => !novos.includes(u)), total: novos.length });
  await w.commit();
  return { ok: true, admins: await fichasDe(ctx, novos) };
}

async function people(ctx, actor, data) {
  const alvo = await alvoQueOrganiza(ctx, actor, data.id);
  const snap = await ctx.db.collection(PEOPLE).where('event_id', '==', alvo.id).get();
  const lista = snap.docs.map((d) => d.data()).map((p) => ({
    uid: p.user_id, name: p.name || 'Atleta', photo: p.photo || '', status: p.status, updated_ms: p.updated_ms || 0, invited_by_organizer: Boolean(p.invited_by),
  }));
  return { ok: true, people: lista };
}

async function list(ctx, actor, data) {
  exigeConta(actor);
  const scope = ['mine', 'going', 'region'].includes(data.scope) ? data.scope : 'region';
  if (scope === 'mine') {
    // Os que criei e os que administro (a lista do dono; só `array-contains`, sem índice composto).
    const [snap, adm] = await Promise.all([
      ctx.db.collection(COL).where('owner_uid', '==', actor.uid).limit(MAX_LIST).get(),
      ctx.db.collection(ADMINS).where('uids', 'array-contains', actor.uid).limit(MAX_LIST).get(),
    ]);
    const meus = new Set(snap.docs.map((d) => d.id));
    const outros = adm.docs.map((d) => d.data()).filter((x) => x.kind === 'person_event' && x.event_id && !meus.has(x.event_id));
    const docs = outros.length ? await ctx.db.getAll(...outros.map((x) => ctx.db.collection(COL).doc(String(x.event_id)))) : [];
    return {
      ok: true,
      events: [
        ...snap.docs.map((d) => ({ ...vista(d.id, d.data(), { canModerate: true }), role: 'organizer' })),
        ...docs.filter((s) => s.exists).map((s) => ({ ...vista(s.id, s.data(), { canModerate: true }), role: 'organizer', admin: true })),
      ],
    };
  }
  if (scope === 'going') {
    const snap = await ctx.db.collection(PEOPLE).where('user_id', '==', actor.uid).limit(MAX_LIST).get();
    const fichas = snap.docs.map((d) => d.data()).filter((p) => p.event_id);
    const docs = fichas.length ? await ctx.db.getAll(...fichas.map((p) => ctx.db.collection(COL).doc(p.event_id))) : [];
    const events = [];
    docs.forEach((s, i) => {
      if (!s.exists) return;
      const ev = s.data();
      // Rascunho e oculto não aparecem para quem não organiza.
      if (ev.status === 'draft' || ev.hidden === true) return;
      events.push({ ...vista(s.id, ev), my_status: fichas[i].status });
    });
    return { ok: true, events };
  }
  // ponytail: lê a lista inteira dos abertos (até 500) e filtra o que já passou na memória; com milhares, paginar por data.
  const snap = await ctx.db.collection(COL).where('listed', '==', true).limit(MAX_LIST).get();
  const events = snap.docs.map((d) => ({ id: d.id, ev: d.data() }))
    .filter(({ ev }) => P.isListed(ev) && !P.isOver(ev, ctx.now))
    .map(({ id, ev }) => vista(id, ev));
  return { ok: true, events };
}

async function attend(ctx, actor, data) {
  exigeConta(actor);
  const vou = data.going === true;
  const alvo = await alvoDe(ctx, actor, data.id);
  if (!alvo.canSee) falha('permission-denied', 'Este evento não está aberto para você.');
  const u = await usuario(ctx, actor.uid);
  const evRef = ctx.db.collection(COL).doc(alvo.id);
  const pRef = ctx.db.collection(PEOPLE).doc(`${alvo.id}_${actor.uid}`);
  return ctx.db.runTransaction(async (t) => {
    const [evS, pS] = await Promise.all([t.get(evRef), t.get(pRef)]);
    if (!evS.exists) falha('not-found', 'Evento não encontrado.');
    const ev = evS.data();
    if (ev.status !== 'published') falha('failed-precondition', ev.status === 'cancelled' ? 'O evento foi cancelado.' : 'O evento ainda não foi publicado.');
    if (P.isOver(ev, ctx.now)) falha('failed-precondition', 'O evento já aconteceu.');
    const antes = pS.exists ? pS.data().status : null;
    if (ev.visibility === 'invite' && !antes && ev.owner_uid !== actor.uid) falha('permission-denied', 'Este evento é só para convidados.');
    const ia = antes === 'going';
    if (vou && !ia && !P.hasSeat(ev)) falha('failed-precondition', 'As vagas acabaram.');
    const delta = (vou ? 1 : 0) - (ia ? 1 : 0);
    t.set(pRef, {
      event_id: alvo.id, user_id: actor.uid, name: nomeDe(u), photo: fotoDe(u),
      status: vou ? 'going' : 'not_going', updated_ms: ctx.now, ...(pS.exists ? {} : { created_ms: ctx.now }),
    }, { merge: true });
    if (delta) t.update(evRef, { going_count: Math.max(0, (Number(ev.going_count) || 0) + delta), updated_ms: ctx.now });
    return { ok: true, status: vou ? 'going' : 'not_going' };
  });
}

async function invite(ctx, actor, data) {
  const alvo = await alvoQueOrganiza(ctx, actor, data.id);
  if (alvo.doc.status === 'cancelled') falha('failed-precondition', 'O evento foi cancelado.');
  const uids = [...new Set((Array.isArray(data.uids) ? data.uids : []).map((x) => texto(x, 128)).filter((x) => x && !x.includes('/') && x !== actor.uid))];
  if (!uids.length) falha('invalid-argument', 'Escolha quem convidar.');
  if (uids.length > MAX_INVITE) falha('invalid-argument', `No máximo ${MAX_INVITE} pessoas por vez.`);
  const [contas, fichas] = await Promise.all([
    ctx.db.getAll(...uids.map((u) => ctx.db.collection('users').doc(u))),
    ctx.db.getAll(...uids.map((u) => ctx.db.collection(PEOPLE).doc(`${alvo.id}_${u}`))),
  ]);
  if (contas.some((c) => !c.exists)) falha('invalid-argument', 'Escolha uma conta da plataforma.');
  const novos = uids.filter((_, i) => !fichas[i].exists);
  const publicado = alvo.doc.status === 'published';
  await emLotes(ctx, novos, (w, uid) => {
    const c = contas[uids.indexOf(uid)].data();
    w.set(ctx.db.collection(PEOPLE).doc(`${alvo.id}_${uid}`), {
      event_id: alvo.id, user_id: uid, name: nomeDe(c), photo: fotoDe(c), status: 'invited', invited_by: actor.uid, created_ms: ctx.now, updated_ms: ctx.now,
    });
    if (publicado) {
      aviso(ctx, w, uid, {
        title: tx('Você foi convidado para "{evento}"', { evento: alvo.title }),
        message: tx('Abra o evento para dizer se vai.'),
        link: alvo.link,
      });
    }
  });
  return { ok: true, invited: novos.length, already: uids.length - novos.length };
}

async function removePerson(ctx, actor, data) {
  const alvo = await alvoQueOrganiza(ctx, actor, data.id);
  const uid = texto(data.uid, 128);
  if (!uid || uid.includes('/')) falha('invalid-argument', 'Pessoa inválida.');
  const evRef = ctx.db.collection(COL).doc(alvo.id);
  const pRef = ctx.db.collection(PEOPLE).doc(`${alvo.id}_${uid}`);
  await ctx.db.runTransaction(async (t) => {
    const [evS, pS] = await Promise.all([t.get(evRef), t.get(pRef)]);
    if (!pS.exists) return;
    t.delete(pRef);
    if (pS.data().status === 'going') t.update(evRef, { going_count: Math.max(0, (Number(evS.data().going_count) || 0) - 1), updated_ms: ctx.now });
  });
  return { ok: true };
}

async function report(ctx, actor, data) {
  exigeConta(actor);
  const alvo = await alvoDe(ctx, actor, data.id);
  if (!alvo.canSee) falha('permission-denied', 'Este evento não está aberto para você.');
  if (alvo.canModerate && !actor.isPlatformAdmin) falha('failed-precondition', 'Quem organiza não denuncia o próprio evento.');
  const reason = P.REPORT_REASONS.includes(data.reason) ? data.reason : null;
  if (!reason) falha('invalid-argument', 'Escolha o motivo da denúncia.');
  const evRef = ctx.db.collection(COL).doc(alvo.id);
  await ctx.db.runTransaction(async (t) => {
    const s = await t.get(evRef);
    const reports = Array.isArray(s.data().reports) ? s.data().reports : [];
    if (reports.some((r) => r && r.uid === actor.uid) || reports.length >= 200) return;
    t.update(evRef, { reports: [...reports, { uid: actor.uid, reason, note: texto(data.note, 300), ms: ctx.now }] });
  });
  return { ok: true };
}

function exigeAdmin(actor) {
  exigeConta(actor);
  if (!actor.isPlatformAdmin) falha('permission-denied', 'Só o admin da plataforma.');
}

async function adminList(ctx, actor) {
  exigeAdmin(actor);
  // ponytail: até 500 eventos de uma vez, ordenados na memória; com mais, paginar.
  const snap = await ctx.db.collection(COL).limit(MAX_LIST).get();
  const events = snap.docs.map((d) => {
    const ev = d.data();
    const reports = Array.isArray(ev.reports) ? ev.reports : [];
    return {
      ...vista(d.id, ev, { canModerate: true }),
      reasons: [...new Set(reports.map((r) => r && r.reason).filter(Boolean))],
      notes: reports.map((r) => r && r.note).filter(Boolean).slice(0, 10),
      created_ms: ev.created_ms || 0,
    };
  });
  return { ok: true, events, truncated: snap.size >= MAX_LIST };
}

async function adminHide(ctx, actor, data) {
  exigeAdmin(actor);
  const alvo = await alvoDe(ctx, actor, data.id);
  const ocultar = data.hidden === true;
  const motivo = texto(data.reason, 300);
  if (ocultar && motivo.length < 5) falha('invalid-argument', 'Diga o motivo (o dono do evento vai receber).');
  const ev = { ...alvo.doc, hidden: ocultar };
  const w = ctx.db.batch();
  w.update(ctx.db.collection(COL).doc(alvo.id), {
    hidden: ocultar, hidden_reason: ocultar ? motivo : '', hidden_by: actor.uid, hidden_ms: ctx.now, listed: P.isListed(ev), updated_ms: ctx.now,
    // Voltar ao ar zera as denúncias que levaram a ocultar.
    ...(ocultar ? {} : { reports: [] }),
  });
  auditoria(ctx, w, actor, ocultar ? 'person_event_hidden' : 'person_event_unhidden', alvo.id, { reason: motivo });
  if (alvo.doc.owner_uid && alvo.doc.owner_uid !== actor.uid) {
    aviso(ctx, w, alvo.doc.owner_uid, ocultar
      ? { title: tx('O seu evento "{evento}" foi ocultado', { evento: alvo.title }), message: tx('Motivo: {motivo}', { motivo }), link: alvo.link }
      : { title: tx('O seu evento "{evento}" voltou ao ar', { evento: alvo.title }), message: tx('A administração da plataforma revisou e liberou o evento.'), link: alvo.link });
  }
  await w.commit();
  return { ok: true };
}

const ACOES = {
  pe_create: create,
  pe_update: update,
  pe_publish: publish,
  pe_unpublish: unpublish,
  pe_cancel: cancel,
  pe_delete: remove,
  pe_get: get,
  pe_people: people,
  pe_list: list,
  pe_attend: attend,
  pe_invite: invite,
  pe_remove: removePerson,
  pe_report: report,
  pe_admin_list: adminList,
  pe_admin_hide: adminHide,
  pe_admins_set: adminsSet,
  ...Program.ACOES,
};

module.exports = { ACOES, COL, PEOPLE, MAX_INVITE };
