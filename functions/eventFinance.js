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
 *
 * Comprovantes (docs/64 §8): "Já paguei" leva um ou mais comprovantes, cada
 * um com o valor; a organização aceita (vira pagamento) ou recusa com motivo.
 * No torneio, o comprovante a verificar confirma a inscrição PROVISORIAMENTE.
 */
const P = require('./eventFinancePolicy.js');
const A = require('./federationAccountsPolicy.js');
const ac = require('./federationAcervo.js');
const { resolveTarget, organizerUids, colDoAlvo, FINANCE_KINDS, podeArea } = require('./eventTargets.js');
const B = require('./tournamentBagPolicy.js');
const bag = require('./tournamentBag.js');
const { tx, textoDoAviso, i18nDoAviso } = require('./avisoI18n.js');
const { FederationError } = require('./federations.js');
const Partners = require('./eventPartners.js');

const SETTINGS = 'event_finance';
const DUES = 'event_dues';
/** As contas do evento (docs/59 §7): receitas e despesas além das participações. Sem regra: só este servidor. */
const LEDGER = 'event_ledger';
const HISTORY_MAX = 30;
const PROOF_MAX_BYTES = 5 * 1024 * 1024;
const MOTIVO_MIN = 3;

const falha = (code, msg) => { throw new FederationError(code, msg); };
const texto = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);

/** O torneio (a sacola, docs/64) tem a flag própria; evento e dia de jogo, a do financeiro do evento. */
const flagDo = (kind) => (kind === 'tournament' ? 'tournament_bag' : 'event_finance');

