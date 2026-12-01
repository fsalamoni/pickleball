/**
 * MURAL DO EVENTO (flag `event_wall`, docs/59-EVENTOS.md §3).
 *
 * Fotos, textos, curtidas e comentários no evento de clube e no dia de jogo do
 * atleta/arena (o dia de jogo de clube usa o mural do evento). As coleções
 * `wall_posts`, `wall_comments` e `walls` NÃO têm regra — só esta função lê e
 * grava, e quem pode o quê vem de `eventTargets.resolveTarget` (as mesmas
 * permissões de quem lê o evento).
 *
 * Chamada `eventWall` (ações): `list`, `post`, `edit`, `remove`, `like`,
 * `unlike`, `comments`, `comment`, `comment_remove`, `pin`, `report`,
 * `restore`, `settings` e `mine` (a exportação de dados).
 *
 * A tela nunca recebe uid de ninguém: cada item diz só se é `mine`.
 */
const P = require('./eventWallPolicy.js');
const { resolveTarget, organizerUids } = require('./eventTargets.js');
const { tx, textoDoAviso, i18nDoAviso } = require('./avisoI18n.js');
const { FederationError } = require('./federations.js');

const POSTS = 'wall_posts';
const COMMENTS = 'wall_comments';
const WALLS = 'walls';
const LOTE = 400;

const falha = (code, msg) => { throw new FederationError(code, msg); };

async function flagLigada(ctx) {
  const s = await ctx.db.collection('platform_settings').doc('global').get();
  return Boolean(s.exists && (s.data().feature_flags || {}).event_wall === true);
}

async function autor(ctx, uid) {
  const s = await ctx.db.collection('users').doc(uid).get();
  const u = s.exists ? s.data() : {};
  return {
    author_name: String(u.platform_name || u.full_name || u.display_name || 'Atleta').slice(0, 80),
    author_photo: typeof u.photo_url === 'string' ? u.photo_url.slice(0, 1000) : '',
  };
}

function aviso(ctx, batch, userId, { title, message, link }) {
  if (!userId) return;
  const i18n = i18nDoAviso({ title, message });
  batch.set(ctx.db.collection('notifications').doc(), {
    user_id: userId, title: textoDoAviso(title), message: textoDoAviso(message), ...(i18n ? { i18n } : {}),
    type: 'generic', link, read: false, archived: false, origin: 'server', created_at: ctx.Timestamp.fromMillis(ctx.now),
  });
}

function auditoria(ctx, batch, actor, action, details) {
  batch.set(ctx.db.collection('audit_logs').doc(), {
    log_number: Number(`${ctx.now}${Math.floor(Math.random() * 900 + 100)}`),
    action, entity_type: 'wall_post', actor_uid: actor.uid, details, created_at: ctx.Timestamp.fromMillis(ctx.now),
  });
}

const linkDoMural = (alvo) => (alvo.kind === 'club_event' ? `${alvo.link}?aba=mural` : alvo.link);

async function ajustes(ctx, alvo) {
  const s = await ctx.db.collection(WALLS).doc(alvo.key).get();
  return P.normalizeWallSettings(s.exists ? s.data() : {});
}

/** Pode publicar: o mural está ligado e a pessoa organiza, ou participa num mural aberto a todos. */
const podePublicar = (alvo, cfg) => cfg.enabled && (alvo.canModerate || (alvo.participates && cfg.post_mode === 'all'));

async function contexto(ctx, actor, data) {
  if (!(await flagLigada(ctx))) falha('failed-precondition', 'O mural de eventos não está disponível.');
  const alvo = await resolveTarget(ctx, actor, { kind: data.kind, id: data.id });
  if (!alvo.canSee) falha('permission-denied', 'Você não tem acesso a este evento.');
  const cfg = await ajustes(ctx, alvo);
  // Mural desligado neste evento: só quem organiza chega (para ligá-lo ou ver o que já houve).
  if (!cfg.enabled && !alvo.canModerate) falha('failed-precondition', 'O mural deste evento está desligado.');
  return { alvo, cfg };
}

