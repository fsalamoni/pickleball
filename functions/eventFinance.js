/**
 * FINANCEIRO DO EVENTO (flag `event_finance`, docs/59 §6) — o servidor é o
 * único escritor. `event_finance/{alvo}` (os ajustes) e `event_dues/{id}` (a
 * participação de cada pessoa) NÃO têm regra: o `firestore.rules` está no teto
 * e o dinheiro não pode depender do navegador.
 *
 * Quem pode: quem ORGANIZA o evento (`resolveTarget().canModerate`) liga,
 * configura e nomeia tesoureiros; organização + tesoureiros lançam e estornam
 * pagamentos, dispensam, cancelam e montam a participação de alguém; quem
 * participa escolhe a própria categoria, vê o Pix e informa "Já paguei" (nunca
 * se marca como pago). A régua das contas é `eventFinancePolicy.js`.
 */
const P = require('./eventFinancePolicy.js');
const { resolveTarget, organizerUids } = require('./eventTargets.js');
const { tx, textoDoAviso, i18nDoAviso } = require('./avisoI18n.js');
const { FederationError } = require('./federations.js');

const SETTINGS = 'event_finance';
const DUES = 'event_dues';
const PROOF_MAX_BYTES = 5 * 1024 * 1024;
const MOTIVO_MIN = 3;

const falha = (code, msg) => { throw new FederationError(code, msg); };
const texto = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);

async function flagLigada(ctx) {
  const s = await ctx.db.collection('platform_settings').doc('global').get();
  return Boolean(s.exists && (s.data().feature_flags || {}).event_finance === true);
}

async function nomeDe(ctx, uid) {
  if (!uid) return '';
  const s = await ctx.db.collection('users').doc(uid).get();
  const u = s.exists ? s.data() : {};
  return texto(u.platform_name || u.full_name || u.display_name || 'Atleta', 80);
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
    action, entity_type: 'event_finance', actor_uid: actor.uid, details, created_at: ctx.Timestamp.fromMillis(ctx.now),
  });
}

const linkDoFinanceiro = (alvo) => (alvo.kind === 'club_event' ? `${alvo.link}?aba=financeiro` : alvo.link);

async function lerAjustes(ctx, alvo) {
  const s = await ctx.db.collection(SETTINGS).doc(alvo.key).get();
  if (!s.exists) return { enabled: false, categories: [], extras: [], treasurers: [], transparency: 'staff', pay_by_ms: null, pix_key: '', receiver_name: '', city: '', instructions: '' };
  const r = P.normalizeFinance({ ...s.data(), enabled: false });
  return { ...r.settings, enabled: s.data().enabled === true };
}

async function contexto(ctx, actor, data) {
  if (!actor || !actor.uid) falha('unauthenticated', 'Entre na sua conta.');
  if (!(await flagLigada(ctx))) falha('failed-precondition', 'O financeiro de eventos não está disponível.');
  const alvo = await resolveTarget(ctx, actor, { kind: data.kind, id: data.id });
  const cfg = await lerAjustes(ctx, alvo);
  const staff = alvo.canModerate || cfg.treasurers.includes(actor.uid);
  if (!alvo.canSee && !staff) falha('permission-denied', 'Você não tem acesso a este evento.');
  return { alvo, cfg, staff };
}

const dueId = (alvo, quem) => `${alvo.key}__${quem}`;

async function lerDue(ctx, alvo, id) {
  const ref = ctx.db.collection(DUES).doc(String(id || '-'));
  const s = await ref.get();
  if (!s.exists || s.data().target_key !== alvo.key) falha('not-found', 'Participação não encontrada.');
  return { ref, due: { id: s.id, ...s.data() } };
}

/** O que a tela recebe de uma participação (sem caminho de arquivo). */
function paraTela(d, cfg, now) {
  return {
    id: d.id,
    payer_name: d.payer_name || 'Participante',
    has_account: Boolean(d.payer_uid),
    lines: d.lines || [],
    extras: d.extras || [],
    adjust_cents: d.adjust_cents || 0,
    adjust_reason: d.adjust_reason || '',
    payments: (d.payments || []).map((p) => ({
      id: p.id, amount_cents: p.amount_cents, method: p.method, note: p.note || '', at_ms: p.at_ms, by_name: p.by_name || '',
      reverted_ms: p.reverted_ms || null, reverted_reason: p.reverted_reason || '',
    })),
    declared_ms: d.declared_ms || null,
    declared_note: d.declared_note || '',
    has_proof: Boolean(d.declared_proof && d.declared_proof.path),
    waived: Boolean(d.waived), waived_reason: d.waived_reason || '',
    cancelled: Boolean(d.cancelled), cancelled_reason: d.cancelled_reason || '',
    status: P.dueStatus(d),
    amount_cents: P.dueAmount(d),
    paid_cents: P.paidCents(d),
    balance_cents: P.dueBalance(d),
    overdue: P.dueOverdue(d, cfg, now),
    created_ms: d.created_ms || 0,
  };
}