async function flagLigada(ctx, kind) {
  const s = await ctx.db.collection('platform_settings').doc('global').get();
  return Boolean(s.exists && (s.data().feature_flags || {})[flagDo(kind)] === true);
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

const linkDoFinanceiro = (alvo) => {
  if (alvo.kind === 'club_event') return `${alvo.link}?aba=financeiro`;
  // A sacola do atleta mora na página do torneio (`?sacola=1` rola até ela).
  if (alvo.kind === 'tournament') return `${alvo.link}?sacola=1`;
  return alvo.link;
};
/** Para quem organiza: no torneio, a aba Financeiro da gestão. */
const linkDaOrganizacao = (alvo, comprovante = false) => {
  if (alvo.kind === 'tournament') return comprovante ? `${alvo.link}/gerenciar?secao=inscricoes&foco=comprovante` : `${alvo.link}/gerenciar?secao=financeiro`;
  if (alvo.kind === 'person_event') return `${alvo.link}/gerir?aba=financeiro`;
  return linkDoFinanceiro(alvo);
};

async function lerAjustes(ctx, alvo) {
  const s = await ctx.db.collection(SETTINGS).doc(alvo.key).get();
  const cfg = !s.exists
    ? {
      enabled: false, categories: [], extras: [], treasurers: [], transparency: 'staff', pay_by_ms: null, pix_key: '', receiver_name: '', city: '', instructions: '',
      pay_link_url: '', pay_link_label: '', pix_qr_url: '', proof_mode: 'optional', closing: null, closing_history: [], split: null,
    }
    : (() => {
      const raw = s.data();
      const r = P.normalizeFinance({ ...raw, enabled: false });
      // O fechamento e o rateio moram no mesmo documento, fora dos ajustes que quem organiza edita.
      return {
        ...r.settings, enabled: raw.enabled === true, pricing: raw.pricing || null,
        closing: raw.closing || null, closing_history: Array.isArray(raw.closing_history) ? raw.closing_history : [], split: raw.split || null,
      };
    })();
  if (alvo.kind !== 'tournament') return cfg;
  // O torneio: o Pix, as instruções e o prazo de sempre (aba Geral) valem enquanto o financeiro não disser outro.
  const t = alvo.doc || {};
  return {
    ...cfg,
    pricing: B.normalizePricing(cfg.pricing || {}).pricing || B.normalizePricing({}).pricing,
    pix_key: cfg.pix_key || texto(t.payment_pix_key, 77),
    receiver_name: cfg.receiver_name || texto(t.payment_pix_name, 25),
    city: cfg.city || texto(t.payment_pix_city, 15),
    instructions: cfg.instructions || String(t.payment_instructions || '').trim().slice(0, 500),
    pay_by_ms: cfg.pay_by_ms || (Number(t.payment_deadline_ms) > 0 ? Number(t.payment_deadline_ms) : null),
  };
}

/** Contas fechadas: o retrato não muda por baixo. Reabrir é de quem organiza, com motivo. */
function exigeAberto(cfg) {
  if (cfg.closing) falha('failed-precondition', 'As contas do evento estão fechadas. Reabra para mudar.');
}

async function contexto(ctx, actor, data) {
  if (!actor || !actor.uid) falha('unauthenticated', 'Entre na sua conta.');
  if (!(await flagLigada(ctx, data.kind))) falha('failed-precondition', 'O financeiro não está disponível.');
  const alvo = await resolveTarget(ctx, actor, { kind: data.kind, id: data.id }, FINANCE_KINDS);
  const cfg = await lerAjustes(ctx, alvo);
  // Tesoureiro: o nomeado no financeiro ou quem é da equipe com a função que libera "finance" (docs/65 §8.4).
  const staff = alvo.canModerate || cfg.treasurers.includes(actor.uid)
    || (alvo.kind === 'tournament' ? podeArea(alvo, 'finance') : await require('./eventTeam.js').concede(ctx, alvo.key, actor.uid, 'finance'));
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

/** A conferência do robô para a tela (docs/64 §8b): só o que ele leu e o que não bate. */
function robo(c) {
  return {
    status: c.status, issues: Array.isArray(c.issues) ? c.issues : [], method: c.method || 'text',
    amount_cents: c.amount_cents == null ? null : c.amount_cents, date: c.date || null, has_e2e: Boolean(c.e2e),
    key_match: c.key_match == null ? null : c.key_match, name_match: c.name_match == null ? null : c.name_match, at_ms: c.at_ms || 0,
  };
}

/** A chave da leitura guardada antes do envio (o caminho do arquivo não vira nome de campo). */
const chaveDaLeitura = (path) => require('crypto').createHash('sha1').update(String(path)).digest('hex').slice(0, 16);

/** O que a tela recebe de uma participação (sem caminho de arquivo). */
function paraTela(d, cfg, now) {
  return {
    id: d.id,
    payer_name: d.payer_name || 'Participante',
    has_account: Boolean(d.payer_uid),
    lines: d.lines || [],
    extras: d.extras || [],
    // Quem é cada pessoa (docs/59 §6.1). A lista só chega a quem pagou e à organização.
    people: (d.people || []).map((x) => ({ id: x.id, cat: x.cat, name: x.name || '', uid: x.uid || null, email: x.email || '' })),
    adjust_cents: d.adjust_cents || 0,
    adjust_reason: d.adjust_reason || '',
    split_cents: d.split_cents || 0,
    payments: (d.payments || []).map((p) => ({
      id: p.id, kind: p.kind === 'refund' ? 'refund' : 'payment', amount_cents: p.amount_cents, method: p.method, note: p.note || '', at_ms: p.at_ms, by_name: p.by_name || '',
      reverted_ms: p.reverted_ms || null, reverted_reason: p.reverted_reason || '',
      edits: (Array.isArray(p.edits) ? p.edits : []).map((x) => ({ at_ms: x.at_ms || 0, by_name: x.by_name || '', reason: x.reason || '', before: x.before || {} })),
    })),
    declared_ms: d.declared_ms || null,
    declared_note: d.declared_note || '',
    has_proof: Boolean(d.declared_proof && d.declared_proof.path),
    // Os comprovantes (docs/64 §8), sem o caminho do arquivo: abrir é pela ação `proof`.
    proofs: (Array.isArray(d.proofs) ? d.proofs : []).map((p) => ({
      id: p.id, name: p.name || '', amount_cents: p.amount_cents || 0, sent_ms: p.sent_ms || 0, status: p.status,
      reviewed_ms: p.reviewed_ms || null, reviewed_by_name: p.reviewed_by_name || '', reason: p.reason || '',
      purged: Boolean(p.purged_ms),
      ...(p.check ? { check: robo(p.check) } : {}),
    })),
    proof_pending_cents: P.pendingProofCents(d),
    waived: Boolean(d.waived), waived_reason: d.waived_reason || '',
    cancelled: Boolean(d.cancelled), cancelled_reason: d.cancelled_reason || '',
    status: P.dueStatus(d),
    amount_cents: P.dueAmount(d),
    paid_cents: P.paidCents(d),
    balance_cents: P.dueBalance(d),
    credit_cents: P.dueCredit(d),
    overdue: P.dueOverdue(d, cfg, now),
    created_ms: d.created_ms || 0,
  };
}

/** Grava a participação com a situação e os valores DERIVADOS (consulta e planilha leem sem refazer). */
function comDerivados(d) {
  return { ...d, status: P.dueStatus(d), amount_cents: P.dueAmount(d), paid_cents: P.paidCents(d) };
}

/** A participação ainda vale (não cancelada e com alguém escolhido)? */
const valeAinda = (d) => Boolean(d && !d.cancelled && Array.isArray(d.lines) && d.lines.length);

/** A participação de OUTRA pessoa que já cobre esta conta neste evento (ou `null`). */
async function cobertoPor(ctx, alvo, uid, exceto) {
  const s = await ctx.db.collection(DUES).where('covered_uids', 'array-contains', uid).get();
  const d = s.docs.find((x) => x.id !== exceto && x.data().target_key === alvo.key && valeAinda(x.data()));
  return d ? d.data() : null;
}

/** Uma conta já está paga em outro lugar? → a frase que explica, ou `null`. */
async function jaPaga(ctx, alvo, uid, nome, refId) {
  const propria = await ctx.db.collection(DUES).doc(dueId(alvo, uid)).get();
  if (propria.exists && propria.id !== refId && valeAinda(propria.data())) {
    return `${nome} já tem a própria participação no financeiro. Peça à organização para cancelá-la antes.`;
  }
  const outra = await cobertoPor(ctx, alvo, uid, refId);
  return outra ? `${nome} já está na participação de ${outra.payer_name || 'outra pessoa'}.` : null;
}

/**
 * Quem é cada pessoa (docs/59 §6.1), conferido: a conta existe (o nome vem do
 * perfil) e NINGUÉM PAGA DUAS VEZES — quem já tem a própria participação, ou
 * já está na de outra pessoa, é recusado. Sem `lista`, as pessoas gravadas
 * seguem enquanto couberem na nova quantidade.
 */
async function pessoasConferidas(ctx, alvo, { lines, lista, atual, refId }) {
  let pedido = lista;
  if (pedido === undefined) {
    const vagas = new Map((lines || []).map((l) => [l.cat, l.qty]));
    pedido = ((atual && atual.people) || []).filter((x) => {
      const v = vagas.get(x.cat) || 0;
      vagas.set(x.cat, v - 1);
      return v > 0;
    });
  }
  const r = P.normalizePeople(lines, pedido);
  if (r.error) falha('invalid-argument', r.error);
  const pagador = atual && atual.payer_uid;
  for (const x of r.people) {
    if (!x.uid) continue;
    const u = await ctx.db.collection('users').doc(x.uid).get();
    if (!u.exists) falha('not-found', 'Uma das pessoas não foi encontrada.');
    x.name = await nomeDe(ctx, x.uid);
    if (x.uid === pagador) continue;
    const motivoDaRecusa = await jaPaga(ctx, alvo, x.uid, x.name, refId);
    if (motivoDaRecusa) falha('failed-precondition', motivoDaRecusa);
  }
  return r.people;
}

/** Avisa quem passou a estar na participação de outra pessoa (só as contas novas). */
function avisarCobertos(ctx, batch, alvo, d, antes) {
  const ja = new Set(P.coveredUids(antes || {}));
  P.coveredUids(d).filter((u) => !ja.has(u)).forEach((u) => aviso(ctx, batch, u, {
    title: tx('{nome} incluiu você no pagamento do evento "{evento}"', { nome: d.payer_name || 'Alguém', evento: alvo.title }),
    message: tx('A sua parte no financeiro está na participação de {nome}. Você não precisa pagar de novo.', { nome: d.payer_name || 'Alguém' }),
    link: linkDoFinanceiro(alvo),
  }));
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
    // A minha parte paga na participação de outra pessoa (docs/59 §6.1): nunca o valor dela, só quem e a situação.
    covered_by: await (async () => {
      const outra = await cobertoPor(ctx, alvo, actor.uid, meu.id);
      return outra ? { payer_name: outra.payer_name || '', status: P.dueStatus(outra) } : null;
    })(),
  };
  if (!cfg.enabled && !alvo.canModerate) return { ...base, settings: { enabled: false } };
  const publico = {
    enabled: cfg.enabled, pix_key: cfg.pix_key, receiver_name: cfg.receiver_name || texto(alvo.title, 25), city: cfg.city,
    instructions: cfg.instructions, categories: cfg.categories, extras: cfg.extras, pay_by_ms: cfg.pay_by_ms, transparency: cfg.transparency,
    pay_link_url: cfg.pay_link_url || '', pay_link_label: cfg.pay_link_label || '', pix_qr_url: cfg.pix_qr_url || '', proof_mode: cfg.proof_mode || 'optional',
    ...(alvo.kind === 'tournament' ? { pricing: cfg.pricing, pay_window: P.payWindow(cfg.pay_by_ms, ctx.now) } : {}),
  };
  if (!staff) {
    if (cfg.transparency !== 'participants') return { ...base, settings: publico };
    const todos = await ctx.db.collection(DUES).where('target_key', '==', alvo.key).get();
    const s = P.financeSummary(todos.docs.map((d) => d.data()), cfg, ctx.now);
    // A prestação de contas fechada: só totais e categorias, nunca quem pagou o quê.
    return { ...base, settings: publico, summary: { people: s.people, expected_cents: s.expected_cents, received_cents: s.received_cents }, closing: fechamentoPublico(cfg.closing) };
  }
  const [todos, lanc] = await Promise.all([
    ctx.db.collection(DUES).where('target_key', '==', alvo.key).get(),
    ctx.db.collection(LEDGER).where('target_key', '==', alvo.key).get(),
  ]);
  const dues = P.sortDues(todos.docs.map((d) => ({ id: d.id, ...d.data() })));
  const manuais = lanc.docs.map((d) => ({ id: d.id, ...d.data() }));
  // As parcelas dos parceiros (docs/65 §5) entram sozinhas, no formato da tela (`auto`).
  const contratos = await Partners.entradasDasContas(ctx, alvo.key);
  const ledger = [...manuais.map(lancamentoParaTela), ...contratos];
  const tesoureiros = await Promise.all(cfg.treasurers.map(async (uid) => ({ uid, name: await nomeDe(ctx, uid) })));
  return {
    ...base,
    settings: { ...publico, treasurers: cfg.treasurers },
    treasurers: tesoureiros,
    dues: dues.map((d) => paraTela(d, cfg, ctx.now)),
    summary: P.financeSummary(dues, cfg, ctx.now),
    ledger: ledger.sort((a, b) => String(b.date).localeCompare(String(a.date)) || (b.created_at_ms || 0) - (a.created_at_ms || 0)),
    accounts: P.accountsSummary(dues, ledger, cfg, ctx.now),
    split: cfg.split,
    closing: cfg.closing,
    closing_history: cfg.closing_history,
  };
}

/** O lançamento como a tela recebe (o anexo só pelo nome: o arquivo sai pela ação `file`). */
function lancamentoParaTela(e) {
  return {
    id: e.id, kind: e.kind, category: e.category, date: e.date, amount_cents: e.amount_cents, description: e.description || '',
    counterparty: e.counterparty || '', modality_id: e.modality_id || '', status: e.status, void_reason: e.void_reason || '', planned: e.planned === true,
    planned_amount_cents: e.planned_amount_cents || null, settled_ms: e.settled_ms || null,
    document: e.document ? { name: e.document.name } : null, created_by_name: e.created_by_name || '', created_at_ms: e.created_at_ms || 0,
    // As correções (docs/59 §7.1), da mais antiga à mais nova: o que era antes, quem mudou e por quê.
    edits: (Array.isArray(e.edits) ? e.edits : []).map((x) => ({ at_ms: x.at_ms || 0, by_name: x.by_name || '', reason: x.reason || '', changed: x.changed || [], before: x.before || {} })),
  };
}

/** A prestação de contas que quem participa vê: totais, categorias, destino e nota. */
function fechamentoPublico(c) {
  if (!c) return null;
  const campos = ['people', 'participations_cents', 'other_income_cents', 'expense_cents', 'balance_cents', 'income_by_category', 'expense_by_category', 'destination', 'note', 'closed_ms'];
  return Object.fromEntries(campos.map((k) => [k, c[k] == null ? null : c[k]]));
}

async function save(ctx, actor, data, { alvo, cfg }) {
  if (!podeArea(alvo, 'finance')) falha('permission-denied', 'Só quem organiza o evento configura o financeiro.');
  const torneio = alvo.kind === 'tournament';
  const r = P.normalizeFinance(data.settings || {}, { noCategories: torneio });
  if (r.error) falha('invalid-argument', r.error);
  let pricing = null;
  if (torneio) {
    const pr = B.normalizePricing((data.settings || {}).pricing || {});
    if (pr.error) falha('invalid-argument', pr.error);
    pricing = pr.pricing;
    // A tabela só BAIXA depois que há inscrições (decisão do dono, docs/64 §4): ninguém passa a dever mais.
    if (r.settings.enabled) {
      const prev = await bag.sincronizar(ctx, alvo.id, { dryRun: true, raw: { ...r.settings, pricing } });
      const sobem = (prev.changes || []).filter((c) => c.after_cents > c.before_cents);
      if (sobem.length && cfg.enabled) {
        falha('failed-precondition', `Com essa mudança ${sobem.length} atleta(s) passariam a pagar mais. Depois das inscrições, a tabela só pode baixar.`);
      }
    }
  }
  const batch = ctx.db.batch();
  // `merge`: o fechamento e o rateio, no mesmo documento, não são apagados por salvar os ajustes.
  batch.set(ctx.db.collection(SETTINGS).doc(alvo.key), {
    ...r.settings, ...(torneio ? { pricing } : {}), target_kind: alvo.kind, target_id: alvo.id, updated_ms: ctx.now, updated_by: actor.uid,
  }, { merge: true });
  // O sinal público no documento do evento: a tela mostra a aba sem chamar o servidor.
  if (torneio) {
    // No torneio, a régua inteira: a tela de inscrição mostra a prévia ("esta será a sua 2ª") sem chamar o servidor.
    batch.set(ctx.db.collection('tournaments').doc(alvo.id), {
      bag: { on: r.settings.enabled, mode: pricing.mode, tiers: pricing.tiers, max_per_athlete: pricing.max_per_athlete, refund: pricing.refund, no_refund_after_ms: pricing.no_refund_after_ms, modality_kinds: pricing.modality_kinds },
    }, { merge: true });
  } else {
    batch.set(ctx.db.collection(colDoAlvo(alvo)).doc(alvo.id), { finance_on: r.settings.enabled }, { merge: true });
  }
  auditoria(ctx, batch, actor, 'event_finance_saved', {
    target: alvo.key, enabled: r.settings.enabled, categories: r.settings.categories.length, extras: r.settings.extras.length, treasurers: r.settings.treasurers.length,
  });
  await batch.commit();
  if (torneio && r.settings.enabled) await bag.sincronizar(ctx, alvo.id);
  return { ok: true, settings: { ...r.settings, ...(torneio ? { pricing } : {}) } };
}

/**
 * No torneio (docs/64 §7) o atleta escolhe só os EXTRAS da própria sacola
 * (camiseta, almoço, estacionamento…): as linhas saem das inscrições, e o
 * pagamento cobre primeiro as inscrições (`coveredRegs` não conta extra).
 */
async function chooseExtras(ctx, actor, data, { alvo, cfg }) {
  if (Array.isArray(data.lines) && data.lines.length) falha('failed-precondition', 'No torneio, a sacola sai das suas inscrições.');
  if (!cfg.enabled) falha('failed-precondition', 'Este torneio não usa a sacola.');
  exigeAberto(cfg);
  if (!(cfg.extras || []).length) falha('failed-precondition', 'Este torneio não tem itens extras.');
  const sel = P.normalizeExtras(cfg, data.extras);
  if (sel.error) falha('invalid-argument', sel.error);
  const ref = ctx.db.collection(DUES).doc(dueId(alvo, actor.uid));
  const s = await ref.get();
  const atual = s.exists ? s.data() : null;
  if (!valeAinda(atual)) falha('failed-precondition', 'Inscreva-se numa modalidade antes de escolher os extras.');
  if (atual.waived) falha('failed-precondition', 'A organização dispensou esta sacola. Fale com quem organiza.');
  const d = comDerivados({ ...atual, extras: sel.extras, updated_ms: ctx.now });
  await ref.set(d);
  return { ok: true, due: paraTela({ id: ref.id, ...d }, cfg, ctx.now) };
}

/** Quem participa escolhe a PRÓPRIA participação (categorias e extras). */
async function choose(ctx, actor, data, { alvo, cfg }) {
  if (alvo.kind === 'tournament') return chooseExtras(ctx, actor, data, { alvo, cfg });
  if (!cfg.enabled) falha('failed-precondition', 'Este evento não usa o financeiro.');
  exigeAberto(cfg);
  if (!alvo.participates) falha('permission-denied', 'Só quem participa do evento escolhe a participação.');
  const sel = P.normalizeSelection(cfg, data);
  if (sel.error) falha('invalid-argument', sel.error);
  const ref = ctx.db.collection(DUES).doc(dueId(alvo, actor.uid));
  const s = await ref.get();
  const atual = s.exists ? s.data() : null;
  if (atual && (atual.waived || atual.cancelled)) falha('failed-precondition', 'Esta participação foi dispensada ou cancelada. Fale com quem organiza.');
  const cobre = await cobertoPor(ctx, alvo, actor.uid, ref.id);
  if (cobre) falha('failed-precondition', `Sua participação já está na de ${cobre.payer_name || 'outra pessoa'}. Fale com quem pagou ou com a organização.`);
  const base = atual || {
    target_key: alvo.key, target_kind: alvo.kind, target_id: alvo.id, payer_uid: actor.uid,
    payer_name: await nomeDe(ctx, actor.uid), payments: [], adjust_cents: 0, adjust_reason: '', created_ms: ctx.now,
  };
  const people = await pessoasConferidas(ctx, alvo, { lines: sel.lines, lista: data.people, atual: base, refId: ref.id });
  const d = comDerivados({ ...base, lines: sel.lines, extras: sel.extras, people, covered_uids: P.coveredUids({ people, payer_uid: base.payer_uid }), updated_ms: ctx.now });
  const batch = ctx.db.batch();
  batch.set(ref, d);
  avisarCobertos(ctx, batch, alvo, d, atual);
  await batch.commit();
  return { ok: true, due: paraTela({ id: ref.id, ...d }, cfg, ctx.now) };
}

const PROOF_RE = (uid) => new RegExp(`^uploads/${uid.replace(/[^A-Za-z0-9_-]/g, '')}/private/evento/[A-Za-z0-9_-]+\\.(pdf|jpg|jpeg|png|webp)$`);

const proofId = () => `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/**
 * Confere cada comprovante enviado: o arquivo é da pasta de quem chama, existe,
 * cabe no limite e NUNCA foi enviado antes (a impressão MD5 do Storage, em
 * qualquer participação da plataforma — o mesmo arquivo não paga duas vezes).
 */
async function comprovantesNovos(ctx, actor, due, lista) {
  const atuais = Array.isArray(due.proofs) ? due.proofs : [];
  if (atuais.length + lista.length > P.PROOFS_MAX) falha('invalid-argument', `Até ${P.PROOFS_MAX} comprovantes por pessoa.`);
  const vistos = new Set([...atuais.map((p) => p.path), ...(due.declared_proof ? [due.declared_proof.path] : [])]);
  const hashes = new Set(Array.isArray(due.proof_hashes) ? due.proof_hashes : []);
  const novos = [];
  for (const item of lista) {
    const path = String((item && item.path) || '');
    if (!PROOF_RE(actor.uid).test(path)) falha('invalid-argument', 'Comprovante inválido.');
    if (vistos.has(path)) falha('invalid-argument', 'Este comprovante já foi enviado.');
    const valor = Math.trunc(Number(item.amount_cents));
    if (!(valor > 0 && valor <= P.PRICE_MAX_CENTS)) falha('invalid-argument', 'Diga o valor de cada comprovante.');
    let hash = null;
    if (ctx.bucket) {
      // eslint-disable-next-line no-await-in-loop
      const [meta] = await ctx.bucket.file(path).getMetadata().catch(() => [null]);
      if (!meta) falha('not-found', 'O arquivo do comprovante não chegou. Envie de novo.');
      if (Number(meta.size) > PROOF_MAX_BYTES) falha('invalid-argument', 'Arquivo maior que o permitido.');
      hash = meta.md5Hash || null;
      if (hash) {
        // eslint-disable-next-line no-await-in-loop
        const usado = hashes.has(hash) || !(await ctx.db.collection(DUES).where('proof_hashes', 'array-contains', hash).limit(1).get()).empty;
        if (usado) falha('failed-precondition', 'Este arquivo já foi enviado como comprovante. Envie o comprovante deste pagamento.');
        hashes.add(hash);
      }
    }
    vistos.add(path);
    novos.push({ id: proofId(), path, name: texto(item.name, 120), amount_cents: valor, sent_ms: ctx.now, status: P.PROOF_STATUS.PENDING, ...(hash ? { hash } : {}) });
  }
  return { novos, hashes: [...hashes] };
}

/**
 * O robô (docs/64 §8b): cada comprovante novo leva a leitura feita na escolha do
 * arquivo, reavaliada com o valor que a pessoa enviou. O código E2E entra na lista
 * da participação, para o mesmo Pix em outro comprovante ser apontado.
 */
function conferenciasDoEnvio(ctx, due, novos) {
  const R = require('./proofReader');
  const leituras = { ...due.proof_checks };
  const e2es = new Set(Array.isArray(due.e2e_ids) ? due.e2e_ids : []);
  novos.forEach((p) => {
    const k = chaveDaLeitura(p.path);
    const l = leituras[k];
    delete leituras[k];
    if (!l) return;
    const reused = Boolean(l.reused) || Boolean(l.e2e && e2es.has(l.e2e));
    // eslint-disable-next-line no-unused-vars
    const { reused: _r, at_ms: atMs, ...lido } = l;
    Object.assign(p, { check: { ...R.avaliar(lido, { informed_cents: p.amount_cents, now: ctx.now, reused }), at_ms: atMs || ctx.now } });
    if (l.e2e) e2es.add(l.e2e);
  });
  return { proof_checks: leituras, e2e_ids: [...e2es] };
}

/**
 * "Já paguei": informa (nunca marca como pago). Com `proofs` (docs/64 §8), um ou
 * mais comprovantes, cada um com o valor; obrigatórios quando o financeiro
 * pede (`proof_mode: 'required'`). `proof` (um só, sem valor) é o envio antigo.
 */
async function declare(ctx, actor, data, { alvo, cfg }) {
  const { ref, due } = await lerDue(ctx, alvo, dueId(alvo, actor.uid));
  const st = P.dueStatus(due);
  if (![P.DUE_STATUS.OPEN, P.DUE_STATUS.PARTIAL, P.DUE_STATUS.DECLARED].includes(st)) falha('failed-precondition', 'Não há nada a pagar nesta participação.');
  if (alvo.kind === 'tournament' && P.payWindow(cfg.pay_by_ms, ctx.now) === 'closed') {
    falha('failed-precondition', 'O prazo para pagar terminou. Fale com a organização: agora só ela registra o pagamento.');
  }
  const lista = Array.isArray(data.proofs) ? data.proofs.slice(0, P.PROOFS_MAX + 1) : [];
  const { novos, hashes } = await comprovantesNovos(ctx, actor, due, lista);
  const patch = { declared_ms: ctx.now, declared_note: texto(data.note, 300), updated_ms: ctx.now };
  if (novos.length) Object.assign(patch, { proofs: [...(due.proofs || []), ...novos], proof_hashes: hashes, ...(alvo.kind === 'tournament' ? { proof_files: true } : {}) });
  if (novos.length && due.proof_checks) Object.assign(patch, conferenciasDoEnvio(ctx, due, novos));
  if (data.proof) {
    const path = String(data.proof.path || '');
    if (!PROOF_RE(actor.uid).test(path)) falha('invalid-argument', 'Comprovante inválido.');
    patch.declared_proof = { path, name: texto(data.proof.name, 120) };
  }
  const temComprovante = novos.length || data.proof || (due.proofs || []).some((p) => p.status !== P.PROOF_STATUS.REJECTED);
  if (cfg.proof_mode === 'required' && !temComprovante) falha('invalid-argument', 'A organização pede o comprovante do pagamento. Anexe o arquivo.');
  const d = comDerivados({ ...due, ...patch });
  const batch = ctx.db.batch();
  batch.set(ref, d);
  if (st !== P.DUE_STATUS.DECLARED || novos.length) {
    const tit = novos.length
      ? tx('Comprovante a verificar: {evento}', { evento: alvo.title })
      : tx('Pagamento informado no evento "{evento}"', { evento: alvo.title });
    const msg = novos.length
      ? tx('{nome} enviou {n} comprovante(s). Confira e aceite ou recuse.', { nome: due.payer_name || 'Alguém', n: novos.length })
      : tx('{nome} informou que pagou. Confira e confirme no financeiro do evento.', { nome: due.payer_name || 'Alguém' });
    (await staffUids(ctx, alvo, cfg)).filter((u) => u !== actor.uid).forEach((u) => aviso(ctx, batch, u, { title: tit, message: msg, link: linkDaOrganizacao(alvo, novos.length > 0) }));
  }
  await batch.commit();
  return { ok: true, due: paraTela(d, cfg, ctx.now) };
}

/** Quem pagou tira o comprovante que mandou por engano — só enquanto ninguém o conferiu. */
async function proofRemove(ctx, actor, data, { alvo, cfg }) {
  const { ref, due } = await lerDue(ctx, alvo, dueId(alvo, actor.uid));
  const p = (due.proofs || []).find((x) => x.id === data.proofId);
  if (!p) falha('not-found', 'Comprovante não encontrado.');
  if (p.status !== P.PROOF_STATUS.PENDING) falha('failed-precondition', 'Este comprovante já foi conferido pela organização.');
  const { id: _id, ...resto } = due;
  const proofs = (due.proofs || []).filter((x) => x.id !== p.id);
  const e2e = p.check && p.check.e2e;
  const d = comDerivados({
    ...resto, proofs, proof_hashes: (due.proof_hashes || []).filter((h) => h !== p.hash), updated_ms: ctx.now,
    ...(e2e ? { e2e_ids: (due.e2e_ids || []).filter((x) => x !== e2e) } : {}),
  });
  await ref.set(d);
  if (ctx.bucket) await ctx.bucket.file(p.path).delete().catch(() => {});
  return { ok: true, due: paraTela({ id: ref.id, ...d }, cfg, ctx.now) };
}

/** O comprovante: quem pagou e a organização. A organização abrindo fica na auditoria. */
async function proof(ctx, actor, data, { alvo, staff }) {
  const { due } = await lerDue(ctx, alvo, data.dueId);
  const dono = due.payer_uid === actor.uid;
  if (!dono && !staff) falha('permission-denied', 'Só a organização do evento vê os comprovantes.');
  const item = data.proofId ? (due.proofs || []).find((x) => x.id === data.proofId) : due.declared_proof;
  if (item && item.purged_ms) falha('not-found', 'O arquivo foi apagado 90 dias depois do torneio. O registro do comprovante continua aqui.');
  const path = String((item && item.path) || '');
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
    auditoria(ctx, batch, actor, 'event_finance_proof_view', { target: alvo.key, due_id: due.id, ...(data.proofId ? { proof_id: data.proofId } : {}) });
    await batch.commit();
  }
  return { ok: true, contentType: meta.contentType || 'application/octet-stream', base64: Buffer.from(bytes).toString('base64'), name: (item && item.name) || '' };
}

/**
 * A organização confere UM comprovante: aceitar vira pagamento (o valor pode
 * ser corrigido para o que caiu na conta); recusar exige o motivo e avisa
 * quem pagou. Conferido não volta a "a verificar" (o pagamento se estorna).
 */
async function proofReview(ctx, actor, data, { alvo, cfg, staff }) {
  exigeStaff(staff);
  exigeAberto(cfg);
  const { ref, due } = await lerDue(ctx, alvo, data.dueId);
  const proofs = (due.proofs || []).map((x) => ({ ...x }));
  const p = proofs.find((x) => x.id === data.proofId);
  if (!p) falha('not-found', 'Comprovante não encontrado.');
  if (p.status !== P.PROOF_STATUS.PENDING) falha('failed-precondition', 'Este comprovante já foi conferido.');
  const aceitar = data.decision === 'accept';
  if (!aceitar && data.decision !== 'reject') falha('invalid-argument', 'Diga se aceita ou recusa.');
  const quem = await nomeDe(ctx, actor.uid);
  Object.assign(p, { reviewed_ms: ctx.now, reviewed_by: actor.uid, reviewed_by_name: quem });
  const { id: _id, ...resto } = due;
  let pagamentos = due.payments || [];
  if (aceitar) {
    if (due.waived || due.cancelled) falha('failed-precondition', 'Reabra a participação antes de aceitar um comprovante.');
    const valor = data.amount_cents == null ? p.amount_cents : Math.trunc(Number(data.amount_cents));
    if (!(valor > 0 && valor <= P.PRICE_MAX_CENTS)) falha('invalid-argument', 'Valor inválido.');
    const pid = `p${ctx.now.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    pagamentos = [...pagamentos, { id: pid, amount_cents: valor, method: 'pix', note: texto(`Comprovante ${p.name || ''}`, 200), at_ms: ctx.now, by: actor.uid, by_name: quem, proof_id: p.id }];
    Object.assign(p, { status: P.PROOF_STATUS.ACCEPTED, payment_id: pid, accepted_cents: valor });
  } else {
    Object.assign(p, { status: P.PROOF_STATUS.REJECTED, reason: motivo(data.reason) });
  }
  const d = comDerivados({ ...resto, payments: pagamentos, proofs, updated_ms: ctx.now });
  const batch = ctx.db.batch();
  batch.set(ref, d);
  auditoria(ctx, batch, actor, aceitar ? 'event_finance_proof_accepted' : 'event_finance_proof_rejected', {
    target: alvo.key, due_id: due.id, proof_id: p.id, amount_cents: aceitar ? p.accepted_cents : p.amount_cents, ...(aceitar ? {} : { reason: p.reason }),
  });
  if (due.payer_uid && due.payer_uid !== actor.uid) {
    aviso(ctx, batch, due.payer_uid, aceitar
      ? { title: tx('Comprovante aceito: {evento}', { evento: alvo.title }), message: tx('A organização conferiu o seu comprovante e registrou o pagamento.'), link: linkDoFinanceiro(alvo) }
      : { title: tx('Comprovante recusado: {evento}', { evento: alvo.title }), message: tx('A organização recusou o seu comprovante: {motivo}. Veja o que falta pagar e envie de novo.', { motivo: p.reason }), link: linkDoFinanceiro(alvo) });
  }
  await batch.commit();
  return { ok: true, due: paraTela({ id: ref.id, ...d }, cfg, ctx.now) };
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
  exigeAberto(cfg);
  if (alvo.kind === 'tournament') return ajusteDoTorneio(ctx, actor, data, { alvo, cfg });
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
    const cobre = uid ? await cobertoPor(ctx, alvo, uid, dueId(alvo, uid)) : null;
    if (cobre) falha('failed-precondition', `${nome} já está na participação de ${cobre.payer_name || 'outra pessoa'}.`);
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
  const people = await pessoasConferidas(ctx, alvo, { lines: sel.lines, lista: data.people, atual: resto, refId: ref.id });
  const d = comDerivados({
    ...resto, lines: sel.lines, extras: sel.extras, people, covered_uids: P.coveredUids({ people, payer_uid: resto.payer_uid }),
    adjust_cents: ajuste, adjust_reason: razao, updated_ms: ctx.now,
  });
  const batch = ctx.db.batch();
  batch.set(ref, d);
  avisarCobertos(ctx, batch, alvo, d, _id ? atual : null);
  auditoria(ctx, batch, actor, 'event_finance_due_set', { target: alvo.key, due_id: ref.id, amount_cents: d.amount_cents, adjust_cents: ajuste });
  await batch.commit();
  return { ok: true, due: paraTela({ id: ref.id, ...d }, cfg, ctx.now) };
}

