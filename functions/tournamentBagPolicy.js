/**
 * SACOLA DO TORNEIO — a régua (lado do SERVIDOR; flag `tournament_bag`,
 * docs/64). Cópia de `src/modules/tournament/domain/bag.js`, com paridade em
 * `tournamentBag.test.js`: mudar num lado só reprova.
 *
 * O preço de cada atleta sai das INSCRIÇÕES dele no torneio:
 *   - "valor por modalidade" (`mode: 'modality'`, o de sempre): cada inscrição
 *     custa o valor da modalidade, pago pelo titular (a dupla paga um valor só);
 *   - "valor por número de inscrições" (`mode: 'count'`): cada atleta paga pela
 *     QUANTIDADE de inscrições dele — a 1ª custa `tiers[0]`, a 2ª `tiers[1]`…
 *     e o último degrau vale para as seguintes. O total nunca depende da ordem:
 *     cancelar qualquer uma devolve o valor do último degrau.
 * Equipe paga o valor da modalidade, pelo capitão, fora da contagem. Valores
 * em CENTAVOS inteiros; os ids gravados (modo, tipo, devolução) são contrato.
 */
const PRICE_MAX_CENTS = 10000000; // R$ 100.000,00
const PRICING_MODES = Object.freeze(['modality', 'count']);
/** Como a modalidade entra no modo por quantidade: na contagem, com valor próprio, ou gratuita. */
const MODALITY_PRICING = Object.freeze(['count', 'own', 'free']);
/** O que acontece com a diferença quando alguém cancela: devolvida ou crédito no torneio. */
const REFUND_MODES = Object.freeze(['refund', 'credit']);
const TIERS_MAX = 10;
const MAX_PER_ATHLETE_MAX = 30;
/** Situações que cobram. Lista de espera não; cancelada só depois do prazo de devolução (`bag_kept`). */
const CHARGED_STATUSES = Object.freeze(['pending_payment', 'confirmed', 'checked_in', 'withdrawn']);

const texto = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
const inteiro = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? NaN : Math.trunc(Number(v)));
const precoOk = (c) => Number.isInteger(c) && c >= 0 && c <= PRICE_MAX_CENTS;

/** O que quem organiza mandou → `{ pricing }` ou `{ error }`. Sem nada, é o modo de sempre. */
function normalizePricing(p = {}) {
  const src = p || {};
  const mode = PRICING_MODES.includes(src.mode) ? src.mode : 'modality';
  const tiers = (Array.isArray(src.tiers) ? src.tiers : []).map(inteiro);
  if (tiers.length > TIERS_MAX) return { error: 'Degraus demais (até 10).' };
  if (tiers.some((c) => !precoOk(c))) return { error: 'Valor de degrau inválido.' };
  if (mode === 'count' && !tiers.length) return { error: 'Diga ao menos o valor da 1ª inscrição.' };
  const semMax = src.max_per_athlete == null || src.max_per_athlete === '';
  const max = semMax ? null : inteiro(src.max_per_athlete);
  if (max !== null && !(max >= 1 && max <= MAX_PER_ATHLETE_MAX)) return { error: 'Máximo de inscrições por atleta inválido (1 a 30).' };
  const prazo = Number(src.no_refund_after_ms);
  // Como cada modalidade entra (só o que foge do padrão `count` é guardado).
  const kinds = {};
  const pedidos = src.modality_kinds && typeof src.modality_kinds === 'object' ? Object.entries(src.modality_kinds) : [];
  if (pedidos.length > 60) return { error: 'Modalidades demais.' };
  for (const [id, k] of pedidos) {
    if (!id || id.length > 64 || id.includes('/') || !MODALITY_PRICING.includes(k)) return { error: 'Tipo de modalidade inválido.' };
    if (k !== 'count') kinds[id] = k;
  }
  return {
    pricing: {
      mode,
      tiers: mode === 'count' ? tiers : [],
      max_per_athlete: max,
      refund: REFUND_MODES.includes(src.refund) ? src.refund : 'refund',
      no_refund_after_ms: Number.isFinite(prazo) && prazo > 0 ? prazo : null,
      modality_kinds: kinds,
    },
  };
}

/** O preço da n-ésima inscrição (1, 2, 3…): o último degrau vale para as seguintes. */
function tierPrice(tiers, n) {
  const t = Array.isArray(tiers) ? tiers : [];
  if (!t.length || !(n >= 1)) return 0;
  return t[Math.min(n, t.length) - 1];
}

/** O total de quem tem `n` inscrições na contagem: a soma dos degraus de 1 até n. */
function tierTotal(tiers, n) {
  let total = 0;
  for (let i = 1; i <= n; i += 1) total += tierPrice(tiers, i);
  return total;
}

/** A inscrição cobra? */
function regCharges(reg) {
  if (!reg) return false;
  if (CHARGED_STATUSES.includes(reg.status)) return true;
  return reg.status === 'cancelled' && reg.bag_kept === true;
}

/** Os lugares que pagam numa inscrição: o titular, e o parceiro na dupla. Equipe: quem inscreveu. */
function regSlots(reg, pricing) {
  if (reg.kind === 'team') return ['owner'];
  if (!pricing || pricing.mode !== 'count') return ['a'];
  const out = ['a'];
  if (reg.player_b_user_id || texto(reg.player_b_name, 80)) out.push('b');
  return out;
}

/** Como a modalidade entra na conta (`count` quando nada foi dito). */
const modalityKind = (pricing, modalityId) => {
  const k = pricing && pricing.modality_kinds && pricing.modality_kinds[modalityId];
  return MODALITY_PRICING.includes(k) ? k : 'count';
};

