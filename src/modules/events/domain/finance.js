/**
 * FINANCEIRO DO EVENTO — a régua (lado da TELA). Cópia de
 * `functions/eventFinancePolicy.js`, com paridade em
 * `functions/eventFinance.test.js`: mudar num lado só reprova. Abaixo da
 * cópia ficam só o que a tela usa (rótulos, Pix, planilha). Doc: docs/59 §6.
 */
import { tk, t } from '@/core/i18n';
import { buildPixPayload } from '@/modules/tournament/domain/payment.js';
import { csvCell, csvReais } from '@/modules/federations/domain/charges.js';

export const CATEGORIES_MAX = 12;
export const EXTRAS_MAX = 12;
export const OPTIONS_MAX = 10;
export const TREASURERS_MAX = 10;
export const QTY_MAX = 20;
export const PRICE_MAX_CENTS = 10000000; // R$ 100.000,00
/** Quem a categoria é: adulto ou criança. */
export const CATEGORY_KINDS = Object.freeze(['adult', 'child']);
/** Como o pagamento chegou. */
export const PAY_METHODS = Object.freeze(['pix', 'cash', 'card', 'transfer']);
/** Quem vê o resumo: só a organização, ou também quem participa (nunca quem pagou o quê). */
export const TRANSPARENCY = Object.freeze(['staff', 'participants']);
/** Situação de uma participação. */
export const DUE_STATUS = Object.freeze({
  OPEN: 'open', DECLARED: 'declared', PARTIAL: 'partial', PAID: 'paid', WAIVED: 'waived', CANCELLED: 'cancelled',
});
/** Ordem da lista da organização: o que pede ação primeiro. */
export const STATUS_ORDER = Object.freeze(['declared', 'partial', 'open', 'paid', 'waived', 'cancelled']);

export const ID_RE = /^[a-z0-9_-]{1,24}$/;
const texto = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
const inteiro = (v) => (Number.isFinite(Number(v)) ? Math.trunc(Number(v)) : NaN);
const precoOk = (c) => Number.isInteger(c) && c >= 0 && c <= PRICE_MAX_CENTS;

/**
 * O que quem organiza mandou → os ajustes que valem, ou `{ error }`.
 * Ligado exige ao menos uma categoria.
 */
export function normalizeFinance(s = {}) {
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
    extras.push({ id, name, price_cents: price, options: opts });
  }
  const enabled = s.enabled === true;
  if (enabled && !categories.length) return { error: 'Cadastre ao menos uma categoria de participação.' };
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
    },
  };
}

/**
 * A escolha de quem paga (categorias e extras, com quantidade) → as linhas
 * com o preço DE AGORA (mudar a tabela depois não muda o que já foi
 * escolhido), ou `{ error }`.
 */
export function normalizeSelection(settings, sel = {}) {
  const cats = new Map((settings.categories || []).map((c) => [c.id, c]));
  const exts = new Map((settings.extras || []).map((x) => [x.id, x]));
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
  const extras = new Map();
  for (const e of (Array.isArray(sel.extras) ? sel.extras : [])) {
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
  return { lines: [...lines.values()], extras: [...extras.values()] };
}

/** O valor devido: linhas + extras + ajuste (desconto negativo), nunca abaixo de zero. */
export function dueAmount(due = {}) {
  const soma = (arr) => (Array.isArray(arr) ? arr : []).reduce((t, l) => t + (inteiro(l.qty) || 0) * (inteiro(l.price_cents) || 0), 0);
  return Math.max(0, soma(due.lines) + soma(due.extras) + (inteiro(due.adjust_cents) || 0));
}

/** O que já entrou (pagamentos não estornados). */
export function paidCents(due = {}) {
  return (Array.isArray(due.payments) ? due.payments : [])
    .filter((p) => p && !p.reverted_ms)
    .reduce((t, p) => t + Math.max(0, inteiro(p.amount_cents) || 0), 0);
}

/** A situação, derivada do que está gravado (nunca digitada). */
export function dueStatus(due = {}) {
  if (due.cancelled) return DUE_STATUS.CANCELLED;
  if (due.waived) return DUE_STATUS.WAIVED;
  const devido = dueAmount(due);
  const pago = paidCents(due);
  if (pago >= devido) return DUE_STATUS.PAID;
  if (pago > 0) return DUE_STATUS.PARTIAL;
  if (due.declared_ms) return DUE_STATUS.DECLARED;
  return DUE_STATUS.OPEN;
}

/** Falta pagar (0 em dispensada/cancelada). */
export function dueBalance(due = {}) {
  const st = dueStatus(due);
  if (st === DUE_STATUS.WAIVED || st === DUE_STATUS.CANCELLED) return 0;
  return Math.max(0, dueAmount(due) - paidCents(due));
}

/** Passou do prazo de pagamento e ainda falta? */
export function dueOverdue(due, settings, now) {
  return Boolean(settings && settings.pay_by_ms && now > settings.pay_by_ms && dueBalance(due) > 0);
}

/**
 * O resumo: quantos, quanto se espera, quanto entrou, quanto falta, por
 * situação, e quantas unidades de cada categoria e de cada extra (com opção).
 */
export function financeSummary(dues = [], settings = {}, now = 0) {
  const out = {
    people: 0, expected_cents: 0, received_cents: 0, to_receive_cents: 0, overdue: 0,
    by_status: { open: 0, declared: 0, partial: 0, paid: 0, waived: 0, cancelled: 0 },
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
    if (dueOverdue(d, settings, now)) out.overdue += 1;
    (d.lines || []).forEach((l) => { out.categories[l.cat] = (out.categories[l.cat] || 0) + (inteiro(l.qty) || 0); });
    (d.extras || []).forEach((e) => { const k = `${e.id}|${e.option || ''}`; out.extras[k] = (out.extras[k] || 0) + (inteiro(e.qty) || 0); });
  });
  return out;
}

