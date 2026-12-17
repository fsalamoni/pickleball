/**
 * JOGOS DO EVENTO DE CLUBE (docs/59 §12, flag `event_games`) — o TORNEIO do
 * evento, com as modalidades, inscrições, sorteio, resultados e ranking de
 * qualquer torneio da plataforma.
 *
 * O torneio é um `tournaments` COMUM, com `club_event_id` (e `club_id`/
 * `club_name` do clube do evento). Só este servidor o cria, porque:
 *   - a regra só deixa o cliente marcar `club_id` com a associação do clube
 *     ligada e a diretoria esportiva — e quem organiza um evento não precisa
 *     de nada disso;
 *   - quem organiza o evento (quem criou, quem administra o clube e os
 *     administradores do evento — `eventTargets.js`) tem de ganhar o
 *     `tournament_admins` de cada um, e o cliente só grava o próprio.
 *
 * Ação (pela callable `eventManage`):
 *   - `games_tournament` `{ id, create? }`: só quem ORGANIZA o evento.
 *     Devolve o torneio do evento (ou `null`); com `create` e a flag ligada,
 *     cria um. Em toda chamada a equipe do torneio é acertada com quem
 *     organiza o evento AGORA (`sincronizarEquipe`) — é assim que o admin do
 *     clube novo, ou o administrador do evento nomeado depois, passa a gerir
 *     as modalidades sem passo a mais.
 *
 * O dia de jogo NÃO passa por aqui: ele já nasce pelo módulo de dia de jogo
 * (`clubGameDayService`), e os jogadores lançam placar e chamam jogos como
 * sempre. Apagar o evento NÃO apaga o torneio: os resultados já contaram no
 * ranking de quem jogou.
 */
const { resolveTarget, organizerUids } = require('./eventTargets.js');
const { FederationError } = require('./federations.js');

const falha = (code, msg) => { throw new FederationError(code, msg); };
const texto = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);

/** A pontuação e o desempate PADRÃO de um torneio novo (cópia de `scoring.js` e `core/domain/tiebreak.js`, com paridade). */
const SCORING_PADRAO = Object.freeze({
  ruleset: 'cbp', target_score: 11, win_by_two: true, max_score_cap: null, sets_per_match: 1,
  points: { match_win: 3, match_draw: 1, match_loss: 0, walkover_win: 3, walkover_loss: 0, per_set_won: 0 },
});
const DESEMPATE_PADRAO = Object.freeze(['wins', 'head_to_head', 'balance', 'head_to_head_balance', 'points_for', 'points_against']);
/** Nasce com as inscrições FECHADAS: quem inscreve é a organização, com os participantes do evento. */
const STATUS_INICIAL = 'registrations_closed';
/** Marca de quem o servidor pôs na equipe do torneio (só esses ele tira). */
const FONTE = 'club_event';

async function flagLigada(ctx) {
  const s = await ctx.db.collection('platform_settings').doc('global').get();
  return Boolean(s.exists && (s.data().feature_flags || {}).event_games === true);
}

async function nome(ctx, uid) {
  const s = await ctx.db.collection('users').doc(uid).get();
  const u = s.exists ? s.data() : {};
  return texto(u.platform_name || u.full_name || u.display_name || 'Organizador', 80);
}

function codigo() {
  const letras = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let c = '';
  for (let i = 0; i < 6; i += 1) c += letras[Math.floor(Math.random() * letras.length)];
  return c;
}

/** O dia (AAAA-MM-DD) do início do evento, como o torneio guarda. */
function diaDoEvento(v) {
  const s = String(v || '');
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
}

/**
 * O torneio do evento: o mais antigo com `club_event_id` E o `club_id` do
 * evento. Conferir o clube é o que impede alguém de "pendurar" um torneio
 * qualquer no evento: a regra só deixa marcar `club_id` quem já é do clube.
 */
async function torneioDoEvento(ctx, ev, eventId) {
  const snap = await ctx.db.collection('tournaments').where('club_event_id', '==', String(eventId)).get();
  const doClube = snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((t) => t.club_id === ev.club_id && t.archived !== true)
    .sort((a, b) => Number(a.created_at_ms || 0) - Number(b.created_at_ms || 0));
  return doClube[0] || null;
}

/**
 * A equipe do torneio segue quem organiza o evento: entra quem falta; sai só
 * quem ESTE servidor pôs (`source: 'club_event'`; `person_event` no evento de
 * pessoa, `personEventGames.js`) e não organiza mais. Quem o
 * torneio nomeou por conta própria (na aba Geral) fica.
 */
