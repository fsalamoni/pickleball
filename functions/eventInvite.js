/**
 * CONVITE POR LINK DO EVENTO (flag `event_invite_links`, docs/59-EVENTOS.md §4).
 *
 * Quem organiza um evento de clube (ou um dia de jogo do atleta) gera um link;
 * quem recebe abre, entra ou cria a conta e responde "vou / talvez / não vou"
 * — e, nas datas com dia de jogo, diz se vai jogar.
 *
 * `event_invite_links/{sha256(token)}` NÃO tem regra: só esta função lê e
 * grava (o `firestore.rules` está no teto). O token fica no documento para
 * quem organiza copiar o link de novo; o id é o hash, para o token não
 * aparecer em caminho nem em log. Um link vivo por evento: gerar outro
 * derruba o anterior.
 *
 * Responder pelo link grava o convite de sempre (`event_invites/{evento}_{uid}`,
 * `source: 'link'`). A partir daí a pessoa é CONVIDADA e as regras de sempre
 * deixam ler o evento, as datas e responder por data. O que a regra não
 * deixa — entrar no dia de jogo de um clube de que não é membro — passa por
 * aqui (`date_join`), que põe a pessoa na lista do dia (`member_uids` e
 * `invited_uids`); sair depois é o "Sair" de sempre do dia de jogo.
 *
 * Chamada `eventInvite` (ações): `link_get`, `link_create`, `link_revoke`
 * (quem organiza), `peek` (até sem conta: o que o link mostra), `respond` e
 * `date_join`.
 */
const crypto = require('crypto');
const P = require('./eventInvitePolicy.js');
const Seats = require('./eventSeats.js');
const { resolveTarget, organizerUids } = require('./eventTargets.js');
const { tx, textoDoAviso, i18nDoAviso } = require('./avisoI18n.js');
const { FederationError } = require('./federations.js');

const LINKS = 'event_invite_links';
const DIA_MS = 24 * 60 * 60 * 1000;
/** Datas que o link mostra: as próximas (a de hoje segue até 6 h depois de começar). */
const DATAS_MAX = 12;
const FOLGA_MS = 6 * 60 * 60 * 1000;

const falha = (code, msg) => { throw new FederationError(code, msg); };
const hashToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');
const texto = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
/** A mesma resposta para vencido, revogado, inexistente e evento que sumiu. */
const NEUTRO = 'Este convite não vale mais. Peça um link novo a quem convidou.';

async function flagLigada(ctx) {
  const s = await ctx.db.collection('platform_settings').doc('global').get();
  return Boolean(s.exists && (s.data().feature_flags || {}).event_invite_links === true);
}
async function exigeFlag(ctx) {
  if (!(await flagLigada(ctx))) falha('failed-precondition', 'O convite por link não está disponível.');
}

async function perfil(ctx, uid) {
  const s = await ctx.db.collection('users').doc(uid).get();
  return s.exists ? s.data() : {};
}
const nomeDe = (u) => texto(u.platform_name || u.full_name || u.display_name || 'Atleta', 80) || 'Atleta';
const fotoDe = (u) => (typeof u.photo_url === 'string' ? u.photo_url.slice(0, 1000) : '');
/** O lado das mistas: a categoria em que joga, depois o gênero (como `playGenderOf`). */
function generoDe(u) {
  if (u.competition_gender === 'male' || u.competition_gender === 'female') return u.competition_gender;
  if (u.gender === 'male' || u.gender === 'female') return u.gender;
  return null;
}

function aviso(ctx, w, userId, { title, message, link }) {
  if (!userId) return;
  const i18n = i18nDoAviso({ title, message });
  w.set(ctx.db.collection('notifications').doc(), {
    user_id: userId, title: textoDoAviso(title), message: textoDoAviso(message), ...(i18n ? { i18n } : {}),
    type: 'generic', link, read: false, archived: false, origin: 'server', created_at: ctx.Timestamp.fromMillis(ctx.now),
  });
}