/** Ordem da lista da organização: pede ação primeiro, depois por nome. */
export function sortDues(dues = []) {
  const peso = (d) => STATUS_ORDER.indexOf(dueStatus(d));
  return [...dues].sort((a, b) => peso(a) - peso(b) || String(a.payer_name || '').localeCompare(String(b.payer_name || ''), 'pt-BR'));
}


/* ------------------------------------------------- só da tela -- */

export const DUE_STATUS_LABELS = Object.freeze({
  open: tk('Em aberto'),
  declared: tk('Pagamento informado'),
  partial: tk('Pago em parte'),
  paid: tk('Pago'),
  waived: tk('Dispensado'),
  cancelled: tk('Cancelado'),
});
export const DUE_STATUS_TONES = Object.freeze({
  open: 'neutral', declared: 'blue', partial: 'amber', paid: 'green', waived: 'neutral', cancelled: 'neutral',
});
export const PAY_METHOD_LABELS = Object.freeze({
  pix: tk('Pix'), cash: tk('Dinheiro'), card: tk('Cartão'), transfer: tk('Transferência'),
});
export const CATEGORY_KIND_LABELS = Object.freeze({ adult: tk('Adulto'), child: tk('Criança') });
export const TRANSPARENCY_LABELS = Object.freeze({
  staff: tk('Só a organização vê o resumo'),
  participants: tk('Quem participa também vê o resumo (nunca quem pagou o quê)'),
});

/** Uma participação sem nada a pagar (categoria gratuita) aparece como "Gratuito", não "Pago". */
export function dueStatusLabel(due) {
  const st = dueStatus(due);
  if (st === DUE_STATUS.PAID && dueAmount(due) === 0) return t('Gratuito');
  return t(DUE_STATUS_LABELS[st]);
}

/** Identificador do Pix (até 25 letras e números), tirado do id da participação. */
export const dueTxid = (dueId) => String(dueId || '').replace(/[^A-Za-z0-9]/g, '').slice(-25) || '***';

/** O Pix copia e cola do que FALTA pagar desta participação; `null` sem chave ou sem saldo. */
export function duePixPayload(due, settings, fallbackName = '') {
  const falta = dueBalance(due);
  if (!settings?.pix_key || !due || falta <= 0) return null;
  return buildPixPayload({
    key: settings.pix_key,
    merchantName: settings.receiver_name || fallbackName || 'Evento',
    merchantCity: settings.city || 'BRASIL',
    amountCents: falta,
    txid: dueTxid(due.id),
  });
}

/** Id novo de categoria ou item (o servidor confere o formato). */
export const newFinanceId = (prefixo = 'c') => `${prefixo}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`.slice(0, 24);

/** A planilha da organização (uma linha por participação), separada por ";". */
export function duesCsv(dues = []) {
  const cab = [t('Nome'), t('Categorias'), t('Extras'), t('Valor (R$)'), t('Pago (R$)'), t('Falta (R$)'), t('Situação'), t('Formas de pagamento')];
  const linhas = [cab.map(csvCell).join(';')];
  dues.forEach((d) => {
    const cats = (d.lines || []).map((l) => `${l.qty}× ${l.name}`).join(', ');
    const exts = (d.extras || []).map((e) => `${e.qty}× ${e.name}${e.option ? ` (${e.option})` : ''}`).join(', ');
    const formas = [...new Set((d.payments || []).filter((p) => !p.reverted_ms).map((p) => t(PAY_METHOD_LABELS[p.method] || p.method)))].join(', ');
    linhas.push([d.payer_name, cats, exts, csvReais(dueAmount(d)), csvReais(paidCents(d)), csvReais(dueBalance(d)), dueStatusLabel(d), formas].map(csvCell).join(';'));
  });
  return linhas.join('\n');
}

/**
 * A escolha inicial de quem ainda não escolheu: a pessoa na primeira
 * categoria de adulto e os acompanhantes do convite (adulto/criança) na
 * primeira categoria do tipo deles. Só uma sugestão: a pessoa muda.
 */
export function suggestSelection(settings, party = []) {
  const cats = settings?.categories || [];
  const de = (kind) => cats.find((c) => c.kind === kind) || cats[0];
  const conta = new Map();
  const soma = (c) => { if (c) conta.set(c.id, (conta.get(c.id) || 0) + 1); };
  soma(de('adult'));
  (Array.isArray(party) ? party : []).forEach((p) => soma(de(p?.kind === 'child' ? 'child' : 'adult')));
  return { lines: [...conta.entries()].map(([cat, qty]) => ({ cat, qty })), extras: [] };
}
