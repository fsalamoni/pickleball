/**
 * EVENTOS — quem pode o quê num ALVO (docs/59-EVENTOS.md).
 *
 * O "evento" das ferramentas de evento (mural, e depois o convite por link e o
 * financeiro) é um destes:
 *   - `club_event`: `club_events/{id}`;
 *   - `game_day`:   `game_days/{id}` do atleta ou da arena. O dia de jogo de
 *     CLUBE (com `club_event_id`) é o evento dele — o alvo vira o evento.
 *   - `tournament`: `tournaments/{id}` — só o FINANCEIRO (a sacola, docs/64).
 *     Organiza o criador, quem está em `tournament_admins` e o admin da
 *     plataforma; vê quem vê o torneio (rascunho, só a equipe).
 *   - `person_event`: `person_events/{id}`, o evento que qualquer conta cria
 *     (docs/65 §2): as ações `pe_*`, o mural, o convite por link e o
 *     financeiro, a operação do dia e os administradores (docs/65 §4.3).
 *
 * As permissões são as MESMAS das regras do Firestore para ler o documento
 * (`isEventParticipant`, a leitura de `game_days`), mais "quem organiza"
 * (`isEventClubModerator`, `isGameDayAdminOf`). Um lugar só: as ferramentas
 * novas não têm regra (o `firestore.rules` está no teto) e tudo passa por aqui.
 */
const { FederationError } = require('./federations.js');
const { TOURNAMENT_GRANTS } = require('./eventTeamPolicy.js');

const falha = (code, msg) => { throw new FederationError(code, msg); };
const KINDS = ['club_event', 'game_day', 'person_event'];
/** O financeiro também serve ao torneio (a sacola, docs/64). */
const FINANCE_KINDS = [...KINDS, 'tournament'];
/**
 * As ferramentas de ORGANIZAÇÃO (equipe, tarefas, avisos, painel, parceiros,
 * local, premiação): o evento de clube, o de pessoa e o TORNEIO, que é o
 * próprio evento (docs/65 §10) — nada de evento separado em volta dele.
 */
const TOOL_KINDS = ['club_event', 'person_event', 'tournament'];
/** O tipo pedido pela tela, entre os das ferramentas (o padrão é o evento de clube). */
const toolKind = (data) => (data && ['person_event', 'tournament'].includes(data.kind) ? data.kind : 'club_event');
/**
 * A flag que libera as ferramentas em cada tipo: no clube a de cada
 * ferramenta (`clube`), no evento de pessoa a `events_for_all` junto, e no
 * torneio a `tournament_org_tools` sozinha (uma chave para todas).
 */
function toolsOn(flags, kind, clube) {
  const f = flags || {};
  if (kind === 'tournament') return f.tournament_org_tools === true;
  if (kind === 'person_event') return f[clube] === true && (clube === 'events_for_all' || f.events_for_all === true);
  return f[clube] === true;
}
/** A gestão do alvo, numa aba (`?aba=` no evento, `?secao=` no torneio). */
function linkDaGestao(alvo, aba) {
  if (alvo.kind === 'tournament') return `/torneios/${alvo.id}/gerenciar?secao=${aba}`;
  if (alvo.kind === 'person_event') return `/eventos/${alvo.id}/gerir?aba=${aba}`;
  return `/clubes/${alvo.clubId}/eventos/${alvo.id}/gerir?aba=${aba}`;
}
/** O torneio do alvo: ele mesmo, o do evento de pessoa ou o do evento de clube. */
async function torneioDoAlvo(ctx, alvo) {
  if (!alvo) return null;
  if (alvo.kind === 'tournament') return alvo.id;
  if (alvo.kind === 'person_event') return (alvo.doc && alvo.doc.tournament_id) || null;
  if (alvo.kind !== 'club_event') return null;
  const t = await require('./eventGames.js').torneioDoEvento(ctx, alvo.doc || {}, alvo.id);
  return (t && t.id) || null;
}
/**
 * Os INSCRITOS do torneio (com conta), no formato das respostas do evento
 * (`{ user_id, status, modality_id }`, `going` ou `waitlist`): quem joga numa
 * inscrição que não foi cancelada nem desistida. A equipe que inscreveu
 * responde pela equipe.
 */
async function inscritosDoTorneio(ctx, tournamentId) {
  const snap = await ctx.db.collection('tournament_registrations').where('tournament_id', '==', String(tournamentId)).get();
  const out = [];
  const visto = new Set();
  snap.docs.map((d) => d.data()).filter((r) => !['cancelled', 'withdrawn'].includes(r.status)).forEach((r) => {
    const uids = r.kind === 'team' ? [r.user_id || r.created_by] : [r.player_a_user_id, r.player_b_user_id];
    uids.filter(Boolean).forEach((u) => {
      const k = `${u}|${r.modality_id || ''}`;
      if (visto.has(k)) return;
      visto.add(k);
      out.push({ user_id: u, status: r.status === 'waitlist' ? 'waitlist' : 'going', modality_id: r.modality_id || '' });
    });
  });
  return out;
}

