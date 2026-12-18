/**
 * O REGULAMENTO do torneio (docs/26 §28, flag `tournament_regulation`) pela
 * callable `eventManage` (ações `reg_*`). Só o servidor grava:
 *
 *  - `tournament_regulations/{torneio}` (sem regra): o rascunho — origem
 *    (gerado · texto externo · PDF), regras do dia, textos editados, seções
 *    próprias, quem aprova — e o que espera aprovação (`pending`, congelado).
 *  - `tournament_regulation_versions/{torneio}_v{n}` (sem regra): cada versão
 *    publicada, como foi aprovada, com SHA-256, motivo, o que mudou e as erratas.
 *  - Storage `torneio-regulamento-oficial/{torneio}/v{n}.json` (e `.pdf`): a
 *    cópia pública, com link de leitura; `torneio-regulamento/{uid}/` é a
 *    pasta de envio do PDF (só quem enviou lê; o servidor copia e apaga).
 *  - `tournaments.regulation_public`: o espelho que a página lê (versão,
 *    data, link, SHA-256, erratas). Nunca o rascunho.
 *
 * Quem mexe no rascunho e envia para aprovação: quem organiza o torneio e a
 * equipe com a área `regulation`. Quem aprova: quem organiza; a aprovação de
 * quem é DONO (quem criou, admin da plataforma) é sempre exigida, e com
 * `require_second` também a de outra pessoa que organiza. Errata, só quem
 * organiza. Publicado não se edita: errata ou nova versão (com motivo, e os
 * inscritos são avisados).
 */
const crypto = require('node:crypto');
const { resolveTarget, podeArea, organizerUids, inscritosDoTorneio } = require('./eventTargets.js');
const { FederationError } = require('./federations.js');
const { tx, textoDoAviso, i18nDoAviso } = require('./avisoI18n.js');
const P = require('./tournamentRegulationPolicy.js');

const DRAFTS = 'tournament_regulations';
const VERSIONS = 'tournament_regulation_versions';
const falha = (code, msg) => { throw new FederationError(code, msg); };

async function acesso(ctx, actor, data) {
  if (!actor || !actor.uid) falha('unauthenticated', 'Entre na sua conta.');
  const s = await ctx.db.collection('platform_settings').doc('global').get();
  const flags = (s.exists && s.data().feature_flags) || {};
  if (flags.tournament_regulation !== true) falha('failed-precondition', 'O regulamento do torneio não está disponível.');
  const alvo = await resolveTarget(ctx, actor, { kind: 'tournament', id: data && data.id }, ['tournament']);
  if (!podeArea(alvo, 'regulation')) falha('permission-denied', 'Só quem organiza o torneio cuida do regulamento.');
  return alvo;
}

async function lerRascunho(ctx, id) {
  const s = await ctx.db.collection(DRAFTS).doc(id).get();
  return s.exists ? s.data() : null;
}

async function lerVersao(ctx, id, n) {
  if (!(n > 0)) return null;
  const s = await ctx.db.collection(VERSIONS).doc(`${id}_v${n}`).get();
  return s.exists ? s.data() : null;
}

async function nomeDe(ctx, uid) {
  const s = await ctx.db.collection('users').doc(uid).get();
  if (!s.exists) return 'Conta removida';
  const u = s.data();
  return String(u.platform_name || u.full_name || u.display_name || 'Atleta').replace(/\s+/g, ' ').trim().slice(0, 80);
}

function auditar(ctx, w, actor, alvo, action, details) {
  w.set(ctx.db.collection('audit_logs').doc(), {
    log_number: Number(`${ctx.now}${Math.floor(Math.random() * 900 + 100)}`),
    action, entity_type: 'tournament', entity_id: alvo.id, actor_uid: actor.uid, details, created_at: ctx.Timestamp.fromMillis(ctx.now),
  });
}

/** Aviso do servidor a uma lista de pessoas (falha aqui nunca desfaz o que foi gravado). */
async function avisar(ctx, uids, { title, message, link }) {
  const lista = [...new Set(uids.filter(Boolean))];
  try {
    const i18n = i18nDoAviso({ title, message });
    for (let i = 0; i < lista.length; i += 400) {
      const w = ctx.db.batch();
      lista.slice(i, i + 400).forEach((u) => w.set(ctx.db.collection('notifications').doc(), {
        user_id: u, title: textoDoAviso(title), message: textoDoAviso(message), ...(i18n ? { i18n } : {}),
        type: 'generic', link, read: false, archived: false, origin: 'server',
        created_at: ctx.Timestamp.fromMillis(ctx.now),
      }));
      // eslint-disable-next-line no-await-in-loop
      await w.commit();
    }
    return lista.length;
  } catch {
    return -1;
  }
}

