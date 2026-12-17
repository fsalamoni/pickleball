/**
 * PREMIAÇÃO E BRINDES do torneio (docs/65 §11, flag `tournament_org_tools`):
 * troféus e medalhas por modalidade e colocação, prêmio em dinheiro, kits e
 * brindes — de onde vêm (a organização paga, um parceiro dá, já temos), quanto
 * custam e se já estão prontos e entregues.
 *
 * Puro. A gravação é do servidor (`functions/tournamentAwards.js`), com a
 * régua copiada em `functions/tournamentAwardsPolicy.js` (paridade em
 * `functions/tournamentAwardsPolicy.parity.test.js`). Os ids de tipo,
 * colocação, origem e situação são GRAVADOS: nunca renomeie.
 */
import { tk } from '@/core/i18n';
import { TOURNAMENT_STAGE_TYPE } from './constants';

export const AWARD_KINDS = Object.freeze(['trophy', 'medal', 'money', 'kit', 'gift', 'other']);
export const AWARD_KIND_LABELS = Object.freeze({
  trophy: tk('Troféu'), medal: tk('Medalha'), money: tk('Prêmio em dinheiro'), kit: tk('Kit'), gift: tk('Brinde'), other: tk('Outro'),
});
/** '' = sem colocação (brinde da equipe, sorteio…); `all` = todos os inscritos (kit do atleta). */
export const AWARD_PLACES = Object.freeze(['1', '2', '3', '4', 'all', '']);
export const AWARD_PLACE_LABELS = Object.freeze({
  1: tk('1º lugar'), 2: tk('2º lugar'), 3: tk('3º lugar'), 4: tk('4º lugar'), all: tk('Todos os inscritos'), '': tk('Sem colocação'),
});
export const AWARD_SOURCES = Object.freeze(['buy', 'partner', 'own']);
export const AWARD_SOURCE_LABELS = Object.freeze({
  buy: tk('A organização paga'), partner: tk('Vem de um parceiro'), own: tk('Já temos'),
});
export const AWARD_STATUS = Object.freeze(['todo', 'ready', 'delivered']);
export const AWARD_STATUS_LABELS = Object.freeze({
  todo: tk('A providenciar'), ready: tk('Pronto'), delivered: tk('Entregue'),
});
export const AWARD_LIMITS = Object.freeze({ items: 200, name: 120, notes: 500, qty: 10000, amount_max: 100000000 });

const str = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
const isIso = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
const inteiro = (v, max) => { const n = Math.trunc(Number(v)); return Number.isFinite(n) && n > 0 ? Math.min(n, max) : 0; };

/**
 * Confere e limpa um item. `modalityIds`/`partnerIds`, quando dados, dizem o
 * que existe (o servidor sempre os dá). → `{ value }` ou `{ error }`.
 */
export function normalizeAward(raw = {}, { modalityIds, partnerIds } = {}) {
  raw = raw || {};
  const kind = AWARD_KINDS.includes(raw.kind) ? raw.kind : null;
  if (!kind) return { error: 'Escolha o tipo do prêmio.' };
  const place = AWARD_PLACES.includes(String(raw.place ?? '')) ? String(raw.place ?? '') : null;
  if (place === null) return { error: 'Colocação inválida.' };
  const modality_id = str(raw.modality_id, 60);
  if (modality_id && modalityIds && !modalityIds.includes(modality_id)) return { error: 'Esta modalidade não é deste torneio.' };
  const qty = inteiro(raw.qty, AWARD_LIMITS.qty);
  if (!qty) return { error: 'Informe a quantidade (pelo menos 1).' };
  const source = AWARD_SOURCES.includes(raw.source) ? raw.source : 'buy';
  const partner_id = source === 'partner' ? str(raw.partner_id, 20) : '';
  if (source === 'partner' && !partner_id) return { error: 'Escolha o parceiro que dá este prêmio.' };
  if (partner_id && partnerIds && !partnerIds.includes(partner_id)) return { error: 'Este parceiro não existe mais.' };
  const unit_cents = inteiro(raw.unit_cents, AWARD_LIMITS.amount_max);
  if (kind === 'money' && !unit_cents) return { error: 'Informe o valor do prêmio em dinheiro.' };
  const name = str(raw.name, AWARD_LIMITS.name) || str(`${AWARD_KIND_LABELS[kind]}${place ? ` · ${AWARD_PLACE_LABELS[place]}` : ''}`, AWARD_LIMITS.name);
  return {
    value: {
      kind, name, modality_id, place, qty, unit_cents, source, partner_id,
      status: AWARD_STATUS.includes(raw.status) ? raw.status : 'todo',
      due: isIso(raw.due) ? raw.due : '',
      show_public: raw.show_public === true,
      notes: String(raw.notes == null ? '' : raw.notes).trim().slice(0, AWARD_LIMITS.notes),
    },
  };
}

