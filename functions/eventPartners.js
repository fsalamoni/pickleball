/**
 * PARCEIROS E CONTRATOS do evento — de clube e de pessoa (docs/65 §5), pela
 * callable `eventManage` (ações `partners_*`/`partner_*`). Tudo só do
 * servidor (as regras estão no teto): `event_partners/{chave}__{id}`, sem
 * regra, um documento por parceiro. Só quem ORGANIZA o evento lê e muda (o
 * contato do parceiro nunca sai daqui para outra pessoa). A régua é
 * `eventPartnersPolicy.js` (paridade com a tela).
 *
 * As parcelas pagas e recebidas entram nas contas do evento pela leitura do
 * financeiro (`entradasDasContas`, chamada por `eventFinance.js`): nada é
 * lançado de novo. Com as contas do evento fechadas, nada que mexa no
 * dinheiro passa.
 *
 * Flag: `event_partners` (no evento de pessoa, também `events_for_all`).
 */
const {
  resolveTarget, colDoAlvo, TOOL_KINDS, toolKind, toolsOn, torneioDoAlvo, inscritosDoTorneio, podeArea,
} = require('./eventTargets.js');
const { FederationError } = require('./federations.js');
const P = require('./eventPartnersPolicy.js');

const COL = 'event_partners';
const falha = (code, msg) => { throw new FederationError(code, msg); };
const novoId = (ctx) => `pa${ctx.now.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
const hojeBR = (ms) => new Date(Number(ms) - 3 * 3600000).toISOString().slice(0, 10);

async function flagsLigadas(ctx, kind) {
  const s = await ctx.db.collection('platform_settings').doc('global').get();
  // No torneio, a `tournament_org_tools` libera todas as ferramentas (docs/65 §10).
  return toolsOn((s.exists && s.data().feature_flags) || {}, kind, 'event_partners');
}

async function nomeDe(ctx, uid) {
  if (!uid) return '';
  const s = await ctx.db.collection('users').doc(uid).get();
  const u = s.exists ? s.data() : {};
  return String(u.platform_name || u.full_name || u.display_name || 'Atleta').slice(0, 80);
}

/** Só quem organiza; devolve o alvo e se as contas do evento estão fechadas. */
async function acesso(ctx, actor, data) {
  if (!actor || !actor.uid) falha('unauthenticated', 'Entre na sua conta.');
  const kind = toolKind(data);
  if (!(await flagsLigadas(ctx, kind))) falha('failed-precondition', 'Os parceiros do evento não estão disponíveis.');
  const alvo = await resolveTarget(ctx, actor, { kind, id: data.id }, TOOL_KINDS);
  if (!podeArea(alvo, 'partners')) falha('permission-denied', 'Só quem organiza o evento vê e cuida dos parceiros.');
  const fin = await ctx.db.collection('event_finance').doc(alvo.key).get();
  return { alvo, fechadas: Boolean(fin.exists && fin.data().closing) };
}

async function parceirosDo(ctx, key) {
  const snap = await ctx.db.collection(COL).where('target_key', '==', key).get();
  return snap.docs.map((d) => ({ id: d.id.split('__')[1] || d.id, _ref: d.ref, ...d.data() }));
}

/** Quem pode ser responsável: quem organiza (quem chama) e a equipe ativa do evento. */
async function responsaveis(ctx, alvo, actor) {
  const ops = await ctx.db.collection('event_ops').doc(alvo.key).get();
  const team = ops.exists && Array.isArray(ops.data().team) ? ops.data().team : [];
  return [actor.uid, ...team.filter((m) => m.uid && m.status === 'active').map((m) => m.uid)];
}

function paraTela(p) {
  const { _ref, target_key, ...resto } = p; // eslint-disable-line no-unused-vars
  return resto;
}

function auditoria(ctx, w, actor, action, alvo, details) {
  w.set(ctx.db.collection('audit_logs').doc(), {
    log_number: Number(`${ctx.now}${Math.floor(Math.random() * 900 + 100)}`),
    action, entity_type: alvo.kind, entity_id: alvo.id, actor_uid: actor.uid, details, created_at: ctx.Timestamp.fromMillis(ctx.now),
  });
}

async function list(ctx, actor, data) {
  const { alvo, fechadas } = await acesso(ctx, actor, data);
  const docs = await parceirosDo(ctx, alvo.key);
  const partners = docs.map(paraTela).sort((a, b) => P.TYPES.indexOf(a.type) - P.TYPES.indexOf(b.type) || String(a.name).localeCompare(String(b.name), 'pt-BR'));
  // O torneio do evento: a tela oferece as modalidades dele em "Apresenta uma modalidade".
  return {
    ok: true, partners, summary: P.partnersSummary(partners, hojeBR(ctx.now)), accounts_closed: fechadas,
    tournament_id: await torneioId(ctx, alvo), tiers: await cotasDo(ctx, alvo.key),
  };
}

/** As cotas de patrocínio do evento (docs/65 §8.5), em `event_ops.partner_tiers`. */
async function cotasDo(ctx, key) {
  const s = await ctx.db.collection('event_ops').doc(key).get();
  const r = P.normalizeTiers(s.exists ? s.data().partner_tiers : []);
  return r.error ? [] : r.value;
}

async function tiersSave(ctx, actor, data) {
  const { alvo } = await acesso(ctx, actor, data);
  const r = P.normalizeTiers(data.tiers);
  if (r.error) falha('invalid-argument', r.error);
  const w = ctx.db.batch();
  w.set(ctx.db.collection('event_ops').doc(alvo.key), {
    kind: alvo.kind, event_id: alvo.id, club_id: alvo.clubId || null, partner_tiers: r.value, updated_ms: ctx.now,
  }, { merge: true });
  auditoria(ctx, w, actor, 'event_partner_tiers_set', alvo, { count: r.value.length });
  await w.commit();
  // A cota decide a ordem e o tamanho na página: a vitrine é refeita.
  await syncSponsors(ctx, alvo);
  return { ok: true, tiers: r.value };
}

async function save(ctx, actor, data) {
  const { alvo, fechadas } = await acesso(ctx, actor, data);
  const r = P.normalizePartner(data.partner || {}, { responsaveis: await responsaveis(ctx, alvo, actor) });
  if (r.error) falha('invalid-argument', r.error);
  const pid = String(data.partner_id || '').replace(/[^a-z0-9]/gi, '').slice(0, 20);
  const docs = await parceirosDo(ctx, alvo.key);
  const atual = pid ? docs.find((d) => d.id === pid) : null;
  if (pid && !atual) falha('not-found', 'Este parceiro não existe mais.');
  if (!pid && docs.length >= P.LIMITS.partners) falha('resource-exhausted', `Até ${P.LIMITS.partners} parceiros por evento.`);
  const m = P.mergePartnerEdit(atual, r.value);
  if (m.error) falha('failed-precondition', m.error);
  if (fechadas && P.moneyFingerprint(atual || {}) !== P.moneyFingerprint(m.value) && (atual || m.value.installments.length)) {
    falha('failed-precondition', 'As contas do evento estão fechadas: o dinheiro deste parceiro não muda até alguém reabrir.');
  }
  const id = pid || novoId(ctx);
  const ref = ctx.db.collection(COL).doc(`${alvo.key}__${id}`);
  const w = ctx.db.batch();
  w.set(ref, {
    ...m.value, target_key: alvo.key, kind: alvo.kind, event_id: alvo.id, ...(alvo.clubId ? { club_id: alvo.clubId } : {}),
    responsible_name: m.value.responsible_uid ? await nomeDe(ctx, m.value.responsible_uid) : '',
    created_ms: atual ? atual.created_ms || ctx.now : ctx.now, updated_ms: ctx.now,
  });
  auditoria(ctx, w, actor, atual ? 'event_partner_edited' : 'event_partner_created', alvo, { partner_id: id, type: m.value.type, status: m.value.status });
  await w.commit();
  await syncSponsors(ctx, alvo);
  return { ok: true, partner_id: id };
}

async function umParceiro(ctx, alvo, data) {
  const pid = String(data.partner_id || '').replace(/[^a-z0-9]/gi, '').slice(0, 20);
  const ref = ctx.db.collection(COL).doc(`${alvo.key}__${pid}`);
  const s = await ref.get();
  if (!pid || !s.exists) falha('not-found', 'Este parceiro não existe mais.');
  return { ref, pid, p: s.data() };
}

async function remove(ctx, actor, data) {
  const { alvo } = await acesso(ctx, actor, data);
  const { ref, pid, p } = await umParceiro(ctx, alvo, data);
  if ((p.installments || []).some((x) => x.paid_at)) falha('failed-precondition', 'Há parcela paga: desfaça o pagamento antes de apagar o parceiro.');
  const w = ctx.db.batch();
  w.delete(ref);
  auditoria(ctx, w, actor, 'event_partner_deleted', alvo, { partner_id: pid, name: p.name });
  await w.commit();
  await syncSponsors(ctx, alvo);
  return { ok: true };
}

/** Marca a parcela paga (ou recebida) na data, ou desfaz. */
async function pay(ctx, actor, data) {
  const { alvo, fechadas } = await acesso(ctx, actor, data);
  if (fechadas) falha('failed-precondition', 'As contas do evento estão fechadas. Reabra para mudar.');
  const { ref, pid, p } = await umParceiro(ctx, alvo, data);
  const hoje = hojeBR(ctx.now);
  const desfazer = data.undo === true;
  const quando = P.isIso(data.date) ? data.date : hoje;
  if (!desfazer && quando > hoje) falha('invalid-argument', 'A data do pagamento não pode estar no futuro.');
  const nome = await nomeDe(ctx, actor.uid);
  let achou = false;
  const installments = (p.installments || []).map((x) => {
    if (x.id !== data.installment_id) return x;
    achou = true;
    return desfazer ? { ...x, paid_at: '', paid_by: '' } : { ...x, paid_at: quando, paid_by: nome };
  });
  if (!achou) falha('not-found', 'Esta parcela não existe mais.');
  const w = ctx.db.batch();
  w.update(ref, { installments, updated_ms: ctx.now });
  auditoria(ctx, w, actor, desfazer ? 'event_partner_payment_undone' : 'event_partner_payment', alvo, { partner_id: pid, installment_id: data.installment_id, date: desfazer ? null : quando });
  await w.commit();
  return { ok: true };
}

/** Marca a contrapartida entregue hoje, ou desfaz. */
async function counterpart(ctx, actor, data) {
  const { alvo } = await acesso(ctx, actor, data);
  const { ref, pid, p } = await umParceiro(ctx, alvo, data);
  const desfazer = data.undo === true;
  const nome = await nomeDe(ctx, actor.uid);
  let achou = false;
  const counterparts = (p.counterparts || []).map((x) => {
    if (x.id !== data.counterpart_id) return x;
    achou = true;
    return desfazer ? { ...x, done_at: '', done_by: '' } : { ...x, done_at: hojeBR(ctx.now), done_by: nome };
  });
  if (!achou) falha('not-found', 'Esta contrapartida não existe mais.');
  const w = ctx.db.batch();
  w.update(ref, { counterparts, updated_ms: ctx.now });
  auditoria(ctx, w, actor, 'event_partner_counterpart', alvo, { partner_id: pid, counterpart_id: data.counterpart_id, done: !desfazer });
  await w.commit();
  return { ok: true };
}

/** As parcelas dos parceiros como lançamentos das contas do evento (lidas pelo financeiro). */
async function entradasDasContas(ctx, key) {
  if (!/^(club_event|person_event|tournament)_/.test(String(key))) return [];
  const docs = await parceirosDo(ctx, key);
  // No torneio, também a premiação que falta comprar, como previsão (docs/65 §11).
  const premios = await require('./tournamentAwards.js').entradasDasContas(ctx, key);
  return [...P.accountEntries(docs), ...premios];
}

/** O torneio do alvo: ele mesmo, o que o evento de pessoa guarda ou o do evento de clube. */
const torneioId = torneioDoAlvo;

/**
 * A VITRINE: os patrocinadores que vão a público (`publicSponsors`) são
 * copiados para o documento do evento e para o do torneio dele, no campo
 * `sponsors` (e as cotas à venda em `sponsor_offers`) — é dali que a
 * página do evento, a do torneio, o telão e o cartão dos campeões leem. Refeita a cada mudança de parceiro e quando o
 * torneio entra ou sai do evento. Lista vazia apaga o campo.
 */
async function syncSponsors(ctx, alvo, opts = {}) {
  if (!alvo || !TOOL_KINDS.includes(alvo.kind)) return [];
  const [parceiros, cotas] = await Promise.all([parceirosDo(ctx, alvo.key), cotasDo(ctx, alvo.key)]);
  const sponsors = P.publicSponsors(parceiros, cotas);
  // As cotas à venda ("Seja patrocinador", docs/65 §5.5) vão junto.
  const offers = P.publicTierOffers(cotas, parceiros);
  const vitrine = {
    sponsors: sponsors.length ? sponsors : ctx.FieldValue.delete(),
    sponsor_offers: offers.length ? offers : ctx.FieldValue.delete(),
  };
  const w = ctx.db.batch();
  w.set(ctx.db.collection(colDoAlvo(alvo)).doc(alvo.id), vitrine, { merge: true });
  const tid = opts.tournamentId === undefined ? await torneioId(ctx, alvo) : opts.tournamentId;
  // O torneio que É o alvo já foi gravado acima (`colDoAlvo` é `tournaments`).
  if (tid && alvo.kind !== 'tournament') w.set(ctx.db.collection('tournaments').doc(String(tid)), vitrine, { merge: true });
  await w.commit();
  return sponsors;
}

/**
 * O RELATÓRIO AO PATROCINADOR (docs/65 §5.4): os números do evento que a
 * marca acompanhou — quem confirmou presença, inscrições e atletas do
 * torneio, jogos disputados e, se ela apresenta uma modalidade, os dessa
 * modalidade. Só contagens: nenhum nome nem contato sai daqui. Calculado na
 * hora em que quem organiza pede (nada gravado).
 */
async function report(ctx, actor, data) {
  const { alvo } = await acesso(ctx, actor, data);
  const { p } = await umParceiro(ctx, alvo, data);
  let going;
  if (alvo.kind === 'tournament') {
    // No torneio, "confirmados" são os atletas inscritos (com conta).
    going = new Set((await inscritosDoTorneio(ctx, alvo.id)).filter((x) => x.status === 'going').map((x) => x.user_id)).size;
  } else {
    const col = alvo.kind === 'person_event' ? 'person_event_people' : 'event_invites';
    const pessoas = await ctx.db.collection(col).where('event_id', '==', alvo.id).get();
    going = pessoas.docs.filter((d) => d.data().status === 'going').length;
  }
  const numbers = { going };
  const tid = await torneioId(ctx, alvo);
  if (tid) {
    const [regs, jogos, mods] = await Promise.all(['tournament_registrations', 'tournament_matches', 'tournament_modalities']
      .map((c) => ctx.db.collection(c).where('tournament_id', '==', String(tid)).get()));
    // Inscrição que joga: confirmada ou com check-in (a mesma régua de `isActiveRegistration`).
    const ativa = (r) => ['confirmed', 'checked_in'].includes(r.status);
    const contar = (filtro = () => true) => {
      const rs = regs.docs.map((d) => d.data()).filter((r) => ativa(r) && filtro(r));
      const atletas = new Set(rs.flatMap((r) => [r.player_a_user_id, r.player_b_user_id].filter(Boolean)));
      const ids = new Set(rs.map((r) => r.modality_id));
      return { registrations: rs.length, athletes: atletas.size, matches_played: jogos.docs.map((d) => d.data()).filter((m) => m.status === 'finished' && filtro(m) && ids.has(m.modality_id)).length };
    };
    Object.assign(numbers, contar(), { modalities: mods.size });
    if (p.presents === 'modality' && p.modality_id) {
      const mod = mods.docs.find((d) => d.id === p.modality_id);
      numbers.modality = { name: mod ? String(mod.data().name || '') : '', ...contar((x) => x.modality_id === p.modality_id) };
    }
  }
  return { ok: true, numbers };
}

/** O evento foi apagado: os parceiros dele vão junto. */
async function cleanupPartners(ctx, key) {
  const docs = await parceirosDo(ctx, key);
  for (let i = 0; i < docs.length; i += 400) {
    const w = ctx.db.batch();
    docs.slice(i, i + 400).forEach((d) => w.delete(d._ref));
    await w.commit();
  }
}

/**
 * DUPLICAR (docs/65 §7.1): os parceiros vão para o evento novo como CONTATOS
 * — nome, tipo, categoria, contato, notas e o texto das contrapartidas —, de
 * volta a "Conversando", sem valor, parcela, responsável, prazo nem
 * "Na página" (o acordo é de cada edição). A locação nascida de um pedido de
 * quadras fica (é daquela reserva). Devolve as escritas.
 */
async function copiarParceiros(ctx, velho, novo) {
  const docs = (await parceirosDo(ctx, velho.key)).filter((p) => !p.court_request_id).slice(0, P.LIMITS.partners);
  const escritas = [];
  docs.forEach((p, i) => {
    const r = P.normalizePartner({
      ...p, status: 'talking', installments: [], in_kind_cents: 0, responsible_uid: '', show_public: false,
      presents: p.presents === 'modality' ? '' : p.presents, modality_id: '',
      counterparts: (p.counterparts || []).map((c) => ({ text: c.text })),
    });
    if (r.error) return;
    escritas.push([ctx.db.collection(COL).doc(`${novo.key}__p${ctx.now.toString(36)}${i.toString(36)}`), {
      ...r.value, target_key: novo.key, kind: novo.kind, event_id: novo.id, ...(novo.clubId ? { club_id: novo.clubId } : {}),
      responsible_name: '', created_ms: ctx.now, updated_ms: ctx.now,
    }]);
  });
  // As cotas são AJUSTE do evento (nome, valor e contrapartidas): vão junto.
  const cotas = await cotasDo(ctx, velho.key);
  if (cotas.length) {
    escritas.push([ctx.db.collection('event_ops').doc(novo.key), {
      kind: novo.kind, event_id: novo.id, club_id: novo.clubId || null, partner_tiers: cotas, updated_ms: ctx.now,
    }, { merge: true }]);
  }
  return escritas;
}

/** Exclusão de conta: a pessoa deixa de ser a responsável (o parceiro fica). */
function patchPartner(d, uid) {
  if (d.responsible_uid !== uid) return null;
  return { responsible_uid: '', responsible_name: '' };
}

const ACOES = {
  partners_list: list,
  partner_save: save,
  partner_delete: remove,
  partner_pay: pay,
  partner_counterpart: counterpart,
  partner_report: report,
  partner_tiers_save: tiersSave,
};

module.exports = { ACOES, entradasDasContas, cleanupPartners, patchPartner, syncSponsors, copiarParceiros, COL };
