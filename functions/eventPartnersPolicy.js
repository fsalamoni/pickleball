/**
 * PARCEIROS E CONTRATOS do evento (docs/65 §5) — a conta PURA.
 *
 * Um cadastro só para todo mundo que se relaciona com o evento: patrocinador,
 * apoiador (permuta), parceiro institucional, mídia, fornecedor, prestador de
 * serviço e locação. Cada um tem a situação (em conversa → … → encerrado, ou
 * recusado), o contato (só quem organiza vê), o responsável da equipe, o
 * dinheiro (recebe, paga, permuta ou nada) com as parcelas e as
 * contrapartidas. A parcela paga ou recebida entra SOZINHA nas contas do
 * evento (`accountEntries`); a que falta entra como prevista.
 *
 * ⚠️ CÓPIA de `src/modules/events/domain/partners.js` (o pacote de Functions é
 * publicado isolado), com paridade em `eventPartnersPolicy.parity.test.js`.
 * Ids de tipo, situação e dinheiro são GRAVADOS: nunca renomeie.
 */
const TYPES = Object.freeze(['sponsor', 'supporter', 'institutional', 'media', 'supplier', 'service', 'rental']);
const STATUS = Object.freeze(['talking', 'proposal', 'closed', 'delivered', 'finished', 'declined']);
const MONEY = Object.freeze(['receive', 'pay', 'in_kind', 'none']);
const DEFAULT_MONEY = Object.freeze({
  sponsor: 'receive', supporter: 'in_kind', institutional: 'none', media: 'none', supplier: 'pay', service: 'pay', rental: 'pay',
});
/** As categorias das contas do evento (as mesmas de `EVENT_INCOME`/`EVENT_EXPENSE` das contas). */
const INCOME_CATEGORIES = Object.freeze(['sponsorship', 'donations', 'sales', 'other_income']);
const EXPENSE_CATEGORIES = Object.freeze(['court', 'balls', 'food', 'trophies', 'shirts', 'referees', 'transport', 'lodging', 'decoration', 'fees', 'other_expense']);
const DEFAULT_CATEGORY = Object.freeze({
  sponsor: 'sponsorship', supporter: 'sponsorship', institutional: 'other_income', media: 'other_income', supplier: 'balls', service: 'fees', rental: 'court',
});
const LIMITS = Object.freeze({
  partners: 200, installments: 24, counterparts: 30, name: 120, notes: 2000, tier: 40, text: 200, contact: 80, amount_max: 100000000, public: 40,
  segment: 40, tiers: 10, tier_counterparts: 10, description: 400, alt: 200, link: 300, link_label: 30, tier_slots: 99,
});
/** O tamanho da marca na página, por cota (gravados): do maior ao menor. */
const TIER_SIZES = Object.freeze(['xl', 'lg', 'md', 'sm']);
/** Quem tem CATEGORIA própria (bolas, camisetas, arbitragem…, docs/65 §8.5): fornecedor, serviço e locação. */
const SEGMENT_TYPES = Object.freeze(['supplier', 'service', 'rental']);
/** Quem pode aparecer na página, no telão e nos cartões (docs/65 §5.6). */
const PUBLIC_TYPES = Object.freeze(['sponsor', 'supporter', 'institutional', 'media']);
/** O que o parceiro apresenta: nada, o evento, uma modalidade ou uma quadra (gravados). */
const PRESENTS = Object.freeze(['', 'event', 'modality', 'court']);
/** Só o acordo fechado vai a público (conversa e proposta não). */
const PUBLIC_STATUS = Object.freeze(['closed', 'delivered', 'finished']);
/**
 * A logo só pode ser uma imagem enviada à pasta `uploads/{uid}/patrocinio/` deste projeto. No
 * emulador de funções (`FUNCTIONS_EMULATOR`, nunca em produção) vale também o link do emulador do
 * Storage, o que os testes de navegador sobem (paridade com `core/domain/sponsors.js`).
 */
