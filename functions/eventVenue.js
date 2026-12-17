/**
 * LOCAL E RESERVAS do evento — de clube e de pessoa (docs/65 §6), pela
 * callable `eventManage` (ações `venue_*`, `court_request*`,
 * `arena_court_*`). Tudo só do servidor (as regras estão no teto):
 *
 *   - `event_venue/{chave}`: onde vai ser, instruções, áreas e materiais.
 *     Só quem organiza lê e muda; o que vai à página (`publicVenue`, só com
 *     "Mostrar na página") é copiado para o documento do evento (`venue_public`; `venue` já é o nome do lugar no evento de pessoa).
 *   - `event_court_requests/{id}`: o pedido de quadras à arena. Quem
 *     organiza pede e cancela; quem GERE a arena (`arena_managers`) vê e
 *     decide. Confirmado, o servidor grava os bloqueios no calendário da
 *     arena (`arena_unavailabilities`, `source: 'event'`), e o calendário,
 *     o conflito de reserva e o status de horário já os respeitam. Com valor
 *     e os parceiros ligados, nasce uma LOCAÇÃO em Parceiros (a parcela
 *     prevista entra nas contas do evento pelo caminho de sempre).
 *
 * A régua é `eventVenuePolicy.js` (paridade com a tela).
 * Flag: `event_venue` (no evento de pessoa, também `events_for_all`).
 */
const {
  resolveTarget, colDoAlvo, organizerUids, TOOL_KINDS, toolKind, toolsOn, linkDaGestao, podeArea,
} = require('./eventTargets.js');
const { FederationError } = require('./federations.js');
const { tx, textoDoAviso, i18nDoAviso } = require('./avisoI18n.js');
const V = require('./eventVenuePolicy.js');
const PP = require('./eventPartnersPolicy.js');