/** Grava a participação com a situação e os valores DERIVADOS (consulta e planilha leem sem refazer). */
function comDerivados(d) {
  return { ...d, status: P.dueStatus(d), amount_cents: P.dueAmount(d), paid_cents: P.paidCents(d) };
}

async function staffUids(ctx, alvo, cfg) {
  return [...new Set([...(await organizerUids(ctx, alvo)), ...cfg.treasurers])];
}

/* ------------------------------------------------------------ ações -- */

async function get(ctx, actor, data, { alvo, cfg, staff }) {
  const meu = await ctx.db.collection(DUES).doc(dueId(alvo, actor.uid)).get();
  const base = {
    ok: true,
    role: { staff, organizer: alvo.canModerate, participates: Boolean(alvo.participates) },
    my: meu.exists ? paraTela({ id: meu.id, ...meu.data() }, cfg, ctx.now) : null,
  };
  if (!cfg.enabled && !alvo.canModerate) return { ...base, settings: { enabled: false } };
  const publico = {
    enabled: cfg.enabled, pix_key: cfg.pix_key, receiver_name: cfg.receiver_name || texto(alvo.title, 25), city: cfg.city,
    instructions: cfg.instructions, categories: cfg.categories, extras: cfg.extras, pay_by_ms: cfg.pay_by_ms, transparency: cfg.transparency,
  };
  if (!staff) {
    if (cfg.transparency !== 'participants') return { ...base, settings: publico };
    const todos = await ctx.db.collection(DUES).where('target_key', '==', alvo.key).get();
    const s = P.financeSummary(todos.docs.map((d) => d.data()), cfg, ctx.now);
    return { ...base, settings: publico, summary: { people: s.people, expected_cents: s.expected_cents, received_cents: s.received_cents } };
  }
  const todos = await ctx.db.collection(DUES).where('target_key', '==', alvo.key).get();
  const dues = P.sortDues(todos.docs.map((d) => ({ id: d.id, ...d.data() })));
  const tesoureiros = await Promise.all(cfg.treasurers.map(async (uid) => ({ uid, name: await nomeDe(ctx, uid) })));
  return {
    ...base,
    settings: { ...publico, treasurers: cfg.treasurers },
    treasurers: tesoureiros,
    dues: dues.map((d) => paraTela(d, cfg, ctx.now)),
    summary: P.financeSummary(dues, cfg, ctx.now),
  };
}

async function save(ctx, actor, data, { alvo }) {
  if (!alvo.canModerate) falha('permission-denied', 'Só quem organiza o evento configura o financeiro.');
  const r = P.normalizeFinance(data.settings || {});
  if (r.error) falha('invalid-argument', r.error);
  const batch = ctx.db.batch();
  batch.set(ctx.db.collection(SETTINGS).doc(alvo.key), {
    ...r.settings, target_kind: alvo.kind, target_id: alvo.id, updated_ms: ctx.now, updated_by: actor.uid,
  });
  // O sinal público no documento do evento: a tela mostra a aba sem chamar o servidor.
  const col = alvo.kind === 'club_event' ? 'club_events' : 'game_days';
  batch.set(ctx.db.collection(col).doc(alvo.id), { finance_on: r.settings.enabled }, { merge: true });
  auditoria(ctx, batch, actor, 'event_finance_saved', {
    target: alvo.key, enabled: r.settings.enabled, categories: r.settings.categories.length, extras: r.settings.extras.length, treasurers: r.settings.treasurers.length,
  });
  await batch.commit();
  return { ok: true, settings: r.settings };
}