/**
 * A SACOLA de cada atleta: as inscrições que cobram, da mais antiga à mais
 * nova, cada uma com o preço dela. `keyOf(reg, slot)` diz quem é o atleta
 * (`{ key, uid, name }`, ou `null`). → `Map(key → { key, uid, name, lines })`,
 * com as linhas no formato do financeiro (`{ cat: idDaInscrição, name, qty: 1,
 * price_cents, tier, modality_id, with }`).
 */
function buildBag({ pricing, regs = [], modalities = {}, keyOf }) {
  const pr = pricing || { mode: 'modality', tiers: [] };
  const pessoas = new Map();
  const ordem = regs.filter(regCharges).sort((a, b) => (Number(a.created_ms) || 0) - (Number(b.created_ms) || 0) || (String(a.id) < String(b.id) ? -1 : 1));
  for (const r of ordem) {
    const m = modalities[r.modality_id] || {};
    const cheio = Math.max(0, inteiro(m.entry_fee_cents) || 0);
    // Inscrição juntada a outra modalidade (docs/26 §21): nunca paga mais do que a de origem.
    const travado = inteiro(r.merged_fee_cents);
    const fee = Number.isFinite(travado) && travado >= 0 ? Math.min(cheio, travado) : cheio;
    const porInscricao = pr.mode !== 'count' || r.kind === 'team';
    for (const slot of regSlots(r, pr)) {
      const who = keyOf(r, slot);
      if (!who || !who.key) continue;
      const p = pessoas.get(who.key) || { key: who.key, uid: who.uid || null, name: texto(who.name, 80), lines: [], n: 0 };
      let price = fee;
      let tier = null;
      if (!porInscricao) {
        const kind = modalityKind(pr, r.modality_id);
        if (kind === 'free') price = 0;
        else if (kind === 'count') {
          p.n += 1;
          tier = p.n;
          price = tierPrice(pr.tiers, tier);
        }
      }
      const parceiro = r.kind === 'team' ? '' : texto(slot === 'b' ? r.player_a_name : r.player_b_name, 80);
      // Paga FORA da sacola (o "Confirmar pagamento" de sempre na inscrição): aparece, ocupa o degrau e não soma.
      const fora = Boolean(r.payment_confirmed_at);
      p.lines.push({ cat: String(r.id), name: texto(m.name, 60) || 'Modalidade', qty: 1, price_cents: price, tier, modality_id: r.modality_id || null, with: parceiro, ...(fora ? { outside: true } : {}) });
      if (!p.uid && who.uid) p.uid = who.uid;
      if (!p.name && who.name) p.name = texto(who.name, 80);
      pessoas.set(who.key, p);
    }
  }
  pessoas.forEach((p) => { delete p.n; });
  return pessoas;
}

/**
 * As inscrições que o que entrou já COBRE, das mais antigas para as mais
 * novas (pagamento parcial confirma as primeiras). `paid` é o recebido líquido.
 * Dispensado cobre tudo; linha de valor zero está sempre coberta.
 */
function coveredRegs(due = {}, paid = 0) {
  const lines = Array.isArray(due.lines) ? due.lines : [];
  if (due.waived) return new Set(lines.map((l) => l.cat));
  // O desconto da organização (ajuste negativo) ajuda a cobrir; o acréscimo e o rateio consomem antes.
  let budget = (Number(paid) || 0) - (inteiro(due.adjust_cents) || 0) - Math.max(0, inteiro(due.split_cents) || 0);
  const out = new Set();
  for (const l of lines) {
    const v = l.outside ? 0 : (inteiro(l.qty) || 0) * (inteiro(l.price_cents) || 0);
    if (v <= 0) { out.add(l.cat); continue; }
    if (v > budget) break;
    budget -= v;
    out.add(l.cat);
  }
  return out;
}

/**
 * O que a inscrição deve mudar (ou `null` = fica como está). `covered`: o
 * PAGO cobre; `provisional`: o pago MAIS os comprovantes a verificar cobrem
 * (docs/64 §8).
 *   - aguardando pagamento e coberta ⇒ confirmada;
 *   - aguardando pagamento coberta só pelo comprovante ⇒ confirmada com
 *     `bag_provisional` (o selo "Comprovante a verificar");
 *   - provisória e o pagamento chegou (ou a organização confirmou) ⇒ só sai o selo;
 *   - provisória e o comprovante foi recusado ⇒ volta a aguardar pagamento;
 *   - acabou de ENTRAR confirmada (criada ou chamada da lista de espera) sem
 *     estar coberta e sem confirmação manual ⇒ aguardando pagamento (ou
 *     provisória, se um comprovante a verificar a cobre).
 * Confirmada com o dinheiro registrado nunca volta a pendente.
 */
function nextRegPatch(reg, { covered = false, provisional = false, entering = false } = {}) {
  if (!reg) return null;
  const prov = reg.bag_provisional === true;
  if (reg.status === 'pending_payment') {
    if (covered) return { status: 'confirmed', bag_provisional: false };
    if (provisional) return { status: 'confirmed', bag_provisional: true };
    return null;
  }
  if (reg.status !== 'confirmed') return prov ? { bag_provisional: false } : null;
  if (prov) {
    if (covered || reg.payment_confirmed_at) return { bag_provisional: false };
    return provisional ? null : { status: 'pending_payment', bag_provisional: false };
  }
  if (entering && !covered && !reg.payment_confirmed_at) return provisional ? { bag_provisional: true } : { status: 'pending_payment' };
  return null;
}

module.exports = {
  PRICE_MAX_CENTS, PRICING_MODES, MODALITY_PRICING, REFUND_MODES, TIERS_MAX, MAX_PER_ATHLETE_MAX, CHARGED_STATUSES,
  normalizePricing, tierPrice, tierTotal, regCharges, regSlots, modalityKind, buildBag, coveredRegs, nextRegPatch,
};