const linkGestao = (alvo) => `/torneios/${alvo.id}/gerenciar?secao=regulamento`;
const linkFederacao = (fedId) => `/federacoes/${fedId}/gerir?aba=chancelas`;

/** Torneio chancelado: a equipe de competições da federação também aprova (D2, docs/26 §28.3). */
const federacaoQueAprova = (t) => (t && t.federation_id && t.federation_sanction && t.federation_sanction.status === 'approved' ? String(t.federation_id) : null);

/** Quem na federação aprova: competições ou admin, com o mandato valendo. */
async function equipeDaFederacao(ctx, fedId) {
  const F = require('./federations.js');
  const [a, b] = await Promise.all([F.staffIds(ctx, fedId, 'competitions'), F.staffIds(ctx, fedId, 'admin')]);
  return [...new Set([...a, ...b])];
}

/** Falta só a federação: avisa a equipe de competições dela. */
async function avisarFederacao(ctx, alvo, fedId, approvals, requireSecond) {
  if (!fedId || approvals.some((a) => a.federation === true) || !P.approvalsComplete(approvals, requireSecond)) return;
  await avisar(ctx, await equipeDaFederacao(ctx, fedId), {
    title: tx('Regulamento para aprovar'),
    message: tx('O regulamento do torneio chancelado "{torneio}" espera a aprovação da federação.', { torneio: alvo.title }),
    link: linkFederacao(fedId),
  });
}
const linkPublico = (alvo) => `/torneios/${alvo.id}/regulamento`;

function pendenteParaTela(p) {
  if (!p || typeof p.content_json !== 'string') return null;
  const { content_json: json, ...resto } = p;
  return { ...resto, content: JSON.parse(json) };
}

/** O que a tela recebe: o rascunho, a versão em vigor e o resumo das anteriores. */
function vista(rascunho, versoes, alvo) {
  const lista = versoes.sort((a, b) => b.version - a.version);
  return {
    ok: true,
    draft: rascunho ? { ...rascunho, pending: pendenteParaTela(rascunho.pending) } : null,
    current: lista[0] || null,
    versions: lista.map(({ content: _c, ...resto }) => resto),
    me: { approve: alvo.canModerate, owner: alvo.owner },
    federation: federacaoQueAprova(alvo.doc) ? daFederacao(alvo.doc, rascunho) : null,
  };
}

/** A federação que aprova junto; `waiting`: a organização já aprovou e falta só ela. */
function daFederacao(t, rascunho) {
  const approvals = (rascunho && Array.isArray(rascunho.approvals)) ? rascunho.approvals : [];
  const pendente = Boolean(rascunho && rascunho.status === 'pending' && rascunho.pending);
  return {
    id: String(t.federation_id),
    name: String(t.federation_sanction.federation_acronym || t.federation_sanction.federation_name || '').slice(0, 120),
    approved: approvals.some((a) => a.federation === true),
    waiting: pendente && !approvals.some((a) => a.federation === true) && P.approvalsComplete(approvals, rascunho.require_second === true),
  };
}

async function get(ctx, actor, data) {
  const alvo = await acesso(ctx, actor, data);
  const [rascunho, snap] = await Promise.all([
    lerRascunho(ctx, alvo.id),
    ctx.db.collection(VERSIONS).where('tournament_id', '==', alvo.id).get(),
  ]);
  const versoes = snap.docs.map((d) => d.data());
  // Os nomes saem na LEITURA: nada guarda nome, só o uid (conta excluída vira "Conta removida").
  const uids = new Set([rascunho?.pending?.by, rascunho?.return_by, ...(rascunho?.approvals || []).map((a) => a.uid)]);
  versoes.forEach((v) => { uids.add(v.submitted_by); (v.approved_by || []).forEach((a) => uids.add(a.uid)); (v.errata || []).forEach((e) => uids.add(e.by)); });
  const lista = [...uids].filter((u) => typeof u === 'string' && u).slice(0, 60);
  const nomes = Object.fromEntries(await Promise.all(lista.map(async (u) => [u, await nomeDe(ctx, u)])));
  return { ...vista(rascunho, versoes, alvo), names: nomes };
}