const VENUE = 'event_venue';
const REQS = 'event_court_requests';
const falha = (code, msg) => { throw new FederationError(code, msg); };
const novoId = (ctx, p) => `${p}${ctx.now.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
const limpaId = (v) => String(v || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 60);

async function flags(ctx) {
  const s = await ctx.db.collection('platform_settings').doc('global').get();
  return (s.exists && s.data().feature_flags) || {};
}

// No torneio, a `tournament_org_tools` libera todas as ferramentas (docs/65 §10).
const ligada = (f, kind) => toolsOn(f, kind, 'event_venue');

/**
 * O local GRAVADO, lido. 🐞 Até 2026-12-17 a gravação punha o tipo do ALVO
 * (`club_event`…) no campo `kind`, por cima do tipo do LOCAL (`arena`/
 * `outside`), e o local salvo voltava vazio. Agora o alvo vai em
 * `target_kind`; o que já estava gravado é lido pelo que sobrou (arena
 * escolhida ⇒ arena; nome ⇒ outro lugar) — nada é migrado.
 */
function localGravado(d = {}) {
  if (d.kind && V.VENUE_KINDS.includes(d.kind)) return V.normalizeVenue(d);
  const kind = d.arena_id ? 'arena' : (d.name ? 'outside' : '');
  return V.normalizeVenue({ ...d, kind });
}

async function acesso(ctx, actor, data) {
  if (!actor || !actor.uid) falha('unauthenticated', 'Entre na sua conta.');
  const kind = toolKind(data);
  const f = await flags(ctx);
  if (!ligada(f, kind)) falha('failed-precondition', 'O local do evento não está disponível.');
  const alvo = await resolveTarget(ctx, actor, { kind, id: data.id }, TOOL_KINDS);
  if (!podeArea(alvo, 'venue')) falha('permission-denied', 'Só quem organiza o evento cuida do local.');
  return { alvo, f };
}

async function gereArena(ctx, uid, arenaId) {
  if (!uid || !arenaId) return false;
  return (await ctx.db.collection('arena_managers').doc(`${arenaId}_${uid}`).get()).exists;
}

async function gestoresDa(ctx, arenaId) {
  const s = await ctx.db.collection('arena_managers').where('arena_id', '==', arenaId).get();
  return [...new Set(s.docs.map((d) => d.data().user_id).filter(Boolean))];
}

function auditoria(ctx, w, actor, action, entity, id, details) {
  w.set(ctx.db.collection('audit_logs').doc(), {
    log_number: Number(`${ctx.now}${Math.floor(Math.random() * 900 + 100)}`),
    action, entity_type: entity, entity_id: id, actor_uid: actor.uid, details, created_at: ctx.Timestamp.fromMillis(ctx.now),
  });
}

function aviso(ctx, w, uid, { title, message, link }) {
  const i18n = i18nDoAviso({ title, message });
  w.set(ctx.db.collection('notifications').doc(), {
    user_id: uid, title: textoDoAviso(title), message: textoDoAviso(message), ...(i18n ? { i18n } : {}),
    type: 'generic', link, read: false, archived: false, origin: 'server', created_at: ctx.Timestamp.fromMillis(ctx.now),
  });
}

const linkDoEvento = (r) => linkDaGestao({ kind: r.kind, id: r.event_id, clubId: r.club_id }, 'local');

const pedidoParaTela = (id, r) => ({
  id, kind: r.kind, event_id: r.event_id, club_id: r.club_id || null, event_title: r.event_title || '',
  arena_id: r.arena_id, arena_name: r.arena_name || '', slots: r.slots || [], price_cents: r.price_cents || 0,
  note: r.note || '', status: r.status, decline_reason: r.decline_reason || '', cancel_reason: r.cancel_reason || '',
  decided_ms: r.decided_ms || 0, created_ms: r.created_ms || 0, partner_id: r.partner_id || null,
});

async function pedidosDo(ctx, key) {
  const s = await ctx.db.collection(REQS).where('target_key', '==', key).get();
  return s.docs.map((d) => pedidoParaTela(d.id, d.data())).sort((a, b) => b.created_ms - a.created_ms);
}

/** O local, os pedidos de quadras e as arenas que a tela oferece. */
async function get(ctx, actor, data) {
  const { alvo } = await acesso(ctx, actor, data);
  const s = await ctx.db.collection(VENUE).doc(alvo.key).get();
  const r = localGravado(s.exists ? s.data() : {});
  return { ok: true, venue: r.value || null, requests: await pedidosDo(ctx, alvo.key) };
}

async function save(ctx, actor, data) {
  const { alvo } = await acesso(ctx, actor, data);
  const r = V.normalizeVenue(data.venue || {});
  if (r.error) falha('invalid-argument', r.error);
  if (r.value.kind === 'arena') {
    const a = await ctx.db.collection('arenas').doc(r.value.arena_id).get();
    if (!a.exists) falha('not-found', 'Esta arena não existe mais.');
    r.value.arena_name = String(a.data().name || r.value.arena_name || '').slice(0, 120);
    if (!r.value.city) r.value.city = String(a.data().city || '').slice(0, 80);
    if (!r.value.address) r.value.address = String(a.data().address || '').slice(0, 200);
  }
  const pub = V.publicVenue(r.value);
  const w = ctx.db.batch();
  w.set(ctx.db.collection(VENUE).doc(alvo.key), { ...r.value, target_key: alvo.key, target_kind: alvo.kind, event_id: alvo.id, updated_ms: ctx.now, updated_by: actor.uid });
  w.set(ctx.db.collection(colDoAlvo(alvo)).doc(alvo.id), { venue_public: pub || ctx.FieldValue.delete() }, { merge: true });
  auditoria(ctx, w, actor, 'event_venue_saved', alvo.kind, alvo.id, { kind: r.value.kind, areas: r.value.areas.length, materials: r.value.materials.length, public: Boolean(pub) });
  await w.commit();
  return { ok: true, venue: r.value };
}

/** Quem organiza pede quadras a uma arena da plataforma; os gestores dela são avisados. */
async function request(ctx, actor, data) {
  const { alvo } = await acesso(ctx, actor, data);
  const arenaId = limpaId(data.arena_id);
  const a = arenaId ? await ctx.db.collection('arenas').doc(arenaId).get() : null;
  if (!a || !a.exists) falha('not-found', 'Escolha uma arena da plataforma.');
  const r = V.normalizeCourtRequest(data.request || {});
  if (r.error) falha('invalid-argument', r.error);
  const quadras = await ctx.db.collection('arena_courts').where('arena_id', '==', arenaId).get();
  const daArena = new Set(quadras.docs.map((d) => d.id));
  if (r.value.slots.some((s) => s.court_ids.some((c) => !daArena.has(c)))) falha('invalid-argument', 'Escolha só quadras desta arena.');
  const abertos = (await pedidosDo(ctx, alvo.key)).filter((x) => x.status === 'pending');
  if (abertos.length >= 5) falha('resource-exhausted', 'Já há 5 pedidos esperando resposta: aguarde ou cancele um.');
  const id = novoId(ctx, 'cr');
  const titulo = String((alvo.doc && (alvo.doc.title || alvo.doc.name)) || '').slice(0, 120);
  const arenaName = String(a.data().name || '').slice(0, 120);
  const doc = {
    ...r.value, target_key: alvo.key, kind: alvo.kind, event_id: alvo.id, ...(alvo.clubId ? { club_id: alvo.clubId } : {}),
    event_title: titulo, arena_id: arenaId, arena_name: arenaName, status: 'pending', created_by: actor.uid, created_ms: ctx.now,
  };
  const w = ctx.db.batch();
  w.set(ctx.db.collection(REQS).doc(id), doc);
  (await gestoresDa(ctx, arenaId)).forEach((uid) => aviso(ctx, w, uid, {
    title: tx('Pedido de quadras para um evento'),
    message: tx('"{evento}" pede quadras na {arena}. Confirme ou recuse.', { evento: titulo || 'Evento', arena: arenaName }),
    link: `/arenas/${arenaId}/gerir?aba=eventos`,
  }));
  auditoria(ctx, w, actor, 'event_court_requested', alvo.kind, alvo.id, { request_id: id, arena_id: arenaId, slots: r.value.slots.length });
  await w.commit();
  return { ok: true, request_id: id };
}

async function removerBloqueios(ctx, w, ids = []) {
  ids.forEach((b) => w.delete(ctx.db.collection('arena_unavailabilities').doc(b)));
}

/** Quem organiza desiste; confirmado, o calendário da arena é liberado e a arena avisada. */
async function cancel(ctx, actor, data) {
  const { alvo } = await acesso(ctx, actor, data);
  const ref = ctx.db.collection(REQS).doc(limpaId(data.request_id));
  const s = await ref.get();
  if (!s.exists || s.data().target_key !== alvo.key) falha('not-found', 'Este pedido não existe mais.');
  const r = s.data();
  if (!['pending', 'confirmed'].includes(r.status)) falha('failed-precondition', 'Este pedido já foi encerrado.');
  const motivo = String(data.reason || '').trim().slice(0, 300);
  if (r.status === 'confirmed' && motivo.length < 3) falha('invalid-argument', 'Diga à arena o motivo do cancelamento.');
  const w = ctx.db.batch();
  await removerBloqueios(ctx, w, r.block_ids);
  w.update(ref, { status: 'cancelled', cancel_reason: motivo, cancelled_ms: ctx.now, cancelled_by: actor.uid, block_ids: [] });
  // A locação criada na confirmação sai junto, se nada foi pago.
  if (r.partner_id) {
    const pref = ctx.db.collection('event_partners').doc(`${alvo.key}__${r.partner_id}`);
    const p = await pref.get();
    if (p.exists && !(p.data().installments || []).some((x) => x.paid_at)) w.delete(pref);
  }
  if (r.status === 'confirmed') {
    (await gestoresDa(ctx, r.arena_id)).forEach((uid) => aviso(ctx, w, uid, {
      title: tx('Evento cancelou o pedido de quadras'),
      message: tx('"{evento}" cancelou as quadras confirmadas: {motivo}. Os horários voltaram ao calendário.', { evento: r.event_title || 'Evento', motivo }),
      link: `/arenas/${r.arena_id}/gerir?aba=eventos`,
    }));
  }
  auditoria(ctx, w, actor, 'event_court_cancelled', alvo.kind, alvo.id, { request_id: s.id, was: r.status });
  await w.commit();
  return { ok: true };
}

/** A arena: os pedidos que recebeu. */
async function arenaList(ctx, actor, data) {
  const arenaId = limpaId(data.arena_id);
  if (!(await gereArena(ctx, actor && actor.uid, arenaId))) falha('permission-denied', 'Só quem gere a arena vê os pedidos de eventos.');
  const s = await ctx.db.collection(REQS).where('arena_id', '==', arenaId).get();
  const requests = s.docs.map((d) => pedidoParaTela(d.id, d.data())).sort((a, b) => (a.status === 'pending' ? 0 : 1) - (b.status === 'pending' ? 0 : 1) || b.created_ms - a.created_ms);
  return { ok: true, requests };
}

/** O que já ocupa a quadra no dia: reservas ativas COM quadra e bloqueios gravados. */
async function choques(ctx, r) {
  const [bks, uns] = await Promise.all(['arena_bookings', 'arena_unavailabilities']
    .map((c) => ctx.db.collection(c).where('arena_id', '==', r.arena_id).get()));
  const datas = new Set(r.slots.map((s) => s.date));
  const ocupado = [];
  bks.docs.forEach((d) => {
    const b = d.data();
    if (!['pending', 'confirmed'].includes(b.status) || !b.court_id) return;
    (Array.isArray(b.slots) && b.slots.length ? b.slots : [b]).forEach((s) => {
      if (datas.has(s.date)) ocupado.push({ date: s.date, start_time: s.start, end_time: s.end, court_id: b.court_id });
    });
  });
  uns.docs.forEach((d) => { const u = d.data(); if (datas.has(u.date) && u.event_court_request_id !== r.id) ocupado.push(u); });
  const meus = V.requestBlocks(r, '');
  return meus.filter((m) => ocupado.some((o) => V.slotsOverlap(m, o)));
}

/** A arena confirma (grava os bloqueios) ou recusa (com motivo). */
async function decide(ctx, actor, data) {
  const ref = ctx.db.collection(REQS).doc(limpaId(data.request_id));
  const s = await ref.get();
  if (!s.exists) falha('not-found', 'Este pedido não existe mais.');
  const r = { id: s.id, ...s.data() };
  if (!(await gereArena(ctx, actor && actor.uid, r.arena_id))) falha('permission-denied', 'Só quem gere a arena decide o pedido.');
  if (r.status !== 'pending') falha('failed-precondition', 'Este pedido já foi respondido.');
  const confirmar = data.decision === 'confirm';
  const motivo = String(data.reason || '').trim().slice(0, 300);
  if (!confirmar && motivo.length < 3) falha('invalid-argument', 'Diga ao evento o motivo da recusa.');
  const w = ctx.db.batch();
  const patch = { status: confirmar ? 'confirmed' : 'declined', decided_ms: ctx.now, decided_by: actor.uid, decline_reason: confirmar ? '' : motivo };
  if (confirmar) {
    const bate = await choques(ctx, r);
    if (bate.length && data.force !== true) {
      return { ok: false, conflicts: bate.map((b) => ({ date: b.date, start_time: b.start_time, end_time: b.end_time, court_id: b.court_id })) };
    }
    const ids = V.requestBlocks(r, r.event_title).map((b) => {
      const bref = ctx.db.collection('arena_unavailabilities').doc();
      w.set(bref, { ...b, created_by: actor.uid, created_at: ctx.Timestamp.fromMillis(ctx.now) });
      return bref.id;
    });
    patch.block_ids = ids;
    // Com valor e os parceiros ligados, a reserva vira uma LOCAÇÃO do evento (a parcela entra nas contas).
    const f = await flags(ctx);
    if (r.price_cents > 0 && toolsOn(f, r.kind, 'event_partners')) {
      const p = PP.normalizePartner({
        name: r.arena_name || 'Arena', type: 'rental', status: 'closed', money: 'pay',
        installments: [{ due: r.slots[0].date, amount_cents: r.price_cents }],
        notes: 'Reserva de quadras confirmada pela arena na plataforma.',
      });
      if (p.value) {
        const pid = novoId(ctx, 'pa');
        w.set(ctx.db.collection('event_partners').doc(`${r.target_key}__${pid}`), {
          ...p.value, target_key: r.target_key, kind: r.kind, event_id: r.event_id, ...(r.club_id ? { club_id: r.club_id } : {}),
          responsible_name: '', court_request_id: r.id, created_ms: ctx.now, updated_ms: ctx.now,
        });
        patch.partner_id = pid;
      }
    }
  }
  w.update(ref, patch);
  const quem = await resolveOrganizadores(ctx, r);
  quem.forEach((uid) => aviso(ctx, w, uid, confirmar
    ? { title: tx('Quadras confirmadas'), message: tx('A {arena} confirmou as quadras de "{evento}". Os horários já estão bloqueados no calendário dela.', { arena: r.arena_name, evento: r.event_title || 'Evento' }), link: linkDoEvento(r) }
    : { title: tx('Pedido de quadras recusado'), message: tx('A {arena} recusou o pedido de "{evento}": {motivo}.', { arena: r.arena_name, evento: r.event_title || 'Evento', motivo }), link: linkDoEvento(r) }));
  auditoria(ctx, w, actor, confirmar ? 'event_court_confirmed' : 'event_court_declined', 'arena', r.arena_id, { request_id: r.id, event_id: r.event_id });
  await w.commit();
  return { ok: true };
}

/** Quem pediu e quem organiza o evento hoje (o pedido guarda só a chave). */
async function resolveOrganizadores(ctx, r) {
  const uids = new Set([r.created_by].filter(Boolean));
  const col = colDoAlvo({ kind: r.kind });
  const ev = await ctx.db.collection(col).doc(r.event_id).get();
  if (ev.exists) {
    const alvo = { kind: r.kind, id: r.event_id, key: r.target_key, doc: ev.data(), clubId: r.club_id || null };
    (await organizerUids(ctx, alvo)).forEach((u) => uids.add(u));
  }
  return [...uids];
}

/** O evento foi apagado: o local sai, e os pedidos em aberto ou confirmados devolvem as quadras. */
async function cleanupVenue(ctx, key) {
  await ctx.db.collection(VENUE).doc(key).delete();
  const s = await ctx.db.collection(REQS).where('target_key', '==', key).get();
  for (const d of s.docs) {
    const r = d.data();
    const w = ctx.db.batch();
    await removerBloqueios(ctx, w, r.block_ids);
    if (['pending', 'confirmed'].includes(r.status)) {
      w.update(d.ref, { status: 'cancelled', cancel_reason: 'Evento excluído', cancelled_ms: ctx.now, block_ids: [] });
      if (r.status === 'confirmed') {
        (await gestoresDa(ctx, r.arena_id)).forEach((uid) => aviso(ctx, w, uid, {
          title: tx('Evento cancelou o pedido de quadras'),
          message: tx('"{evento}" cancelou as quadras confirmadas: {motivo}. Os horários voltaram ao calendário.', { evento: r.event_title || 'Evento', motivo: tx('evento excluído') }),
          link: `/arenas/${r.arena_id}/gerir?aba=eventos`,
        }));
      }
    }
    await w.commit();
  }
}

const ACOES = {
  venue_get: get,
  venue_save: save,
  court_request: request,
  court_request_cancel: cancel,
  arena_court_requests: arenaList,
  arena_court_decide: decide,
};

/**
 * DUPLICAR (docs/65 §7.1): o local vai para o evento novo — onde, instruções,
 * áreas e a lista de materiais de volta a "Precisa" e sem empréstimo marcado.
 * Os pedidos de quadras ficam: são das datas daquela edição. Devolve as escritas.
 */
async function copiarLocal(ctx, actor, velho, novo) {
  const s = await ctx.db.collection(VENUE).doc(velho.key).get();
  if (!s.exists) return [];
  const r = localGravado({ ...s.data(), materials: (s.data().materials || []).map((m) => ({ ...m, status: 'needed', loan: false })) });
  if (r.error) return [];
  const pub = V.publicVenue(r.value);
  return [
    [ctx.db.collection(VENUE).doc(novo.key), { ...r.value, target_key: novo.key, target_kind: novo.kind, event_id: novo.id, updated_ms: ctx.now, updated_by: actor.uid }],
    [ctx.db.collection(colDoAlvo(novo)).doc(novo.id), { venue_public: pub || ctx.FieldValue.delete() }, { merge: true }],
  ];
}

module.exports = { ACOES, cleanupVenue, copiarLocal, VENUE, REQS };