function auditoria(ctx, w, actor, action, details) {
  w.set(ctx.db.collection('audit_logs').doc(), {
    log_number: Number(`${ctx.now}${Math.floor(Math.random() * 900 + 100)}`),
    action, entity_type: 'event_invite_link', actor_uid: actor.uid, details, created_at: ctx.Timestamp.fromMillis(ctx.now),
  });
}

/**
 * O alvo serve para link? O dia de jogo de ARENA não: tem vagas, inscrição
 * por quadra e página própria. Arquivado também não.
 */
function alvoAceitaLink(alvo) {
  if (!alvo || !alvo.doc) return false;
  if (alvo.kind === 'game_day') return !alvo.doc.arena_id && !alvo.doc.open_slot_id && alvo.doc.archived !== true;
  // O evento de pessoa só tem link no ar: rascunho, cancelado ou oculto não abrem a ninguém.
  if (alvo.kind === 'person_event') return alvo.doc.status === 'published' && alvo.doc.hidden !== true;
  return true;
}

const PEOPLE = 'person_event_people';

async function linksDoAlvo(ctx, key) {
  const r = await ctx.db.collection(LINKS).where('target', '==', key).get();
  return r.docs;
}
const linkVivo = (ctx, d) => Number(d.expires_ms) > ctx.now;
const linkPublico = (d) => ({ token: d.token, expires_ms: d.expires_ms, created_ms: d.created_ms, uses: Number(d.uses) || 0, days: d.days });

async function alvoOrganizado(ctx, actor, data) {
  const alvo = await resolveTarget(ctx, actor, { kind: data.kind, id: data.id });
  if (!alvo.canModerate) falha('permission-denied', 'Só quem organiza o evento cuida do link de convite.');
  if (!alvoAceitaLink(alvo)) {
    falha('failed-precondition', alvo.kind === 'person_event'
      ? 'Publique o evento antes de gerar o link.'
      : 'O dia de jogo da arena tem inscrição própria, pela página da arena.');
  }
  return alvo;
}

async function linkGet(ctx, actor, data) {
  await exigeFlag(ctx);
  const alvo = await alvoOrganizado(ctx, actor, data);
  const vivo = (await linksDoAlvo(ctx, alvo.key)).map((d) => d.data()).find((d) => linkVivo(ctx, d));
  return { link: vivo ? linkPublico(vivo) : null, kind: alvo.kind, id: alvo.id };
}

async function linkCreate(ctx, actor, data) {
  await exigeFlag(ctx);
  const alvo = await alvoOrganizado(ctx, actor, data);
  const dias = P.diasOk(data.days) ? Number(data.days) : P.INVITE_LINK_DAYS[0];
  const antigos = await linksDoAlvo(ctx, alvo.key);
  const token = crypto.randomBytes(24).toString('base64url');
  const eu = await perfil(ctx, actor.uid);
  const novo = {
    token,
    target: alvo.key,
    kind: alvo.kind,
    target_id: alvo.id,
    title: alvo.title,
    created_by: actor.uid,
    created_by_name: nomeDe(eu),
    created_ms: ctx.now,
    expires_ms: ctx.now + dias * DIA_MS,
    days: dias,
    uses: 0,
  };
  const b = ctx.db.batch();
  antigos.forEach((d) => b.delete(d.ref));
  b.set(ctx.db.collection(LINKS).doc(hashToken(token)), novo);
  auditoria(ctx, b, actor, 'event_invite_link_created', { target: alvo.key, days: dias, renewed: antigos.length > 0 });
  await b.commit();
  return { link: linkPublico(novo), kind: alvo.kind, id: alvo.id };
}

async function linkRevoke(ctx, actor, data) {
  const alvo = await alvoOrganizado(ctx, actor, data);
  const antigos = await linksDoAlvo(ctx, alvo.key);
  if (!antigos.length) return { link: null };
  const b = ctx.db.batch();
  antigos.forEach((d) => b.delete(d.ref));
  auditoria(ctx, b, actor, 'event_invite_link_revoked', { target: alvo.key });
  await b.commit();
  return { link: null };
}