/** O arquivo NOVO só pode ser da pasta de quem salva (o já usado pode ficar). */
function exigeDono(arquivo, actor, anterior) {
  if (!arquivo) return;
  if (anterior && anterior.path === arquivo.path) return;
  if (!arquivo.path.startsWith(`${P.UPLOAD_PREFIX}${actor.uid}/`)) falha('permission-denied', 'Este arquivo não foi enviado por você. Envie de novo.');
}

async function save(ctx, actor, data) {
  const alvo = await acesso(ctx, actor, data);
  const r = P.normalizeDraft(data.draft, { generateId: (i) => `c${ctx.now.toString(36)}${i}` });
  if (r.error) falha('invalid-argument', r.error);
  const atual = (await lerRascunho(ctx, alvo.id)) || {};
  exigeDono(r.value.external_file, actor, atual.external_file);
  const w = ctx.db.batch();
  w.set(ctx.db.collection(DRAFTS).doc(alvo.id), {
    ...r.value,
    tournament_id: alvo.id,
    // Mexeu no rascunho: o que esperava aprovação volta a ser rascunho.
    status: atual.current_version ? 'editing' : 'draft',
    pending: ctx.FieldValue.delete(), approvals: [], return_note: '',
    current_version: atual.current_version || 0,
    updated_ms: ctx.now, updated_by: actor.uid,
  }, { merge: true });
  auditar(ctx, w, actor, alvo, 'tournament_regulation_saved', { origin: r.value.origin });
  await w.commit();
  // O PDF trocado que ninguém vai usar sai da pasta de envio.
  const velho = atual.external_file && atual.external_file.path;
  if (ctx.bucket && velho && velho.startsWith(P.UPLOAD_PREFIX) && velho !== (r.value.external_file || {}).path) {
    await ctx.bucket.file(velho).delete().catch(() => {});
  }
  return get(ctx, actor, data);
}

/** Congela o que a tela montou como "o que vai ser aprovado". */
async function congelar(ctx, actor, alvo, rascunho, data) {
  if (!rascunho) falha('failed-precondition', 'Salve o rascunho antes.');
  const r = P.normalizeContent(data.content, rascunho.origin || 'generated');
  if (r.error) falha('invalid-argument', r.error);
  const reason = String(data.reason == null ? '' : data.reason).replace(/\s+/g, ' ').trim().slice(0, P.LIMITS.note);
  if (rascunho.current_version && reason.length < 3) falha('invalid-argument', 'Diga o motivo da nova versão.');
  const content_json = JSON.stringify(r.value);
  return {
    content_json, sha256: P.contentHash(content_json), reason,
    by: actor.uid, at_ms: ctx.now,
  };
}

async function submit(ctx, actor, data) {
  const alvo = await acesso(ctx, actor, data);
  const rascunho = await lerRascunho(ctx, alvo.id);
  const pending = await congelar(ctx, actor, alvo, rascunho, data);
  const w = ctx.db.batch();
  w.set(ctx.db.collection(DRAFTS).doc(alvo.id), { pending, approvals: [], status: 'pending', return_note: '', updated_ms: ctx.now, updated_by: actor.uid }, { merge: true });
  auditar(ctx, w, actor, alvo, 'tournament_regulation_submitted', { sha256: pending.sha256 });
  await w.commit();
  const quem = (await organizerUids(ctx, alvo)).filter((u) => u !== actor.uid);
  await avisar(ctx, quem, {
    title: tx('Regulamento para aprovar'),
    message: tx('O regulamento do torneio "{torneio}" espera a sua aprovação.', { torneio: alvo.title }),
    link: linkGestao(alvo),
  });
  return get(ctx, actor, data);
}

const urlPublica = (bucket, path, token) => `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(path)}?alt=media&token=${token}`;

function sha256Arquivo(file) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    file.createReadStream().on('data', (c) => h.update(c)).on('end', () => resolve(h.digest('hex'))).on('error', reject);
  });
}

