/**
 * PARCEIROS E CONTRATOS do evento (docs/65 §5) — a conta PURA, a mesma do
 * servidor (`functions/eventPartnersPolicy.js`, paridade em
 * `eventPartnersPolicy.parity.test.js`). Ids de tipo, situação e dinheiro são
 * GRAVADOS: nunca renomeie.
 */
import { t, tk } from '@/core/i18n';

export const PARTNER_TYPES = Object.freeze(['sponsor', 'supporter', 'institutional', 'media', 'supplier', 'service', 'rental']);
export const PARTNER_STATUS = Object.freeze(['talking', 'proposal', 'closed', 'delivered', 'finished', 'declined']);
export const PARTNER_MONEY = Object.freeze(['receive', 'pay', 'in_kind', 'none']);
export const PARTNER_DEFAULT_MONEY = Object.freeze({
  sponsor: 'receive', supporter: 'in_kind', institutional: 'none', media: 'none', supplier: 'pay', service: 'pay', rental: 'pay',
});
export const PARTNER_INCOME_CATEGORIES = Object.freeze(['sponsorship', 'donations', 'sales', 'other_income']);
export const PARTNER_EXPENSE_CATEGORIES = Object.freeze(['court', 'balls', 'food', 'trophies', 'shirts', 'referees', 'transport', 'lodging', 'decoration', 'fees', 'other_expense']);
export const PARTNER_DEFAULT_CATEGORY = Object.freeze({
  sponsor: 'sponsorship', supporter: 'sponsorship', institutional: 'other_income', media: 'other_income', supplier: 'balls', service: 'fees', rental: 'court',
});
export const PARTNER_LIMITS = Object.freeze({
  partners: 200, installments: 24, counterparts: 30, name: 120, notes: 2000, tier: 40, text: 200, contact: 80, amount_max: 100000000,
});

export const PARTNER_TYPE_LABELS = Object.freeze({
  sponsor: tk('Patrocinador'), supporter: tk('Apoiador (permuta)'), institutional: tk('Parceiro institucional'), media: tk('Mídia'),
  supplier: tk('Fornecedor'), service: tk('Prestador de serviço'), rental: tk('Locação'),
});
export const PARTNER_TYPE_HINTS = Object.freeze({
  sponsor: tk('Paga para aparecer: cotas e contrapartidas.'),
  supporter: tk('Dá produto ou serviço em troca de divulgação.'),
  institutional: tk('Prefeitura, federação, clube, escola.'),
  media: tk('Rádio, site, perfil, fotógrafo parceiro.'),
  supplier: tk('Bolas, camisetas, troféus, comida.'),
  service: tk('Arbitragem, fotografia, som, limpeza, segurança, ambulância.'),
  rental: tk('Espaço, quadras, tendas, som, banheiros.'),
});
export const PARTNER_STATUS_LABELS = Object.freeze({
  talking: tk('Em conversa'), proposal: tk('Proposta enviada'), closed: tk('Fechado'), delivered: tk('Entregue'), finished: tk('Encerrado'), declined: tk('Recusado'),
});
export const PARTNER_MONEY_LABELS = Object.freeze({
  receive: tk('O evento recebe'), pay: tk('O evento paga'), in_kind: tk('Permuta (sem dinheiro)'), none: tk('Sem valor'),
});
/** As cotas sugeridas (quem organiza pode digitar outra). */
export const PARTNER_TIER_SUGGESTIONS = Object.freeze([tk('Master'), tk('Ouro'), tk('Prata'), tk('Bronze'), tk('Apoio')]);

const str = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
const txt = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
const lista = (v) => (Array.isArray(v) ? v : []);
export const isIsoDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
const cents = (v) => { const n = Math.trunc(Number(v)); return Number.isFinite(n) && n > 0 ? Math.min(n, PARTNER_LIMITS.amount_max) : 0; };
const EMAIL_RE = /^[^\s@/]+@[^\s@/]+\.[^\s@/]{2,}$/;
const idOk = (v) => /^[a-z0-9]{1,12}$/.test(String(v || ''));
const dataBR = (iso) => String(iso || '').split('-').reverse().join('/');

function comIds(itens, prefixo) {
  const dados = new Set(itens.map((x) => x && x.id).filter(idOk));
  const vistos = new Set();
  return itens.map((x, i) => {
    let id = x && idOk(x.id) && !vistos.has(x.id) ? x.id : '';
    if (!id) { let k = i + 1; while (dados.has(`${prefixo}${k}`) || vistos.has(`${prefixo}${k}`)) k += 1; id = `${prefixo}${k}`; }
    vistos.add(id);
    return id;
  });
}

