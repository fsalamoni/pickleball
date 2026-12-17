/**
 * PREMIAÇÃO E BRINDES do torneio (docs/65 §11) — a régua do servidor.
 *
 * ⚠️ CÓPIA de `src/modules/tournament/domain/awards.js` (o pacote de Functions
 * é publicado isolado), com paridade em `tournamentAwardsPolicy.parity.test.js`.
 * Ids de tipo, colocação, origem e situação são GRAVADOS: nunca renomeie.
 */
const KINDS = Object.freeze(['trophy', 'medal', 'money', 'kit', 'gift', 'other']);
const KIND_LABELS = Object.freeze({
  trophy: 'Troféu', medal: 'Medalha', money: 'Prêmio em dinheiro', kit: 'Kit', gift: 'Brinde', other: 'Outro',
});
const PLACES = Object.freeze(['1', '2', '3', '4', 'all', '']);
const PLACE_LABELS = Object.freeze({ 1: '1º lugar', 2: '2º lugar', 3: '3º lugar', 4: '4º lugar', all: 'Todos os inscritos', '': 'Sem colocação' });
const SOURCES = Object.freeze(['buy', 'partner', 'own']);
const STATUS = Object.freeze(['todo', 'ready', 'delivered']);
const LIMITS = Object.freeze({ items: 200, name: 120, notes: 500, qty: 10000, amount_max: 100000000 });

const str = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
const isIso = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
const inteiro = (v, max) => { const n = Math.trunc(Number(v)); return Number.isFinite(n) && n > 0 ? Math.min(n, max) : 0; };

function normalizeAward(raw = {}, { modalityIds, partnerIds } = {}) {
  raw = raw || {};
  const kind = KINDS.includes(raw.kind) ? raw.kind : null;
  if (!kind) return { error: 'Escolha o tipo do prêmio.' };
  const place = PLACES.includes(String(raw.place ?? '')) ? String(raw.place ?? '') : null;
  if (place === null) return { error: 'Colocação inválida.' };
  const modality_id = str(raw.modality_id, 60);
  if (modality_id && modalityIds && !modalityIds.includes(modality_id)) return { error: 'Esta modalidade não é deste torneio.' };
  const qty = inteiro(raw.qty, LIMITS.qty);
  if (!qty) return { error: 'Informe a quantidade (pelo menos 1).' };
  const source = SOURCES.includes(raw.source) ? raw.source : 'buy';
  const partner_id = source === 'partner' ? str(raw.partner_id, 20) : '';
  if (source === 'partner' && !partner_id) return { error: 'Escolha o parceiro que dá este prêmio.' };
  if (partner_id && partnerIds && !partnerIds.includes(partner_id)) return { error: 'Este parceiro não existe mais.' };
  const unit_cents = inteiro(raw.unit_cents, LIMITS.amount_max);
  if (kind === 'money' && !unit_cents) return { error: 'Informe o valor do prêmio em dinheiro.' };
  const name = str(raw.name, LIMITS.name) || str(`${KIND_LABELS[kind]}${place ? ` · ${PLACE_LABELS[place]}` : ''}`, LIMITS.name);
  return {
    value: {
      kind, name, modality_id, place, qty, unit_cents, source, partner_id,
      status: STATUS.includes(raw.status) ? raw.status : 'todo',
      due: isIso(raw.due) ? raw.due : '',
      show_public: raw.show_public === true,
      notes: String(raw.notes == null ? '' : raw.notes).trim().slice(0, LIMITS.notes),
    },
  };
}

const awardCost = (a) => (a && a.source === 'buy' ? (Number(a.qty) || 0) * (Number(a.unit_cents) || 0) : 0);

function publicAwards(items = []) {
  const ordem = (a) => PLACES.indexOf(a.place) * 10 + KINDS.indexOf(a.kind);
  return (Array.isArray(items) ? items : [])
    .filter((a) => a && a.show_public === true)
    .sort((a, b) => String(a.modality_id).localeCompare(String(b.modality_id)) || ordem(a) - ordem(b) || String(a.id).localeCompare(String(b.id)))
    .slice(0, LIMITS.items)
    .map((a) => ({
      id: String(a.id), kind: a.kind, name: str(a.name, LIMITS.name), modality_id: a.modality_id || '', place: a.place || '',
      ...(a.kind === 'money' ? { prize_cents: Number(a.unit_cents) || 0 } : {}),
    }));
}

/**
 * O custo como PREVISÃO nas contas do torneio (`auto: 'award_planned'`, nunca
 * entra no saldo): um lançamento por item que a organização paga, na data do
 * prazo (ou na `fallbackDate`), com a modalidade — é o "previsto" do Painel.
 * Só enquanto falta comprar (`todo`): comprado, a organização lança a
 * despesa de verdade no Financeiro e a previsão sai (nunca conta duas vezes).
 */
function accountEntries(items = [], fallbackDate = '') {
  const out = [];
  (Array.isArray(items) ? items : []).forEach((a) => {
    const v = awardCost(a);
    // Só o que falta comprar: comprado (pronto/entregue), a despesa de verdade é lançada à mão.
    if (!v || (a.status && a.status !== 'todo')) return;
    const date = isIso(a.due) ? a.due : (isIso(fallbackDate) ? fallbackDate : '');
    if (!date) return;
    out.push({
      id: `award:${a.id}`, kind: 'expense', category: a.kind === 'money' ? 'other_expense' : 'trophies', date, amount_cents: v,
      description: `${str(a.name, 80)} · ${a.qty}×`, counterparty: '', ...(a.modality_id ? { modality_id: a.modality_id } : {}),
      status: 'active', planned: true, auto: 'award_planned',
    });
  });
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

module.exports = { KINDS, PLACES, SOURCES, STATUS, LIMITS, normalizeAward, awardCost, publicAwards, accountEntries };