/**
 * O link e o alvo dele, ou `null` quando não vale (a mesma resposta para
 * todo motivo). `actor` pode faltar (`peek` sem conta).
 */
async function abrirLink(ctx, actor, token) {
  if (!P.tokenOk(token)) return null;
  const snap = await ctx.db.collection(LINKS).doc(hashToken(token)).get();
  if (!snap.exists || !linkVivo(ctx, snap.data())) return null;
  const link = snap.data();
  let alvo;
  try {
    alvo = await resolveTarget(ctx, actor, { kind: link.kind, id: link.target_id });
  } catch (_) {
    return null;
  }
  // O dia de jogo pode ter virado de arena, ou sido arquivado, depois do link.
  if (!alvoAceitaLink(alvo) || alvo.key !== link.target) return null;
  return { ref: snap.ref, link, alvo };
}

/** As próximas datas do evento de clube (com dia de jogo ou não). */
async function proximasDatas(ctx, eventId) {
  const r = await ctx.db.collection('club_events').doc(eventId).collection('dates').get();
  const limite = ctx.now - FOLGA_MS;
  return r.docs.map((d) => ({ id: d.id, ...d.data() }))
    .filter((d) => {
      const ms = Date.parse(String(d.date_time || ''));
      // Sem data marcada fica na lista (a organização ainda vai marcar).
      return !Number.isFinite(ms) || ms >= limite;
    })
    .sort((a, b) => String(a.date_time || '').localeCompare(String(b.date_time || '')))
    .slice(0, DATAS_MAX);
}

async function participanteDe(ctx, gdId, uid, tr) {
  const q = ctx.db.collection('game_days').doc(gdId).collection('participants').where('user_id', '==', uid);
  const r = tr ? await tr.get(q) : await q.get();
  return r.docs[0] || null;
}

/**
 * A PASSAGEM do link (docs/59 §4, pedido do dono 2026-12-02): quem entra com
 * a conta por um link válido passa a VER o alvo, esteja ou não na lista.
 * Evento de clube ⇒ o convite de sempre, ainda sem resposta (`invited`,
 * `source: 'link'`), que pelas regras abre o evento e, pelo gatilho
 * `eventInviteSeats`, os dias de jogo dele a quem é de fora do clube. Dia de
 * jogo ⇒ `member_uids` + `invited_uids` (ler; jogar segue no "Vou jogar").
 * Só para quem ainda não vê; conta um uso do link. `true` quando deu agora.
 */
async function darPassagem(ctx, aberto, uid) {
  const { ref, link, alvo } = aberto;
  if (!uid || alvo.canSee) return false;
  if (alvo.kind === 'game_day') {
    await noDia(ctx, alvo.id, uid, null, { jogar: false });
  } else if (alvo.kind === 'person_event') {
    // A ficha de convidado: com ela o evento "só convidados" abre e o "Vou" vale.
    const pRef = ctx.db.collection(PEOPLE).doc(`${alvo.id}_${uid}`);
    const u = await perfil(ctx, uid);
    const criou = await ctx.db.runTransaction(async (tr) => {
      if ((await tr.get(pRef)).exists) return false;
      tr.set(pRef, {
        event_id: alvo.id, user_id: uid, name: nomeDe(u), photo: fotoDe(u), status: 'invited',
        source: 'link', invited_by: link.created_by || null, created_ms: ctx.now, updated_ms: ctx.now,
      });
      return true;
    });
    if (!criou) return false;
  } else {
    const cRef = ctx.db.collection('event_invites').doc(`${alvo.id}_${uid}`);
    const u = await perfil(ctx, uid);
    const criou = await ctx.db.runTransaction(async (tr) => {
      if ((await tr.get(cRef)).exists) return false;
      tr.set(cRef, {
        id: cRef.id, event_id: alvo.id, club_id: alvo.doc.club_id || null, user_id: uid, user_name: nomeDe(u), user_photo: fotoDe(u),
        status: 'invited', source: 'link', invited_by: link.created_by || null,
        created_at: ctx.Timestamp.fromMillis(ctx.now), created_at_ms: ctx.now, updated_at: ctx.Timestamp.fromMillis(ctx.now),
      });
      return true;
    });
    if (!criou) return false;
  }
  await ref.update({ uses: ctx.FieldValue.increment(1) });
  return true;
}