/** O dinheiro que mexe no caixa (recebe ou paga) tem parcelas e categoria. */
export const partnerHasCash = (money) => money === 'receive' || money === 'pay';

/** A categoria das contas: a escolhida, se for do lado certo; senão a do tipo; senão "Outras". */
export function partnerCategory(money, type, cat) {
  if (!partnerHasCash(money)) return '';
  const validas = money === 'pay' ? PARTNER_EXPENSE_CATEGORIES : PARTNER_INCOME_CATEGORIES;
  if (validas.includes(cat)) return cat;
  if (validas.includes(PARTNER_DEFAULT_CATEGORY[type])) return PARTNER_DEFAULT_CATEGORY[type];
  return money === 'pay' ? 'other_expense' : 'other_income';
}

/** Um parceiro digitado → o que pode ser gravado (o servidor confere de novo). */
export function normalizePartner(input = {}, { responsaveis = [] } = {}) {
  const name = str(input.name, PARTNER_LIMITS.name);
  if (name.length < 2) return { error: t('Diga o nome do parceiro.') };
  if (!PARTNER_TYPES.includes(input.type)) return { error: t('Escolha o tipo do parceiro.') };
  const type = input.type;
  const status = PARTNER_STATUS.includes(input.status) ? input.status : 'talking';
  const money = PARTNER_MONEY.includes(input.money) ? input.money : PARTNER_DEFAULT_MONEY[type];
  const c = input.contact || {};
  const email = str(c.email, PARTNER_LIMITS.contact).toLowerCase();
  if (email && !EMAIL_RE.test(email)) return { error: t('O e-mail do contato não parece certo.') };
  const site = str(c.site, 200);
  if (site && !/^https:\/\/[^\s]+\.[^\s]+/.test(site)) return { error: t('O site precisa começar com https://.') };
  const resp = String(input.responsible_uid || '');
  const parcelasIn = partnerHasCash(money) ? lista(input.installments) : [];
  if (parcelasIn.length > PARTNER_LIMITS.installments) return { error: t('No máximo {n} parcelas.', { n: PARTNER_LIMITS.installments }) };
  const idsP = comIds(parcelasIn, 'p');
  const installments = [];
  for (let i = 0; i < parcelasIn.length; i += 1) {
    const x = parcelasIn[i] || {};
    if (!isIsoDate(x.due) || !cents(x.amount_cents)) return { error: t('Cada parcela precisa de vencimento e valor.') };
    installments.push({ id: idsP[i], due: x.due, amount_cents: cents(x.amount_cents) });
  }
  installments.sort((a, b) => a.due.localeCompare(b.due) || a.id.localeCompare(b.id));
  const contrasIn = lista(input.counterparts);
  if (contrasIn.length > PARTNER_LIMITS.counterparts) return { error: t('No máximo {n} contrapartidas.', { n: PARTNER_LIMITS.counterparts }) };
  const idsC = comIds(contrasIn, 'c');
  const counterparts = [];
  for (let i = 0; i < contrasIn.length; i += 1) {
    const x = contrasIn[i] || {};
    const text = str(x.text, PARTNER_LIMITS.text);
    if (text.length < 3) return { error: t('Descreva cada contrapartida.') };
    counterparts.push({ id: idsC[i], text, due: isIsoDate(x.due) ? x.due : '' });
  }
  return {
    value: {
      name, type, status, money,
      category: partnerCategory(money, type, input.category),
      tier: type === 'sponsor' || type === 'supporter' ? str(input.tier, PARTNER_LIMITS.tier) : '',
      contact: { person: str(c.person, PARTNER_LIMITS.contact), phone: str(c.phone, 30), email, site },
      responsible_uid: resp && responsaveis.includes(resp) ? resp : '',
      installments,
      in_kind_cents: money === 'in_kind' ? cents(input.in_kind_cents) : 0,
      counterparts,
      notes: txt(input.notes, PARTNER_LIMITS.notes),
    },
  };
}

/** Parcela paga não some nem muda de valor; o pago e o entregue guardam quando e quem. */
export function mergePartnerEdit(stored, value) {
  const antigas = new Map(lista(stored && stored.installments).map((x) => [x.id, x]));
  const novas = new Map(value.installments.map((x) => [x.id, x]));
  for (const [id, x] of antigas) {
    if (!x.paid_at) continue;
    const n = novas.get(id);
    if (!n || n.amount_cents !== x.amount_cents) return { error: t('A parcela de {data} já foi paga: desfaça o pagamento antes de mudar ou apagar.', { data: dataBR(x.due) }) };
  }
  const entregues = new Map(lista(stored && stored.counterparts).map((x) => [x.id, x]));
  return {
    value: {
      ...value,
      installments: value.installments.map((x) => {
        const a = antigas.get(x.id);
        return a && a.paid_at ? { ...x, paid_at: a.paid_at, paid_by: a.paid_by || '' } : { ...x, paid_at: '', paid_by: '' };
      }),
      counterparts: value.counterparts.map((x) => {
        const a = entregues.get(x.id);
        return a && a.done_at ? { ...x, done_at: a.done_at, done_by: a.done_by || '' } : { ...x, done_at: '', done_by: '' };
      }),
    },
  };
}