/** Quem participa escolhe a PRÓPRIA participação (categorias e extras). */
async function choose(ctx, actor, data, { alvo, cfg }) {
  if (!cfg.enabled) falha('failed-precondition', 'Este evento não usa o financeiro.');
  if (!alvo.participates) falha('permission-denied', 'Só quem participa do evento escolhe a participação.');
  const sel = P.normalizeSelection(cfg, data);
  if (sel.error) falha('invalid-argument', sel.error);
  const ref = ctx.db.collection(DUES).doc(dueId(alvo, actor.uid));
  const s = await ref.get();
  const atual = s.exists ? s.data() : null;
  if (atual && (atual.waived || atual.cancelled)) falha('failed-precondition', 'Esta participação foi dispensada ou cancelada. Fale com quem organiza.');
  const d = comDerivados({
    ...(atual || {
      target_key: alvo.key, target_kind: alvo.kind, target_id: alvo.id, payer_uid: actor.uid,
      payer_name: await nomeDe(ctx, actor.uid), payments: [], adjust_cents: 0, adjust_reason: '', created_ms: ctx.now,
    }),
    lines: sel.lines, extras: sel.extras, updated_ms: ctx.now,
  });
  await ref.set(d);
  return { ok: true, due: paraTela({ id: ref.id, ...d }, cfg, ctx.now) };
}

const PROOF_RE = (uid) => new RegExp(`^uploads/${uid.replace(/[^A-Za-z0-9_-]/g, '')}/private/evento/[A-Za-z0-9_-]+\\.(pdf|jpg|jpeg|png|webp)$`);

/** "Já paguei": só informa (com comprovante opcional). Quem confirma é a organização. */
async function declare(ctx, actor, data, { alvo, cfg }) {
  const { ref, due } = await lerDue(ctx, alvo, dueId(alvo, actor.uid));
  const st = P.dueStatus(due);
  if (![P.DUE_STATUS.OPEN, P.DUE_STATUS.PARTIAL, P.DUE_STATUS.DECLARED].includes(st)) falha('failed-precondition', 'Não há nada a pagar nesta participação.');
  const patch = { declared_ms: ctx.now, declared_note: texto(data.note, 300), updated_ms: ctx.now };
  if (data.proof) {
    const path = String(data.proof.path || '');
    if (!PROOF_RE(actor.uid).test(path)) falha('invalid-argument', 'Comprovante inválido.');
    patch.declared_proof = { path, name: texto(data.proof.name, 120) };
  }
  const d = comDerivados({ ...due, ...patch });
  const batch = ctx.db.batch();
  batch.set(ref, d);
  if (st !== P.DUE_STATUS.DECLARED) {
    (await staffUids(ctx, alvo, cfg)).filter((u) => u !== actor.uid).forEach((u) => aviso(ctx, batch, u, {
      title: tx('Pagamento informado no evento "{evento}"', { evento: alvo.title }),
      message: tx('{nome} informou que pagou. Confira e confirme no financeiro do evento.', { nome: due.payer_name || 'Alguém' }),
      link: linkDoFinanceiro(alvo),
    }));
  }
  await batch.commit();
  return { ok: true, due: paraTela(d, cfg, ctx.now) };
}

/** O comprovante: quem pagou e a organização. A organização abrindo fica na auditoria. */
async function proof(ctx, actor, data, { alvo, staff }) {
  const { due } = await lerDue(ctx, alvo, data.dueId);
  const dono = due.payer_uid === actor.uid;
  if (!dono && !staff) falha('permission-denied', 'Só a organização do evento vê os comprovantes.');
  const path = String((due.declared_proof && due.declared_proof.path) || '');
  if (!path) falha('not-found', 'Esta participação não tem comprovante.');
  if (!due.payer_uid || !PROOF_RE(due.payer_uid).test(path)) falha('failed-precondition', 'Comprovante inválido.');
  if (!ctx.bucket) falha('unavailable', 'Arquivos indisponíveis no momento.');
  const file = ctx.bucket.file(path);
  const [meta] = await file.getMetadata().catch(() => [null]);
  if (!meta) falha('not-found', 'O arquivo não está mais no servidor.');
  if (Number(meta.size) > PROOF_MAX_BYTES) falha('failed-precondition', 'Arquivo maior que o permitido.');
  const [bytes] = await file.download();
  if (!dono) {
    const batch = ctx.db.batch();
    auditoria(ctx, batch, actor, 'event_finance_proof_view', { target: alvo.key, due_id: due.id });
    await batch.commit();
  }
  return { ok: true, contentType: meta.contentType || 'application/octet-stream', base64: Buffer.from(bytes).toString('base64'), name: (due.declared_proof && due.declared_proof.name) || '' };
}

function exigeStaff(staff) {
  if (!staff) falha('permission-denied', 'Só a organização e os tesoureiros do evento fazem isto.');
}

const motivo = (v) => {
  const m = texto(v, 200);
  if (m.length < MOTIVO_MIN) falha('invalid-argument', 'Escreva o motivo.');
  return m;
};