async function peek(ctx, actor, data) {
  if (!(await flagLigada(ctx))) return { valid: false, off: true };
  const aberto = await abrirLink(ctx, actor, data.token);
  if (!aberto) return { valid: false };
  const { link, alvo } = aberto;
  const d = alvo.doc;
  const uid = actor && actor.uid;
  await darPassagem(ctx, aberto, uid);
  const base = { valid: true, kind: alvo.kind, title: alvo.title, invited_by: link.created_by_name || '' };
  if (alvo.kind === 'game_day') {
    const meu = uid ? await participanteDe(ctx, alvo.id, uid) : null;
    return {
      ...base,
      date: texto(d.date, 10), time: texto(d.time, 5), location: texto(d.location, 160),
      game_day_id: alvo.id,
      my: uid ? { joined: Boolean(meu), organizer: alvo.canModerate } : null,
    };
  }
  if (alvo.kind === 'person_event') {
    const meu = uid ? await ctx.db.collection(PEOPLE).doc(`${alvo.id}_${uid}`).get() : null;
    const capacidade = Number(d.capacity) || 0;
    return {
      ...base,
      event_id: alvo.id,
      starts_ms: Number(d.starts_ms) || null,
      location: [d.venue, d.city].map((x) => texto(x, 80)).filter(Boolean).join(' · '),
      full: capacidade > 0 && (Number(d.going_count) || 0) >= capacidade,
      my: uid ? { status: meu && meu.exists ? meu.data().status : null, organizer: alvo.canModerate } : null,
    };
  }
  const clube = d.club_id ? await ctx.db.collection('clubs').doc(d.club_id).get() : null;
  const datas = await proximasDatas(ctx, alvo.id);
  let my = null;
  if (uid) {
    const [convite, respostas] = await Promise.all([
      ctx.db.collection('event_invites').doc(`${alvo.id}_${uid}`).get(),
      ctx.db.collection('club_events').doc(alvo.id).collection('date_rsvps').where('user_id', '==', uid).get(),
    ]);
    const porData = new Map(respostas.docs.map((r) => [r.data().date_id, r.data().status]));
    const jogos = await Promise.all(datas.map((dt) => (dt.game_day_id ? participanteDe(ctx, dt.game_day_id, uid) : null)));
    const c = convite.exists ? convite.data() : null;
    my = {
      status: c ? (c.status || 'invited') : null,
      party: c && Array.isArray(c.party) ? c.party : [],
      self_cat: (c && c.self_cat) || null,
      organizer: alvo.canModerate,
      dates: Object.fromEntries(datas.map((dt, i) => [dt.id, { rsvp: porData.get(dt.id) || null, joined: Boolean(jogos[i]) }])),
    };
  }
  return {
    ...base,
    club_id: d.club_id || null,
    club_name: clube && clube.exists ? texto(clube.data().name, 80) : '',
    event_id: alvo.id,
    type: texto(d.type, 30),
    location: texto(d.location, 160),
    visibility: d.visibility === 'private' ? 'private' : 'public',
    dates: datas.map((dt) => ({ id: dt.id, date_time: texto(dt.date_time, 30), location: texto(dt.location, 160), game_day: Boolean(dt.game_day_id), game_day_id: dt.game_day_id || null })),
    seats: await Seats.seatsView(ctx, alvo.id, uid),
    my,
  };
}

