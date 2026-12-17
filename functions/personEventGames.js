/**
 * O TORNEIO DENTRO DO EVENTO DE PESSOA (docs/65 §3; flag `events_for_all`).
 *
 * Um torneio é "básico" (como sempre, sem nada disto) ou "com ferramentas de
 * evento": aí ele mora num evento de pessoa e é gerido na aba Competições de
 * "Gerir evento". O elo é de mão dupla e só ESTE servidor o grava:
 *   - `person_events.tournament_id` — a verdade (a coleção não tem regra);
 *   - `tournaments.event_id` / `event_title` — o espelho que leva a gestão do
 *     torneio para o evento e mostra "Parte do evento" na página dele.
 * Nada é migrado: todo torneio sem `event_id` segue básico.
 *
 * Ações (pela callable `eventManage`):
 *   - `pe_tournament` `{ id, create? }`: só quem ORGANIZA o evento. Devolve o
 *     torneio do evento (ou `null`); com `create` e a flag, cria um (rascunho,
 *     como todo torneio novo). Em toda chamada a equipe do torneio é acertada
 *     com quem organiza o evento (`sincronizarEquipe`, marca `person_event`).
 *   - `pe_attach_tournament` `{ tournament_id }`: "Com ferramentas de evento"
 *     (na criação) e "Gerir como evento" (na aba Geral). Só quem CRIOU o
 *     torneio (ou o admin da plataforma), com a flag; cria um evento de pessoa
 *     em rascunho com os dados do torneio e liga os dois.
 *   - `pe_detach_tournament` `{ id }`: "Voltar a torneio básico". Só desfaz o
 *     elo: nada é apagado (modalidades, inscrições, jogos e equipe ficam).
 * Apagar o evento também só desfaz o elo (`soltarTorneio`, em `pe_delete`).
 */
const { resolveTarget } = require('./eventTargets.js');
const G = require('./eventGames.js');
const { FederationError } = require('./federations.js');

const COL = 'person_events';
const FONTE = 'person_event';
const KINDS = ['person_event'];

const falha = (code, msg) => { throw new FederationError(code, msg); };
const texto = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
const ts = (ctx) => ctx.Timestamp.fromMillis(ctx.now);

async function flagLigada(ctx) {
  const s = await ctx.db.collection('platform_settings').doc('global').get();
  return Boolean(s.exists && (s.data().feature_flags || {}).events_for_all === true);
}

async function nome(ctx, uid) {
  const s = await ctx.db.collection('users').doc(uid).get();
  const u = s.exists ? s.data() : {};
  return texto(u.platform_name || u.full_name || u.display_name || 'Organizador', 80);
}

function auditoria(ctx, w, actor, action, entityId, details = {}) {
  w.set(ctx.db.collection('audit_logs').doc(), {
    log_number: Number(`${ctx.now}${Math.floor(Math.random() * 900 + 100)}`),
    action, entity_type: 'person_event', entity_id: entityId, actor_uid: actor.uid, details, created_at: ts(ctx),
  });
}