/**
 * No torneio as linhas saem das inscrições (`tournamentBag.js`): a organização
 * só AJUSTA o valor (desconto negativo, acréscimo positivo), com motivo.
 */
async function ajusteDoTorneio(ctx, actor, data, { alvo, cfg }) {
  const { ref, due } = await lerDue(ctx, alvo, data.dueId);
  const ajuste = Math.trunc(Number(data.adjust_cents) || 0);
  if (Math.abs(ajuste) > P.PRICE_MAX_CENTS) falha('invalid-argument', 'Ajuste inválido.');
  const razao = ajuste ? motivo(data.adjust_reason) : '';
  const { id: _id, ...resto } = due;
  const d = comDerivados({ ...resto, adjust_cents: ajuste, adjust_reason: razao, updated_ms: ctx.now });
  const batch = ctx.db.batch();
  batch.set(ref, d);
  auditoria(ctx, batch, actor, 'event_finance_due_set', { target: alvo.key, due_id: ref.id, amount_cents: d.amount_cents, adjust_cents: ajuste });
  await batch.commit();
  return { ok: true, due: paraTela({ id: ref.id, ...d }, cfg, ctx.now) };
}

/** Registra um pagamento recebido (Pix, dinheiro, cartão, transferência; parcial vale). */
async function pay(ctx, actor, data, { alvo, cfg, staff }) {
  exigeStaff(staff);
  exigeAberto(cfg);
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
    aviso(ctx, batch, due.payer_uid, [P.DUE_STATUS.PAID, P.DUE_STATUS.CREDIT].includes(d.status)
      ? { title: tx('Pagamento confirmado: {evento}', { evento: alvo.title }), message: tx('A organização confirmou o seu pagamento. Obrigado!'), link: linkDoFinanceiro(alvo) }
      : { title: tx('Pagamento recebido em parte: {evento}', { evento: alvo.title }), message: tx('A organização registrou parte do pagamento. Veja quanto falta no financeiro do evento.'), link: linkDoFinanceiro(alvo) });
  }
  await batch.commit();
  return { ok: true, due: paraTela({ id: ref.id, ...d }, cfg, ctx.now) };
}