/** O PDF vai para a pasta oficial, conferido pelo que o STORAGE diz, com SHA-256 e link. */
async function oficializarPdf(ctx, alvo, arquivo, n) {
  if (!ctx.bucket) falha('unavailable', 'Arquivos indisponíveis no momento. Tente de novo.');
  const origem = ctx.bucket.file(arquivo.path);
  const [meta] = await origem.getMetadata().catch(() => [null]);
  if (!meta) falha('failed-precondition', 'O PDF não chegou ao servidor. Envie de novo.');
  const size = Number(meta.size) || 0;
  if (meta.contentType !== 'application/pdf' || !(size > 0) || size > P.LIMITS.pdfBytes) falha('failed-precondition', 'O arquivo precisa ser um PDF de até 10 MB.');
  const dest = `${P.OFFICIAL_PREFIX}${alvo.id}/v${n}.pdf`;
  const destino = ctx.bucket.file(dest);
  await origem.copy(destino);
  const token = crypto.randomUUID();
  await destino.setMetadata({
    contentType: 'application/pdf', cacheControl: 'public, max-age=31536000, immutable',
    contentDisposition: `inline; filename*=UTF-8''${encodeURIComponent(arquivo.name || 'regulamento.pdf')}`,
    metadata: { firebaseStorageDownloadTokens: token },
  });
  const hash = await sha256Arquivo(destino);
  if (arquivo.path.startsWith(P.UPLOAD_PREFIX)) await origem.delete().catch(() => {});
  return { name: arquivo.name, size, path: dest, sha256: hash, url: urlPublica(ctx.bucket, dest, token) };
}

/** Grava a versão n: a cópia pública, o documento da versão, o rascunho e o espelho. */
async function publicar(ctx, actor, alvo, rascunho, approvals) {
  if (!ctx.bucket) falha('unavailable', 'Arquivos indisponíveis no momento. Tente de novo.');
  const n = (rascunho.current_version || 0) + 1;
  const pend = rascunho.pending;
  const content = JSON.parse(pend.content_json);
  if (content.origin === 'external_pdf') content.file = await oficializarPdf(ctx, alvo, rascunho.external_file, n);
  const json = JSON.stringify(content);
  const sha256 = P.contentHash(json);
  const path = `${P.OFFICIAL_PREFIX}${alvo.id}/v${n}.json`;
  const token = crypto.randomUUID();
  await ctx.bucket.file(path).save(json, {
    contentType: 'application/json; charset=utf-8', resumable: false,
    metadata: { cacheControl: 'public, max-age=31536000, immutable', metadata: { firebaseStorageDownloadTokens: token } },
  });
  const url = urlPublica(ctx.bucket, path, token);
  const anterior = await lerVersao(ctx, alvo.id, n - 1);
  const changes = P.changesBetween(anterior && anterior.content, content);
  const versao = {
    tournament_id: alvo.id, version: n, origin: content.origin, content, sha256, url,
    ...(content.file ? { file: content.file } : {}),
    reason: pend.reason || '', changes,
    submitted_by: pend.by, approved_by: approvals.map(({ uid, at_ms }) => ({ uid, at_ms })),
    published_by: actor.uid, published_ms: ctx.now, errata: [],
  };
  await ctx.db.runTransaction(async (t) => {
    const ref = ctx.db.collection(DRAFTS).doc(alvo.id);
    const agora = await t.get(ref);
    const d = agora.exists ? agora.data() : {};
    if ((d.current_version || 0) !== n - 1 || !d.pending || d.pending.sha256 !== pend.sha256) falha('aborted', 'O regulamento mudou enquanto você aprovava. Confira de novo.');
    t.set(ctx.db.collection(VERSIONS).doc(`${alvo.id}_v${n}`), versao);
    t.set(ref, {
      status: 'published', current_version: n, pending: ctx.FieldValue.delete(), approvals: [], return_note: '',
      ...(content.file ? { external_file: { path: content.file.path, name: content.file.name, size: content.file.size } } : {}),
      updated_ms: ctx.now, updated_by: actor.uid,
    }, { merge: true });
    // `update` troca o espelho INTEIRO: nada da versão anterior (o PDF dela) sobra.
    t.update(ctx.db.collection('tournaments').doc(alvo.id), {
      regulation_public: {
        version: n, published_ms: ctx.now, url, sha256, origin: content.origin,
        ...(content.file ? { file_url: content.file.url, file_sha256: content.file.sha256 } : {}),
        errata: [],
        // A impressão de cada seção gerada e as regras do dia: o Painel compara
        // com a configuração de agora e avisa quando ela mudou (docs/26 §28.2).
        fingerprints: impressoes(content),
        day_rules: P.normalizeDayRules(rascunho.day_rules).value || {},
      },
    });
  });
  const w = ctx.db.batch();
  auditar(ctx, w, actor, alvo, 'tournament_regulation_published', { version: n, sha256 });
  await w.commit();
  if (n > 1) {
    const inscritos = (await inscritosDoTorneio(ctx, alvo.id)).map((x) => x.user_id).filter((u) => u !== actor.uid);
    await avisar(ctx, inscritos, {
      title: tx('Regulamento atualizado'),
      message: tx('O regulamento do torneio "{torneio}" tem uma nova versão ({versao}): {motivo}', { torneio: alvo.title, versao: String(n), motivo: versao.reason }),
      link: linkPublico(alvo),
    });
  }
  return n;
}