/** O custo para a organização: só o que ela paga (parceiro e "já temos" não custam). */
export const awardCost = (a) => (a && a.source === 'buy' ? (Number(a.qty) || 0) * (Number(a.unit_cents) || 0) : 0);

/** Quantos atletas recebem por inscrição: simples 1, duplas 2, equipe o elenco. */
export function playersPerEntry(modality = {}) {
  if (modality.team_config) return Math.max(1, Number(modality.team_config.team_size) || 4);
  return modality.format === 'singles' ? 1 : 2;
}

/** Quantos 3º lugares há: dois na chave sem disputa de 3º, um no resto. */
export function thirdPlaces(modality = {}) {
  const fases = Array.isArray(modality.stages) ? modality.stages : [];
  const ultima = fases[fases.length - 1];
  return ultima && ultima.type === TOURNAMENT_STAGE_TYPE.KNOCKOUT && !ultima.third_place ? 2 : 1;
}

/**
 * A sugestão para começar: um item por modalidade e colocação (1º, 2º, 3º),
 * com a quantidade já contada (atletas por inscrição × quantos ficam na
 * colocação). `kind` = medalha (padrão) ou troféu. Nada é gravado aqui.
 */
export function suggestAwards(modalities = [], { kind = 'medal' } = {}) {
  const out = [];
  (Array.isArray(modalities) ? modalities : []).forEach((m) => {
    if (!m || !m.id) return;
    const por = playersPerEntry(m);
    ['1', '2', '3'].forEach((place) => {
      const vezes = place === '3' ? thirdPlaces(m) : 1;
      out.push({
        kind, place, modality_id: m.id, qty: por * vezes, unit_cents: 0, source: 'buy', status: 'todo', show_public: true,
        name: str(`${AWARD_KIND_LABELS[kind]} · ${AWARD_PLACE_LABELS[place]} · ${m.name || ''}`, AWARD_LIMITS.name),
      });
    });
  });
  return out;
}

/** O resumo da aba: custo previsto, quantos itens por situação e quanto em dinheiro vai como prêmio. */
export function awardsSummary(items = []) {
  const s = { count: 0, cost_cents: 0, money_cents: 0, todo: 0, ready: 0, delivered: 0 };
  (Array.isArray(items) ? items : []).forEach((a) => {
    s.count += 1;
    s.cost_cents += awardCost(a);
    if (a.kind === 'money') s.money_cents += (Number(a.qty) || 0) * (Number(a.unit_cents) || 0);
    if (s[a.status] !== undefined) s[a.status] += 1;
  });
  return s;
}

/**
 * O que vai à página do torneio (`tournaments.awards_public`): só o marcado
 * para mostrar, sem custo, origem nem anotação; o valor só no prêmio em
 * dinheiro (é o que o atleta disputa).
 */
export function publicAwards(items = []) {
  const ordem = (a) => AWARD_PLACES.indexOf(a.place) * 10 + AWARD_KINDS.indexOf(a.kind);
  return (Array.isArray(items) ? items : [])
    .filter((a) => a && a.show_public === true)
    .sort((a, b) => String(a.modality_id).localeCompare(String(b.modality_id)) || ordem(a) - ordem(b) || String(a.id).localeCompare(String(b.id)))
    .slice(0, AWARD_LIMITS.items)
    .map((a) => ({
      id: String(a.id), kind: a.kind, name: str(a.name, AWARD_LIMITS.name), modality_id: a.modality_id || '', place: a.place || '',
      ...(a.kind === 'money' ? { prize_cents: Number(a.unit_cents) || 0 } : {}),
    }));
}

/**
 * LER a vitrine gravada no torneio (`awards_public`), conferindo de novo o
 * formato — o documento do torneio também é gravável por quem organiza.
 */
export function awardsOf(doc) {
  const lista = doc && Array.isArray(doc.awards_public) ? doc.awards_public : [];
  return lista
    .filter((a) => a && AWARD_KINDS.includes(a.kind) && AWARD_PLACES.includes(String(a.place ?? '')))
    .slice(0, AWARD_LIMITS.items)
    .map((a) => ({
      id: String(a.id || ''), kind: a.kind, name: str(a.name, AWARD_LIMITS.name), modality_id: str(a.modality_id, 60), place: String(a.place ?? ''),
      ...(a.kind === 'money' && Number.isFinite(Number(a.prize_cents)) && Number(a.prize_cents) > 0 ? { prize_cents: Math.trunc(Number(a.prize_cents)) } : {}),
    }));
}

/** A vitrine agrupada para a página: `[{ modality_id, items }]`, o torneio todo ('') por último. */
export function awardsByModality(publicList = []) {
  const grupos = new Map();
  (Array.isArray(publicList) ? publicList : []).forEach((a) => {
    const k = a.modality_id || '';
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push(a);
  });
  return [...grupos.entries()].sort(([a], [b]) => (a === '') - (b === '')).map(([modality_id, items]) => ({ modality_id, items }));
}