/** A organização monta (ou corrige) a participação de alguém — com conta ou só o nome. */
async function staffSet(ctx, actor, data, { alvo, cfg, staff }) {
  exigeStaff(staff);
  const sel = P.normalizeSelection(cfg, data);
  if (sel.error) falha('invalid-argument', sel.error);
  const ajuste = Math.trunc(Number(data.adjust_cents) || 0);
  if (Math.abs(ajuste) > P.PRICE_MAX_CENTS) falha('invalid-argument', 'Ajuste inválido.');
  const razao = ajuste ? motivo(data.adjust_reason) : '';
  let ref;
  let atual = null;
  if (data.dueId) {
    const r = await lerDue(ctx, alvo, data.dueId);
    ref = r.ref;
    atual = r.due;
  } else {
    const uid = data.payer_uid ? String(data.payer_uid).slice(0, 128) : '';
    const nome = uid ? await nomeDe(ctx, uid) : texto(data.payer_name, 80);
    if (!nome) falha('invalid-argument', 'Diga quem é.');
    ref = ctx.db.collection(DUES).doc(uid ? dueId(alvo, uid) : dueId(alvo, `g${ctx.now.toString(36)}${Math.random().toString(36).slice(2, 7)}`));
    const s = await ref.get();
    if (s.exists) atual = { id: s.id, ...s.data() };
    else {
      atual = {
        target_key: alvo.key, target_kind: alvo.kind, target_id: alvo.id, payer_uid: uid || null, payer_name: nome,
        payments: [], created_ms: ctx.now, created_by: actor.uid,
      };
    }
  }
  const { id: _id, ...resto } = atual;
  const d = comDerivados({ ...resto, lines: sel.lines, extras: sel.extras, adjust_cents: ajuste, adjust_reason: razao, updated_ms: ctx.now });
  const batch = ctx.db.batch();
  batch.set(ref, d);
  auditoria(ctx, batch, actor, 'event_finance_due_set', { target: alvo.key, due_id: ref.id, amount_cents: d.amount_cents, adjust_cents: ajuste });
  await batch.commit();
  return { ok: true, due: paraTela({ id: ref.id, ...d }, cfg, ctx.now) };
}

/** Registra um pagamento recebido (Pix, dinheiro, cartão, transferência; parcial vale). */
async function pay(ctx, actor, data, { alvo, cfg, staff }) {
  exigeStaff(staff);
  const { ref, due } = await lerDue(ctx, alvo, data.dueId);
  if (due.waived || due.cancelled) falha('failed-precondition', 'Reabra a participação antes de registrar um pagamento.');
  const valor = Math.trunc(Number(data.amount_cents));
  if (!(valor > 0 && valor <= P.PRICE_MAX_CENTS)) falha('invalid-argument', 'Valor inválido.');
  if (!P.PAY_METHODS.includes(data.method)) falha('invalid-argument', 'Forma de pagamento inválida.');
  const pagamento = {
    id: `p${ctx.now.toString(36)}${Math.random().toString(36).slice(2, 6)}`, amount_cents: valor, method: data.method,
    note: texto(data.note, 200), at_ms: ctx.now, by: actor.uid, by_name: await nomeDe(ctx, actor.uid),
  };
  const { id: _id, ...resto } = due;
  const d = comDerivados({ ...resto, payments: [...(due.payments || []), pagamento], updated_ms: ctx.now });
  const batch = ctx.db.batch();
  batch.set(ref, d);
  auditoria(ctx, batch, actor, 'event_finance_payment', { target: alvo.key, due_id: due.id, amount_cents: valor, method: data.method });
  if (due.payer_uid && due.payer_uid !== actor.uid) {
    aviso(ctx, batch, due.payer_uid, d.status === P.DUE_STATUS.PAID
      ? { title: tx('Pagamento confirmado: {evento}', { evento: alvo.title }), message: tx('A organização confirmou o seu pagamento. Obrigado!'), link: linkDoFinanceiro(alvo) }
      : { title: tx('Pagamento recebido em parte: {evento}', { evento: alvo.title }), message: tx('A organização registrou parte do pagamento. Veja quanto falta no financeiro do evento.'), link: linkDoFinanceiro(alvo) });
  }
  await batch.commit();
  return { ok: true, due: paraTela({ id: ref.id, ...d }, cfg, ctx.now) };
}