/** "AAAA-MM-DD" de um instante, no horário de Brasília (o torneio guarda o dia). */
function diaEmBrasilia(ms) {
  if (!Number(ms)) return null;
  return new Date(Number(ms) - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** O instante de um dia do torneio ("AAAA-MM-DD") às `hora` de Brasília. */
function instanteDoDia(dia, hora) {
  const s = String(dia || '');
  if (!/^\d{4}-\d{2}-\d{2}/.test(s)) return null;
  const ms = Date.parse(`${s.slice(0, 10)}T${hora}:00-03:00`);
  return Number.isFinite(ms) ? ms : null;
}

/** O torneio ligado ao evento, se ainda existe e aponta de volta para ele. */
async function torneioDoEvento(ctx, eventId, ev) {
  const tid = ev && ev.tournament_id;
  if (!tid) return null;
  const s = await ctx.db.collection('tournaments').doc(String(tid)).get();
  if (!s.exists) return null;
  const t = { id: s.id, ...s.data() };
  return t.event_id === String(eventId) && t.archived !== true ? t : null;
}

async function alvoQueOrganiza(ctx, actor, id) {
  if (!actor || !actor.uid) falha('unauthenticated', 'Entre na sua conta.');
  const alvo = await resolveTarget(ctx, actor, { kind: 'person_event', id }, KINDS);
  if (!alvo.canModerate) falha('permission-denied', 'Só quem organiza o evento cuida das competições.');
  return alvo;
}

function novoTorneio(ctx, actor, alvo, criadorNome) {
  const ev = alvo.doc;
  return {
    name: texto(ev.title || 'Torneio do evento', 120),
    description: '',
    city: texto(ev.city, 80),
    state: texto(ev.state, 2),
    venue: texto(ev.venue, 160),
    ruleset: 'cbp',
    scoring: JSON.parse(JSON.stringify(G.SCORING_PADRAO)),
    tiebreak_order: [...G.DESEMPATE_PADRAO],
    // Evento só para convidados ⇒ torneio privado (fora das listas e do ranking público).
    visibility: ev.visibility === 'invite' ? 'private' : 'public',
    invite_code: Math.random().toString(36).slice(2, 8).toUpperCase(),
    cover_image_url: '',
    starts_at: diaEmBrasilia(ev.starts_ms),
    ends_at: diaEmBrasilia(ev.ends_ms),
    registration_deadline: null,
    registration_opens_ms: null,
    registration_closes_ms: null,
    payment_deadline_ms: null,
    // Nasce rascunho, como todo torneio: quem organiza publica quando estiver pronto.
    status: 'draft',
    creator_uid: actor.uid,
    creator_name: criadorNome,
    arena_id: null,
    club_id: null,
    event_id: alvo.id,
    event_title: alvo.title,
    origin: FONTE,
    created_at: ts(ctx),
    created_at_ms: ctx.now,
    updated_at: ts(ctx),
  };
}

async function peTournament(ctx, actor, data) {
  const alvo = await alvoQueOrganiza(ctx, actor, data.id);
  let torneio = await torneioDoEvento(ctx, alvo.id, alvo.doc);
  if (!torneio && data.create === true) {
    if (!actor.isPlatformAdmin && !(await flagLigada(ctx))) falha('failed-precondition', 'Torneio dentro do evento ainda não está liberado.');
    if (alvo.doc.status === 'cancelled') falha('failed-precondition', 'O evento foi cancelado.');
    const ref = ctx.db.collection('tournaments').doc();
    torneio = { id: ref.id, ...novoTorneio(ctx, actor, alvo, await nome(ctx, actor.uid)) };
    const w = ctx.db.batch();
    w.set(ref, { ...torneio });
    w.update(ctx.db.collection(COL).doc(alvo.id), { tournament_id: ref.id, updated_ms: ctx.now });
    auditoria(ctx, w, actor, 'person_event_tournament_created', alvo.id, { tournament_id: ref.id });
    await w.commit();
    // Os patrocinadores que o evento já divulga passam ao torneio novo.
    await require('./eventPartners.js').syncSponsors(ctx, alvo, { tournamentId: ref.id });
  }
  if (!torneio) return { ok: true, tournament_id: null };
  await G.sincronizarEquipe(ctx, alvo, torneio, FONTE);
  return { ok: true, tournament_id: torneio.id };
}

async function attachTournament(ctx, actor, data) {
  if (!actor || !actor.uid) falha('unauthenticated', 'Entre na sua conta.');
  if (!actor.isPlatformAdmin && !(await flagLigada(ctx))) falha('failed-precondition', 'O torneio com ferramentas de evento ainda não está liberado.');
  const tid = texto(data.tournament_id, 128);
  if (!tid || tid.includes('/')) falha('invalid-argument', 'Torneio inválido.');
  const tRef = ctx.db.collection('tournaments').doc(tid);
  const evRef = ctx.db.collection(COL).doc();
  const dono = await nome(ctx, actor.uid);
  const res = await ctx.db.runTransaction(async (tr) => {
    const s = await tr.get(tRef);
    if (!s.exists) falha('not-found', 'Torneio não encontrado.');
    const t = s.data();
    if (!actor.isPlatformAdmin && t.creator_uid !== actor.uid) falha('permission-denied', 'Só quem criou o torneio pode geri-lo como evento.');
    if (t.archived === true) falha('failed-precondition', 'O torneio está arquivado.');
    if (t.event_id) return { event_id: t.event_id, already: true };
    if (t.club_event_id) falha('failed-precondition', 'Este torneio já é de um evento de clube.');
    const titulo = texto(t.name || 'Evento', 100);
    const inicio = instanteDoDia(t.starts_at, '09:00');
    const fim = instanteDoDia(t.ends_at || t.starts_at, '20:00');
    tr.set(evRef, {
      title: titulo.length >= 3 ? titulo : `Evento ${titulo}`.trim(),
      description: '',
      starts_ms: inicio,
      ends_ms: fim && inicio && fim >= inicio ? fim : null,
      venue: texto(t.venue, 160),
      city: texto(t.city, 80),
      state: texto(t.state, 2).toUpperCase(),
      visibility: t.visibility === 'private' ? 'invite' : 'public',
      capacity: 0,
      page: { color: '', show_people: true },
      organizer: { type: 'athlete', id: actor.uid, name: dono },
      owner_uid: t.creator_uid || actor.uid,
      owner_name: texto(t.creator_name, 80) || dono,
      status: 'draft', listed: false, hidden: false, going_count: 0,
      tournament_id: tid,
      created_ms: ctx.now, updated_ms: ctx.now, created_at: ts(ctx),
    });
    tr.update(tRef, { event_id: evRef.id, event_title: titulo, updated_at: ts(ctx) });
    return { event_id: evRef.id, already: false };
  });
  if (!res.already) {
    const w = ctx.db.batch();
    auditoria(ctx, w, actor, 'person_event_tournament_attached', res.event_id, { tournament_id: tid });
    await w.commit();
  }
  return { ok: true, ...res };
}

/** Desfaz o elo dos dois lados (nada mais muda). */
async function soltarTorneio(ctx, eventId, ev) {
  const tid = ev && ev.tournament_id;
  const w = ctx.db.batch();
  if (tid) {
    const s = await ctx.db.collection('tournaments').doc(String(tid)).get();
    if (s.exists && s.data().event_id === String(eventId)) {
      // Solto do evento, o torneio deixa de mostrar os patrocinadores dele.
      w.update(s.ref, { event_id: ctx.FieldValue.delete(), event_title: ctx.FieldValue.delete(), sponsors: ctx.FieldValue.delete(), sponsor_offers: ctx.FieldValue.delete(), updated_at: ts(ctx) });
    }
  }
  return { w, tid };
}

async function detachTournament(ctx, actor, data) {
  const alvo = await alvoQueOrganiza(ctx, actor, data.id);
  const { w, tid } = await soltarTorneio(ctx, alvo.id, alvo.doc);
  if (!tid) return { ok: true, detached: false };
  w.update(ctx.db.collection(COL).doc(alvo.id), { tournament_id: ctx.FieldValue.delete(), updated_ms: ctx.now });
  auditoria(ctx, w, actor, 'person_event_tournament_detached', alvo.id, { tournament_id: tid });
  await w.commit();
  return { ok: true, detached: true, tournament_id: tid };
}

/** O nome do evento mudou: o espelho no torneio acompanha. */
async function renomearEspelho(ctx, eventId, ev, titulo) {
  const t = await torneioDoEvento(ctx, eventId, ev);
  if (t && t.event_title !== titulo) await ctx.db.collection('tournaments').doc(t.id).update({ event_title: titulo });
}

/** O resumo do torneio que a página do evento mostra (só o público dele). */
async function resumoDoTorneio(ctx, eventId, ev) {
  const t = await torneioDoEvento(ctx, eventId, ev);
  return t ? { id: t.id, name: t.name || '', status: t.status || 'draft', visibility: t.visibility || 'public' } : null;
}

const ACOES = {
  pe_tournament: peTournament,
  pe_attach_tournament: attachTournament,
  pe_detach_tournament: detachTournament,
};

module.exports = { ACOES, FONTE, soltarTorneio, renomearEspelho, resumoDoTorneio, torneioDoEvento, diaEmBrasilia, instanteDoDia };