/** Evento de clube que a pessoa vê (para as ações sem token). */
async function eventoVisivel(ctx, actor, data) {
  const alvo = await resolveTarget(ctx, actor, { kind: 'club_event', id: data.id });
  if (alvo.kind !== 'club_event') falha('invalid-argument', 'Evento inválido.');
  if (!alvo.canSee) falha('permission-denied', 'Você não tem acesso a este evento.');
  return alvo;
}

/** As vagas, os acompanhantes e o prazo do evento (quem vê o evento lê). */
async function seatsGet(ctx, actor, data) {
  const alvo = await eventoVisivel(ctx, actor, data);
  return Seats.seatsView(ctx, alvo.id, actor.uid);
}

/** Quem organiza muda as vagas, os acompanhantes e o prazo; a fila anda na hora. */
async function seatsSave(ctx, actor, data) {
  await exigeFlag(ctx);
  const alvo = await eventoVisivel(ctx, actor, data);
  if (!alvo.canModerate) falha('permission-denied', 'Só quem organiza o evento muda as vagas.');
  return Seats.saveSettings(ctx, actor, alvo.id, data);
}

/**
 * A resposta de quem já vê o evento (membro do clube, convidado), pelo
 * servidor: com vagas, acompanhantes ou prazo, a conta é a mesma do link.
 */
async function attend(ctx, actor, data) {
  await exigeFlag(ctx);
  const alvo = await eventoVisivel(ctx, actor, data);
  if (!P.INVITE_LINK_ANSWERS.includes(data.answer)) falha('invalid-argument', 'Resposta inválida.');
  const u = await perfil(ctx, actor.uid);
  const r = await Seats.answerEvent(ctx, {
    eventId: alvo.id,
    clubId: alvo.doc.club_id,
    uid: actor.uid,
    answer: data.answer,
    party: data.party,
    selfCat: data.self_cat,
    perfil: { name: nomeDe(u), photo: fotoDe(u) },
    extra: { source: 'club' },
  });
  return { status: r.status, party: r.party, self_cat: r.self_cat };
}

const AVISO_POR = {
  going: tx('{nome} confirmou a sua presença no evento "{evento}"'),
  maybe: tx('{nome} marcou "talvez" para você no evento "{evento}"'),
  not_going: tx('{nome} marcou que você não vai ao evento "{evento}"'),
};

/**
 * Quem organiza responde por um convidado (a pessoa disse por fora): a mesma
 * conta de vagas da resposta dela, marcada com `answered_by`, e ela é
 * avisada. A próxima resposta dela vale por cima (docs/59 §5.2).
 */
