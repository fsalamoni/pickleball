/**
 * PREMIAÇÃO E BRINDES do torneio (docs/65 §11), pela callable `eventManage`
 * (ações `awards_list`, `award_save`, `award_delete`, `awards_add`). Só do
 * servidor: a lista mora em `event_ops/tournament_{id}.awards` (o `event_ops`
 * não tem regra e sai junto quando o torneio é apagado). Só quem ORGANIZA o
 * torneio lê e muda — custo, origem e anotação nunca saem daqui.
 *
 * O que vai a público é a cópia `tournaments/{id}.awards_public`
 * (`publicAwards`: sem custo, origem nem anotação), refeita a cada mudança.
 * O custo do que falta comprar entra nas contas como PREVISÃO
 * (`entradasDasContas`, chamada pela leitura do financeiro).
 *
 * Flag: `tournament_org_tools`. Régua: `tournamentAwardsPolicy.js` (paridade).
 */
const { resolveTarget, podeArea } = require('./eventTargets.js');
const { FederationError } = require('./federations.js');
const P = require('./tournamentAwardsPolicy.js');

const OPS = 'event_ops';
const falha = (code, msg) => { throw new FederationError(code, msg); };
const novoId = (ctx, i = 0) => `aw${ctx.now.toString(36)}${i.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
const hojeBR = (ms) => new Date(Number(ms) - 3 * 3600000).toISOString().slice(0, 10);
const dataDe = (v) => (/^\d{4}-\d{2}-\d{2}/.test(String(v || '')) ? String(v).slice(0, 10) : '');

async function acesso(ctx, actor, data) {
  if (!actor || !actor.uid) falha('unauthenticated', 'Entre na sua conta.');
  const s = await ctx.db.collection('platform_settings').doc('global').get();
  const flags = (s.exists && s.data().feature_flags) || {};
  if (flags.tournament_org_tools !== true) falha('failed-precondition', 'A premiação do torneio não está disponível.');
  const alvo = await resolveTarget(ctx, actor, { kind: 'tournament', id: data && data.id }, ['tournament']);
  if (!podeArea(alvo, 'awards')) falha('permission-denied', 'Só quem organiza o torneio cuida da premiação.');
  return alvo;
}

async function lerItens(ctx, key) {
  const s = await ctx.db.collection(OPS).doc(key).get();
  return s.exists && Array.isArray(s.data().awards) ? s.data().awards : [];
}

/** O que existe para conferir: as modalidades do torneio e os parceiros dele. */
async function existentes(ctx, alvo) {
  const [mods, parc] = await Promise.all([
    ctx.db.collection('tournament_modalities').where('tournament_id', '==', alvo.id).get(),
    ctx.db.collection('event_partners').where('target_key', '==', alvo.key).get(),
  ]);
  return {
    modalityIds: mods.docs.map((d) => d.id),
    partnerIds: parc.docs.map((d) => d.id.split('__')[1] || d.id),
  };
}

/** Grava a lista e a vitrine do torneio num lote, com auditoria. */
async function gravar(ctx, actor, alvo, items, action, details) {
  const w = ctx.db.batch();
  w.set(ctx.db.collection(OPS).doc(alvo.key), { kind: 'tournament', event_id: alvo.id, club_id: null, awards: items, updated_ms: ctx.now }, { merge: true });
  const pub = P.publicAwards(items);
  w.set(ctx.db.collection('tournaments').doc(alvo.id), { awards_public: pub.length ? pub : ctx.FieldValue.delete() }, { merge: true });
  w.set(ctx.db.collection('audit_logs').doc(), {
    log_number: Number(`${ctx.now}${Math.floor(Math.random() * 900 + 100)}`),
    action, entity_type: 'tournament', entity_id: alvo.id, actor_uid: actor.uid, details, created_at: ctx.Timestamp.fromMillis(ctx.now),
  });
  await w.commit();
}

async function list(ctx, actor, data) {
  const alvo = await acesso(ctx, actor, data);
  return { ok: true, awards: await lerItens(ctx, alvo.key) };
}

async function save(ctx, actor, data) {
  const alvo = await acesso(ctx, actor, data);
  const r = P.normalizeAward(data.award, await existentes(ctx, alvo));
  if (r.error) falha('invalid-argument', r.error);
  const itens = await lerItens(ctx, alvo.key);
  const aid = String(data.award_id || '').replace(/[^a-z0-9]/gi, '').slice(0, 24);
  const i = aid ? itens.findIndex((a) => a.id === aid) : -1;
  if (aid && i < 0) falha('not-found', 'Este item não existe mais.');
  if (!aid && itens.length >= P.LIMITS.items) falha('resource-exhausted', `Até ${P.LIMITS.items} itens de premiação por torneio.`);
  const item = { ...r.value, id: aid || novoId(ctx), updated_ms: ctx.now };
  const nova = i >= 0 ? itens.map((a, j) => (j === i ? item : a)) : [...itens, item];
  await gravar(ctx, actor, alvo, nova, aid ? 'tournament_award_updated' : 'tournament_award_created', { award_id: item.id, kind: item.kind });
  return { ok: true, award: item, awards: nova };
}

/** Vários de uma vez (a sugestão "1º, 2º e 3º de cada modalidade"): tudo ou nada. */
async function addMany(ctx, actor, data) {
  const alvo = await acesso(ctx, actor, data);
  const lista = Array.isArray(data.awards) ? data.awards : [];
  if (!lista.length) falha('invalid-argument', 'Nada para acrescentar.');
  const ex = await existentes(ctx, alvo);
  const itens = await lerItens(ctx, alvo.key);
  if (itens.length + lista.length > P.LIMITS.items) falha('resource-exhausted', `Até ${P.LIMITS.items} itens de premiação por torneio.`);
  const novos = lista.map((raw, k) => {
    const r = P.normalizeAward(raw, ex);
    if (r.error) falha('invalid-argument', r.error);
    return { ...r.value, id: novoId(ctx, k), updated_ms: ctx.now };
  });
  const nova = [...itens, ...novos];
  await gravar(ctx, actor, alvo, nova, 'tournament_awards_added', { count: novos.length });
  return { ok: true, awards: nova };
}

async function remove(ctx, actor, data) {
  const alvo = await acesso(ctx, actor, data);
  const itens = await lerItens(ctx, alvo.key);
  const nova = itens.filter((a) => a.id !== String(data.award_id || ''));
  if (nova.length === itens.length) falha('not-found', 'Este item não existe mais.');
  await gravar(ctx, actor, alvo, nova, 'tournament_award_deleted', { award_id: String(data.award_id) });
  return { ok: true, awards: nova };
}

/** A previsão do que falta comprar, para as contas do torneio (nunca entra no saldo). */
async function entradasDasContas(ctx, key) {
  const m = /^tournament_(.+)$/.exec(String(key));
  if (!m) return [];
  const itens = await lerItens(ctx, key);
  if (!itens.length) return [];
  const t = await ctx.db.collection('tournaments').doc(m[1]).get();
  return P.accountEntries(itens, dataDe(t.exists && t.data().starts_at) || hojeBR(ctx.now));
}

const ACOES = {
  awards_list: list,
  award_save: save,
  award_delete: remove,
  awards_add: addMany,
};

module.exports = { ACOES, entradasDasContas };