async function postDoMural(ctx, alvo, postId) {
  const ref = ctx.db.collection(POSTS).doc(String(postId || '-'));
  const s = await ref.get();
  if (!s.exists || s.data().wall !== alvo.key) falha('not-found', 'Publicação não encontrada.');
  return { ref, p: { id: s.id, ...s.data() } };
}

function paraTela(p, uid, mod) {
  const likes = Array.isArray(p.likes) ? p.likes : [];
  return {
    id: p.id,
    author_name: p.author_name || 'Atleta',
    author_photo: p.author_photo || '',
    mine: p.author_id === uid,
    text: p.text || '',
    photos: (p.photos || []).map((f) => f.url),
    like_count: likes.length,
    liked: likes.includes(uid),
    comment_count: p.comment_count || 0,
    pinned: Boolean(p.pinned),
    hidden: p.status === 'hidden',
    ...(mod ? { reports: (p.reported_by || []).length } : {}),
    created_ms: p.created_ms || 0,
    edited_ms: p.edited_ms || null,
  };
}

async function apagarFotos(ctx, fotos) {
  if (!ctx.bucket) return;
  await Promise.all((fotos || []).map(async (f) => {
    if (!f || typeof f.path !== 'string' || !f.path.startsWith('uploads/')) return;
    try { await ctx.bucket.file(f.path).delete({ ignoreNotFound: true }); } catch (err) { ctx.logger.warn('eventWall: foto não apagada', f.path); }
  }));
}

async function apagarEmLotes(ctx, refs) {
  for (let i = 0; i < refs.length; i += LOTE) {
    const b = ctx.db.batch();
    refs.slice(i, i + LOTE).forEach((r) => b.delete(r));
    // eslint-disable-next-line no-await-in-loop
    await b.commit();
  }
}

/* ------------------------------------------------------------ ações -- */