async function attendFor(ctx, actor, data) {
  await exigeFlag(ctx);
  const alvo = await eventoVisivel(ctx, actor, data);
  if (!alvo.canModerate) falha('permission-denied', 'Só quem organiza o evento responde por um convidado.');
  if (!P.INVITE_LINK_ANSWERS.includes(data.answer)) falha('invalid-argument', 'Resposta inválida.');
  const uid = texto(data.uid, 128);
  if (!uid || uid.includes('/')) falha('invalid-argument', 'Convidado inválido.');
  const conv = await ctx.db.collection('event_invites').doc(`${alvo.id}_${uid}`).get();
  if (!conv.exists) falha('not-found', 'Esta pessoa ainda não está na lista do evento.');
  const quem = nomeDe(await perfil(ctx, actor.uid));
  const r = await Seats.answerEvent(ctx, {
    eventId: alvo.id,
    clubId: alvo.doc.club_id,
    uid,
    answer: data.answer,
    party: data.party,
    selfCat: data.self_cat,
    perfil: { name: conv.data().user_name || '', photo: conv.data().user_photo || '' },
    byOrganizer: { uid: actor.uid, name: quem },
  });
  const w = ctx.db.batch();
  if (uid !== actor.uid) {
    const title = tx(AVISO_POR[data.answer].$t, { nome: quem, evento: texto(alvo.doc.title || 'Evento', 80) });
    const message = data.answer !== 'not_going' && r.self_cat_name
      ? tx('Como "{categoria}". Se não for assim, abra o evento e responda — a sua resposta vale.', { categoria: texto(r.self_cat_name, 60) })
      : tx('Se não for assim, abra o evento e responda — a sua resposta vale.');
    const i18n = i18nDoAviso({ title, message });
    w.set(ctx.db.collection('notifications').doc(), {
      user_id: uid, title: textoDoAviso(title), message: textoDoAviso(message), ...(i18n ? { i18n } : {}),
      type: 'generic', link: `/clubes/${alvo.doc.club_id}/eventos/${alvo.id}`, read: false, archived: false,
      origin: 'server', created_at: ctx.Timestamp.fromMillis(ctx.now),
    });
  }
  w.set(ctx.db.collection('audit_logs').doc(), {
    log_number: Number(`${ctx.now}${Math.floor(Math.random() * 900 + 100)}`),
    action: 'event_answer_for', entity_type: 'club_event', entity_id: alvo.id,
    actor_uid: actor.uid, details: { user_id: uid, answer: data.answer, status: r.status, party: r.party.length },
    created_at: ctx.Timestamp.fromMillis(ctx.now),
  });
  await w.commit();
  return { status: r.status, party: r.party };
}

/**
 * Põe a pessoa no dia de jogo (numa transação): `member_uids` + `invited_uids`
 * — a passagem que deixa ler o dia e sair sozinha depois, pelo "Sair" de
 * sempre — e, com `jogar`, o participante, se ainda não há. `true` quando
 * entrou agora para jogar.
 */
async function noDia(ctx, gdId, uid, u, { jogar = true } = {}) {
  const gdRef = ctx.db.collection('game_days').doc(gdId);
  return ctx.db.runTransaction(async (tr) => {
    const gdSnap = await tr.get(gdRef);
    if (!gdSnap.exists) falha('failed-precondition', 'Este dia de jogo não existe mais.');
    const gd = gdSnap.data();
    if (gd.arena_id || gd.open_slot_id || gd.archived === true) falha('failed-precondition', NEUTRO);
    const ja = await participanteDe(ctx, gdId, uid, tr);
    const membros = Array.isArray(gd.member_uids) ? gd.member_uids : [];
    const convidados = Array.isArray(gd.invited_uids) ? gd.invited_uids : [];
    const patch = {};
    if (!membros.includes(uid)) patch.member_uids = [...membros, uid];
    if (!convidados.includes(uid) && gd.created_by !== uid) patch.invited_uids = [...convidados, uid];
    if (Object.keys(patch).length) tr.update(gdRef, { ...patch, updated_at: ctx.Timestamp.fromMillis(ctx.now) });
    if (ja || !jogar) return false;
    const pRef = gdRef.collection('participants').doc();
    // O mesmo formato de `buildGameDayParticipant` (o cliente): o sorteio lê estes campos.
    tr.set(pRef, {
      id: pRef.id,
      user_id: uid,
      name: nomeDe(u),
      photo_url: fotoDe(u) || null,
      source: 'joined',
      via_link: true,
      created_at: ctx.Timestamp.fromMillis(ctx.now),
      created_at_ms: ctx.now,
      // Dia de outro esporte: o nível do cadastro é do pickleball e não vale (docs/62 §5D).
      play_level: gd.sport ? null : (u.level || u.leveling_level || null),
      play_gender: generoDe(u),
      available_since: ctx.now,
      available_tie: Math.random(),
      skip_remaining: 0,
      partner_id: null,
      arena_court_id: null,
    });
    return true;
  });
}

