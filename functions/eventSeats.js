/**
 * VAGAS, ACOMPANHANTES E PRAZO DO EVENTO DE CLUBE (flag
 * `event_invite_links`, docs/59-EVENTOS.md §5).
 *
 * Quem organiza escolhe, em `event_settings/club_event_{id}` (SEM regra: só o
 * servidor lê e grava), quantas vagas o evento tem, quantos acompanhantes
 * cada pessoa leva e até quando dá para responder. A resposta continua sendo
 * o convite de sempre (`event_invites/{evento}_{uid}`), que ganha `party`
 * (os acompanhantes: adulto ou criança, só o primeiro nome) e `queue_ms` (a
 * ordem de chegada); `status: 'waitlist'` é a lista de espera.
 *
 * Quem fica com a vaga é UMA conta (`allocateSeats`, régua com cópia na tela):
 * quem já está confirmado mantém o lugar e a fila ocupa o que sobra, na
 * ordem. Ela roda quando alguém responde por aqui (`answerEvent`), quando o
 * organizador muda as vagas e — porque as regras ainda deixam o navegador
 * gravar o convite — a cada escrita num convite (`onInviteWritten`). A conta é
 * determinística: rodar duas vezes dá o mesmo, então o gatilho que dispara
 * depois da própria escrita não muda nada.
 */
const S = require('./eventSeatsPolicy.js');
const { tx, textoDoAviso, i18nDoAviso } = require('./avisoI18n.js');
const { FederationError } = require('./federations.js');

const SETTINGS = 'event_settings';
const falha = (code, msg) => { throw new FederationError(code, msg); };
const chave = (eventId) => `club_event_${eventId}`;

async function lerAjustes(ctx, eventId) {
  const s = await ctx.db.collection(SETTINGS).doc(chave(eventId)).get();
  return S.normalizeSettings(s.exists ? s.data() : {});
}

/** Os convites do evento como a régua os lê. */
async function convitesDo(ctx, eventId) {
  const r = await ctx.db.collection('event_invites').where('event_id', '==', eventId).get();
  return r.docs.map((d) => {
    const x = d.data();
    return {
      ref: d.ref,
      doc: x,
      uid: x.user_id,
      status: x.status,
      party: Array.isArray(x.party) ? x.party : [],
      queue_ms: Number(x.queue_ms) || Number(x.updated_at_ms) || Number(x.created_at_ms) || ctx.now,
    };
  });
}

function aviso(ctx, w, userId, { title, message, link }) {
  const i18n = i18nDoAviso({ title, message });
  w.set(ctx.db.collection('notifications').doc(), {
    user_id: userId, title: textoDoAviso(title), message: textoDoAviso(message), ...(i18n ? { i18n } : {}),
    type: 'generic', link, read: false, archived: false, origin: 'server', created_at: ctx.Timestamp.fromMillis(ctx.now),
  });
}

/**
 * Refaz quem fica com as vagas e grava só o que mudou. Quem sai da fila e
 * quem volta para ela (as vagas diminuíram) é avisado.
 */
async function reconcile(ctx, eventId, settings) {
  const aj = settings || await lerAjustes(ctx, eventId);
  const lista = await convitesDo(ctx, eventId);
  const novo = S.allocateSeats(lista, aj.capacity);
  const ev = await ctx.db.collection('club_events').doc(eventId).get();
  const titulo = ev.exists ? String(ev.data().title || '') : '';
  const link = ev.exists ? `/clubes/${ev.data().club_id}/eventos/${eventId}` : '/';
  const b = ctx.db.batch();
  let mudou = 0;
  for (const e of lista) {
    const st = novo[e.uid];
    if (!st) continue;
    const patch = {};
    if (st !== e.status) patch.status = st;
    if (!Number(e.doc.queue_ms)) patch.queue_ms = e.queue_ms;
    if (!Object.keys(patch).length) continue;
    b.update(e.ref, { ...patch, updated_at: ctx.Timestamp.fromMillis(ctx.now), updated_at_ms: ctx.now });
    mudou += 1;
    if (patch.status === 'going' && e.status === 'waitlist') {
      aviso(ctx, b, e.uid, {
        title: tx('Abriu uma vaga: você está confirmado'),
        message: tx('No evento "{evento}". Se não puder ir, responda "Não vou" para liberar o lugar.', { evento: titulo }),
        link,
      });
    } else if (patch.status === 'waitlist' && e.status === 'going') {
      aviso(ctx, b, e.uid, {
        title: tx('Você está na lista de espera'),
        message: tx('As vagas do evento "{evento}" mudaram. Avisamos quando abrir um lugar.', { evento: titulo }),
        link,
      });
    }
  }
  if (mudou) await b.commit();
  return mudou;
}

/**
 * A resposta de uma pessoa ao evento, conferida: prazo, acompanhantes e vaga.
 * `extra` traz o que só o link grava (`source`, `invited_by`) e o perfil.
 * Devolve `{ status, novo }` — `novo` quando o convite nasceu agora.
 */
