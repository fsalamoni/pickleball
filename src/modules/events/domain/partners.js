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
  partners: 200, installments: 24, counterparts: 30, name: 120, notes: 2000, tier: 40, text: 200, contact: 80, amount_max: 100000000, public: 40,
  segment: 40, tiers: 10, tier_counterparts: 10, description: 400, alt: 200, link: 300, link_label: 30, tier_slots: 99,
});
/** O tamanho da marca na página, por cota (gravados): do maior ao menor. */
export const PARTNER_TIER_SIZES = Object.freeze(['xl', 'lg', 'md', 'sm']);
export const PARTNER_TIER_SIZE_LABELS = Object.freeze({
  xl: tk('Destaque máximo'), lg: tk('Grande'), md: tk('Médio'), sm: tk('Pequeno'),
});
/** Quem tem CATEGORIA própria (bolas, camisetas, arbitragem…, docs/65 §8.5): fornecedor, serviço e locação. */
export const PARTNER_SEGMENT_TYPES = Object.freeze(['supplier', 'service', 'rental']);
/** Sugestões de categoria; a tela junta as já usadas no evento. */
export const PARTNER_SEGMENT_SUGGESTIONS = Object.freeze([
  tk('Bolas'), tk('Camisetas e uniformes'), tk('Troféus e medalhas'), tk('Arbitragem'), tk('Fotografia e vídeo'), tk('Alimentação'),
  tk('Som e luz'), tk('Transporte'), tk('Hospedagem'), tk('Gráfica'), tk('Segurança'), tk('Limpeza'),
]);
/** Quem pode aparecer na página, no telão e nos cartões (docs/65 §5.6). */
export const PARTNER_PUBLIC_TYPES = Object.freeze(['sponsor', 'supporter', 'institutional', 'media']);
/** O que o parceiro apresenta: nada, o evento, uma modalidade ou uma quadra (gravados). */
export const PARTNER_PRESENTS = Object.freeze(['', 'event', 'modality', 'court']);
/** Só o acordo fechado vai a público (conversa e proposta não). */
export const PARTNER_PUBLIC_STATUS = Object.freeze(['closed', 'delivered', 'finished']);
/** A logo só pode ser uma imagem enviada à pasta `uploads/{uid}/patrocinio/` deste projeto. */
export const PARTNER_LOGO_RE = /^https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/[^/?#]+\/o\/uploads%2F[A-Za-z0-9_-]+%2Fpatrocinio%2F[^\s]+$/;
export const PARTNER_PRESENTS_LABELS = Object.freeze({
  '': tk('Só na lista de parceiros'), event: tk('Apresenta o evento'), modality: tk('Apresenta uma modalidade'), court: tk('Dá nome a uma quadra'),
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
/** Link público: só `https`, sem espaço. */
const linkOk = (v) => /^https:\/\/[^\s]+\.[^\s]+$/.test(String(v || ''));
/** Texto com parágrafos (descrição): sem espaço sobrando, quebras de linha mantidas. */
const para = (v, max) => String(v == null ? '' : v).replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n')
  .replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
const imagem = (v) => String(v || '').trim().slice(0, 600);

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
  const vitrine = PARTNER_PUBLIC_TYPES.includes(type);
  const presents = vitrine && PARTNER_PRESENTS.includes(input.presents) ? input.presents : '';
  const logo = vitrine ? String(input.logo_url || '').trim().slice(0, 600) : '';
  if (logo && !PARTNER_LOGO_RE.test(logo)) return { error: t('A logo precisa ser uma imagem enviada por aqui.') };
  const banner = vitrine ? imagem(input.banner_url) : '';
  if (banner && !PARTNER_LOGO_RE.test(banner)) return { error: t('O banner precisa ser uma imagem enviada por aqui.') };
  const screen = vitrine ? imagem(input.screen_url) : '';
  if (screen && !PARTNER_LOGO_RE.test(screen)) return { error: t('A imagem do telão precisa ser enviada por aqui.') };
  const linkUrl = vitrine ? String(input.link_url || '').trim().slice(0, PARTNER_LIMITS.link) : '';
  if (linkUrl && !linkOk(linkUrl)) return { error: t('O link da página precisa começar com https://.') };
  const modalityId = presents === 'modality' ? str(input.modality_id, 60) : '';
  if (presents === 'modality' && !modalityId) return { error: t('Escolha a modalidade que o parceiro apresenta.') };
  const court = presents === 'court' ? str(input.court, 30) : '';
  if (presents === 'court' && !court) return { error: t('Diga qual quadra leva o nome do parceiro.') };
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
      segment: PARTNER_SEGMENT_TYPES.includes(type) ? str(input.segment, PARTNER_LIMITS.segment) : '',
      contact: { person: str(c.person, PARTNER_LIMITS.contact), phone: str(c.phone, 30), email, site },
      responsible_uid: resp && responsaveis.includes(resp) ? resp : '',
      installments,
      in_kind_cents: money === 'in_kind' ? cents(input.in_kind_cents) : 0,
      counterparts,
      notes: txt(input.notes, PARTNER_LIMITS.notes),
      show_public: vitrine && input.show_public === true,
      logo_url: logo, presents, modality_id: modalityId, court,
      banner_url: banner, banner_alt: banner ? str(input.banner_alt, PARTNER_LIMITS.alt) : '',
      screen_url: screen, screen_alt: screen ? str(input.screen_alt, PARTNER_LIMITS.alt) : '',
      description: vitrine ? para(input.description, PARTNER_LIMITS.description) : '',
      link_url: linkUrl, link_label: linkUrl ? str(input.link_label, PARTNER_LIMITS.link_label) : '',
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
/**
 * A vitrine pública: só quem a organização marcou para mostrar, com o acordo
 * fechado, sem contato, valor nem anotação. O servidor grava a mesma conta no
 * evento e no torneio dele (`sponsors`). Quem apresenta o evento vem
 * primeiro; depois por tipo e nome. Paridade com `eventPartnersPolicy.js`.
 */
export function publicSponsors(partners = [], tiers = []) {
  // A COTA decide a ordem e o tamanho (docs/65 §5.5).
  const cotas = lista(tiers).filter((x) => x && x.name);
  const cotaDe = (p) => {
    const i = cotas.findIndex((x) => String(x.name).toLowerCase() === String(p.tier || '').trim().toLowerCase());
    return i < 0 ? null : { i, ...cotas[i] };
  };
  const ordem = (p) => {
    const c = cotaDe(p);
    return (p.presents === 'event' ? 0 : 1000) + (c ? c.i * 10 : 500) + PARTNER_PUBLIC_TYPES.indexOf(p.type);
  };
  const img = (v) => (PARTNER_LOGO_RE.test(String(v || '')) ? v : '');
  return lista(partners)
    .filter((p) => p && p.show_public === true && PARTNER_PUBLIC_TYPES.includes(p.type) && PARTNER_PUBLIC_STATUS.includes(p.status))
    .sort((a, b) => ordem(a) - ordem(b) || String(a.name).localeCompare(String(b.name), 'pt-BR') || String(a.id).localeCompare(String(b.id)))
    .slice(0, PARTNER_LIMITS.public)
    .map((p) => {
      const c = cotaDe(p);
      const site = (p.contact && p.contact.site) || '';
      return {
        id: String(p.id), name: str(p.name, 80), type: p.type, tier: c ? c.name : str(p.tier, PARTNER_LIMITS.tier),
        logo_url: img(p.logo_url),
        link: linkOk(p.link_url) ? p.link_url : linkOk(site) ? site : '',
        link_label: linkOk(p.link_url) ? str(p.link_label, PARTNER_LIMITS.link_label) : '',
        presents: PARTNER_PRESENTS.includes(p.presents) ? p.presents : '',
        modality_id: p.presents === 'modality' ? str(p.modality_id, 60) : '',
        court: p.presents === 'court' ? str(p.court, 30) : '',
        size: p.presents === 'event' ? 'xl' : c && PARTNER_TIER_SIZES.includes(c.size) ? c.size : 'md',
        card: Boolean(c && c.card === true),
        banner_url: img(p.banner_url), banner_alt: img(p.banner_url) ? str(p.banner_alt, PARTNER_LIMITS.alt) : '',
        screen_url: img(p.screen_url), screen_alt: img(p.screen_url) ? str(p.screen_alt, PARTNER_LIMITS.alt) : '',
        description: para(p.description, PARTNER_LIMITS.description),
      };
    });
}

/** As cotas à venda na página ("Seja patrocinador"). Paridade com `publicTierOffers` do servidor. */
export function publicTierOffers(tiers = [], partners = []) {
  return lista(tiers).filter((x) => x && x.offer === true && x.name).slice(0, PARTNER_LIMITS.tiers).map((x) => {
    const fechados = lista(partners).filter((p) => p && PARTNER_PUBLIC_STATUS.includes(p.status)
      && String(p.tier || '').trim().toLowerCase() === String(x.name).toLowerCase()).length;
    const slots = Math.max(0, Math.min(PARTNER_LIMITS.tier_slots, Math.trunc(Number(x.slots) || 0)));
    return {
      id: String(x.id || ''), name: str(x.name, PARTNER_LIMITS.tier),
      description: para(x.description, PARTNER_LIMITS.description),
      image_url: PARTNER_LOGO_RE.test(String(x.image_url || '')) ? x.image_url : '',
      link: linkOk(x.link_url) ? x.link_url : '',
      price_cents: x.show_price === true ? cents(x.amount_cents) : 0,
      counterparts: lista(x.counterparts).map((c) => str(c, PARTNER_LIMITS.text)).filter(Boolean).slice(0, PARTNER_LIMITS.tier_counterparts),
      slots, left: slots ? Math.max(0, slots - fechados) : null,
    };
  });
}

/**
 * As COTAS de patrocínio do evento (docs/65 §8.5): nome, valor de referência
 * e as contrapartidas de cada uma. Cópia de `normalizeTiers` do servidor
 * (paridade). O parceiro guarda só o NOME da cota (`tier`).
 */
export function normalizeTiers(raw) {
  const itens = lista(raw);
  if (itens.length > PARTNER_LIMITS.tiers) return { error: `No máximo ${PARTNER_LIMITS.tiers} cotas.` };
  const ids = comIds(itens, 't');
  const nomes = new Set();
  const out = [];
  for (let i = 0; i < itens.length; i += 1) {
    const x = itens[i] || {};
    const name = str(x.name, PARTNER_LIMITS.tier);
    if (name.length < 2) return { error: 'Toda cota precisa de um nome.' };
    if (nomes.has(name.toLowerCase())) return { error: 'Duas cotas com o mesmo nome.' };
    nomes.add(name.toLowerCase());
    const textos = lista(x.counterparts).map((c) => str(typeof c === 'string' ? c : c && c.text, PARTNER_LIMITS.text)).filter(Boolean);
    if (textos.length > PARTNER_LIMITS.tier_counterparts) return { error: `No máximo ${PARTNER_LIMITS.tier_counterparts} contrapartidas por cota.` };
    if (textos.some((c) => c.length < 3)) return { error: 'Descreva cada contrapartida.' };
    const image = imagem(x.image_url);
    if (image && !PARTNER_LOGO_RE.test(image)) return { error: 'A imagem da cota precisa ser enviada por aqui.' };
    const link = String(x.link_url || '').trim().slice(0, PARTNER_LIMITS.link);
    if (link && !linkOk(link)) return { error: 'O link da cota precisa começar com https://.' };
    const slots = Math.trunc(Number(x.slots) || 0);
    out.push({
      id: ids[i], name, amount_cents: cents(x.amount_cents), counterparts: textos,
      size: PARTNER_TIER_SIZES.includes(x.size) ? x.size : 'md',
      card: x.card === true,
      description: para(x.description, PARTNER_LIMITS.description),
      image_url: image, link_url: link,
      offer: x.offer === true,
      slots: Math.max(0, Math.min(PARTNER_LIMITS.tier_slots, slots)),
      show_price: x.show_price === true,
    });
  }
  return { value: out };
}

/** Quantos patrocinadores cada cota tem (recusados de fora) e o valor combinado neles. Só da tela. */
export function tierUsage(tiers = [], partners = []) {
  return lista(tiers).map((tr) => {
    const deles = lista(partners).filter((p) => p && p.status !== 'declined' && String(p.tier || '').toLowerCase() === String(tr.name).toLowerCase());
    const total = deles.reduce((s, p) => s + lista(p.installments).reduce((a, x) => a + (Number(x.amount_cents) || 0), 0) + (Number(p.in_kind_cents) || 0), 0);
    return { ...tr, count: deles.length, total_cents: total };
  });
}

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