async function respond(ctx, actor, data) {
  await exigeFlag(ctx);
  const aberto = await abrirLink(ctx, actor, data.token);
  if (!aberto) falha('failed-precondition', NEUTRO);
  const { ref, link, alvo } = aberto;
  const u = await perfil(ctx, actor.uid);
  const nome = nomeDe(u);

  if (alvo.kind === 'game_day') {
    // No dia de jogo, responder pelo link é ENTRAR; sair é pelo dia de jogo.
    if (data.answer !== 'going') falha('invalid-argument', 'Para sair, abra o dia de jogo e toque em "Sair".');
    const entrou = await noDia(ctx, alvo.id, actor.uid, u);
    if (entrou) {
      const b = ctx.db.batch();
      // Quem abriu o link antes já contou o uso na passagem.
      if (!alvo.canSee) b.update(ref, { uses: ctx.FieldValue.increment(1) });
      if (alvo.doc.created_by !== actor.uid) {
        aviso(ctx, b, alvo.doc.created_by, {
          title: tx('{nome} entrou pelo link de convite', { nome }),
          message: tx('No dia de jogo "{evento}".', { evento: alvo.title }),
          link: alvo.link,
        });
      }
      auditoria(ctx, b, actor, 'event_invite_link_joined', { target: alvo.key });
      await b.commit();
    }
    return { kind: 'game_day', joined: true, game_day_id: alvo.id };
  }

  if (alvo.kind === 'person_event') {
    // "Vou" / "Não vou": a mesma conta do botão da página (vagas numa transação).
    if (data.answer !== 'going' && data.answer !== 'not_going') falha('invalid-argument', 'Resposta inválida.');
    await darPassagem(ctx, aberto, actor.uid);
    // eslint-disable-next-line global-require
    const pe = require('./personEvents.js');
    const r = await pe.ACOES.pe_attend(ctx, actor, { id: alvo.id, going: data.answer === 'going' });
    return { kind: 'person_event', status: r.status, event_id: alvo.id };
  }

  if (!P.INVITE_LINK_ANSWERS.includes(data.answer)) falha('invalid-argument', 'Resposta inválida.');
  const antes = await ctx.db.collection('event_invites').doc(`${alvo.id}_${actor.uid}`).get();
  // A passagem (ou outro convite) já criou o convite sem resposta: esta é a 1ª resposta.
  const primeira = !antes.exists || antes.data().status === 'invited';
  // Prazo, acompanhantes e vagas: a mesma conta da resposta de quem é do clube (docs/59 §5).
  const r = await Seats.answerEvent(ctx, {
    eventId: alvo.id,
    clubId: alvo.doc.club_id,
    uid: actor.uid,
    answer: data.answer,
    party: data.party,
    selfCat: data.self_cat,
    perfil: { name: nome, photo: fotoDe(u) },
    extra: { source: 'link', invited_by: link.created_by },
  });
  if (r.novo) await ref.update({ uses: ctx.FieldValue.increment(1) });
  // Quem organiza fica sabendo de quem chegou pelo link (uma vez por pessoa, e não do "não vou" nem da fila).
  if (primeira && (r.status === 'going' || r.status === 'maybe')) {
    const b = ctx.db.batch();
    const orgs = (await organizerUids(ctx, alvo)).filter((x) => x !== actor.uid);
    orgs.forEach((o) => aviso(ctx, b, o, {
      title: data.answer === 'going'
        ? tx('{nome} confirmou presença pelo link', { nome })
        : tx('{nome} respondeu "talvez" pelo link', { nome }),
      message: tx('No evento "{evento}".', { evento: alvo.title }),
      link: `${alvo.link}?aba=participantes`,
    }));
    auditoria(ctx, b, actor, 'event_invite_link_answered', { target: alvo.key, answer: data.answer });
    await b.commit();
  }
  return { kind: 'club_event', status: r.status, party: r.party, event_id: alvo.id, club_id: alvo.doc.club_id || null };
}

/**
 * Responde a UMA data do evento: "vou" grava a presença da data e, se a data
 * é um dia de jogo, põe a pessoa nele; "não vou" grava só a presença (sair
 * do dia de jogo é o "Sair" de sempre). Serve ao link (`token`) e a quem já é
 * convidado e não é do clube (`id`): a regra não o deixa entrar no dia.
 */