/** Estorno: o pagamento lançado por engano fica marcado (nunca apagado), com motivo. */
async function revert(ctx, actor, data, { alvo, cfg, staff }) {
  exigeStaff(staff);
  const razao = motivo(data.reason);
  const { ref, due } = await lerDue(ctx, alvo, data.dueId);
  const pagamentos = (due.payments || []).map((p) => ({ ...p }));
  const p = pagamentos.find((x) => x.id === data.paymentId);
  if (!p || p.reverted_ms) falha('not-found', 'Pagamento não encontrado.');
  Object.assign(p, { reverted_ms: ctx.now, reverted_by: actor.uid, reverted_reason: razao });
  const { id: _id, ...resto } = due;
  const d = comDerivados({ ...resto, payments: pagamentos, updated_ms: ctx.now });
  const batch = ctx.db.batch();
  batch.set(ref, d);
  auditoria(ctx, batch, actor, 'event_finance_payment_reverted', { target: alvo.key, due_id: due.id, payment_id: p.id, amount_cents: p.amount_cents, reason: razao });
  await batch.commit();
  return { ok: true, due: paraTela({ id: ref.id, ...d }, cfg, ctx.now) };
}

/** Dispensar (não paga), cancelar (não vai mais) e reabrir — sempre com motivo nas duas primeiras. */
async function marcar(ctx, actor, data, { alvo, cfg, staff }, acao) {
  exigeStaff(staff);
  const { ref, due } = await lerDue(ctx, alvo, data.dueId);
  const { id: _id, ...resto } = due;
  let patch;
  if (acao === 'waive') patch = { waived: true, waived_reason: motivo(data.reason), cancelled: false, cancelled_reason: '' };
  else if (acao === 'cancel') patch = { cancelled: true, cancelled_reason: motivo(data.reason), waived: false, waived_reason: '' };
  else patch = { waived: false, waived_reason: '', cancelled: false, cancelled_reason: '' };
  const d = comDerivados({ ...resto, ...patch, updated_ms: ctx.now });
  const batch = ctx.db.batch();
  batch.set(ref, d);
  auditoria(ctx, batch, actor, `event_finance_due_${acao}`, { target: alvo.key, due_id: due.id, reason: patch.waived_reason || patch.cancelled_reason || '' });
  await batch.commit();
  return { ok: true, due: paraTela({ id: ref.id, ...d }, cfg, ctx.now) };
}

/** Exportação de dados (LGPD): as participações da pessoa. Não pede a flag. */
async function mine(ctx, actor) {
  if (!actor || !actor.uid) falha('unauthenticated', 'Entre na sua conta.');
  const s = await ctx.db.collection(DUES).where('payer_uid', '==', actor.uid).get();
  return {
    ok: true,
    dues: s.docs.map((x) => {
      const d = x.data();
      return {
        id: x.id, target_key: d.target_key, lines: d.lines || [], extras: d.extras || [],
        amount_cents: P.dueAmount(d), paid_cents: P.paidCents(d), status: P.dueStatus(d),
        payments: (d.payments || []).map((p) => ({ amount_cents: p.amount_cents, method: p.method, at_ms: p.at_ms, reverted_ms: p.reverted_ms || null })),
        declared_ms: d.declared_ms || null, created_ms: d.created_ms || 0,
      };
    }),
  };
}

const ACOES = {
  get, save, choose, declare, proof, pay, revert,
  staff_set: staffSet,
  waive: (ctx, actor, data, c) => marcar(ctx, actor, data, c, 'waive'),
  cancel: (ctx, actor, data, c) => marcar(ctx, actor, data, c, 'cancel'),
  reopen: (ctx, actor, data, c) => marcar(ctx, actor, data, c, 'reopen'),
};

async function finance(ctx, actor, data = {}) {
  if (data.action === 'mine') return mine(ctx, actor);
  const fn = Object.hasOwn(ACOES, data.action) ? ACOES[data.action] : undefined;
  if (!fn) falha('invalid-argument', 'Ação desconhecida.');
  const c = await contexto(ctx, actor, data);
  return fn(ctx, actor, data, c);
}

/** O evento ou o dia foi APAGADO: os ajustes e as participações vão junto. */
async function cleanupFinance(ctx, key) {
  const s = await ctx.db.collection(DUES).where('target_key', '==', key).get();
  const refs = [...s.docs.map((d) => d.ref), ctx.db.collection(SETTINGS).doc(key)];
  for (let i = 0; i < refs.length; i += 400) {
    const b = ctx.db.batch();
    refs.slice(i, i + 400).forEach((r) => b.delete(r));
    await b.commit(); // eslint-disable-line no-await-in-loop
  }
  return { dues: s.size };
}

module.exports = { finance, cleanupFinance, SETTINGS, DUES };
