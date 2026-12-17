/**
 * O MÍNIMO de inscrições da modalidade e o que fazer abaixo dele: cancelar,
 * juntar com outra ou deixar a organização decidir (docs/26 §21, parte 4,
 * flag `tournament_format_patterns`).
 *
 * De onde vem o mínimo: o plano da própria modalidade (`minimum_plan`) vence
 * o do padrão que ela segue (`format_rule.snapshot.minimum`). Sem nenhum dos
 * dois, a modalidade não tem mínimo.
 *
 * Quem EXECUTA (move inscrições, cancela, avisa) é o servidor
 * (`functions/tournamentFormats.js`): aqui só a conta, que a tela usa para
 * mostrar o que vai acontecer. A cópia do servidor é
 * `functions/tournamentFormatsPolicy.js`, com teste de paridade — por isso
 * este arquivo não importa nada.
 *
 * Gravado na modalidade (todos opcionais; ausentes = como sempre):
 *  - `minimum_plan`: `{ count, action, targets[], only_if_target_below,
 *    respect_capacity, fallback, auto }` — escrito pela organização;
 *  - `closed`: `{ kind: 'cancelled'|'merged', into, into_name, reason,
 *    at_ms, by }` — só o servidor;
 *  - `merge_log[]` (no destino): `{ id, from, from_name, regs[], count,
 *    at_ms, by, undone_at_ms }` — só o servidor;
 *  - `minimum_ack`: `{ at_ms, by }` — "manter assim", só o servidor.
 *
 * Puro — sem React, sem Firebase.
 */

export const MINIMUM_PLAN_ACTION = Object.freeze({ ASK: 'ask', CANCEL: 'cancel', MERGE: 'merge', KEEP: 'keep' });
export const MINIMUM_FALLBACK = Object.freeze({ ASK: 'ask', CANCEL: 'cancel' });
export const CLOSED_KIND = Object.freeze({ CANCELLED: 'cancelled', MERGED: 'merged' });

/** Por que um destino não serve para a junção (códigos; a tela traduz). */
export const MERGE_BLOCK = Object.freeze({
  SAME: 'same', CLOSED: 'closed', SPORT: 'sport', KIND: 'kind', GENDER: 'gender', AGE: 'age', PLAYED: 'played',
});

/** Por que a ação saiu assim (códigos; a tela traduz). */
export const MINIMUM_REASON = Object.freeze({
  PLAN: 'plan', NO_TARGET: 'no_target', SUGGESTED: 'suggested',
});

const ACOES = ['ask', 'cancel', 'merge', 'keep'];
const VIVAS = ['pending_payment', 'confirmed', 'checked_in'];
export const MAX_MERGE_TARGETS = 5;

const inteiro = (v, min) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n >= min ? n : null;
};

/** Inscrição que conta para o mínimo: pagamento pendente, confirmada ou com check-in. */
export function countsForMinimum(reg) {
  return Boolean(reg) && VIVAS.includes(reg.status);
}

/** A modalidade foi cancelada ou juntada (não recebe inscrição nem jogo). */
export function isModalityClosed(m) {
  return Boolean(m && m.closed && (m.closed.kind === 'cancelled' || m.closed.kind === 'merged'));
}

export function normalizeMinimumPlan(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const action = ACOES.includes(raw.action) ? raw.action : 'ask';
  const targets = Array.isArray(raw.targets)
    ? [...new Set(raw.targets.filter((x) => typeof x === 'string' && x && !x.includes('/')))].slice(0, MAX_MERGE_TARGETS)
    : [];
  return {
    count: inteiro(raw.count, 2),
    action,
    targets: action === 'merge' ? targets : [],
    only_if_target_below: action === 'merge' && raw.only_if_target_below === true,
    respect_capacity: raw.respect_capacity !== false,
    fallback: raw.fallback === 'cancel' ? 'cancel' : 'ask',
    auto: (action === 'cancel' || action === 'merge') && raw.auto === true,
  };
}

/**
 * O mínimo que vale para a modalidade, ou `null`. O plano da modalidade vence;
 * o número em branco no plano usa o do padrão.
 */
export function effectiveMinimum(m) {
  const plano = normalizeMinimumPlan(m && m.minimum_plan);
  const doPadrao = m && m.format_rule && m.format_rule.snapshot && m.format_rule.snapshot.minimum;
  const countPadrao = doPadrao ? inteiro(doPadrao.count, 2) : null;
  if (plano) {
    const count = plano.count || countPadrao;
    if (!count) return null;
    return {
      count, action: plano.action, targets: plano.targets, onlyIfTargetBelow: plano.only_if_target_below,
      respectCapacity: plano.respect_capacity, fallback: plano.fallback, auto: plano.auto, source: 'plan',
    };
  }
  if (!countPadrao) return null;
  const action = ACOES.includes(doPadrao.action) ? doPadrao.action : 'ask';
  return {
    count: countPadrao, action, targets: [], onlyIfTargetBelow: false, respectCapacity: true,
    fallback: 'ask', auto: (action === 'cancel' || action === 'merge') && doPadrao.auto === true, source: 'pattern',
  };
}

const esporte = (m) => (m && m.sport) || 'pickleball';
const tipo = (m) => (m && m.team_config ? 'team' : m && m.format === 'singles' ? 'singles' : 'doubles');
const IDADE_MIN = { '35plus': 35, '50plus': 50, '60plus': 60, '70plus': 70 };