async function list(ctx, actor, data, { alvo, cfg }) {
  const snap = await ctx.db.collection(POSTS).where('wall', '==', alvo.key).get();
  const mod = alvo.canModerate;
  // Oculto (por denúncias ou por quem organiza): só quem organiza e o autor veem.
  const todos = P.sortWallPosts(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    .filter((p) => p.status !== 'hidden' || mod || p.author_id === actor.uid);
  // ponytail: lê o mural inteiro e pagina na memória; com milhares de posts por evento, trocar por orderBy + índice.
  const inicio = Math.max(0, Number(data.cursor) || 0);
  const pagina = todos.slice(inicio, inicio + P.WALL_PAGE);
  return {
    ok: true,
    title: alvo.title,
    can_post: podePublicar(alvo, cfg),
    can_comment: cfg.comments && alvo.participates,
    can_moderate: mod,
    settings: cfg,
    posts: pagina.map((p) => paraTela(p, actor.uid, mod)),
    next_cursor: inicio + P.WALL_PAGE < todos.length ? inicio + P.WALL_PAGE : null,
    total: todos.length,
  };
}

async function post(ctx, actor, data, { alvo, cfg }) {
  if (!podePublicar(alvo, cfg)) falha('permission-denied', cfg.post_mode === 'organizers' ? 'Neste mural só quem organiza publica.' : 'Só quem participa do evento publica no mural.');
  const v = P.validateWallPost({ text: data.text, photos: data.photos }, { uid: actor.uid, bucket: ctx.bucket && ctx.bucket.name });
  if (!v.ok) falha('invalid-argument', v.error);
  const ref = ctx.db.collection(POSTS).doc();
  const doc = {
    wall: alvo.key, target_kind: alvo.kind, target_id: alvo.id,
    author_id: actor.uid, ...(await autor(ctx, actor.uid)),
    text: v.value.text, photos: v.value.photos,
    likes: [], comment_count: 0, pinned: false, status: 'visible', reported_by: [],
    created_ms: ctx.now, edited_ms: null,
  };
  await ref.set(doc);
  return { ok: true, post: paraTela({ id: ref.id, ...doc }, actor.uid, alvo.canModerate) };
}

async function edit(ctx, actor, data, { alvo }) {
  const { ref, p } = await postDoMural(ctx, alvo, data.postId);
  if (p.author_id !== actor.uid) falha('permission-denied', 'Só quem publicou edita.');
  const v = P.validateWallPost({ text: data.text, photos: p.photos }, { uid: actor.uid, bucket: ctx.bucket && ctx.bucket.name });
  if (!v.ok) falha('invalid-argument', v.error);
  await ref.update({ text: v.value.text, edited_ms: ctx.now });
  return { ok: true };
}

async function remove(ctx, actor, data, { alvo }) {
  const { ref, p } = await postDoMural(ctx, alvo, data.postId);
  const dono = p.author_id === actor.uid;
  if (!dono && !alvo.canModerate) falha('permission-denied', 'Só quem publicou ou quem organiza apaga.');
  const coms = await ctx.db.collection(COMMENTS).where('post_id', '==', p.id).get();
  await apagarEmLotes(ctx, [ref, ...coms.docs.map((d) => d.ref)]);
  await apagarFotos(ctx, p.photos);
  if (!dono) {
    const b = ctx.db.batch();
    aviso(ctx, b, p.author_id, {
      title: tx('Uma publicação sua saiu do mural'),
      message: tx('Quem organiza "{evento}" removeu uma publicação sua do mural.', { evento: alvo.title }),
      link: linkDoMural(alvo),
    });
    auditoria(ctx, b, actor, 'wall_post_removed', { wall: alvo.key, post_id: p.id, author_id: p.author_id });
    await b.commit();
  }
  return { ok: true };
}

async function curtir(ctx, actor, data, { alvo }, quer) {
  const { ref } = await postDoMural(ctx, alvo, data.postId);
  return ctx.db.runTransaction(async (t) => {
    const s = await t.get(ref);
    const likes = Array.isArray(s.data().likes) ? s.data().likes : [];
    const tem = likes.includes(actor.uid);
    if (tem !== quer) t.update(ref, { likes: quer ? [...likes, actor.uid] : likes.filter((u) => u !== actor.uid) });
    return { ok: true, liked: quer, like_count: likes.length + (tem === quer ? 0 : (quer ? 1 : -1)) };
  });
}

async function comments(ctx, actor, data, { alvo }) {
  const { p } = await postDoMural(ctx, alvo, data.postId);
  if (p.status === 'hidden' && !alvo.canModerate && p.author_id !== actor.uid) falha('not-found', 'Publicação não encontrada.');
  const snap = await ctx.db.collection(COMMENTS).where('post_id', '==', p.id).get();
  const itens = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (a.created_ms || 0) - (b.created_ms || 0))
    .slice(0, 300)
    .map((c) => ({ id: c.id, author_name: c.author_name || 'Atleta', author_photo: c.author_photo || '', mine: c.author_id === actor.uid, text: c.text || '', created_ms: c.created_ms || 0 }));
  return { ok: true, comments: itens };
}