const STORAGE_HOST = process.env.FUNCTIONS_EMULATOR === 'true'
  ? String.raw`(?:https:\/\/firebasestorage\.googleapis\.com|http:\/\/(?:localhost|127\.0\.0\.1):9199)`
  : String.raw`https:\/\/firebasestorage\.googleapis\.com`;
const LOGO_RE = new RegExp(String.raw`^${STORAGE_HOST}\/v0\/b\/[^/?#]+\/o\/uploads%2F[A-Za-z0-9_-]+%2Fpatrocinio%2F[^\s]+$`);

const str = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
const txt = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
const lista = (v) => (Array.isArray(v) ? v : []);
const isIso = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
const cents = (v) => { const n = Math.trunc(Number(v)); return Number.isFinite(n) && n > 0 ? Math.min(n, LIMITS.amount_max) : 0; };
const EMAIL_RE = /^[^\s@/]+@[^\s@/]+\.[^\s@/]{2,}$/;
const idOk = (v) => /^[a-z0-9]{1,12}$/.test(String(v || ''));
/** Link público: só `https`, sem espaço. */
const linkOk = (v) => /^https:\/\/[^\s]+\.[^\s]+$/.test(String(v || ''));
/** Texto com parágrafos (descrição): sem espaço sobrando, quebras de linha mantidas. */
const para = (v, max) => String(v == null ? '' : v).replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n')
  .replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
/** Uma imagem pública do parceiro ou da cota: só da pasta de patrocínio (`LOGO_RE`). */
const imagem = (v) => String(v || '').trim().slice(0, 600);
const dataBR = (iso) => String(iso || '').split('-').reverse().join('/');

/** Ids estáveis das linhas: o que veio (válido e único) fica; a linha nova ganha o primeiro `{prefixo}{n}` livre. */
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
const temCaixa = (money) => money === 'receive' || money === 'pay';

/** A categoria das contas: a escolhida, se for do lado certo; senão a do tipo; senão "Outras". */
function categoriaDe(money, type, cat) {
  if (!temCaixa(money)) return '';
  const validas = money === 'pay' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;
  if (validas.includes(cat)) return cat;
  if (validas.includes(DEFAULT_CATEGORY[type])) return DEFAULT_CATEGORY[type];
  return money === 'pay' ? 'other_expense' : 'other_income';
}

/**
 * Um parceiro digitado → o que pode ser gravado (o servidor confere de novo).
 * `responsaveis` é o conjunto de contas que podem ser responsáveis (quem
 * organiza e a equipe): outro uid vira "sem responsável".
 */