async function approve(ctx, actor, data) {
  const alvo = await acesso(ctx, actor, data);
  if (!alvo.canModerate) falha('permission-denied', 'Só quem organiza o torneio aprova o regulamento.');
  let rascunho = await lerRascunho(ctx, alvo.id);
  // Quem organiza sozinho: "Aprovar e publicar" num passo — congela agora.
  if (rascunho && rascunho.status !== 'pending' && data.content) {
    rascunho = { ...rascunho, pending: await congelar(ctx, actor, alvo, rascunho, data), approvals: [] };
  } else if (!rascunho || rascunho.status !== 'pending' || !rascunho.pending) {
    falha('failed-precondition', 'Não há regulamento esperando aprovação.');
  } else if (data.sha256 !== rascunho.pending.sha256) {
    falha('aborted', 'O regulamento mudou desde que você abriu. Confira de novo.');
  }
  if (rascunho.origin !== 'generated' && data.checked !== true) {
    falha('failed-precondition', 'Confira os itens que a plataforma calcula antes de aprovar.');
  }
  const approvals = Array.isArray(rascunho.approvals) ? rascunho.approvals : [];
  if (approvals.some((a) => a.uid === actor.uid && a.federation !== true)) falha('failed-precondition', 'Você já aprovou. Falta a aprovação de outra pessoa.');
  const todas = [...approvals, { uid: actor.uid, owner: alvo.owner === true, at_ms: ctx.now }];
  const fedId = federacaoQueAprova(alvo.doc);
  if (P.approvalsComplete(todas, rascunho.require_second === true, Boolean(fedId))) {
    if (!rascunho.status || rascunho.status !== 'pending') {
      // O passo único: o pending ainda não está gravado — grava antes de publicar.
      await ctx.db.collection(DRAFTS).doc(alvo.id).set({ pending: rascunho.pending, approvals: [], status: 'pending' }, { merge: true });
    }
    const n = await publicar(ctx, actor, alvo, rascunho, todas);
    return { ...(await get(ctx, actor, data)), published: n };
  }
  const w = ctx.db.batch();
  w.set(ctx.db.collection(DRAFTS).doc(alvo.id), { pending: rascunho.pending, approvals: todas, status: 'pending', updated_ms: ctx.now }, { merge: true });
  auditar(ctx, w, actor, alvo, 'tournament_regulation_approved', { sha256: rascunho.pending.sha256 });
  await w.commit();
  if (P.approvalsComplete(todas, rascunho.require_second === true)) {
    // A organização já aprovou: falta só a federação.
    await avisarFederacao(ctx, alvo, fedId, todas, rascunho.require_second === true);
  } else {
    const quem = (await organizerUids(ctx, alvo)).filter((u) => u !== actor.uid);
    await avisar(ctx, quem, {
      title: tx('Regulamento para aprovar'),
      message: tx('O regulamento do torneio "{torneio}" espera a sua aprovação.', { torneio: alvo.title }),
      link: linkGestao(alvo),
    });
  }
  return get(ctx, actor, data);
}

/* ------------------------------------------------ a federação (torneio chancelado) -- */

/**
 * A equipe de competições (ou admin) da federação que chancelou: confere a
 * flag do regulamento, a permissão NESTA federação e que o torneio é dela e
 * está chancelado. Devolve o torneio como `alvo` (id, título, documento).
 */