async function dateJoin(ctx, actor, data) {
  let alvo;
  if (data.token) {
    // Só o LINK depende da flag. O convidado de fora do clube (chamado da
    // plataforma, pelo e-mail, administrador) responde à data por aqui com
    // ou sem ela: a regra não o deixa entrar no dia do clube (docs/59 §4.2).
    await exigeFlag(ctx);
    const aberto = await abrirLink(ctx, actor, data.token);
    if (!aberto) falha('failed-precondition', NEUTRO);
    // O link basta: quem chegou por ele vê o evento, esteja ou não na lista.
    if (await darPassagem(ctx, aberto, actor.uid)) aberto.alvo.canSee = true;
    alvo = aberto.alvo;
  } else {
    alvo = await resolveTarget(ctx, actor, { kind: 'club_event', id: data.id });
  }
  if (alvo.kind !== 'club_event') falha('invalid-argument', 'Este convite não tem datas.');
  if (!alvo.canSee) falha('permission-denied', 'Responda ao convite do evento primeiro.');
  const dateId = texto(data.dateId, 128);
  if (!dateId || dateId.includes('/')) falha('invalid-argument', 'Data inválida.');
  const dataSnap = await ctx.db.collection('club_events').doc(alvo.id).collection('dates').doc(dateId).get();
  if (!dataSnap.exists) falha('not-found', 'Esta data não existe mais.');
  const dt = dataSnap.data();
  const vai = data.join !== false;
  if (vai) {
    // Quem está na lista de espera ainda não tem lugar no evento (docs/59 §5).
    const meu = await ctx.db.collection('event_invites').doc(`${alvo.id}_${actor.uid}`).get();
    if (meu.exists && meu.data().status === 'waitlist') {
      falha('failed-precondition', 'Você está na lista de espera. Quando abrir um lugar, avisamos.');
    }
  }
  const u = await perfil(ctx, actor.uid);
  const rsvpRef = ctx.db.collection('club_events').doc(alvo.id).collection('date_rsvps').doc(`${dateId}_${actor.uid}`);
  await rsvpRef.set({
    event_id: alvo.id, date_id: dateId, user_id: actor.uid, user_name: nomeDe(u), user_photo: fotoDe(u),
    status: vai ? 'going' : 'not_going', updated_at: ctx.Timestamp.fromMillis(ctx.now),
  }, { merge: true });
  let joined = false;
  if (vai && dt.game_day_id) {
    await noDia(ctx, dt.game_day_id, actor.uid, u);
    joined = true;
  }
  return { date_id: dateId, rsvp: vai ? 'going' : 'not_going', joined, game_day_id: dt.game_day_id || null };
}

const ACOES = {
  link_get: linkGet, link_create: linkCreate, link_revoke: linkRevoke, respond, date_join: dateJoin,
  seats_get: seatsGet, seats_save: seatsSave, attend, attend_for: attendFor,
};

/** `peek` aceita quem não entrou (`actor` nulo); o resto exige conta. */
async function invite(ctx, actor, data = {}) {
  if (data.action === 'peek') return peek(ctx, actor, data);
  if (!actor) falha('unauthenticated', 'Entre na sua conta.');
  const fn = Object.hasOwn(ACOES, data.action) ? ACOES[data.action] : undefined;
  if (!fn) falha('invalid-argument', 'Ação desconhecida.');
  return fn(ctx, actor, data);
}

/** O evento ou o dia de jogo foi apagado: o link sai junto. */
async function cleanupLinks(ctx, key) {
  const docs = await linksDoAlvo(ctx, key);
  if (!docs.length) return 0;
  const b = ctx.db.batch();
  docs.forEach((d) => b.delete(d.ref));
  await b.commit();
  return docs.length;
}

module.exports = { invite, cleanupLinks, hashToken, LINKS };