function normalizePartner(input = {}, { responsaveis = [] } = {}) {
  const name = str(input.name, LIMITS.name);
  if (name.length < 2) return { error: 'Diga o nome do parceiro.' };
  if (!TYPES.includes(input.type)) return { error: 'Escolha o tipo do parceiro.' };
  const type = input.type;
  const status = STATUS.includes(input.status) ? input.status : 'talking';
  const money = MONEY.includes(input.money) ? input.money : DEFAULT_MONEY[type];
  const c = input.contact || {};
  const email = str(c.email, LIMITS.contact).toLowerCase();
  if (email && !EMAIL_RE.test(email)) return { error: 'O e-mail do contato não parece certo.' };
  const site = str(c.site, 200);
  if (site && !/^https:\/\/[^\s]+\.[^\s]+/.test(site)) return { error: 'O site precisa começar com https://.' };
  const resp = String(input.responsible_uid || '');
  const vitrine = PUBLIC_TYPES.includes(type);
  const presents = vitrine && PRESENTS.includes(input.presents) ? input.presents : '';
  const logo = vitrine ? String(input.logo_url || '').trim().slice(0, 600) : '';
  if (logo && !LOGO_RE.test(logo)) return { error: 'A logo precisa ser uma imagem enviada por aqui.' };
  const banner = vitrine ? imagem(input.banner_url) : '';
  if (banner && !LOGO_RE.test(banner)) return { error: 'O banner precisa ser uma imagem enviada por aqui.' };
  const screen = vitrine ? imagem(input.screen_url) : '';
  if (screen && !LOGO_RE.test(screen)) return { error: 'A imagem do telão precisa ser enviada por aqui.' };
  const linkUrl = vitrine ? String(input.link_url || '').trim().slice(0, LIMITS.link) : '';
  if (linkUrl && !linkOk(linkUrl)) return { error: 'O link da página precisa começar com https://.' };
  const modalityId = presents === 'modality' ? str(input.modality_id, 60) : '';
  if (presents === 'modality' && !modalityId) return { error: 'Escolha a modalidade que o parceiro apresenta.' };
  const court = presents === 'court' ? str(input.court, 30) : '';
  if (presents === 'court' && !court) return { error: 'Diga qual quadra leva o nome do parceiro.' };
  const parcelasIn = temCaixa(money) ? lista(input.installments) : [];
  if (parcelasIn.length > LIMITS.installments) return { error: `No máximo ${LIMITS.installments} parcelas.` };
  const idsP = comIds(parcelasIn, 'p');
  const installments = [];
  for (let i = 0; i < parcelasIn.length; i += 1) {
    const x = parcelasIn[i] || {};
    if (!isIso(x.due) || !cents(x.amount_cents)) return { error: 'Cada parcela precisa de vencimento e valor.' };
    installments.push({ id: idsP[i], due: x.due, amount_cents: cents(x.amount_cents) });
  }
  installments.sort((a, b) => a.due.localeCompare(b.due) || a.id.localeCompare(b.id));
  const contrasIn = lista(input.counterparts);
  if (contrasIn.length > LIMITS.counterparts) return { error: `No máximo ${LIMITS.counterparts} contrapartidas.` };
  const idsC = comIds(contrasIn, 'c');
  const counterparts = [];
  for (let i = 0; i < contrasIn.length; i += 1) {
    const x = contrasIn[i] || {};
    const text = str(x.text, LIMITS.text);
    if (text.length < 3) return { error: 'Descreva cada contrapartida.' };
    counterparts.push({ id: idsC[i], text, due: isIso(x.due) ? x.due : '' });
  }
  return {
    value: {
      name, type, status, money,
      category: categoriaDe(money, type, input.category),
      tier: type === 'sponsor' || type === 'supporter' ? str(input.tier, LIMITS.tier) : '',
      segment: SEGMENT_TYPES.includes(type) ? str(input.segment, LIMITS.segment) : '',
      contact: { person: str(c.person, LIMITS.contact), phone: str(c.phone, 30), email, site },
      responsible_uid: resp && responsaveis.includes(resp) ? resp : '',
      installments,
      in_kind_cents: money === 'in_kind' ? cents(input.in_kind_cents) : 0,
      counterparts,
      notes: txt(input.notes, LIMITS.notes),
      show_public: vitrine && input.show_public === true,
      logo_url: logo, presents, modality_id: modalityId, court,
      banner_url: banner, banner_alt: banner ? str(input.banner_alt, LIMITS.alt) : '',
      screen_url: screen, screen_alt: screen ? str(input.screen_alt, LIMITS.alt) : '',
      description: vitrine ? para(input.description, LIMITS.description) : '',
      link_url: linkUrl, link_label: linkUrl ? str(input.link_label, LIMITS.link_label) : '',
    },
  };
}

/**
 * Junta o que foi digitado com o gravado: a parcela paga e a contrapartida
 * entregue guardam quando e quem. Parcela paga não some nem muda de valor
 * (desfaça o pagamento antes).
 */