async function acessoFederacao(ctx, actor, data, { tournament = true } = {}) {
  if (!actor || !actor.uid) falha('unauthenticated', 'Entre na sua conta.');
  const s = await ctx.db.collection('platform_settings').doc('global').get();
  const flags = (s.exists && s.data().feature_flags) || {};
  if (flags.tournament_regulation !== true || flags.federations !== true) falha('failed-precondition', 'O regulamento do torneio não está disponível.');
  const fedId = String(data && data.federationId || '').slice(0, 80);
  if (!fedId) falha('invalid-argument', 'Informe a federação.');
  const perms = await require('./federations.js').staffPerms(ctx, fedId, actor);
  if (!perms.includes('competitions') && !perms.includes('admin')) falha('permission-denied', 'Só a equipe de competições da federação aprova o regulamento.');
  if (!tournament) return { fedId };
  const id = String(data.id || '').slice(0, 80);
  const snap = id ? await ctx.db.collection('tournaments').doc(id).get() : null;
  const t = snap && snap.exists ? snap.data() : null;
  if (!t || federacaoQueAprova(t) !== fedId) falha('not-found', 'Este torneio não está chancelado por esta federação.');
  return { fedId, alvo: { kind: 'tournament', id, doc: t, title: String(t.name || 'Torneio').slice(0, 80) } };
}

/** O que espera a federação: os torneios chancelados com regulamento em aprovação. */
async function fedList(ctx, actor, data) {
  const { fedId } = await acessoFederacao(ctx, actor, data, { tournament: false });
  const snap = await ctx.db.collection('tournaments').where('federation_id', '==', fedId).get();
  const chancelados = snap.docs.filter((d) => federacaoQueAprova(d.data()) === fedId);
  const itens = await Promise.all(chancelados.map(async (d) => {
    const r = await lerRascunho(ctx, d.id);
    if (!r || r.status !== 'pending' || !r.pending) return null;
    const approvals = Array.isArray(r.approvals) ? r.approvals : [];
    return {
      id: d.id, name: String(d.data().name || 'Torneio').slice(0, 120),
      pending: pendenteParaTela(r.pending),
      organizer_done: P.approvalsComplete(approvals, r.require_second === true),
      federation_done: approvals.some((a) => a.federation === true),
      current_version: r.current_version || 0,
    };
  }));
  return { ok: true, items: itens.filter(Boolean).sort((a, b) => (a.pending.at_ms || 0) - (b.pending.at_ms || 0)) };
}

async function fedApprove(ctx, actor, data) {
  const { fedId, alvo } = await acessoFederacao(ctx, actor, data);
  const rascunho = await lerRascunho(ctx, alvo.id);
  if (!rascunho || rascunho.status !== 'pending' || !rascunho.pending) falha('failed-precondition', 'Não há regulamento esperando aprovação.');
  if (data.sha256 !== rascunho.pending.sha256) falha('aborted', 'O regulamento mudou desde que você abriu. Confira de novo.');
  const approvals = Array.isArray(rascunho.approvals) ? rascunho.approvals : [];
  if (approvals.some((a) => a.federation === true)) falha('failed-precondition', 'A federação já aprovou este regulamento.');
  const todas = [...approvals, { uid: actor.uid, federation: true, at_ms: ctx.now }];
  if (P.approvalsComplete(todas, rascunho.require_second === true, true)) {
    const n = await publicar(ctx, actor, alvo, rascunho, todas);
    return { ...(await fedList(ctx, actor, { federationId: fedId })), published: n };
  }
  const w = ctx.db.batch();
  w.set(ctx.db.collection(DRAFTS).doc(alvo.id), { approvals: todas, updated_ms: ctx.now }, { merge: true });
  auditar(ctx, w, actor, alvo, 'tournament_regulation_approved', { sha256: rascunho.pending.sha256, federation_id: fedId });
  await w.commit();
  await avisar(ctx, await organizerUids(ctx, alvo), {
    title: tx('Regulamento para aprovar'),
    message: tx('A federação aprovou o regulamento do torneio "{torneio}". Falta a aprovação de quem organiza.', { torneio: alvo.title }),
    link: linkGestao(alvo),
  });
  return fedList(ctx, actor, { federationId: fedId });
}

/**
 * O PDF próprio que espera aprovação: ainda está na pasta de quem enviou (o
 * Storage não deixa a federação ler), então vai pela resposta, até 7 MB.
 */