async function comment(ctx, actor, data, { alvo, cfg }) {
  if (!cfg.enabled) falha('failed-precondition', 'O mural deste evento está desligado.');
  if (!cfg.comments) falha('failed-precondition', 'Os comentários deste mural estão fechados.');
  if (!alvo.participates) falha('permission-denied', 'Só quem participa do evento comenta.');
  const { ref: postRef, p } = await postDoMural(ctx, alvo, data.postId);
  if (p.status === 'hidden') falha('failed-precondition', 'Esta publicação está oculta.');
  const v = P.validateWallComment(data.text);
  if (!v.ok) falha('invalid-argument', v.error);
  const ref = ctx.db.collection(COMMENTS).doc();
  const doc = { wall: alvo.key, post_id: p.id, author_id: actor.uid, ...(await autor(ctx, actor.uid)), text: v.value, created_ms: ctx.now };
  const b = ctx.db.batch();
  b.set(ref, doc);
  b.update(postRef, { comment_count: ctx.FieldValue.increment(1) });
  if (p.author_id !== actor.uid) {
    aviso(ctx, b, p.author_id, {
      title: tx('{nome} comentou sua publicação', { nome: doc.author_name }),
      message: tx('No mural de "{evento}".', { evento: alvo.title }),
      link: linkDoMural(alvo),
    });
  }
  await b.commit();
  return { ok: true, comment: { id: ref.id, author_name: doc.author_name, author_photo: doc.author_photo, mine: true, text: doc.text, created_ms: doc.created_ms } };
}

async function commentRemove(ctx, actor, data, { alvo }) {
  const ref = ctx.db.collection(COMMENTS).doc(String(data.commentId || '-'));
  const s = await ref.get();
  if (!s.exists || s.data().wall !== alvo.key) falha('not-found', 'Comentário não encontrado.');
  const c = s.data();
  if (c.author_id !== actor.uid && !alvo.canModerate) falha('permission-denied', 'Só quem escreveu ou quem organiza apaga.');
  const b = ctx.db.batch();
  b.delete(ref);
  const pai = await ctx.db.collection(POSTS).doc(c.post_id).get();
  if (pai.exists) b.update(pai.ref, { comment_count: ctx.FieldValue.increment(-1) });
  if (c.author_id !== actor.uid) auditoria(ctx, b, actor, 'wall_comment_removed', { wall: alvo.key, comment_id: s.id, author_id: c.author_id });
  await b.commit();
  return { ok: true };
}

function exigeModerador(alvo) {
  if (!alvo.canModerate) falha('permission-denied', 'Só quem organiza o evento faz isso.');
}

async function pin(ctx, actor, data, { alvo }) {
  exigeModerador(alvo);
  const { ref } = await postDoMural(ctx, alvo, data.postId);
  const fixar = data.pinned !== false;
  await ref.update({ pinned: fixar, pinned_ms: fixar ? ctx.now : null });
  return { ok: true, pinned: fixar };
}

async function report(ctx, actor, data, { alvo }) {
  const { ref, p } = await postDoMural(ctx, alvo, data.postId);
  if (p.author_id === actor.uid) falha('failed-precondition', 'Você não denuncia a própria publicação: apague-a.');
  const r = await ctx.db.runTransaction(async (t) => {
    const s = await t.get(ref);
    const atual = s.data();
    const por = Array.isArray(atual.reported_by) ? atual.reported_by : [];
    if (por.includes(actor.uid)) return { ok: true, already: true, hidden: atual.status === 'hidden', primeira: false };
    const novos = [...por, actor.uid];
    const ocultar = atual.status !== 'hidden' && novos.length >= P.WALL_REPORTS_TO_HIDE;
    t.update(ref, { reported_by: novos, ...(ocultar ? { status: 'hidden', hidden_by: 'reports', hidden_ms: ctx.now } : {}) });
    return { ok: true, hidden: ocultar || atual.status === 'hidden', primeira: por.length === 0 };
  });
  // Quem organiza fica sabendo uma vez por publicação (na primeira denúncia).
  if (r.primeira) {
    const quem = await organizerUids(ctx, alvo);
    const b = ctx.db.batch();
    quem.filter((u) => u !== actor.uid).forEach((u) => aviso(ctx, b, u, {
      title: tx('Publicação denunciada no mural'),
      message: tx('Alguém denunciou uma publicação no mural de "{evento}". Confira e decida.', { evento: alvo.title }),
      link: linkDoMural(alvo),
    }));
    await b.commit();
  }
  return { ok: true, hidden: r.hidden, already: Boolean(r.already) };
}