function mergePartnerEdit(stored, value) {
  const antigas = new Map(lista(stored && stored.installments).map((x) => [x.id, x]));
  const novas = new Map(value.installments.map((x) => [x.id, x]));
  for (const [id, x] of antigas) {
    if (!x.paid_at) continue;
    const n = novas.get(id);
    if (!n || n.amount_cents !== x.amount_cents) return { error: `A parcela de ${dataBR(x.due)} já foi paga: desfaça o pagamento antes de mudar ou apagar.` };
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

/** A parte do parceiro que mexe nas contas (para recusar a mudança com as contas fechadas). */
const moneyFingerprint = (p) => JSON.stringify({
  money: p && p.money, category: p && p.category, status: p && p.status === 'declined',
  i: lista(p && p.installments).map((x) => [x.id, x.due, x.amount_cents, x.paid_at || '']),
});

/** A situação do parceiro hoje: quanto já entrou ou saiu, o que venceu e as contrapartidas. */
function partnerState(p, hoje) {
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
function partnersSummary(partners = [], hoje = '') {
  const out = {
    count: 0, by_status: Object.fromEntries(STATUS.map((s) => [s, 0])),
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

/**
 * As parcelas como lançamentos das contas do evento, no formato da tela
 * (`auto: 'partner'`): a paga/recebida conta no saldo na data do pagamento;
 * a que falta entra PREVISTA no vencimento (fora do parceiro recusado).
 * Permuta e "sem valor" ficam fora do caixa.
 */
function accountEntries(partners = []) {
  const out = [];
  lista(partners).forEach((p) => {
    if (!p || !temCaixa(p.money)) return;
    const kind = p.money === 'pay' ? 'expense' : 'income';
    const category = categoriaDe(p.money, p.type, p.category);
    lista(p.installments).forEach((x) => {
      const v = cents(x.amount_cents);
      if (!v) return;
      const pago = isIso(x.paid_at);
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

/**
 * A vitrine pública: só quem a organização marcou para mostrar, com o acordo
 * fechado, sem contato, valor nem anotação. É a cópia gravada no evento e no
 * torneio dele (`sponsors`), lida pela página, pelo telão e pelos cartões.
 * Quem apresenta o evento vem primeiro; depois por tipo e nome.
 */
function publicSponsors(partners = [], tiers = []) {
  // A COTA decide a ordem e o tamanho (docs/65 §5.5): a primeira cota vem
  // primeiro e maior; sem cota, depois de todas, no tamanho médio.
  const cotas = lista(tiers).filter((x) => x && x.name);
  const cotaDe = (p) => {
    const i = cotas.findIndex((x) => String(x.name).toLowerCase() === String(p.tier || '').trim().toLowerCase());
    return i < 0 ? null : { i, ...cotas[i] };
  };
  const ordem = (p) => {
    const c = cotaDe(p);
    return (p.presents === 'event' ? 0 : 1000) + (c ? c.i * 10 : 500) + PUBLIC_TYPES.indexOf(p.type);
  };
  const img = (v) => (LOGO_RE.test(String(v || '')) ? v : '');
  return lista(partners)
    .filter((p) => p && p.show_public === true && PUBLIC_TYPES.includes(p.type) && PUBLIC_STATUS.includes(p.status))
    .sort((a, b) => ordem(a) - ordem(b) || String(a.name).localeCompare(String(b.name), 'pt-BR') || String(a.id).localeCompare(String(b.id)))
    .slice(0, LIMITS.public)
    .map((p) => {
      const c = cotaDe(p);
      const site = (p.contact && p.contact.site) || '';
      return {
        id: String(p.id), name: str(p.name, 80), type: p.type, tier: c ? c.name : str(p.tier, LIMITS.tier),
        logo_url: img(p.logo_url),
        link: linkOk(p.link_url) ? p.link_url : linkOk(site) ? site : '',
        link_label: linkOk(p.link_url) ? str(p.link_label, LIMITS.link_label) : '',
        presents: PRESENTS.includes(p.presents) ? p.presents : '',
        modality_id: p.presents === 'modality' ? str(p.modality_id, 60) : '',
        court: p.presents === 'court' ? str(p.court, 30) : '',
        size: p.presents === 'event' ? 'xl' : c && TIER_SIZES.includes(c.size) ? c.size : 'md',
        card: Boolean(c && c.card === true),
        banner_url: img(p.banner_url), banner_alt: img(p.banner_url) ? str(p.banner_alt, LIMITS.alt) : '',
        screen_url: img(p.screen_url), screen_alt: img(p.screen_url) ? str(p.screen_alt, LIMITS.alt) : '',
        description: para(p.description, LIMITS.description),
      };
    });
}

/**
 * As cotas À VENDA na página ("Seja patrocinador", docs/65 §5.5): só as que
 * a organização marcou para divulgar. Vagas que sobram contam os
 * patrocinadores com o acordo fechado naquela cota; o valor só vai se a
 * organização escolheu mostrar. Nada de contato nem de quem já fechou.
 */
function publicTierOffers(tiers = [], partners = []) {
  return lista(tiers).filter((x) => x && x.offer === true && x.name).slice(0, LIMITS.tiers).map((x) => {
    const fechados = lista(partners).filter((p) => p && PUBLIC_STATUS.includes(p.status)
      && String(p.tier || '').trim().toLowerCase() === String(x.name).toLowerCase()).length;
    const slots = Math.max(0, Math.min(LIMITS.tier_slots, Math.trunc(Number(x.slots) || 0)));
    return {
      id: String(x.id || ''), name: str(x.name, LIMITS.tier),
      description: para(x.description, LIMITS.description),
      image_url: LOGO_RE.test(String(x.image_url || '')) ? x.image_url : '',
      link: linkOk(x.link_url) ? x.link_url : '',
      price_cents: x.show_price === true ? cents(x.amount_cents) : 0,
      counterparts: lista(x.counterparts).map((c) => str(c, LIMITS.text)).filter(Boolean).slice(0, LIMITS.tier_counterparts),
      slots, left: slots ? Math.max(0, slots - fechados) : null,
    };
  });
}

/**
 * As COTAS de patrocínio do evento (docs/65 §8.5): nome, valor de referência
 * e as contrapartidas de cada uma. O parceiro guarda só o NOME da cota
 * (`tier`); a cota é o ponto de partida que a tela copia.
 */
function normalizeTiers(raw) {
  const itens = lista(raw);
  if (itens.length > LIMITS.tiers) return { error: `No máximo ${LIMITS.tiers} cotas.` };
  const ids = comIds(itens, 't');
  const nomes = new Set();
  const out = [];
  for (let i = 0; i < itens.length; i += 1) {
    const x = itens[i] || {};
    const name = str(x.name, LIMITS.tier);
    if (name.length < 2) return { error: 'Toda cota precisa de um nome.' };
    if (nomes.has(name.toLowerCase())) return { error: 'Duas cotas com o mesmo nome.' };
    nomes.add(name.toLowerCase());
    const textos = lista(x.counterparts).map((c) => str(typeof c === 'string' ? c : c && c.text, LIMITS.text)).filter(Boolean);
    if (textos.length > LIMITS.tier_counterparts) return { error: `No máximo ${LIMITS.tier_counterparts} contrapartidas por cota.` };
    if (textos.some((c) => c.length < 3)) return { error: 'Descreva cada contrapartida.' };
    const image = imagem(x.image_url);
    if (image && !LOGO_RE.test(image)) return { error: 'A imagem da cota precisa ser enviada por aqui.' };
    const link = String(x.link_url || '').trim().slice(0, LIMITS.link);
    if (link && !linkOk(link)) return { error: 'O link da cota precisa começar com https://.' };
    const slots = Math.trunc(Number(x.slots) || 0);
    out.push({
      id: ids[i], name, amount_cents: cents(x.amount_cents), counterparts: textos,
      size: TIER_SIZES.includes(x.size) ? x.size : 'md',
      card: x.card === true,
      description: para(x.description, LIMITS.description),
      image_url: image, link_url: link,
      offer: x.offer === true,
      slots: Math.max(0, Math.min(LIMITS.tier_slots, slots)),
      show_price: x.show_price === true,
    });
  }
  return { value: out };
}

module.exports = {
  SEGMENT_TYPES, normalizeTiers, TIER_SIZES, publicTierOffers,
  PUBLIC_TYPES, PRESENTS, PUBLIC_STATUS, publicSponsors,
  TYPES, STATUS, MONEY, DEFAULT_MONEY, DEFAULT_CATEGORY, INCOME_CATEGORIES, EXPENSE_CATEGORIES, LIMITS,
  normalizePartner, mergePartnerEdit, moneyFingerprint, partnerState, partnersSummary, accountEntries, isIso,
};
