/**
 * VAGAS, ACOMPANHANTES E PRAZO DO EVENTO DE CLUBE (flag
 * `event_invite_links`, docs/59-EVENTOS.md §5).
 *
 * Quem organiza escolhe, em `event_settings/club_event_{id}` (SEM regra: só o
 * servidor lê e grava), quantas vagas o evento tem, quantos acompanhantes
 * cada pessoa leva e até quando dá para responder. A resposta continua sendo
 * o convite de sempre (`event_invites/{evento}_{uid}`), que ganha `party`
 * (os acompanhantes: categoria, adulto ou criança, se joga e quem é),
 * `self_cat`/`self_kind`/`self_plays` (a categoria da própria pessoa — §5.3)
 * e `queue_ms` (a ordem de chegada); `status: 'waitlist'` é a lista de espera.
 *
 * As categorias em que se confirma são as do financeiro do evento (flag e
 * financeiro ligados, com categorias); sem elas, as três de sempre (adulto
 * que joga, adulto que não joga, criança).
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

/** As categorias em que se confirma presença neste evento (docs/59 §5.3). */
async function categoriasDoEvento(ctx, eventId) {
  const [g, f] = await Promise.all([
    ctx.db.collection('platform_settings').doc('global').get(),
    ctx.db.collection('event_finance').doc(chave(eventId)).get(),
  ]);
  const ligado = g.exists && (g.data().feature_flags || {}).event_finance === true && f.exists && f.data().enabled === true;
  return S.attendCategories(ligado ? f.data().categories : null);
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
const nomeDaConta = (u) => String(u.platform_name || u.full_name || u.display_name || 'Atleta').replace(/\s+/g, ' ').trim().slice(0, 40) || 'Atleta';

/**
 * O acompanhante que é uma conta: ela existe, e o nome vem do cadastro (não
 * do que foi digitado). Devolve o grupo pronto para gravar.
 */
async function contasDoGrupo(ctx, party) {
  const out = [];
  for (const e of party) {
    if (!e.uid) { out.push(e); continue; }
    // eslint-disable-next-line no-await-in-loop
    const s = await ctx.db.collection('users').doc(e.uid).get();
    if (!s.exists) falha('not-found', 'Uma das pessoas do grupo não foi encontrada.');
    out.push({ ...e, name: nomeDaConta(s.data()) });
  }
  return out;
}

/**
 * Quem entrou agora no grupo de alguém (por conta) é avisado e, sem convite
 * ainda, recebe um — o mesmo `event_invites` de sempre, `source: 'party'`.
 */
async function avisarNovosDoGrupo(ctx, { eventId, clubId, host, hostName, antes, depois }) {
  const ja = new Set((antes || []).map((e) => e && e.uid).filter(Boolean));
  const novos = depois.filter((e) => e.uid && !ja.has(e.uid));
  if (!novos.length) return;
  const ev = await ctx.db.collection('club_events').doc(eventId).get();
  const titulo = ev.exists ? String(ev.data().title || '') : '';
  const link = ev.exists ? `/clubes/${ev.data().club_id}/eventos/${eventId}` : '/';
  const agora = ctx.Timestamp.fromMillis(ctx.now);
  const b = ctx.db.batch();
  for (const e of novos) {
    const ref = ctx.db.collection('event_invites').doc(`${eventId}_${e.uid}`);
    // eslint-disable-next-line no-await-in-loop
    const s = await ref.get();
    if (!s.exists) {
      // eslint-disable-next-line no-await-in-loop
      const u = await ctx.db.collection('users').doc(e.uid).get();
      const d = u.exists ? u.data() : {};
      b.set(ref, {
        id: ref.id, event_id: eventId, club_id: clubId || '', user_id: e.uid,
        user_name: nomeDaConta(d), user_photo: typeof d.photo_url === 'string' ? d.photo_url.slice(0, 1000) : '',
        status: 'invited', source: 'party', invited_by: host,
        created_at: agora, created_at_ms: ctx.now, updated_at: agora, updated_at_ms: ctx.now,
      });
    }
    aviso(ctx, b, e.uid, {
      title: tx('{nome} incluiu você no grupo para o evento "{evento}"', { nome: hostName, evento: titulo }),
      message: tx('Abra o evento para conferir. Se for responder por conta própria, a sua resposta vale.'),
      link,
    });
  }
  await b.commit();
}

/**
 * `byOrganizer` (`{ uid, name }`): quem organiza responde pela pessoa (ela
 * disse por fora). Não depende do prazo, mas respeita as vagas, e a resposta
 * leva `answered_by` — a próxima resposta da própria pessoa apaga a marca.
 */
async function answerEvent(ctx, { eventId, clubId, uid, answer, party, selfCat, perfil, extra = {}, byOrganizer = null }) {
  const aj = await lerAjustes(ctx, eventId);
  const cats = await categoriasDoEvento(ctx, eventId);
  const ref = ctx.db.collection('event_invites').doc(`${eventId}_${uid}`);
  const atualSnap = await ref.get();
  const atual = atualSnap.exists ? atualSnap.data() : null;
  const prazo = !byOrganizer && S.deadlinePassed(aj, ctx.now);
  if (answer !== 'not_going' && prazo && !(atual && S.WANTS_SEAT.includes(atual.status) && answer === 'going')) {
    falha('failed-precondition', 'O prazo para responder a este evento acabou.');
  }
  const p = S.normalizeParty(party === undefined ? (atual && atual.party) || [] : party, aj.companions_max, uid, cats);
  if (p.error) falha('invalid-argument', p.error);
  // Depois do prazo, quem já vai não aumenta o grupo.
  if (prazo && p.party.length > ((atual && atual.party) || []).length) {
    falha('failed-precondition', 'O prazo para responder a este evento acabou.');
  }
  p.party = await contasDoGrupo(ctx, p.party);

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
  let grupo = querLugar || answer === 'maybe' ? p.party : [];
  // O e-mail do acompanhante sem conta mora no servidor (docs/59 §5.1); no
  // convite fica só `has_email`.
  // eslint-disable-next-line global-require
  const comEmail = await require('./eventEmailInvites.js').syncPartyEmails(ctx, {
    eventId, clubId, host: uid, entries: grupo, emails: p.emails, keep: new Set(p.keep),
  });
  grupo = grupo.map((e) => (!e.uid && comEmail.has(e.id) ? { ...e, has_email: true } : e));
  const campos = {
    status,
    party: grupo,
    // A categoria da própria pessoa (sem escolha nova, a de antes continua).
    ...S.selfCategory(selfCat === undefined ? atual && atual.self_cat : selfCat, cats, atual || {}),
    queue_ms: queue,
    answered_by: byOrganizer ? byOrganizer.uid : null,
    answered_by_name: byOrganizer ? String(byOrganizer.name || '').slice(0, 80) : null,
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
  await avisarNovosDoGrupo(ctx, {
    eventId, clubId, host: uid, hostName: (atual && atual.user_name) || perfil.name || 'Alguém',
    antes: (atual && atual.party) || [], depois: campos.party,
  });
  // Quem saiu ou diminuiu o grupo libera lugar para a fila.
  if (aj.capacity && (jaQueria || querLugar)) await reconcile(ctx, eventId, aj);
  const catNome = (cats.find((c) => c.id === campos.self_cat) || {}).name || '';
  return { status, novo: !atual, party: campos.party, self_cat: campos.self_cat, self_cat_name: catNome };
}

/** Os ajustes e o retrato das vagas (para quem organiza e para a página do convite). */
async function seatsView(ctx, eventId, uid) {
  const aj = await lerAjustes(ctx, eventId);
  const lista = await convitesDo(ctx, eventId);
  const fila = lista.filter((e) => e.status === 'waitlist')
    .sort((a, b) => a.queue_ms - b.queue_ms || String(a.uid).localeCompare(String(b.uid)));
  const pos = uid ? fila.findIndex((e) => e.uid === uid) : -1;
  return {
    settings: aj, summary: S.seatSummary(lista, aj.capacity), position: pos >= 0 ? pos + 1 : null,
    categories: await categoriasDoEvento(ctx, eventId),
  };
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
  // Convite apagado (saiu pelo navegador, foi removido, conta excluída): o
  // e-mail dos acompanhantes dele sai junto.
  if (before && !after && before.event_id && (before.party || []).some((e) => e && e.has_email)) {
    // eslint-disable-next-line global-require
    await require('./eventEmailInvites.js').syncPartyEmails(ctx, { eventId: before.event_id, clubId: before.club_id, host: before.user_id, entries: [] });
  }
  if (!quer(before) && !quer(after)) return 0;
  const contas = (x) => ((x && x.party) || []).map((e) => e && e.uid).filter(Boolean).sort().join(',');
  if (quer(before) && quer(after) && before.status === after.status
    && S.seatsOf(before) === S.seatsOf(after) && contas(before) === contas(after) && Number(after.queue_ms)) return 0;
  const eventId = (after || before).event_id;
  if (!eventId) return 0;
  const aj = await lerAjustes(ctx, eventId);
  if (!aj.capacity) return 0;
  return reconcile(ctx, eventId, aj);
}

async function cleanupSettings(ctx, eventId) {
  await ctx.db.collection(SETTINGS).doc(chave(eventId)).delete();
}

module.exports = { SETTINGS, lerAjustes, categoriasDoEvento, reconcile, answerEvent, seatsView, saveSettings, onInviteWritten, cleanupSettings };