/** A situação do parceiro hoje: quanto já entrou ou saiu, o que venceu e as contrapartidas. */
export function partnerState(p, hoje) {
  const parcelas = lista(p && p.installments);
  const contras = lista(p && p.counterparts);
  const ativo = p && p.status !== 'declined';
  const total = parcelas.reduce((s, x) => s + cents(x.amount_cents), 0);
  const pago = parcelas.filter((x) => x.paid_at).reduce((s, x) => s + cents(x.amount_cents), 0);
  const atrasadas = ativo ? parcelas.filter((x) => !x.paid_at && x.due < hoje) : [];
  const contrasAtrasadas = ativo ? contras.filter((x) => !x.done_at && x.due && x.due < hoje) : [];
  return {
    total_cents: total, paid_cents: pago, pending_cents: ativo ? total - pago : 0,
    overdue: atrasadas.map((x) => x.id), overdue_cents: atrasadas.reduce((s, x) => s + cents(x.amount_cents), 0),
    counterparts_done: contras.filter((x) => x.done_at).length, counterparts_total: contras.length, counterparts_late: contrasAtrasadas.map((x) => x.id),
  };
}

/** Os números do conjunto (o cartão do Painel e o topo da aba). */
export function partnersSummary(partners = [], hoje = '') {
  const out = {
    count: 0, by_status: Object.fromEntries(PARTNER_STATUS.map((s) => [s, 0])),
    to_receive_cents: 0, received_cents: 0, to_pay_cents: 0, paid_cents: 0, in_kind_cents: 0,
    overdue_installments: 0, late_counterparts: 0, counterparts_open: 0,
  };
  lista(partners).forEach((p) => {
    if (!p) return;
    out.count += 1;
    out.by_status[p.status] = (out.by_status[p.status] || 0) + 1;
    const st = partnerState(p, hoje);
    if (p.money === 'receive') { out.to_receive_cents += st.pending_cents; out.received_cents += st.paid_cents; }
    if (p.money === 'pay') { out.to_pay_cents += st.pending_cents; out.paid_cents += st.paid_cents; }
    if (p.money === 'in_kind' && p.status !== 'declined') out.in_kind_cents += cents(p.in_kind_cents);
    out.overdue_installments += st.overdue.length;
    out.late_counterparts += st.counterparts_late.length;
    if (p.status !== 'declined') out.counterparts_open += st.counterparts_total - st.counterparts_done;
  });
  return out;
}

/** As parcelas como lançamentos das contas do evento (`auto: 'partner'` ou `'partner_planned'`). */
export function partnerAccountEntries(partners = []) {
  const out = [];
  lista(partners).forEach((p) => {
    if (!p || !partnerHasCash(p.money)) return;
    const kind = p.money === 'pay' ? 'expense' : 'income';
    const category = partnerCategory(p.money, p.type, p.category);
    lista(p.installments).forEach((x) => {
      const v = cents(x.amount_cents);
      if (!v) return;
      const pago = isIsoDate(x.paid_at);
      if (!pago && p.status === 'declined') return;
      out.push({
        id: `partner:${p.id}:${x.id}`, kind, category, date: pago ? x.paid_at : x.due, amount_cents: v,
        description: `${str(p.name, 80)} · ${dataBR(x.due)}`, counterparty: str(p.name, 120),
        status: 'active', planned: !pago, auto: pago ? 'partner' : 'partner_planned',
      });
    });
  });
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

/** Divide um total em `n` parcelas mensais a partir de `first` (o resto dos centavos vai na primeira). */
export function splitPartnerInstallments(totalCents, n, first) {
  const total = cents(totalCents);
  const qtd = Math.min(PARTNER_LIMITS.installments, Math.max(1, Math.trunc(Number(n)) || 1));
  if (!total || !isIsoDate(first)) return [];
  const [y, m, d] = first.split('-').map(Number);
  const base = Math.floor(total / qtd);
  return Array.from({ length: qtd }, (_, i) => {
    const alvo = new Date(Date.UTC(y, m - 1 + i, 1));
    const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
    const due = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth(), Math.min(d, ultimo))).toISOString().slice(0, 10);
    return { id: `p${i + 1}`, due, amount_cents: base + (i === 0 ? total - base * qtd : 0) };
  });
}