async function restore(ctx, actor, data, { alvo }) {
  exigeModerador(alvo);
  const { ref, p } = await postDoMural(ctx, alvo, data.postId);
  const b = ctx.db.batch();
  b.update(ref, { status: 'visible', hidden_by: null, hidden_ms: null, reported_by: [] });
  auditoria(ctx, b, actor, 'wall_post_restored', { wall: alvo.key, post_id: p.id });
  await b.commit();
  return { ok: true };
}

async function settings(ctx, actor, data, { alvo, cfg: atual }) {
  exigeModerador(alvo);
  // Só o que veio muda: ligar o mural não desfaz "quem publica" nem os comentários.
  const cfg = P.normalizeWallSettings({ ...atual, ...(data.settings || {}) });
  const b = ctx.db.batch();
  b.set(ctx.db.collection(WALLS).doc(alvo.key), { ...cfg, updated_ms: ctx.now, updated_by: actor.uid }, { merge: true });
  // O sinal público no documento (como o `finance_on`): a tela mostra o mural sem chamar o servidor.
  const col = alvo.kind === 'club_event' ? 'club_events' : 'game_days';
  b.set(ctx.db.collection(col).doc(alvo.id), { wall_on: cfg.enabled }, { merge: true });
  if (cfg.enabled !== atual.enabled) auditoria(ctx, b, actor, cfg.enabled ? 'wall_enabled' : 'wall_disabled', { wall: alvo.key });
  await b.commit();
  return { ok: true, settings: cfg };
}

/** Exportação de dados (LGPD): o que a pessoa escreveu em murais. Não pede a flag. */
async function mine(ctx, actor) {
  const [posts, coms] = await Promise.all([
    ctx.db.collection(POSTS).where('author_id', '==', actor.uid).get(),
    ctx.db.collection(COMMENTS).where('author_id', '==', actor.uid).get(),
  ]);
  return {
    ok: true,
    posts: posts.docs.map((d) => { const p = d.data(); return { id: d.id, wall: p.wall, text: p.text || '', photos: (p.photos || []).map((f) => f.url), likes: (p.likes || []).length, created_ms: p.created_ms || 0 }; }),
    comments: coms.docs.map((d) => { const c = d.data(); return { id: d.id, wall: c.wall, post_id: c.post_id, text: c.text || '', created_ms: c.created_ms || 0 }; }),
  };
}

const ACOES = {
  list, post, edit, remove, comments, comment, comment_remove: commentRemove, pin, report, restore, settings,
  like: (ctx, actor, data, c) => curtir(ctx, actor, data, c, true),
  unlike: (ctx, actor, data, c) => curtir(ctx, actor, data, c, false),
};

async function wall(ctx, actor, data = {}) {
  if (data.action === 'mine') return mine(ctx, actor);
  const fn = Object.hasOwn(ACOES, data.action) ? ACOES[data.action] : undefined;
  if (!fn) falha('invalid-argument', 'Ação desconhecida.');
  const c = await contexto(ctx, actor, data);
  return fn(ctx, actor, data, c);
}

/**
 * O evento ou o dia de jogo foi APAGADO: o mural vai junto (posts, comentários,
 * ajustes e as fotos). Chamado pelos gatilhos de `index.js`.
 */
async function cleanupWall(ctx, key) {
  const [posts, coms] = await Promise.all([
    ctx.db.collection(POSTS).where('wall', '==', key).get(),
    ctx.db.collection(COMMENTS).where('wall', '==', key).get(),
  ]);
  await apagarEmLotes(ctx, [...posts.docs.map((d) => d.ref), ...coms.docs.map((d) => d.ref), ctx.db.collection(WALLS).doc(key)]);
  for (const d of posts.docs) await apagarFotos(ctx, d.data().photos); // eslint-disable-line no-await-in-loop
  return { posts: posts.size, comments: coms.size };
}

module.exports = { wall, cleanupWall, POSTS, COMMENTS, WALLS };
