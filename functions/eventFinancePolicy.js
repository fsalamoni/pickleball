/**
 * FINANCEIRO DO EVENTO — a régua (lado do SERVIDOR). Cópia de
 * `src/modules/events/domain/finance.js`, com paridade em
 * `eventFinance.test.js`: mudar num lado só reprova. Doc: docs/59 §6.
 *
 * Valores sempre em CENTAVOS inteiros. Os ids gravados (status, forma de
 * pagamento, tipo de categoria, transparência) são contrato: nunca renomeie.
 */
const CATEGORIES_MAX = 12;
const EXTRAS_MAX = 12;
const OPTIONS_MAX = 10;
const TREASURERS_MAX = 10;
const QTY_MAX = 20;
const PRICE_MAX_CENTS = 10000000; // R$ 100.000,00
/** Quem a categoria é: adulto ou criança. */
const CATEGORY_KINDS = Object.freeze(['adult', 'child']);
/** Como o pagamento chegou. */
const PAY_METHODS = Object.freeze(['pix', 'cash', 'card', 'transfer']);
/** Quem vê o resumo: só a organização, ou também quem participa (nunca quem pagou o quê). */
const TRANSPARENCY = Object.freeze(['staff', 'participants']);
/** Situação de uma participação. */
const DUE_STATUS = Object.freeze({
  OPEN: 'open', DECLARED: 'declared', PARTIAL: 'partial', PAID: 'paid', CREDIT: 'credit', WAIVED: 'waived', CANCELLED: 'cancelled',
});
/** Ordem da lista da organização: o que pede ação primeiro. */
const STATUS_ORDER = Object.freeze(['credit', 'declared', 'partial', 'open', 'paid', 'waived', 'cancelled']);
/** O que acontece com o saldo ao fechar as contas. */
const CLOSE_DESTINATIONS = Object.freeze(['none', 'returned', 'kept', 'donated', 'other']);
/** Peso da categoria no rateio, em %: 100 paga a parte inteira, 50 meia, 0 não entra. */
const SPLIT_WEIGHT_MAX = 100;
const CLOSE_NOTE_MAX = 500;
const PAY_LINK_MAX = 500;
// A imagem do QR Pix enviada pela organização (docs/64 §5): só da pasta `uploads/{uid}/pix-qr/` do Storage (o mesmo desenho do logo de patrocínio).
const PIX_QR_URL_RE = /^https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/[\w.-]+\/o\/uploads%2F[\w-]+%2Fpix-qr%2F[\w.-]+\?alt=media(&token=[\w-]+)?$/;
/** O comprovante do "Já paguei" (docs/64 §8): cada evento ou torneio escolhe se é obrigatório. */
const PROOF_MODES = Object.freeze(['optional', 'required']);
/** Situação de cada comprovante: a verificar, aceito (virou pagamento) ou recusado (com o motivo). */
const PROOF_STATUS = Object.freeze({ PENDING: 'pending', ACCEPTED: 'accepted', REJECTED: 'rejected' });
const PROOFS_MAX = 10;

const ID_RE = /^[a-z0-9_-]{1,24}$/;
const EMAIL_RE = /^[^\s@/]+@[^\s@/]+\.[^\s@/]{2,}$/;
const texto = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
const inteiro = (v) => (Number.isFinite(Number(v)) ? Math.trunc(Number(v)) : NaN);
const precoOk = (c) => Number.isInteger(c) && c >= 0 && c <= PRICE_MAX_CENTS;

/**
 * O que quem organiza mandou → os ajustes que valem, ou `{ error }`.
 * Ligado exige ao menos uma categoria.
 */