async function fedFile(ctx, actor, data) {
  const { alvo } = await acessoFederacao(ctx, actor, data);
  const rascunho = await lerRascunho(ctx, alvo.id);
  const arq = rascunho && rascunho.status === 'pending' && rascunho.origin === 'external_pdf' ? rascunho.external_file : null;
  if (!arq || !arq.path || !ctx.bucket) falha('not-found', 'Não há PDF esperando aprovação.');
  const file = ctx.bucket.file(arq.path);
  const [meta] = await file.getMetadata().catch(() => [null]);
  if (!meta) falha('not-found', 'O arquivo não foi encontrado.');
  if (Number(meta.size) > 7 * 1024 * 1024) falha('failed-precondition', 'O PDF é grande demais para abrir aqui. Peça uma cópia à organização do torneio.');
  const partes = await new Promise((resolve, reject) => {
    const lista = [];
    file.createReadStream().on('data', (c) => lista.push(c)).on('end', () => resolve(lista)).on('error', reject);
  });
  return { ok: true, name: String(arq.name || 'regulamento.pdf').slice(0, 120), base64: Buffer.concat(partes).toString('base64') };
}

async function fedReturn(ctx, actor, data) {
  const { fedId, alvo } = await acessoFederacao(ctx, actor, data);
  const rascunho = await lerRascunho(ctx, alvo.id);
  if (!rascunho || rascunho.status !== 'pending') falha('failed-precondition', 'Não há regulamento esperando aprovação.');
  const note = String(data.note == null ? '' : data.note).replace(/\s+/g, ' ').trim().slice(0, P.LIMITS.note);
  if (note.length < 3) falha('invalid-argument', 'Diga o que precisa mudar.');
  const w = ctx.db.batch();
  w.set(ctx.db.collection(DRAFTS).doc(alvo.id), {
    status: 'returned', return_note: note, return_by: actor.uid, return_federation: true, approvals: [],
    pending: ctx.FieldValue.delete(), updated_ms: ctx.now,
  }, { merge: true });
  auditar(ctx, w, actor, alvo, 'tournament_regulation_returned', { federation_id: fedId });
  await w.commit();
  await avisar(ctx, await organizerUids(ctx, alvo), {
    title: tx('Regulamento devolvido'),
    message: tx('A federação devolveu o regulamento do torneio "{torneio}" com um pedido de ajuste: {nota}', { torneio: alvo.title, nota: note }),
    link: linkGestao(alvo),
  });
  return fedList(ctx, actor, { federationId: fedId });
}

async function giveBack(ctx, actor, data) {
  const alvo = await acesso(ctx, actor, data);
  if (!alvo.canModerate) falha('permission-denied', 'Só quem organiza o torneio aprova o regulamento.');
  const rascunho = await lerRascunho(ctx, alvo.id);
  if (!rascunho || rascunho.status !== 'pending') falha('failed-precondition', 'Não há regulamento esperando aprovação.');
  const note = String(data.note == null ? '' : data.note).replace(/\s+/g, ' ').trim().slice(0, P.LIMITS.note);
  if (note.length < 3) falha('invalid-argument', 'Diga o que precisa mudar.');
  const w = ctx.db.batch();
  w.set(ctx.db.collection(DRAFTS).doc(alvo.id), {
    status: 'returned', return_note: note, return_by: actor.uid, return_federation: false, approvals: [],
    pending: ctx.FieldValue.delete(), updated_ms: ctx.now,
  }, { merge: true });
  auditar(ctx, w, actor, alvo, 'tournament_regulation_returned', {});
  await w.commit();
  if (rascunho.pending && rascunho.pending.by !== actor.uid) {
    await avisar(ctx, [rascunho.pending.by], {
      title: tx('Regulamento devolvido'),
      message: tx('O regulamento do torneio "{torneio}" voltou com um pedido de ajuste: {nota}', { torneio: alvo.title, nota: note }),
      link: linkGestao(alvo),
    });
  }
  return get(ctx, actor, data);
}

async function errata(ctx, actor, data) {
  const alvo = await acesso(ctx, actor, data);
  if (!alvo.canModerate) falha('permission-denied', 'Só quem organiza o torneio publica errata.');
  const rascunho = await lerRascunho(ctx, alvo.id);
  const n = rascunho && rascunho.current_version;
  const versao = await lerVersao(ctx, alvo.id, n);
  if (!versao) falha('failed-precondition', 'Publique o regulamento antes.');
  const ids = (versao.content.sections || []).map((s) => s.id);
  const r = P.normalizeErrata(data.errata, ids);
  if (r.error) falha('invalid-argument', r.error);
  if ((versao.errata || []).length >= P.LIMITS.errata) falha('resource-exhausted', 'Erratas demais nesta versão: publique uma nova versão.');
  const item = { id: `e${ctx.now.toString(36)}`, ...r.value, at_ms: ctx.now, by: actor.uid };
  const lista = [...(versao.errata || []), item];
  const w = ctx.db.batch();
  w.set(ctx.db.collection(VERSIONS).doc(`${alvo.id}_v${n}`), { errata: lista }, { merge: true });
  w.set(ctx.db.collection('tournaments').doc(alvo.id), {
    regulation_public: { errata: lista.map(({ text, reason, section_id, at_ms }) => ({ text, reason, section_id, at_ms })) },
  }, { merge: true });
  auditar(ctx, w, actor, alvo, 'tournament_regulation_errata', { version: n });
  await w.commit();
  const inscritos = (await inscritosDoTorneio(ctx, alvo.id)).map((x) => x.user_id).filter((u) => u !== actor.uid);
  await avisar(ctx, inscritos, {
    title: tx('Errata no regulamento'),
    message: tx('O regulamento do torneio "{torneio}" recebeu uma errata: {motivo}', { torneio: alvo.title, motivo: r.value.reason }),
    link: linkPublico(alvo),
  });
  return get(ctx, actor, data);
}