async function ler(ctx, col, id) {
  const s = await ctx.db.collection(col).doc(String(id)).get();
  return s.exists ? s.data() : null;
}

async function papelNoClube(ctx, clubId, uid) {
  if (!clubId || !uid) return null;
  const m = await ler(ctx, 'club_members', `${clubId}_${uid}`);
  return m ? (m.role || 'member') : null;
}

async function alvoEvento(ctx, actor, id) {
  const ev = await ler(ctx, 'club_events', id);
  if (!ev) falha('not-found', 'Evento não encontrado.');
  const uid = actor && actor.uid;
  const papel = await papelNoClube(ctx, ev.club_id, uid);
  const [convite, extras] = await Promise.all([
    uid ? ler(ctx, 'event_invites', `${id}_${uid}`) : null,
    ler(ctx, 'event_admins', `club_event_${id}`),
  ]);
  const convidado = Boolean(convite);
  const publico = (ev.visibility || 'public') !== 'private';
  // DONO: quem criou, quem administra o clube, o admin da plataforma. Ele
  // escolhe os administradores extras (`eventManage.js`, docs/59 §8), que
  // organizam igual — do clube, da plataforma ou que chegaram pelo e-mail
  // (pedido do dono, 2026-12-01): a lista é a escolha do dono, e só ele tira.
  const dono = Boolean(actor && actor.isPlatformAdmin) || Boolean(uid && ev.created_by === uid) || papel === 'admin';
  const adminUids = extras && Array.isArray(extras.uids) ? extras.uids : [];
  const organiza = dono || Boolean(uid && adminUids.includes(uid));
  const ve = organiza || convidado || (publico && Boolean(papel));
  return {
    kind: 'club_event', id: String(id), key: `club_event_${id}`, doc: ev,
    title: String(ev.title || 'Evento').slice(0, 80),
    clubId: ev.club_id || null,
    link: `/clubes/${ev.club_id}/eventos/${id}`,
    canSee: ve, participates: ve, canModerate: organiza, owner: dono, adminUids,
  };
}

async function alvoDia(ctx, actor, id) {
  const gd = await ler(ctx, 'game_days', id);
  if (!gd) falha('not-found', 'Dia de jogo não encontrado.');
  // O dia de jogo de um evento de clube usa o que é do EVENTO.
  if (gd.club_event_id) return alvoEvento(ctx, actor, gd.club_event_id);
  const uid = actor && actor.uid;
  const admins = Array.isArray(gd.admin_uids) ? gd.admin_uids : [];
  const membros = Array.isArray(gd.member_uids) ? gd.member_uids : [];
  const [papel, gereArena] = await Promise.all([
    gd.club_id ? papelNoClube(ctx, gd.club_id, uid) : null,
    gd.arena_id && uid ? ler(ctx, 'arena_managers', `${gd.arena_id}_${uid}`).then(Boolean) : false,
  ]);
  const organiza = Boolean(actor && actor.isPlatformAdmin) || (uid && (gd.created_by === uid || admins.includes(uid)))
    || gereArena || papel === 'admin';
  const participa = organiza || (uid && membros.includes(uid)) || Boolean(papel);
  const ve = participa || gd.visibility === 'public';
  return {
    kind: 'game_day', id: String(id), key: `game_day_${id}`, doc: gd,
    title: String(gd.title || 'Dia de jogo').slice(0, 80),
    clubId: gd.club_id || null,
    link: `/dia-de-jogo/${id}`,
    canSee: Boolean(uid) && ve, participates: Boolean(participa), canModerate: Boolean(organiza),
  };
}

async function alvoTorneio(ctx, actor, id) {
  const t = await ler(ctx, 'tournaments', id);
  if (!t) falha('not-found', 'Torneio não encontrado.');
  const uid = actor && actor.uid;
  // DONO: quem criou (e o admin da plataforma); os administradores do
  // torneio (`tournament_admins`) organizam igual.
  const dono = Boolean(actor && actor.isPlatformAdmin) || Boolean(uid && t.creator_uid === uid);
  const organiza = dono || Boolean(uid && (await ler(ctx, 'tournament_admins', `${id}_${uid}`)));
  // As ÁREAS de quem é da equipe (docs/65 §10.2): a cópia que o servidor
  // mantém em `tournament_staff` — a mesma que as regras do Firestore leem.
  const staff = !organiza && uid ? await ler(ctx, 'tournament_staff', `${id}_${uid}`) : null;
  const areas = organiza ? [...TOURNAMENT_GRANTS] : (staff && Array.isArray(staff.areas) ? staff.areas.map(String) : []);
  const ve = organiza || areas.length > 0 || (Boolean(uid) && t.status !== 'draft');
  return {
    kind: 'tournament', id: String(id), key: `tournament_${id}`, doc: t,
    title: String(t.name || 'Torneio').slice(0, 80),
    clubId: null,
    link: `/torneios/${id}`,
    canSee: ve, participates: ve, canModerate: organiza, owner: dono, areas,
  };
}