function idadeAceita(origem, destino) {
  const o = origem || 'open';
  const d = destino || 'open';
  if (d === 'open' || o === d) return true;
  return Boolean(IDADE_MIN[o] && IDADE_MIN[d] && IDADE_MIN[d] <= IDADE_MIN[o]);
}

function generoAceita(origem, destino) {
  const o = origem || 'open';
  const d = destino || 'open';
  return d === 'open' || o === d;
}

/**
 * Por que `to` não recebe as inscrições de `from` (lista vazia = serve):
 * mesmo esporte e tipo, gênero e idade que aceitam quem vem (o aberto recebe
 * todos; o 35+ recebe o 50+, nunca o contrário), destino aberto e sem jogos.
 * Nível diferente não barra — é escolha da organização.
 */
export function mergeBlockers(from, to, { played = [] } = {}) {
  const out = [];
  if (!from || !to || from.id === to.id) return ['same'];
  if (isModalityClosed(to)) out.push('closed');
  if (played.includes(to.id)) out.push('played');
  if (esporte(from) !== esporte(to)) out.push('sport');
  if (tipo(from) !== tipo(to)) out.push('kind');
  if (!generoAceita(from.gender_category, to.gender_category)) out.push('gender');
  if (!idadeAceita(from.age_category, to.age_category)) out.push('age');
  return out;
}

const ilimitada = (v) => v === null || v === undefined || v === '' || Number(v) < 0;

/** Os destinos compatíveis, do mais abrangente ao menos (aberto primeiro, depois o maior). */
export function mergeSuggestions(from, modalities, counts, opts = {}) {
  const peso = (m) => (m.gender_category === 'open' || !m.gender_category ? 2 : 0) + (m.age_category === 'open' || !m.age_category ? 1 : 0);
  return (modalities || [])
    .filter((m) => mergeBlockers(from, m, opts).length === 0)
    .sort((a, b) => peso(b) - peso(a) || (counts[b.id] || 0) - (counts[a.id] || 0) || String(a.id).localeCompare(String(b.id)));
}

export function countByModality(registrations) {
  const out = {};
  (registrations || []).forEach((r) => {
    if (countsForMinimum(r) && r.modality_id) out[r.modality_id] = (out[r.modality_id] || 0) + 1;
  });
  return out;
}

/**
 * O que fazer com cada modalidade abaixo do mínimo, na ordem da lista. A conta
 * é SEQUENCIAL: quem já foi juntado soma no destino (e duas modalidades abaixo
 * do mínimo viram uma só, a segunda não tenta voltar para a primeira).
 *
 * `played`: ids das modalidades que já têm jogo (essas não entram, e não
 * recebem ninguém). → `[{ id, name, count, min, action, target, target_name,
 * total, auto, reason }]`, com `action` ∈ merge | cancel | ask.
 */
export function planMinimum({ modalities = [], registrations = [], played = [] } = {}) {
  const counts = countByModality(registrations);
  const fechadas = new Set((modalities || []).filter(isModalityClosed).map((m) => m.id));
  const abertas = () => modalities.filter((m) => !fechadas.has(m.id));
  const abaixo = (m) => {
    const min = effectiveMinimum(m);
    return Boolean(min) && (counts[m.id] || 0) < min.count;
  };
  const out = [];
  for (const m of modalities) {
    if (fechadas.has(m.id) || played.includes(m.id) || (m.minimum_ack && m.minimum_ack.at_ms)) continue;
    const min = effectiveMinimum(m);
    const n = counts[m.id] || 0;
    if (!min || n >= min.count || min.action === 'keep') continue;
    const item = { id: m.id, name: m.name || '', count: n, min: min.count, action: min.action, target: null, target_name: '', total: null, auto: min.auto, reason: 'plan' };
    if (min.action === 'merge') {
      const candidatos = min.targets.length > 0
        ? min.targets.map((id) => abertas().find((x) => x.id === id)).filter(Boolean)
        : mergeSuggestions(m, abertas(), counts, { played });
      const serve = (to) => {
        if (mergeBlockers(m, to, { played }).length > 0) return false;
        if (min.onlyIfTargetBelow && !abaixo(to)) return false;
        if (min.respectCapacity && !ilimitada(to.max_entries) && n + (counts[to.id] || 0) > Number(to.max_entries)) return false;
        return true;
      };
      const to = candidatos.find(serve);
      if (to) {
        item.target = to.id;
        item.target_name = to.name || '';
        item.total = n + (counts[to.id] || 0);
        if (min.targets.length === 0) {
          // Destino sugerido pela plataforma: a organização confirma.
          item.reason = 'suggested';
          item.auto = false;
        }
        counts[to.id] = item.total;
        counts[m.id] = 0;
        fechadas.add(m.id);
      } else {
        item.action = min.fallback;
        item.reason = 'no_target';
        item.auto = min.auto && min.fallback === 'cancel';
      }
    }
    if (item.action === 'cancel') fechadas.add(m.id);
    out.push(item);
  }
  return out;
}

/** As junções que valem no destino (as desfeitas ficam no registro, fora daqui). */
export function activeMerges(m) {
  return (Array.isArray(m && m.merge_log) ? m.merge_log : []).filter((e) => e && !e.undone_at_ms);
}

/** A junção pode ser desfeita? Só enquanto o destino não tem jogo. */
export function canUndoMerge(entry, { played = [], destinationId } = {}) {
  return Boolean(entry) && !entry.undone_at_ms && !played.includes(destinationId);
}