async function sincronizarEquipe(ctx, alvo, torneio, fonte = FONTE) {
  const quem = await organizerUids(ctx, alvo);
  const snap = await ctx.db.collection('tournament_admins').where('tournament_id', '==', torneio.id).get();
  const atuais = new Map(snap.docs.map((d) => [d.data().user_id, d]));
  const w = ctx.db.batch();
  let n = 0;
  for (const uid of quem) {
    if (atuais.has(uid)) continue;
    w.set(ctx.db.collection('tournament_admins').doc(`${torneio.id}_${uid}`), {
      tournament_id: torneio.id,
      user_id: uid,
      user_name: await nome(ctx, uid),
      role: uid === torneio.creator_uid ? 'owner' : 'admin',
      source: fonte,
      created_at: ctx.Timestamp.fromMillis(ctx.now),
    });
    n += 1;
  }
  for (const [uid, d] of atuais) {
    if (d.data().source === fonte && !quem.includes(uid) && uid !== torneio.creator_uid) {
      w.delete(d.ref);
      n += 1;
    }
  }
  if (n) await w.commit();
  return n;
}

async function criarTorneio(ctx, actor, alvo) {
  const ev = alvo.doc;
  const clube = ev.club_id ? await ctx.db.collection('clubs').doc(ev.club_id).get() : null;
  const c = clube && clube.exists ? clube.data() : {};
  const ref = ctx.db.collection('tournaments').doc();
  const torneio = {
    id: ref.id,
    name: texto(ev.title || 'Torneio do evento', 120),
    description: '',
    city: texto(c.city, 80),
    state: texto(c.state, 2),
    venue: texto(ev.location, 160),
    ruleset: 'cbp',
    scoring: JSON.parse(JSON.stringify(SCORING_PADRAO)),
    tiebreak_order: [...DESEMPATE_PADRAO],
    // O torneio segue o evento: privado não entra nas listas nem no ranking.
    visibility: (ev.visibility || 'public') === 'private' ? 'private' : 'public',
    invite_code: codigo(),
    cover_image_url: '',
    starts_at: diaDoEvento(ev.starts_at),
    ends_at: null,
    registration_deadline: null,
    registration_opens_ms: null,
    registration_closes_ms: null,
    payment_deadline_ms: null,
    status: STATUS_INICIAL,
    creator_uid: actor.uid,
    creator_name: await nome(ctx, actor.uid),
    arena_id: null,
    club_id: ev.club_id || null,
    club_name: texto(c.name || ev.club_name, 120),
    club_event_id: alvo.id,
    origin: FONTE,
    created_at: ctx.Timestamp.fromMillis(ctx.now),
    created_at_ms: ctx.now,
    updated_at: ctx.Timestamp.fromMillis(ctx.now),
  };
  const w = ctx.db.batch();
  w.set(ref, torneio);
  w.set(ctx.db.collection('audit_logs').doc(), {
    log_number: Number(`${ctx.now}${Math.floor(Math.random() * 900 + 100)}`),
    action: 'event_tournament_created', entity_type: 'club_event', entity_id: alvo.id, actor_uid: actor.uid,
    details: { tournament_id: ref.id }, created_at: ctx.Timestamp.fromMillis(ctx.now),
  });
  await w.commit();
  return torneio;
}

async function gamesTournament(ctx, actor, data) {
  if (!actor || !actor.uid) falha('unauthenticated', 'Entre na sua conta.');
  const alvo = await resolveTarget(ctx, actor, { kind: 'club_event', id: data.id });
  if (!alvo.canModerate) falha('permission-denied', 'Só quem organiza o evento cuida dos jogos.');
  let torneio = await torneioDoEvento(ctx, alvo.doc, alvo.id);
  if (!torneio && data.create === true) {
    if (!(await flagLigada(ctx))) falha('failed-precondition', 'Torneio dentro do evento não está disponível.');
    torneio = await criarTorneio(ctx, actor, alvo);
    // Os patrocinadores que o evento já divulga passam ao torneio novo.
    await require('./eventPartners.js').syncSponsors(ctx, alvo, { tournamentId: torneio.id });
  }
  if (!torneio) return { ok: true, tournament_id: null };
  await sincronizarEquipe(ctx, alvo, torneio);
  return { ok: true, tournament_id: torneio.id };
}

/**
 * A lista de administradores do evento mudou (`eventManage.gravarAdmins`): o
 * torneio do evento acompanha. Falhar aqui não desfaz a lista — a próxima
 * abertura da aba Jogos acerta de novo.
 */
async function aposAdmins(ctx, actor, eventId) {
  const alvo = await resolveTarget(ctx, actor, { kind: 'club_event', id: eventId });
  const torneio = await torneioDoEvento(ctx, alvo.doc, alvo.id);
  if (torneio) await sincronizarEquipe(ctx, alvo, torneio);
  return Boolean(torneio);
}

const ACOES = { games_tournament: gamesTournament };

module.exports = { ACOES, aposAdmins, torneioDoEvento, sincronizarEquipe, SCORING_PADRAO, DESEMPATE_PADRAO, STATUS_INICIAL, FONTE };