function normalizeFinance(s = {}, opts = {}) {
  const cats = Array.isArray(s.categories) ? s.categories : [];
  const exts = Array.isArray(s.extras) ? s.extras : [];
  if (cats.length > CATEGORIES_MAX) return { error: 'Categorias demais (até 12).' };
  if (exts.length > EXTRAS_MAX) return { error: 'Itens extras demais (até 12).' };
  const ids = new Set();
  const categories = [];
  for (const c of cats) {
    const id = String((c && c.id) || '');
    const name = texto(c && c.name, 40);
    const price = inteiro(c && c.price_cents);
    if (!ID_RE.test(id) || ids.has(id)) return { error: 'Categoria inválida.' };
    if (!name) return { error: 'Toda categoria precisa de um nome.' };
    if (!precoOk(price)) return { error: 'Valor da categoria inválido.' };
    ids.add(id);
    categories.push({ id, name, price_cents: price, kind: CATEGORY_KINDS.includes(c.kind) ? c.kind : 'adult', plays: c.plays !== false });
  }
  const extras = [];
  for (const x of exts) {
    const id = String((x && x.id) || '');
    const name = texto(x && x.name, 40);
    const price = inteiro(x && x.price_cents);
    if (!ID_RE.test(id) || ids.has(id)) return { error: 'Item extra inválido.' };
    if (!name) return { error: 'Todo item extra precisa de um nome.' };
    if (!precoOk(price)) return { error: 'Valor do item extra inválido.' };
    const opts = [...new Set((Array.isArray(x.options) ? x.options : []).map((o) => texto(o, 12)).filter(Boolean))];
    if (opts.length > OPTIONS_MAX) return { error: 'Opções demais num item (até 10).' };
    ids.add(id);
    // Quem fornece o item (docs/65 §8.7): o id de um parceiro do evento, só um rótulo para a organização.
    const pid = texto(x && x.partner_id, 60);
    extras.push({ id, name, price_cents: price, options: opts, ...(pid ? { partner_id: pid } : {}) });
  }
  const enabled = s.enabled === true;
  // O torneio (sacola, docs/64) não tem categorias: as linhas saem das inscrições.
  if (enabled && !categories.length && !opts.noCategories) return { error: 'Cadastre ao menos uma categoria de participação.' };
  // Link de pagamento de fora (cartão, boleto, plataforma de inscrição): só https.
  const link = String(s.pay_link_url == null ? '' : s.pay_link_url).trim();
  if (link && (link.length > PAY_LINK_MAX || !/^https:\/\/[^\s/$.?#][^\s]*$/i.test(link))) return { error: 'Link de pagamento inválido (comece com https://).' };
  const qr = String(s.pix_qr_url == null ? '' : s.pix_qr_url).trim();
  if (qr && (qr.length > PAY_LINK_MAX || !PIX_QR_URL_RE.test(qr))) return { error: 'Imagem do QR Pix inválida. Envie a imagem de novo.' };
  const tes = [...new Set((Array.isArray(s.treasurers) ? s.treasurers : []).map((u) => String(u || '').slice(0, 128)).filter(Boolean))];
  if (tes.length > TREASURERS_MAX) return { error: 'Tesoureiros demais (até 10).' };
  const prazo = Number(s.pay_by_ms);
  return {
    settings: {
      enabled,
      pix_key: texto(s.pix_key, 77),
      receiver_name: texto(s.receiver_name, 25),
      city: texto(s.city, 15),
      instructions: String(s.instructions == null ? '' : s.instructions).trim().slice(0, 500),
      categories,
      extras,
      pay_by_ms: Number.isFinite(prazo) && prazo > 0 ? prazo : null,
      treasurers: tes,
      transparency: TRANSPARENCY.includes(s.transparency) ? s.transparency : 'staff',
      pay_link_url: link,
      pay_link_label: link ? texto(s.pay_link_label, 40) : '',
      pix_qr_url: qr,
      proof_mode: PROOF_MODES.includes(s.proof_mode) ? s.proof_mode : 'optional',
    },
  };
}

/**
 * A escolha de quem paga (categorias e extras, com quantidade) → as linhas
 * com o preço DE AGORA (mudar a tabela depois não muda o que já foi
 * escolhido), ou `{ error }`.
 */
function normalizeSelection(settings, sel = {}) {
  const cats = new Map((settings.categories || []).map((c) => [c.id, c]));
  const lines = new Map();
  for (const l of (Array.isArray(sel.lines) ? sel.lines : [])) {
    const c = cats.get(String((l && l.cat) || ''));
    const q = inteiro(l && l.qty);
    if (!c) return { error: 'Categoria inexistente.' };
    if (!(q >= 1 && q <= QTY_MAX)) return { error: 'Quantidade inválida.' };
    const atual = lines.get(c.id);
    const qty = Math.min(QTY_MAX, (atual ? atual.qty : 0) + q);
    lines.set(c.id, { cat: c.id, name: c.name, kind: c.kind, plays: c.plays, qty, price_cents: c.price_cents });
  }
  if (!lines.size) return { error: 'Escolha ao menos uma categoria.' };
  const ex = normalizeExtras(settings, sel.extras);
  return ex.error ? ex : { lines: [...lines.values()], extras: ex.extras };
}

/**
 * Só os itens extras (com a opção e o preço DE AGORA) → `{ extras }` ou
 * `{ error }`. No torneio (docs/64 §7) é tudo o que o atleta escolhe: as
 * linhas saem das inscrições.
 */
function normalizeExtras(settings, list) {
  const exts = new Map((settings.extras || []).map((x) => [x.id, x]));
  const extras = new Map();
  for (const e of (Array.isArray(list) ? list : [])) {
    const x = exts.get(String((e && e.id) || ''));
    const q = inteiro(e && e.qty);
    if (!x) return { error: 'Item extra inexistente.' };
    if (!(q >= 1 && q <= QTY_MAX)) return { error: 'Quantidade inválida.' };
    const option = texto(e && e.option, 12);
    if (x.options.length ? !x.options.includes(option) : option) return { error: 'Opção inválida.' };
    const k = `${x.id}|${option}`;
    const atual = extras.get(k);
    extras.set(k, { id: x.id, name: x.name, option, qty: Math.min(QTY_MAX, (atual ? atual.qty : 0) + q), price_cents: x.price_cents });
  }
  return { extras: [...extras.values()] };
}

/**
 * QUEM É cada pessoa da participação (docs/59 §6.1): quem paga por outros diz
 * quem são — uma conta da plataforma (`uid`) ou um nome, com e-mail opcional.
 * Cada pessoa cai numa categoria escolhida e cabe na quantidade dela; quem
 * fica sem dizer segue valendo como antes (só a quantidade). → `{ people }` ou `{ error }`.
 */
function normalizePeople(lines = [], people = []) {
  const vagas = new Map((Array.isArray(lines) ? lines : []).map((l) => [String(l.cat), inteiro(l.qty) || 0]));
  const usados = new Map();
  const uids = new Set();
  const ids = new Set();
  const out = [];
  for (const p of (Array.isArray(people) ? people : [])) {
    const cat = String((p && p.cat) || '');
    if (!vagas.has(cat)) return { error: 'Pessoa numa categoria que não foi escolhida.' };
    const n = (usados.get(cat) || 0) + 1;
    if (n > vagas.get(cat)) return { error: 'Há mais pessoas do que a quantidade escolhida.' };
    usados.set(cat, n);
    const pedido = String((p && p.id) || '');
    const id = ID_RE.test(pedido) && !ids.has(pedido) ? pedido : `p${out.length + 1}`;
    ids.add(id);
    const uid = p && p.uid ? String(p.uid).slice(0, 128) : '';
    if (uid) {
      if (uid.includes('/')) return { error: 'Pessoa inválida.' };
      if (uids.has(uid)) return { error: 'A mesma pessoa aparece duas vezes.' };
      uids.add(uid);
      out.push({ id, cat, uid, name: texto(p.name, 80) });
      continue;
    }
    const name = texto(p && p.name, 80);
    if (!name) return { error: 'Diga o nome de cada pessoa.' };
    const email = texto(p && p.email, 200).toLowerCase();
    if (email && !EMAIL_RE.test(email)) return { error: 'E-mail inválido.' };
    out.push({ id, cat, name, ...(email ? { email } : {}) });
  }
  return { people: out };
}

/** As contas que a participação cobre, menos quem paga (é por elas que ninguém paga duas vezes). */
function coveredUids(due = {}) {
  return [...new Set((Array.isArray(due.people) ? due.people : []).map((p) => p && p.uid).filter((u) => u && u !== due.payer_uid))];
}

/**
 * O valor devido: linhas + extras + parte do rateio + ajuste (desconto negativo), nunca abaixo de zero.
 * Linha `outside` (inscrição de torneio paga fora da sacola, docs/64) aparece mas não soma.
 */
function dueAmount(due = {}) {
  const soma = (arr) => (Array.isArray(arr) ? arr : []).reduce((t, l) => t + (l && l.outside ? 0 : (inteiro(l.qty) || 0) * (inteiro(l.price_cents) || 0)), 0);
  return Math.max(0, soma(due.lines) + soma(due.extras) + Math.max(0, inteiro(due.split_cents) || 0) + (inteiro(due.adjust_cents) || 0));
}

/** O que já entrou (pagamentos não estornados), menos o que foi DEVOLVIDO (`kind: 'refund'`). */
function paidCents(due = {}) {
  return (Array.isArray(due.payments) ? due.payments : [])
    .filter((p) => p && !p.reverted_ms)
    .reduce((t, p) => t + (p.kind === 'refund' ? -1 : 1) * Math.max(0, inteiro(p.amount_cents) || 0), 0);
}

/** Os comprovantes ainda A VERIFICAR (cada um com o valor que a pessoa disse). */
function pendingProofs(due = {}) {
  return (Array.isArray(due.proofs) ? due.proofs : []).filter((p) => p && p.status === PROOF_STATUS.PENDING);
}

/** Quanto os comprovantes a verificar dizem que foi pago: cobre a inscrição PROVISORIAMENTE até alguém conferir. */
function pendingProofCents(due = {}) {
  return pendingProofs(due).reduce((t, p) => t + Math.max(0, inteiro(p.amount_cents) || 0), 0);
}

/** A situação, derivada do que está gravado (nunca digitada). */
function dueStatus(due = {}) {
  if (due.cancelled) return DUE_STATUS.CANCELLED;
  if (due.waived) return DUE_STATUS.WAIVED;
  const devido = dueAmount(due);
  const pago = paidCents(due);
  if (pago > devido) return DUE_STATUS.CREDIT;
  if (pago >= devido) return DUE_STATUS.PAID;
  if (pago > 0) return DUE_STATUS.PARTIAL;
  if (due.declared_ms) return DUE_STATUS.DECLARED;
  return DUE_STATUS.OPEN;
}

/** Falta pagar (0 em dispensada/cancelada). */
function dueBalance(due = {}) {
  const st = dueStatus(due);
  if (st === DUE_STATUS.WAIVED || st === DUE_STATUS.CANCELLED) return 0;
  return Math.max(0, dueAmount(due) - paidCents(due));
}

/** Pagou a mais (valor baixou, inscrição cancelada): a devolver ou em crédito. 0 em dispensada/cancelada. */
function dueCredit(due = {}) {
  return dueStatus(due) === DUE_STATUS.CREDIT ? paidCents(due) - dueAmount(due) : 0;
}

/**
 * O prazo de pagamento em relação a hoje, no horário de Brasília (docs/64 §9):
 * 'none' sem prazo; 'open' antes do dia; 'last_day' no dia do prazo, até a hora;
 * 'closed' depois dele (só a organização registra pagamento).
 */
function payWindow(payByMs, now) {
  const prazo = Number(payByMs);
  if (!Number.isFinite(prazo) || prazo <= 0) return 'none';
  if (now > prazo) return 'closed';
  const dia = (ms) => new Date(ms - 3 * 3600000).toISOString().slice(0, 10);
  return dia(now) === dia(prazo) ? 'last_day' : 'open';
}

/** Passou do prazo de pagamento e ainda falta? */
function dueOverdue(due, settings, now) {
  return Boolean(settings && settings.pay_by_ms && now > settings.pay_by_ms && dueBalance(due) > 0);
}

/**
 * O resumo: quantos, quanto se espera, quanto entrou, quanto falta, por
 * situação, e quantas unidades de cada categoria e de cada extra (com opção).
 */
function financeSummary(dues = [], settings = {}, now = 0) {
  const out = {
    people: 0, expected_cents: 0, received_cents: 0, to_receive_cents: 0, to_refund_cents: 0, overdue: 0,
    by_status: { open: 0, declared: 0, partial: 0, paid: 0, credit: 0, waived: 0, cancelled: 0 }, proofs_pending: 0,
    categories: {}, extras: {},
  };
  dues.forEach((d) => {
    const st = dueStatus(d);
    out.by_status[st] += 1;
    out.received_cents += paidCents(d);
    if (st === DUE_STATUS.CANCELLED) return;
    out.people += (Array.isArray(d.lines) ? d.lines : []).reduce((t, l) => t + (inteiro(l.qty) || 0), 0);
    if (st !== DUE_STATUS.WAIVED) out.expected_cents += dueAmount(d);
    out.to_receive_cents += dueBalance(d);
    out.to_refund_cents += dueCredit(d);
    if (dueOverdue(d, settings, now)) out.overdue += 1;
    out.proofs_pending += pendingProofs(d).length;
    (d.lines || []).forEach((l) => { out.categories[l.cat] = (out.categories[l.cat] || 0) + (inteiro(l.qty) || 0); });
    (d.extras || []).forEach((e) => { const k = `${e.id}|${e.option || ''}`; out.extras[k] = (out.extras[k] || 0) + (inteiro(e.qty) || 0); });
  });
  return out;
}

/** Ordem da lista da organização: pede ação primeiro, depois por nome. */
function sortDues(dues = []) {
  const peso = (d) => STATUS_ORDER.indexOf(dueStatus(d));
  return [...dues].sort((a, b) => peso(a) - peso(b) || String(a.payer_name || '').localeCompare(String(b.payer_name || ''), 'pt-BR'));
}

/* --------------------------------------- contas do evento (docs/59 §7) -- */

/**
 * Os lançamentos que valem (o estornado fica fora), separados em realizados
 * e PREVISTOS (`planned`: ainda vai pagar ou receber), com os realizados por categoria.
 */
function ledgerTotals(ledger = []) {
  const out = { income_cents: 0, expense_cents: 0, planned_income_cents: 0, planned_expense_cents: 0, income: {}, expense: {} };
  (Array.isArray(ledger) ? ledger : []).forEach((e) => {
    if (!e || e.status === 'void') return;
    const v = Math.max(0, inteiro(e.amount_cents) || 0);
    const desp = e.kind === 'expense';
    if (e.planned) { out[desp ? 'planned_expense_cents' : 'planned_income_cents'] += v; return; }
    out[desp ? 'expense_cents' : 'income_cents'] += v;
    const m = desp ? out.expense : out.income;
    const cat = String(e.category || (desp ? 'other_expense' : 'other_income'));
    m[cat] = (m[cat] || 0) + v;
  });
  return out;
}

/**
 * As contas do evento: participações recebidas e a receber, outras receitas,
 * despesas (realizadas e previstas), o saldo de hoje e o saldo previsto.
 */
function accountsSummary(dues = [], ledger = [], settings = {}, now = 0) {
  const f = financeSummary(dues, settings, now);
  const l = ledgerTotals(ledger);
  const balance = f.received_cents + l.income_cents - l.expense_cents;
  return {
    people: f.people,
    participations_cents: f.received_cents,
    to_receive_cents: f.to_receive_cents,
    other_income_cents: l.income_cents,
    expense_cents: l.expense_cents,
    planned_income_cents: l.planned_income_cents,
    planned_expense_cents: l.planned_expense_cents,
    balance_cents: balance,
    expected_balance_cents: balance + f.to_receive_cents + l.planned_income_cents - l.planned_expense_cents,
    income_by_category: l.income,
    expense_by_category: l.expense,
  };
}

/** Os pesos do rateio por categoria (inteiro de 0 a 100; o que faltar ou vier errado vale 100). */
function normalizeWeights(categories = [], weights = {}) {
  const out = {};
  (Array.isArray(categories) ? categories : []).forEach((c) => {
    const w = inteiro(weights && weights[c.id]);
    out[c.id] = Number.isInteger(w) && w >= 0 && w <= SPLIT_WEIGHT_MAX ? w : SPLIT_WEIGHT_MAX;
  });
  return out;
}

/** O que o rateio divide: as despesas menos as outras receitas (com as previstas, se escolhido), nunca negativo. */
function splitBase(ledger = [], includePlanned = false) {
  const l = ledgerTotals(ledger);
  const desp = l.expense_cents + (includePlanned ? l.planned_expense_cents : 0);
  const rec = l.income_cents + (includePlanned ? l.planned_income_cents : 0);
  return Math.max(0, desp - rec);
}

/**
 * O RATEIO: a base dividida entre as participações que valem (dispensada e
 * cancelada ficam fora) pelo peso de cada categoria × quantidade. Em centavos
 * inteiros: cada um recebe a parte arredondada para baixo e o que sobra vai,
 * um centavo por vez, aos maiores restos (empate pelo id) — a soma é
 * exatamente a base. → `{ shares: { [id]: centavos }, units, base_cents }`.
 */
function splitShares(dues = [], base = 0, weights = {}) {
  const b = Math.max(0, inteiro(base) || 0);
  const pesos = (Array.isArray(dues) ? dues : []).map((d) => {
    const fora = d.cancelled || d.waived;
    const w = fora ? 0 : (Array.isArray(d.lines) ? d.lines : []).reduce((t, l) => {
      const p = inteiro(weights[l.cat]);
      return t + (inteiro(l.qty) || 0) * (Number.isInteger(p) ? p : SPLIT_WEIGHT_MAX);
    }, 0);
    return { id: String(d.id || ''), w: Math.max(0, w) };
  });
  const units = pesos.reduce((t, p) => t + p.w, 0);
  const shares = {};
  if (!units) { pesos.forEach((p) => { shares[p.id] = 0; }); return { shares, units, base_cents: b }; }
  let sobra = b;
  const restos = pesos.map((p) => {
    const exato = b * p.w;
    shares[p.id] = Math.floor(exato / units);
    sobra -= shares[p.id];
    return { id: p.id, r: exato % units };
  });
  restos.filter((x) => x.r > 0).sort((x, y) => y.r - x.r || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0)).slice(0, sobra)
    .forEach((x) => { shares[x.id] += 1; });
  return { shares, units, base_cents: b };
}

/** O fechamento: o destino do saldo (sobrou dinheiro ⇒ diga o que acontece com ele) e a nota. → `{ value }` ou `{ error }`. */
function normalizeClosing(input = {}, summary = {}) {
  const note = String(input.note == null ? '' : input.note).trim().slice(0, CLOSE_NOTE_MAX);
  const sobra = (inteiro(summary.balance_cents) || 0) > 0;
  const destination = CLOSE_DESTINATIONS.includes(input.destination) ? input.destination : 'none';
  if (sobra && destination === 'none') return { error: 'Sobrou dinheiro: diga o que acontece com o saldo.' };
  if (destination === 'other' && note.length < 3) return { error: 'Explique o destino do saldo na nota.' };
  return { value: { destination: sobra ? destination : 'none', note } };
}

module.exports = {
  CATEGORIES_MAX, EXTRAS_MAX, OPTIONS_MAX, TREASURERS_MAX, QTY_MAX, PRICE_MAX_CENTS,
  CATEGORY_KINDS, PAY_METHODS, TRANSPARENCY, DUE_STATUS, STATUS_ORDER, CLOSE_DESTINATIONS, SPLIT_WEIGHT_MAX, CLOSE_NOTE_MAX, PAY_LINK_MAX, PIX_QR_URL_RE, PROOF_MODES, PROOF_STATUS, PROOFS_MAX,
  normalizeFinance, normalizeSelection, normalizeExtras, normalizePeople, coveredUids, dueAmount, paidCents, pendingProofs, pendingProofCents, dueStatus, dueBalance, dueCredit, dueOverdue, payWindow, financeSummary, sortDues,
  ledgerTotals, accountsSummary, normalizeWeights, splitBase, splitShares, normalizeClosing,
};