/** Estorno: o pagamento lançado por engano fica marcado (nunca apagado), com motivo. */
async function revert(ctx, actor, data, { alvo, cfg, staff }) {
  exigeStaff(staff);
  exigeAberto(cfg);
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

/** Quantas correções cada lançamento ou pagamento guarda (as mais novas). */
const EDITS_MAX = 20;

/**
 * CORRIGIR um pagamento registrado (valor, forma, observação), com motivo: a
 * versão de antes fica no próprio pagamento (`edits[]`), a situação da
 * participação é refeita e quem pagou é avisado quando o valor muda.
 * Estornado não se corrige (o estorno já o tirou da conta).
 */
async function payEdit(ctx, actor, data, { alvo, cfg, staff }) {
  exigeStaff(staff);
  exigeAberto(cfg);
  const razao = motivo(data.reason);
  const { ref, due } = await lerDue(ctx, alvo, data.dueId);
  const pagamentos = (due.payments || []).map((p) => ({ ...p }));
  const p = pagamentos.find((x) => x.id === data.paymentId);
  if (!p || p.reverted_ms) falha('not-found', 'Pagamento não encontrado.');
  const valor = Math.trunc(Number(data.amount_cents));
  if (!(valor > 0 && valor <= P.PRICE_MAX_CENTS)) falha('invalid-argument', 'Valor inválido.');
  if (!P.PAY_METHODS.includes(data.method)) falha('invalid-argument', 'Forma de pagamento inválida.');
  const nota = texto(data.note, 200);
  const antes = { amount_cents: p.amount_cents, method: p.method, note: p.note || '' };
  if (antes.amount_cents === valor && antes.method === data.method && antes.note === nota) falha('failed-precondition', 'Nada mudou neste pagamento.');
  Object.assign(p, {
    amount_cents: valor, method: data.method, note: nota,
    edits: [...(Array.isArray(p.edits) ? p.edits : []), { at_ms: ctx.now, by: actor.uid, by_name: await nomeDe(ctx, actor.uid), reason: razao, before: antes }].slice(-EDITS_MAX),
  });
  const { id: _id, ...resto } = due;
  // `editor_uids`: para a exclusão de conta achar quem corrigiu.
  const editores = [...new Set([...(Array.isArray(due.editor_uids) ? due.editor_uids : []), actor.uid])];
  const d = comDerivados({ ...resto, payments: pagamentos, editor_uids: editores, updated_ms: ctx.now });
  const batch = ctx.db.batch();
  batch.set(ref, d);
  auditoria(ctx, batch, actor, 'event_finance_payment_edited', { target: alvo.key, due_id: due.id, payment_id: p.id, before: antes, after: { amount_cents: valor, method: data.method, note: nota }, reason: razao });
  if (due.payer_uid && due.payer_uid !== actor.uid && antes.amount_cents !== valor) {
    aviso(ctx, batch, due.payer_uid, {
      title: tx('Pagamento corrigido: {evento}', { evento: alvo.title }),
      message: tx('A organização corrigiu um pagamento seu de {antes} para {depois}. Veja a situação no financeiro do evento.', { antes: reais(antes.amount_cents), depois: reais(valor) }),
      link: linkDoFinanceiro(alvo),
    });
  }
  await batch.commit();
  return { ok: true, due: paraTela({ id: ref.id, ...d }, cfg, ctx.now) };
}

/** Dispensar (não paga), cancelar (não vai mais) e reabrir — sempre com motivo nas duas primeiras. */
async function marcar(ctx, actor, data, { alvo, cfg, staff }, acao) {
  exigeStaff(staff);
  exigeAberto(cfg);
  if (acao === 'cancel' && alvo.kind === 'tournament') falha('failed-precondition', 'No torneio, cancele a inscrição na aba Inscrições: a sacola acompanha.');
  const { ref, due } = await lerDue(ctx, alvo, data.dueId);
  const { id: _id, ...resto } = due;
  let patch;
  if (acao === 'waive') patch = { waived: true, waived_reason: motivo(data.reason), cancelled: false, cancelled_reason: '' };
  else if (acao === 'cancel') patch = { cancelled: true, cancelled_reason: motivo(data.reason), waived: false, waived_reason: '' };
  else {
    patch = { waived: false, waived_reason: '', cancelled: false, cancelled_reason: '' };
    // Reabrir uma cancelada não pode fazer alguém ficar pago duas vezes.
    if (due.cancelled) {
      const quem = [...(due.payer_uid ? [[due.payer_uid, due.payer_name]] : []), ...(due.people || []).filter((x) => x.uid && x.uid !== due.payer_uid).map((x) => [x.uid, x.name])];
      for (const [uid, nome] of quem) {
        const outra = uid === due.payer_uid ? await cobertoPor(ctx, alvo, uid, due.id) : null;
        if (outra) falha('failed-precondition', `${nome || 'Esta pessoa'} já está na participação de ${outra.payer_name || 'outra pessoa'}.`);
        const recusa = uid === due.payer_uid ? null : await jaPaga(ctx, alvo, uid, nome || 'Esta pessoa', due.id);
        if (recusa) falha('failed-precondition', recusa);
      }
    }
  }
  const d = comDerivados({ ...resto, ...patch, updated_ms: ctx.now });
  const batch = ctx.db.batch();
  batch.set(ref, d);
  auditoria(ctx, batch, actor, `event_finance_due_${acao}`, { target: alvo.key, due_id: due.id, reason: patch.waived_reason || patch.cancelled_reason || '' });
  await batch.commit();
  return { ok: true, due: paraTela({ id: ref.id, ...d }, cfg, ctx.now) };
}

/**
 * DEVOLVER o que foi pago a mais (valor baixou, inscrição cancelada): um
 * pagamento com `kind: 'refund'`, que DESCONTA do recebido. Nunca mais que o
 * crédito; estorna como qualquer pagamento (por engano).
 */
async function refund(ctx, actor, data, { alvo, cfg, staff }) {
  exigeStaff(staff);
  exigeAberto(cfg);
  const { ref, due } = await lerDue(ctx, alvo, data.dueId);
  const credito = P.dueCredit(due);
  const valor = Math.trunc(Number(data.amount_cents));
  if (!(valor > 0 && valor <= credito)) falha('invalid-argument', credito ? `Devolva até ${reais(credito)}.` : 'Não há valor a devolver nesta participação.');
  if (!P.PAY_METHODS.includes(data.method)) falha('invalid-argument', 'Forma de devolução inválida.');
  const devolucao = {
    id: `r${ctx.now.toString(36)}${Math.random().toString(36).slice(2, 6)}`, kind: 'refund', amount_cents: valor, method: data.method,
    note: texto(data.note, 200), at_ms: ctx.now, by: actor.uid, by_name: await nomeDe(ctx, actor.uid),
  };
  const { id: _id, ...resto } = due;
  const d = comDerivados({ ...resto, payments: [...(due.payments || []), devolucao], updated_ms: ctx.now });
  const batch = ctx.db.batch();
  batch.set(ref, d);
  auditoria(ctx, batch, actor, 'event_finance_refund', { target: alvo.key, due_id: due.id, amount_cents: valor, method: data.method });
  if (due.payer_uid && due.payer_uid !== actor.uid) {
    aviso(ctx, batch, due.payer_uid, {
      title: tx('Devolução registrada: {evento}', { evento: alvo.title }),
      message: tx('A organização registrou a devolução de {valor} para você.', { valor: reais(valor) }),
      link: linkDoFinanceiro(alvo),
    });
  }
  await batch.commit();
  return { ok: true, due: paraTela({ id: ref.id, ...d }, cfg, ctx.now) };
}

/* ------------------------------------- contas do evento (docs/59 §7) -- */
/*
 * Receitas e despesas além das participações, com a régua das contas da
 * federação e do clube (`federationAccountsPolicy.validateEntry`, escopo
 * `event`): lançamento não se apaga, ESTORNA com motivo; o PREVISTO (ainda vai
 * pagar ou receber) entra no saldo previsto e vira realizado em "Pago".
 */

const reais = (c) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format((Number(c) || 0) / 100);
const extensao = (ct) => (String(ct).split('/')[1] || 'bin').replace(/[^a-z0-9]/g, '').slice(0, 5) || 'bin';

function motivoLongo(v, oQue) {
  const m = texto(v, 500);
  if (m.length < A.REASON_MIN) falha('invalid-argument', `Diga o motivo ${oQue} (mínimo ${A.REASON_MIN} caracteres).`);
  return m;
}

async function lerLancamento(ctx, alvo, id) {
  const ref = ctx.db.collection(LEDGER).doc(String(id || '-'));
  const s = await ref.get();
  if (!s.exists || s.data().target_key !== alvo.key) falha('not-found', 'Lançamento não encontrado.');
  return { ref, e: { id: s.id, ...s.data() } };
}

/**
 * A MODALIDADE do lançamento (docs/65 §5.4), só nas contas do torneio: a
 * despesa (ou receita) daquela modalidade, para o "Resultado por modalidade"
 * do Painel. Opcional; tem de ser uma modalidade DESTE torneio.
 */
async function modalidadeDoLancamento(ctx, alvo, valor) {
  const id = texto(valor, 60);
  if (alvo.kind !== 'tournament' || !id) return '';
  const m = await ctx.db.collection('tournament_modalities').doc(id).get();
  if (!m.exists || String((m.data() || {}).tournament_id) !== String(alvo.id)) falha('invalid-argument', 'Essa modalidade não é deste torneio.');
  return id;
}

async function entryAdd(ctx, actor, data, { alvo, cfg, staff }) {
  exigeStaff(staff);
  exigeAberto(cfg);
  const entrada = data.entry || {};
  const planned = entrada.planned === true;
  const modalityId = await modalidadeDoLancamento(ctx, alvo, entrada.modality_id);
  // Previsto pode ter data futura (o dia em que vai pagar); realizado não.
  const r = A.validateEntry(entrada, { hoje: planned ? null : A.dateBR(ctx.now), scope: 'event' });
  if (!r.ok) falha('invalid-argument', Object.values(r.errors)[0]);
  const v = r.value;
  if (v.document && !String(v.document.path).startsWith(`evento-contas/${actor.uid}/`)) falha('permission-denied', 'O arquivo não foi enviado por você. Envie de novo.');
  const ref = ctx.db.collection(LEDGER).doc();
  const document = v.document ? await ac.oficializar(ctx, v.document, `evento-contas-oficial/${alvo.key}/${ref.id}.${extensao(v.document.content_type)}`, false) : null;
  const batch = ctx.db.batch();
  batch.set(ref, {
    target_key: alvo.key, target_kind: alvo.kind, target_id: alvo.id, ...v, ...(modalityId ? { modality_id: modalityId } : {}), document, planned, status: 'posted',
    created_by: actor.uid, created_by_name: await nomeDe(ctx, actor.uid), created_at_ms: ctx.now,
  });
  auditoria(ctx, batch, actor, 'event_ledger_add', { target: alvo.key, entry_id: ref.id, kind: v.kind, category: v.category, amount_cents: v.amount_cents, planned });
  await batch.commit();
  return { ok: true, entryId: ref.id };
}

async function entryVoid(ctx, actor, data, { alvo, cfg, staff }) {
  exigeStaff(staff);
  exigeAberto(cfg);
  const { ref, e } = await lerLancamento(ctx, alvo, data.entryId);
  if (e.status === 'void') falha('failed-precondition', 'Este lançamento já foi estornado.');
  const reason = motivoLongo(data.reason, 'do estorno');
  const batch = ctx.db.batch();
  batch.update(ref, { status: 'void', void_reason: reason, voided_by: actor.uid, voided_by_name: await nomeDe(ctx, actor.uid), voided_at_ms: ctx.now });
  auditoria(ctx, batch, actor, 'event_ledger_void', { target: alvo.key, entry_id: e.id, amount_cents: e.amount_cents, reason });
  await batch.commit();
  return { ok: true };
}

/** Os campos que a correção de um lançamento pode mudar (e que o histórico guarda). */
const CAMPOS_DO_LANCAMENTO = ['kind', 'category', 'date', 'amount_cents', 'description', 'counterparty'];

/**
 * CORRIGIR um lançamento (docs/59 §7.1): tipo, categoria, data, valor,
 * descrição, quem pagou ou recebeu e o anexo — sempre com motivo. A versão de
 * antes vai para `edits[]` (nunca se perde) e a auditoria leva o antes e o
 * depois. Estornado não se corrige (lance de novo); previsto segue previsto
 * (vira realizado em "Aconteceu"); com as contas fechadas, nada muda.
 * `keep_document: true` mantém o anexo; `entry.document` nulo tira (o arquivo
 * antigo fica guardado); um arquivo novo da pasta de quem corrige troca.
 */
async function entryEdit(ctx, actor, data, { alvo, cfg, staff }) {
  exigeStaff(staff);
  exigeAberto(cfg);
  const { ref, e } = await lerLancamento(ctx, alvo, data.entryId);
  if (e.status === 'void') falha('failed-precondition', 'Lançamento estornado não se corrige: lance de novo.');
  const reason = motivoLongo(data.reason, 'da correção');
  const entrada = data.entry || {};
  const manter = data.keep_document === true;
  const r = A.validateEntry({ ...entrada, document: manter ? null : entrada.document }, { hoje: e.planned ? null : A.dateBR(ctx.now), scope: 'event' });
  if (!r.ok) falha('invalid-argument', Object.values(r.errors)[0]);
  const v = r.value;
  // No torneio, a modalidade também se corrige (e entra no histórico).
  const campos = alvo.kind === 'tournament' ? [...CAMPOS_DO_LANCAMENTO, 'modality_id'] : CAMPOS_DO_LANCAMENTO;
  if (alvo.kind === 'tournament') v.modality_id = await modalidadeDoLancamento(ctx, alvo, entrada.modality_id);
  const antes = Object.fromEntries(campos.map((k) => [k, e[k] == null ? '' : e[k]]));
  const changed = campos.filter((k) => v[k] !== antes[k]);
  let document = e.document || null;
  if (!manter && (v.document || e.document)) {
    if (v.document) {
      if (!String(v.document.path).startsWith(`evento-contas/${actor.uid}/`)) falha('permission-denied', 'O arquivo não foi enviado por você. Envie de novo.');
      // Caminho novo a cada troca: o anexo de antes continua guardado, junto do histórico.
      document = await ac.oficializar(ctx, v.document, `evento-contas-oficial/${alvo.key}/${ref.id}-${ctx.now.toString(36)}.${extensao(v.document.content_type)}`, false);
    } else document = null;
    changed.push('document');
  }
  if (!changed.length) falha('failed-precondition', 'Nada mudou neste lançamento.');
  const nome = await nomeDe(ctx, actor.uid);
  const versao = { at_ms: ctx.now, by: actor.uid, by_name: nome, reason, changed, before: { ...antes, document_name: (e.document && e.document.name) || '' } };
  const so = (obj) => Object.fromEntries(changed.filter((k) => k !== 'document').map((k) => [k, obj[k]]));
  const batch = ctx.db.batch();
  batch.update(ref, {
    ...Object.fromEntries(campos.map((k) => [k, v[k]])), document,
    edits: [...(Array.isArray(e.edits) ? e.edits : []), versao].slice(-EDITS_MAX),
    edited_ms: ctx.now, edited_by: actor.uid, edited_by_name: nome,
    // Para a exclusão de conta achar quem corrigiu (o histórico é um vetor de objetos).
    editor_uids: [...new Set([...(Array.isArray(e.editor_uids) ? e.editor_uids : []), actor.uid])],
  });
  auditoria(ctx, batch, actor, 'event_ledger_edit', { target: alvo.key, entry_id: e.id, changed, before: so(antes), after: so(v), reason });
  await batch.commit();
  return { ok: true };
}

/** O previsto aconteceu: vira realizado na data em que foi pago (ou recebido), com o valor de verdade. */
async function entrySettle(ctx, actor, data, { alvo, cfg, staff }) {
  exigeStaff(staff);
  exigeAberto(cfg);
  const { ref, e } = await lerLancamento(ctx, alvo, data.entryId);
  if (e.status === 'void' || !e.planned) falha('failed-precondition', 'Este lançamento não está previsto.');
  const r = A.validateEntry({ ...e, document: null, date: data.date, amount_cents: data.amount_cents == null ? e.amount_cents : data.amount_cents }, { hoje: A.dateBR(ctx.now), scope: 'event' });
  if (!r.ok) falha('invalid-argument', r.errors.date || r.errors.amount_cents || Object.values(r.errors)[0]);
  const batch = ctx.db.batch();
  batch.update(ref, {
    planned: false, date: r.value.date, amount_cents: r.value.amount_cents, planned_amount_cents: e.amount_cents,
    settled_ms: ctx.now, settled_by: actor.uid, settled_by_name: await nomeDe(ctx, actor.uid),
  });
  auditoria(ctx, batch, actor, 'event_ledger_settle', { target: alvo.key, entry_id: e.id, planned_cents: e.amount_cents, amount_cents: r.value.amount_cents });
  await batch.commit();
  return { ok: true };
}

/** O anexo do lançamento: a pasta oficial é fechada à regra; sai daqui, para a organização. */
async function file(ctx, actor, data, { alvo, staff }) {
  exigeStaff(staff);
  const { e } = await lerLancamento(ctx, alvo, data.entryId);
  const path = String((e.document && e.document.path) || '');
  if (!path.startsWith(`evento-contas-oficial/${alvo.key}/`)) falha('not-found', 'Este lançamento não tem anexo.');
  if (!ctx.bucket) falha('unavailable', 'Arquivos indisponíveis no momento. Tente de novo.');
  const alvoArq = ctx.bucket.file(path);
  const [meta] = await alvoArq.getMetadata().catch(() => [null]);
  if (!meta) falha('not-found', 'O arquivo não está mais no servidor.');
  if (Number(meta.size) > A.FILE_MAX) falha('failed-precondition', 'Arquivo grande demais para abrir por aqui.');
  const [bytes] = await alvoArq.download();
  return { ok: true, name: e.document.name || 'arquivo', contentType: meta.contentType || 'application/octet-stream', base64: Buffer.from(bytes).toString('base64') };
}

async function lerTudo(ctx, alvo) {
  const [ds, ls] = await Promise.all([
    ctx.db.collection(DUES).where('target_key', '==', alvo.key).get(),
    ctx.db.collection(LEDGER).where('target_key', '==', alvo.key).get(),
  ]);
  // O rateio e o fechamento somam as parcelas dos parceiros (docs/65 §5), a mesma conta da tela.
  const contratos = await Partners.entradasDasContas(ctx, alvo.key);
  return { dues: ds.docs.map((d) => ({ id: d.id, ...d.data() })), ledger: [...ls.docs.map((d) => ({ id: d.id, ...d.data() })), ...contratos] };
}

/** Grava a parte de cada um (só onde mudou) e avisa quem tem conta. Em lotes. */
async function gravarRateio(ctx, actor, alvo, dues, shares) {
  const mudam = dues.filter((d) => (d.split_cents || 0) !== (shares[d.id] || 0));
  for (let i = 0; i < mudam.length; i += 150) {
    const batch = ctx.db.batch();
    mudam.slice(i, i + 150).forEach((due) => {
      const { id, ...resto } = due;
      const d = comDerivados({ ...resto, split_cents: shares[id] || 0, updated_ms: ctx.now });
      batch.set(ctx.db.collection(DUES).doc(id), d);
      if (due.payer_uid && due.payer_uid !== actor.uid && !due.cancelled && !due.waived) {
        aviso(ctx, batch, due.payer_uid, {
          title: tx('O valor da sua participação mudou: {evento}', { evento: alvo.title }),
          message: tx('Com o rateio das despesas, a sua participação passou a {valor}.', { valor: reais(d.amount_cents) }),
          link: linkDoFinanceiro(alvo),
        });
      }
    });
    await batch.commit(); // eslint-disable-line no-await-in-loop
  }
  return mudam.length;
}

/**
 * O RATEIO: as despesas (menos as outras receitas) divididas entre quem
 * participa pelo peso de cada categoria. A tela mostra antes a mesma conta;
 * se as contas mudaram entretanto (`expected_base_cents`), nada é gravado.
 */
async function splitApply(ctx, actor, data, { alvo, cfg, staff }) {
  exigeStaff(staff);
  exigeAberto(cfg);
  if (!cfg.enabled) falha('failed-precondition', 'Este evento não usa o financeiro.');
  const weights = P.normalizeWeights(cfg.categories, data.weights || {});
  const include = data.include_planned === true;
  const { dues, ledger } = await lerTudo(ctx, alvo);
  const base = P.splitBase(ledger, include);
  if (data.expected_base_cents != null && Math.trunc(Number(data.expected_base_cents)) !== base) falha('aborted', 'As contas mudaram enquanto você conferia. Confira o rateio de novo.');
  if (!base) falha('failed-precondition', 'Não há despesa para dividir.');
  const { shares, units } = P.splitShares(dues, base, weights);
  if (!units) falha('failed-precondition', 'Não há participações para dividir (confira os pesos).');
  const changed = await gravarRateio(ctx, actor, alvo, dues, shares);
  const batch = ctx.db.batch();
  batch.set(ctx.db.collection(SETTINGS).doc(alvo.key), {
    split: { weights, include_planned: include, base_cents: base, units, applied_ms: ctx.now, by_name: await nomeDe(ctx, actor.uid) },
  }, { merge: true });
  auditoria(ctx, batch, actor, 'event_finance_split', { target: alvo.key, base_cents: base, units, changed, include_planned: include });
  await batch.commit();
  return { ok: true, base_cents: base, changed };
}

/** Desfaz o rateio: a parte de cada um volta a zero. */
async function splitClear(ctx, actor, data, { alvo, cfg, staff }) {
  exigeStaff(staff);
  exigeAberto(cfg);
  const { dues } = await lerTudo(ctx, alvo);
  const changed = await gravarRateio(ctx, actor, alvo, dues, {});
  const batch = ctx.db.batch();
  batch.set(ctx.db.collection(SETTINGS).doc(alvo.key), { split: null }, { merge: true });
  auditoria(ctx, batch, actor, 'event_finance_split_cleared', { target: alvo.key, changed });
  await batch.commit();
  return { ok: true, changed };
}

/**
 * FECHAR AS CONTAS: congela o retrato (quanto entrou, quanto saiu, o saldo e
 * o destino dele). Depois disso nada muda até quem organiza reabrir, com
 * motivo. Com a transparência ligada, quem participa vê a prestação e é avisado.
 */
async function close(ctx, actor, data, { alvo, cfg }) {
  if (!podeArea(alvo, 'finance')) falha('permission-denied', 'Só quem organiza o evento fecha as contas.');
  exigeAberto(cfg);
  const { dues, ledger } = await lerTudo(ctx, alvo);
  const summary = P.accountsSummary(dues, ledger, cfg, ctx.now);
  const c = P.normalizeClosing(data, summary);
  if (c.error) falha('invalid-argument', c.error);
  const nome = await nomeDe(ctx, actor.uid);
  const closing = { ...summary, ...c.value, closed_ms: ctx.now, by_name: nome };
  const history = [...cfg.closing_history, { kind: 'closed', at_ms: ctx.now, by_name: nome }].slice(-HISTORY_MAX);
  const batch = ctx.db.batch();
  batch.set(ctx.db.collection(SETTINGS).doc(alvo.key), { closing, closing_history: history }, { merge: true });
  auditoria(ctx, batch, actor, 'event_finance_closed', { target: alvo.key, balance_cents: summary.balance_cents, destination: c.value.destination });
  await batch.commit();
  if (cfg.transparency === 'participants') {
    const uids = [...new Set(dues.filter((d) => d.payer_uid && d.payer_uid !== actor.uid && !d.cancelled).map((d) => d.payer_uid))];
    for (let i = 0; i < uids.length; i += 400) {
      const b = ctx.db.batch();
      uids.slice(i, i + 400).forEach((u) => aviso(ctx, b, u, {
        title: tx('As contas do evento "{evento}" foram fechadas', { evento: alvo.title }),
        message: tx('Veja quanto entrou, quanto saiu e o saldo no financeiro do evento.'),
        link: linkDoFinanceiro(alvo),
      }));
      await b.commit(); // eslint-disable-line no-await-in-loop
    }
  }
  return { ok: true, closing };
}

async function reopenAccounts(ctx, actor, data, { alvo, cfg }) {
  if (!podeArea(alvo, 'finance')) falha('permission-denied', 'Só quem organiza o evento reabre as contas.');
  if (!cfg.closing) falha('failed-precondition', 'As contas do evento já estão abertas.');
  const reason = motivoLongo(data.reason, 'para reabrir');
  const history = [...cfg.closing_history, { kind: 'reopened', at_ms: ctx.now, by_name: await nomeDe(ctx, actor.uid), reason }].slice(-HISTORY_MAX);
  const batch = ctx.db.batch();
  batch.set(ctx.db.collection(SETTINGS).doc(alvo.key), { closing: null, closing_history: history }, { merge: true });
  auditoria(ctx, batch, actor, 'event_finance_reopened', { target: alvo.key, reason });
  await batch.commit();
  return { ok: true };
}

/** Exportação de dados (LGPD): as participações da pessoa. Não pede a flag. */
async function mine(ctx, actor) {
  if (!actor || !actor.uid) falha('unauthenticated', 'Entre na sua conta.');
  const [s, pagoPorOutro] = await Promise.all([
    ctx.db.collection(DUES).where('payer_uid', '==', actor.uid).get(),
    ctx.db.collection(DUES).where('covered_uids', 'array-contains', actor.uid).get(),
  ]);
  return {
    ok: true,
    // Onde a minha parte foi paga por outra pessoa (docs/59 §6.1): só quem pagou e a situação.
    covered_by: pagoPorOutro.docs.map((x) => ({ target_key: x.data().target_key, payer_name: x.data().payer_name || '', status: P.dueStatus(x.data()) })),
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

/**
 * "Precisa de você" (Minha área): o que a pessoa ainda deve, só nos eventos com
 * o financeiro LIGADO e sem "Já paguei" informado. Uma consulta por `payer_uid`
 * + um documento de ajustes e um de evento por alvo (até 20 alvos).
 * No TORNEIO (docs/64 §9) o aviso fica até a organização confirmar: com
 * "Já paguei" ou comprovante a verificar ele segue, dizendo que está em
 * conferência; some quando o torneio termina, é cancelado ou arquivado.
 */
async function pending(ctx, actor) {
  if (!actor || !actor.uid) falha('unauthenticated', 'Entre na sua conta.');
  const g = await ctx.db.collection('platform_settings').doc('global').get();
  const flags = g.exists ? (g.data().feature_flags || {}) : {};
  const ligado = (kind) => flags[flagDo(kind)] === true;
  if (!ligado('club_event') && !ligado('tournament')) return { ok: true, items: [] };
  const s = await ctx.db.collection(DUES).where('payer_uid', '==', actor.uid).get();
  const porAlvo = new Map();
  for (const x of s.docs) {
    const d = x.data();
    const falta = P.dueBalance(d);
    const torneio = d.target_kind === 'tournament';
    if (!falta || (d.declared_ms && !torneio) || !d.target_key || !d.target_id || !ligado(d.target_kind)) continue;
    const atual = porAlvo.get(d.target_key) || { key: d.target_key, kind: d.target_kind, id: d.target_id, balance_cents: 0, checking_cents: 0, declared: false };
    atual.balance_cents += falta;
    atual.checking_cents += P.pendingProofCents(d);
    atual.declared = atual.declared || Boolean(d.declared_ms);
    porAlvo.set(d.target_key, atual);
  }
  const alvos = [...porAlvo.values()].slice(0, 20);
  const items = await Promise.all(alvos.map(async (a) => {
    const evento = a.kind === 'club_event';
    const torneio = a.kind === 'tournament';
    const pessoa = a.kind === 'person_event';
    const [cfg, doc] = await Promise.all([
      ctx.db.collection(SETTINGS).doc(a.key).get(),
      ctx.db.collection(torneio ? 'tournaments' : colDoAlvo(a)).doc(a.id).get(),
    ]);
    if (!cfg.exists || cfg.data().enabled !== true || !doc.exists) return null;
    const e = doc.data();
    if (evento && !e.club_id) return null;
    if (torneio && (e.archived === true || ['finished', 'cancelled'].includes(e.status))) return null;
    const link = evento ? `/clubes/${e.club_id}/eventos/${a.id}?aba=financeiro`
      : torneio ? `/torneios/${a.id}?sacola=1` : pessoa ? `/eventos/${a.id}` : `/dia-de-jogo/${a.id}`;
    const payBy = cfg.data().pay_by_ms || (torneio && Number(e.payment_deadline_ms) > 0 ? Number(e.payment_deadline_ms) : null);
    return {
      key: a.key, kind: a.kind, id: a.id, title: texto(e.title || e.name || '', 120), balance_cents: a.balance_cents,
      pay_by_ms: payBy,
      ...(torneio ? { pay_window: P.payWindow(payBy, ctx.now), checking_cents: Math.min(a.checking_cents, a.balance_cents), declared: a.declared } : {}),
      link,
    };
  }));
  return { ok: true, items: items.filter(Boolean).sort((x, y) => (x.pay_by_ms || Infinity) - (y.pay_by_ms || Infinity)) };
}

const ACOES = {
  get, save, choose, declare, proof, pay, revert, refund,
  proof_remove: proofRemove,
  proof_review: proofReview,
  staff_set: staffSet,
  waive: (ctx, actor, data, c) => marcar(ctx, actor, data, c, 'waive'),
  cancel: (ctx, actor, data, c) => marcar(ctx, actor, data, c, 'cancel'),
  reopen: (ctx, actor, data, c) => marcar(ctx, actor, data, c, 'reopen'),
  // As contas do evento (os nomes das ações são os das contas da federação/clube: a mesma aba chama).
  entry_add: entryAdd,
  entry_void: entryVoid,
  entry_settle: entrySettle,
  entry_edit: entryEdit,
  pay_edit: payEdit,
  file,
  split_apply: splitApply,
  split_clear: splitClear,
  close,
  reopen_accounts: reopenAccounts,
};

async function finance(ctx, actor, data = {}) {
  if (data.action === 'mine') return mine(ctx, actor);
  if (data.action === 'pending') return pending(ctx, actor);
  const fn = Object.hasOwn(ACOES, data.action) ? ACOES[data.action] : undefined;
  if (!fn) falha('invalid-argument', 'Ação desconhecida.');
  const c = await contexto(ctx, actor, data);
  const out = await fn(ctx, actor, data, c);
  // No torneio, o que muda o pago muda a situação das inscrições (paga ⇒ confirmada).
  if (c.alvo.kind === 'tournament' && ACERTA_INSCRICOES.has(data.action)) await bag.sincronizar(ctx, c.alvo.id);
  return out;
}

const ACERTA_INSCRICOES = new Set(['declare', 'proof_remove', 'proof_review', 'pay', 'revert', 'refund', 'pay_edit', 'staff_set', 'waive', 'reopen', 'split_apply', 'split_clear']);

/** O evento ou o dia foi APAGADO: os ajustes, as participações, os lançamentos e os anexos vão junto. */
async function cleanupFinance(ctx, key) {
  const [s, l] = await Promise.all([
    ctx.db.collection(DUES).where('target_key', '==', key).get(),
    ctx.db.collection(LEDGER).where('target_key', '==', key).get(),
  ]);
  const refs = [...s.docs.map((d) => d.ref), ...l.docs.map((d) => d.ref), ctx.db.collection(SETTINGS).doc(key)];
  for (let i = 0; i < refs.length; i += 400) {
    const b = ctx.db.batch();
    refs.slice(i, i + 400).forEach((r) => b.delete(r));
    await b.commit(); // eslint-disable-line no-await-in-loop
  }
  if (ctx.bucket && l.size) await ctx.bucket.deleteFiles({ prefix: `evento-contas-oficial/${key}/` }).catch(() => {});
  return { dues: s.size, ledger: l.size };
}

module.exports = {
  finance, cleanupFinance, SETTINGS, DUES, LEDGER,
  // Para o robô conferidor (proofCheck.js): as mesmas portas de acesso e de arquivo.
  contexto, lerDue, dueId, chaveDaLeitura, robo, PROOF_RE, PROOF_MAX_BYTES,
};