/** O torneio foi apagado: o regulamento e as cópias vão junto. */
/** `id:impressão` de cada seção gerada (as próprias não têm de onde vir). */
function impressoes(content) {
  if (!content || content.origin !== 'generated') return [];
  return (content.sections || []).filter((x) => !x.custom && x.fingerprint).map((x) => `${x.id}:${x.fingerprint}`);
}

/**
 * A página PÚBLICA do regulamento (docs/26 §28.2), sem conta: quem tem o link
 * do torneio lê o regulamento como lê o torneio. Mesma porta da regra do
 * `tournaments` (rascunho e arquivado não). Nenhum uid sai daqui.
 */
async function publicView(ctx, data = {}) {
  const nada = { found: false };
  const id = String((data && data.id) || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
  if (!id) return nada;
  const [g, t] = await Promise.all([
    ctx.db.collection('platform_settings').doc('global').get(),
    ctx.db.collection('tournaments').doc(id).get(),
  ]);
  if (!g.exists || (g.data().feature_flags || {}).tournament_regulation !== true) return nada;
  if (!t.exists) return nada;
  const tor = t.data();
  if (tor.status === 'draft' || tor.archived === true) return nada;
  const atual = Number(tor.regulation_public && tor.regulation_public.version) || 0;
  if (!atual) return nada;
  const snap = await ctx.db.collection(VERSIONS).where('tournament_id', '==', id).get();
  const versoes = snap.docs.map((d) => d.data()).filter((v) => v.version <= atual).sort((a, b) => b.version - a.version);
  const pedida = Number(data.version) || atual;
  const v = versoes.find((x) => x.version === pedida);
  if (!v) return nada;
  const errata = (x) => (x.errata || []).map(({ text, reason, section_id: sec, at_ms: at }) => ({ text, reason, section_id: sec || '', at_ms: at }));
  return {
    found: true,
    tournament: { id, name: String(tor.name || '') },
    current_version: atual,
    version: v.version,
    published_ms: v.published_ms,
    origin: v.origin,
    content: v.content,
    sha256: v.sha256,
    url: v.url,
    ...(v.file ? { file: { url: v.file.url, sha256: v.file.sha256, name: v.file.name } } : {}),
    reason: v.reason || '',
    changes: v.changes || [],
    errata: errata(v),
    history: versoes.map((x) => ({
      version: x.version, published_ms: x.published_ms, reason: x.reason || '', sha256: x.sha256,
      changes: x.changes || [], errata: (x.errata || []).length,
    })),
  };
}

async function cleanupRegulation(ctx, tournamentId) {
  const id = String(tournamentId);
  const snap = await ctx.db.collection(VERSIONS).where('tournament_id', '==', id).get();
  const w = ctx.db.batch();
  snap.docs.forEach((d) => w.delete(d.ref));
  w.delete(ctx.db.collection(DRAFTS).doc(id));
  await w.commit();
  if (ctx.bucket) await ctx.bucket.deleteFiles({ prefix: `${P.OFFICIAL_PREFIX}${id}/` }).catch(() => {});
}

const ACOES = {
  reg_get: get,
  reg_save: save,
  reg_submit: submit,
  reg_approve: approve,
  reg_return: giveBack,
  reg_errata: errata,
  reg_fed_list: fedList,
  reg_fed_approve: fedApprove,
  reg_fed_return: fedReturn,
  reg_fed_file: fedFile,
};

module.exports = { ACOES, cleanupRegulation, publicView };