/**
 * O EVENTO DE PESSOA (`person_events`, docs/65 §2): qualquer conta cria.
 * Organiza o dono (e o admin da plataforma) e os administradores que o dono
 * escolheu (`event_admins/person_event_{id}`, docs/65 §4.3). Rascunho, só
 * quem organiza vê; oculto pelo admin, também; "só convidados", quem tem a
 * ficha em `person_event_people` (convidado ou que respondeu).
 */
async function alvoPessoa(ctx, actor, id) {
  const ev = await ler(ctx, 'person_events', id);
  if (!ev) falha('not-found', 'Evento não encontrado.');
  const uid = actor && actor.uid;
  const [eu, extras] = await Promise.all([
    uid ? ler(ctx, 'person_event_people', `${id}_${uid}`) : null,
    ler(ctx, 'event_admins', `person_event_${id}`),
  ]);
  const dono = Boolean(actor && actor.isPlatformAdmin) || Boolean(uid && ev.owner_uid === uid);
  const adminUids = extras && Array.isArray(extras.uids) ? extras.uids : [];
  const organiza = dono || Boolean(uid && adminUids.includes(uid));
  const aberto = ev.status !== 'draft' && ev.hidden !== true;
  const ve = organiza || (aberto && (ev.visibility !== 'invite' || Boolean(eu)));
  return {
    kind: 'person_event', id: String(id), key: `person_event_${id}`, doc: ev, me: eu,
    title: String(ev.title || 'Evento').slice(0, 80),
    clubId: null,
    link: `/eventos/${id}`,
    canSee: Boolean(uid) && ve, participates: organiza || Boolean(eu && eu.status === 'going'), canModerate: organiza, owner: dono, adminUids,
  };
}

/**
 * O alvo, com o que QUEM CHAMA pode: `canSee` (ler), `participates` (é do
 * evento: convidado, inscrito, membro) e `canModerate` (organiza).
 */
async function resolveTarget(ctx, actor, { kind, id } = {}, kinds = KINDS) {
  if (!kinds.includes(kind) || !id || String(id).includes('/')) falha('invalid-argument', 'Evento inválido.');
  if (kind === 'tournament') return alvoTorneio(ctx, actor, id);
  if (kind === 'person_event') return alvoPessoa(ctx, actor, id);
  return kind === 'club_event' ? alvoEvento(ctx, actor, id) : alvoDia(ctx, actor, id);
}

/** Quem organiza o alvo (para avisos): criador + admins do clube/dia + administradores do evento. */
async function organizerUids(ctx, alvo) {
  const d = alvo.doc || {};
  const uids = new Set([d.created_by, d.creator_uid, d.owner_uid].filter(Boolean));
  if (alvo.kind === 'tournament') {
    const snap = await ctx.db.collection('tournament_admins').where('tournament_id', '==', alvo.id).get();
    snap.docs.forEach((m) => { const u = m.data().user_id; if (u) uids.add(u); });
  }
  if (alvo.kind === 'game_day') (d.admin_uids || []).forEach((u) => uids.add(u));
  (alvo.adminUids || []).forEach((u) => uids.add(u));
  if (alvo.clubId) {
    const snap = await ctx.db.collection('club_members').where('club_id', '==', alvo.clubId).where('role', '==', 'admin').get();
    snap.docs.forEach((m) => { const u = m.data().user_id; if (u) uids.add(u); });
  }
  return [...uids].slice(0, 30);
}

/**
 * Quem chama pode mexer nesta parte? Quem organiza, sempre; no torneio, quem
 * é da equipe com a área liberada (docs/65 §10.2). Nos outros alvos, só quem
 * organiza (a equipe do evento tem as suas concessões em `eventTeam.js`).
 */
const podeArea = (alvo, area) => Boolean(alvo && (alvo.canModerate || (alvo.kind === 'tournament' && (alvo.areas || []).includes(area))));

/** A coleção do documento do alvo, onde vão os sinais públicos (`wall_on`, `finance_on`). */
const colDoAlvo = (alvo) => ({ club_event: 'club_events', person_event: 'person_events', tournament: 'tournaments' }[alvo.kind] || 'game_days');

module.exports = {
  resolveTarget, organizerUids, colDoAlvo, podeArea, KINDS, FINANCE_KINDS, TOOL_KINDS, toolKind, toolsOn, linkDaGestao, torneioDoAlvo, inscritosDoTorneio,
};