async function answerEvent(ctx, { eventId, clubId, uid, answer, party, perfil, extra = {} }) {
  const aj = await lerAjustes(ctx, eventId);
  const ref = ctx.db.collection('event_invites').doc(`${eventId}_${uid}`);
  const atualSnap = await ref.get();
  const atual = atualSnap.exists ? atualSnap.data() : null;
  if (answer !== 'not_going' && S.deadlinePassed(aj, ctx.now) && !(atual && S.WANTS_SEAT.includes(atual.status) && answer === 'going')) {
    falha('failed-precondition', 'O prazo para responder a este evento acabou.');
  }
  const p = S.normalizeParty(party === undefined ? (atual && atual.party) || [] : party, aj.companions_max);
  if (p.error) falha('invalid-argument', p.error);
  // Depois do prazo, quem já vai não aumenta o grupo.
  if (S.deadlinePassed(aj, ctx.now) && p.party.length > ((atual && atual.party) || []).length) {
    falha('failed-precondition', 'O prazo para responder a este evento acabou.');
  }

  let status = answer;
  const querLugar = answer === 'going';
  const jaQueria = Boolean(atual && S.WANTS_SEAT.includes(atual.status));
  const queue = querLugar ? (jaQueria && Number(atual.queue_ms) ? Number(atual.queue_ms) : ctx.now) : null;
  if (querLugar && aj.capacity) {
    const lista = (await convitesDo(ctx, eventId)).filter((e) => e.uid !== uid);
    const eu = { uid, status: jaQueria ? atual.status : 'waitlist', party: p.party, queue_ms: queue };
    status = S.allocateSeats([...lista, eu], aj.capacity)[uid];
    if (status === 'waitlist' && atual && atual.status === 'going') {
      falha('failed-precondition', 'Não há vaga para mais acompanhantes. Tire alguém ou fale com quem organiza.');
    }
  }

  const agora = ctx.Timestamp.fromMillis(ctx.now);
  const campos = {
    status,
    party: querLugar || answer === 'maybe' ? p.party : [],
    queue_ms: queue,
    updated_at: agora,
    updated_at_ms: ctx.now,
  };
  if (atual) {
    await ref.update(campos);
  } else {
    await ref.set({
      id: ref.id,
      event_id: eventId,
      club_id: clubId || '',
      user_id: uid,
      user_name: perfil.name || '',
      user_photo: perfil.photo || '',
      created_at: agora,
      created_at_ms: ctx.now,
      ...extra,
      ...campos,
    });
  }
  // Quem saiu ou diminuiu o grupo libera lugar para a fila.
  if (aj.capacity && (jaQueria || querLugar)) await reconcile(ctx, eventId, aj);
  return { status, novo: !atual, party: campos.party };
}

/** Os ajustes e o retrato das vagas (para quem organiza e para a página do convite). */
async function seatsView(ctx, eventId, uid) {
  const aj = await lerAjustes(ctx, eventId);
  const lista = await convitesDo(ctx, eventId);
  const fila = lista.filter((e) => e.status === 'waitlist')
    .sort((a, b) => a.queue_ms - b.queue_ms || String(a.uid).localeCompare(String(b.uid)));
  const pos = uid ? fila.findIndex((e) => e.uid === uid) : -1;
  return { settings: aj, summary: S.seatSummary(lista, aj.capacity), position: pos >= 0 ? pos + 1 : null };
}

async function saveSettings(ctx, actor, eventId, data) {
  const pedido = S.normalizeSettings(data);
  // Valor fora da régua é erro, não "sem limite" calado.
  if (data.capacity != null && data.capacity !== '' && !pedido.capacity) falha('invalid-argument', 'Vagas: de 1 a 2.000.');
  const doc = { ...pedido, updated_ms: ctx.now, updated_by: actor.uid };
  await ctx.db.collection(SETTINGS).doc(chave(eventId)).set(doc);
  await ctx.db.collection('audit_logs').add({
    log_number: Number(`${ctx.now}${Math.floor(Math.random() * 900 + 100)}`),
    action: 'event_seats_settings_saved', entity_type: 'club_event', entity_id: eventId,
    actor_uid: actor.uid, details: pedido, created_at: ctx.Timestamp.fromMillis(ctx.now),
  });
  await reconcile(ctx, eventId, pedido);
  return seatsView(ctx, eventId);
}

/**
 * Gatilho de `event_invites/{id}`: o convite mudou de um jeito que mexe nas
 * vagas (entrou, saiu, mudou o grupo)? Refaz a conta, se o evento tem limite.
 */
async function onInviteWritten(ctx, before, after) {
  const quer = (x) => Boolean(x && S.WANTS_SEAT.includes(x.status));
  if (!quer(before) && !quer(after)) return 0;
  if (quer(before) && quer(after) && before.status === after.status
    && S.seatsOf(before) === S.seatsOf(after) && Number(after.queue_ms)) return 0;
  const eventId = (after || before).event_id;
  if (!eventId) return 0;
  const aj = await lerAjustes(ctx, eventId);
  if (!aj.capacity) return 0;
  return reconcile(ctx, eventId, aj);
}

async function cleanupSettings(ctx, eventId) {
  await ctx.db.collection(SETTINGS).doc(chave(eventId)).delete();
}

module.exports = { SETTINGS, lerAjustes, reconcile, answerEvent, seatsView, saveSettings, onInviteWritten, cleanupSettings };
