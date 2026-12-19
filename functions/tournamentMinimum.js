/**
 * O MÍNIMO da modalidade no servidor (docs/26 §21, parte 4): juntar,
 * cancelar, manter e DESFAZER, pela callable `tournamentFormats` e,
 * no encerramento das inscrições, sozinho para o que o plano marcou
 * "fazer sozinho".
 *
 * Mexe nas inscrições de OUTRAS pessoas e manda avisos, por isso só aqui:
 * quem chama tem de organizar o torneio (criador, `tournament_admins`, admin
 * da plataforma). A conta de quem vai para onde é a mesma da tela
 * (`tournamentMinimumPolicy.js`, cópia com paridade).
 *
 * Nada é apagado: a origem juntada fica com `closed.kind = 'merged'` e o
 * destino guarda a junção em `merge_log` (com os ids das inscrições, para
 * desfazer); a cancelada fica com `closed.kind = 'cancelled'` e cada inscrição
 * guarda a situação anterior (`cancelled_prev_status`).
 */
const P = require('./tournamentMinimumPolicy');
const { seguirPadrao } = require('./tournamentFormats');
const { tx, textoDoAviso, i18nDoAviso } = require('./avisoI18n.js');

const MODS = 'tournament_modalities';
const REGS = 'tournament_registrations';
const FORA = ['cancelled', 'withdrawn'];
const COMECOU = ['in_progress', 'finished', 'cancelled'];
const LOTE = 400;

function falha(code, message) {
  const e = new Error(message);
  e.code = code;
  throw e;
}

async function flagLigada(ctx) {
  const s = await ctx.db.collection('platform_settings').doc('global').get();
  return Boolean(s.exists && (s.data().feature_flags || {}).tournament_format_patterns === true);
}

/** Tudo do torneio que a conta precisa: modalidades, inscrições e quais já têm jogo. */
async function carregar(ctx, tId) {
  const t = await ctx.db.collection('tournaments').doc(tId).get();
  if (!t.exists) falha('not-found', 'Torneio não encontrado.');
  const [mods, regs, jogos] = await Promise.all([
    ctx.db.collection(MODS).where('tournament_id', '==', tId).get(),
    ctx.db.collection(REGS).where('tournament_id', '==', tId).get(),
    ctx.db.collection('tournament_matches').where('tournament_id', '==', tId).get(),
  ]);
  return {
    id: tId,
    t: t.data(),
    modalities: mods.docs.map((d) => ({ id: d.id, ...d.data() })),
    registrations: regs.docs.map((d) => ({ id: d.id, ...d.data() })),
    played: [...new Set(jogos.docs.map((d) => d.data().modality_id).filter(Boolean))],
  };
}

async function organiza(ctx, actor, base) {
  if (actor.server || actor.isPlatformAdmin) return true;
  if (!actor.uid) return false;
  if (base.t.creator_uid === actor.uid) return true;
  if ((await ctx.db.collection('tournament_admins').doc(`${base.id}_${actor.uid}`).get()).exists) return true;
  // A equipe com a área "Modalidades" junta e cancela modalidades (docs/65 §10.2).
  return require('./tournamentStaff.js').temArea(ctx, base.id, actor.uid, 'modalities');
}

const pessoas = (r) => [r.user_id, r.player_a_user_id, r.player_b_user_id].filter(Boolean);
const nomeT = (base) => String(base.t.name || 'Torneio').slice(0, 80);

async function avisar(ctx, uids, { title, message, link }) {
  const unicos = [...new Set(uids.filter(Boolean))];
  for (let i = 0; i < unicos.length; i += LOTE) {
    const batch = ctx.db.batch();
    unicos.slice(i, i + LOTE).forEach((uid) => {
      const i18n = i18nDoAviso({ title, message });
      batch.set(ctx.db.collection('notifications').doc(), {
        user_id: uid, title: textoDoAviso(title), message: textoDoAviso(message), ...(i18n ? { i18n } : {}),
        type: 'tournament_modality', link, read: false, archived: false, origin: 'server', essential: true,
        created_at: ctx.Timestamp.fromMillis(ctx.now),
      });
    });
    await batch.commit();
  }
  return unicos.length;
}

async function auditar(ctx, actor, base, action, label, details) {
  await ctx.db.collection('audit_logs').add({
    log_number: Number(`${ctx.now}${Math.floor(Math.random() * 900 + 100)}`),
    action,
    action_label: label,
    actor_id: actor.uid || 'server',
    actor_name: actor.name || (actor.server ? 'Servidor' : actor.uid || ''),
    actor_email: '',
    tournament_id: base.id,
    details,
    created_at: new Date(ctx.now),
    created_at_ms: ctx.now,
  });
}

/** Grava as atualizações das inscrições em lotes (o teto do lote é 500). */
async function emLotes(ctx, itens) {
  for (let i = 0; i < itens.length; i += LOTE) {
    const batch = ctx.db.batch();
    itens.slice(i, i + LOTE).forEach(([id, dados]) => batch.update(ctx.db.collection(REGS).doc(id), dados));
    await batch.commit();
  }
}

const achar = (base, id) => base.modalities.find((m) => m.id === id) || falha('not-found', 'Modalidade não encontrada.');

async function juntar(ctx, actor, base, { from, to }) {
  const origem = achar(base, from);
  const destino = achar(base, to);
  if (P.isModalityClosed(origem)) falha('failed-precondition', 'Esta modalidade já foi cancelada ou juntada.');
  if (base.played.includes(from)) falha('failed-precondition', 'A modalidade já tem jogos: não dá mais para juntar.');
  const bloqueios = P.mergeBlockers(origem, destino, { played: base.played });
  if (bloqueios.length > 0) falha('failed-precondition', `O destino não recebe esta modalidade (${bloqueios.join(', ')}).`);
  const regs = base.registrations.filter((r) => r.modality_id === from && !FORA.includes(r.status));
  const logId = `j${ctx.now.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const taxa = Math.max(0, Math.floor(Number(origem.entry_fee_cents) || 0));
  const FV = ctx.FieldValue;
  // O que já foi pago vale: com a sacola, `merged_fee_cents` impede cobrar mais
  // no destino mais caro (o mais barato vira "pago a mais").
  await emLotes(ctx, regs.map((r) => [r.id, {
    modality_id: to,
    merged_from: from,
    merged_log_id: logId,
    ...(taxa > 0 && r.merged_fee_cents == null ? { merged_fee_cents: taxa } : {}),
    updated_at: FV.serverTimestamp(),
  }]));
  const quem = actor.uid || 'server';
  const batch = ctx.db.batch();
  batch.update(ctx.db.collection(MODS).doc(from), {
    closed: { kind: 'merged', into: to, into_name: String(destino.name || '').slice(0, 80), at_ms: ctx.now, by: quem },
    updated_at: FV.serverTimestamp(),
  });
  batch.update(ctx.db.collection(MODS).doc(to), {
    merge_log: FV.arrayUnion({
      id: logId, from, from_name: String(origem.name || '').slice(0, 80), regs: regs.map((r) => r.id).slice(0, 500),
      count: regs.length, at_ms: ctx.now, by: quem,
    }),
    updated_at: FV.serverTimestamp(),
  });
  await batch.commit();
  await avisar(ctx, regs.flatMap(pessoas), {
    title: tx('Sua modalidade foi juntada: "{torneio}"', { torneio: nomeT(base) }),
    message: tx('"{origem}" não atingiu o mínimo de inscrições e foi juntada com "{destino}". Sua inscrição seguiu junto. Se não quiser jogar assim, fale com a organização para sair.', { origem: origem.name || '', destino: destino.name || '' }),
    link: `/torneios/${base.id}`,
  });
  await auditar(ctx, actor, base, 'tournament_modality_merged', 'Modalidade juntada', { from, to, log_id: logId, registrations: regs.length });
  await seguirPadrao(ctx, to);
  return { merged: regs.length, log_id: logId };
}

async function desfazerJuncao(ctx, actor, base, { to, logId }) {
  const destino = achar(base, to);
  const log = Array.isArray(destino.merge_log) ? destino.merge_log : [];
  const entrada = log.find((e) => e && e.id === logId);
  if (!entrada || entrada.undone_at_ms) falha('not-found', 'Junção não encontrada ou já desfeita.');
  if (!P.canUndoMerge(entrada, { played: base.played, destinationId: to })) falha('failed-precondition', 'O destino já tem jogos: a junção não pode mais ser desfeita.');
  const ids = new Set(entrada.regs || []);
  // ponytail: só as inscrições desta junção voltam; numa junção em cadeia (A→B→C) a marca de A se perde ao desfazer B→C.
  const regs = base.registrations.filter((r) => ids.has(r.id) && r.modality_id === to && r.merged_log_id === logId);
  const FV = ctx.FieldValue;
  await emLotes(ctx, regs.map((r) => [r.id, {
    modality_id: entrada.from,
    merged_from: FV.delete(),
    merged_log_id: FV.delete(),
    merged_fee_cents: FV.delete(),
    updated_at: FV.serverTimestamp(),
  }]));
  const batch = ctx.db.batch();
  batch.update(ctx.db.collection(MODS).doc(entrada.from), { closed: FV.delete(), updated_at: FV.serverTimestamp() });
  batch.update(ctx.db.collection(MODS).doc(to), {
    merge_log: log.map((e) => (e && e.id === logId ? { ...e, undone_at_ms: ctx.now, undone_by: actor.uid || 'server' } : e)),
    updated_at: FV.serverTimestamp(),
  });
  await batch.commit();
  await avisar(ctx, regs.flatMap(pessoas), {
    title: tx('Sua modalidade voltou: "{torneio}"', { torneio: nomeT(base) }),
    message: tx('A junção de "{origem}" com "{destino}" foi desfeita. Sua inscrição voltou para "{origem}".', { origem: entrada.from_name || '', destino: destino.name || '' }),
    link: `/torneios/${base.id}`,
  });
  await auditar(ctx, actor, base, 'tournament_modality_unmerged', 'Junção desfeita', { from: entrada.from, to, log_id: logId, registrations: regs.length });
  await seguirPadrao(ctx, to);
  await seguirPadrao(ctx, entrada.from);
  return { returned: regs.length };
}

async function cancelar(ctx, actor, base, { modalityId, reason }) {
  const m = achar(base, modalityId);
  if (P.isModalityClosed(m)) falha('failed-precondition', 'Esta modalidade já foi cancelada ou juntada.');
  if (base.played.includes(modalityId)) falha('failed-precondition', 'A modalidade já tem jogos: não dá para cancelar por aqui.');
  const motivo = String(reason || '').trim().slice(0, 300);
  const regs = base.registrations.filter((r) => r.modality_id === modalityId && !FORA.includes(r.status));
  const FV = ctx.FieldValue;
  // `cancel_origin: 'modality'`: a sacola nunca segura o dinheiro (quem cancelou foi a organização).
  await emLotes(ctx, regs.map((r) => [r.id, {
    status: 'cancelled',
    cancel_origin: 'modality',
    cancelled_prev_status: r.status,
    cancelled_at: FV.serverTimestamp(),
    updated_at: FV.serverTimestamp(),
  }]));
  await ctx.db.collection(MODS).doc(modalityId).update({
    closed: { kind: 'cancelled', reason: motivo, at_ms: ctx.now, by: actor.uid || 'server' },
    updated_at: FV.serverTimestamp(),
  });
  await avisar(ctx, regs.flatMap(pessoas), {
    title: tx('Modalidade cancelada: "{torneio}"', { torneio: nomeT(base) }),
    message: motivo
      ? tx('"{modalidade}" foi cancelada pela organização: {motivo}. Se você já pagou, o valor é devolvido.', { modalidade: m.name || '', motivo })
      : tx('"{modalidade}" foi cancelada pela organização porque não atingiu o mínimo de inscrições. Se você já pagou, o valor é devolvido.', { modalidade: m.name || '' }),
    link: `/torneios/${base.id}`,
  });
  await auditar(ctx, actor, base, 'tournament_modality_cancelled', 'Modalidade cancelada', { modality_id: modalityId, reason: motivo, registrations: regs.length });
  return { cancelled: regs.length };
}

async function reabrir(ctx, actor, base, { modalityId }) {
  const m = achar(base, modalityId);
  if (!m.closed || m.closed.kind !== 'cancelled') falha('failed-precondition', 'A modalidade não está cancelada.');
  if (COMECOU.includes(base.t.status)) falha('failed-precondition', 'O torneio já começou: a modalidade não pode mais ser reaberta.');
  const regs = base.registrations.filter((r) => r.modality_id === modalityId && r.status === 'cancelled' && r.cancel_origin === 'modality');
  const FV = ctx.FieldValue;
  await emLotes(ctx, regs.map((r) => [r.id, {
    status: r.cancelled_prev_status || 'pending_payment',
    cancel_origin: FV.delete(),
    cancelled_prev_status: FV.delete(),
    cancelled_at: FV.delete(),
    updated_at: FV.serverTimestamp(),
  }]));
  await ctx.db.collection(MODS).doc(modalityId).update({ closed: FV.delete(), updated_at: FV.serverTimestamp() });
  await avisar(ctx, regs.flatMap(pessoas), {
    title: tx('Modalidade reaberta: "{torneio}"', { torneio: nomeT(base) }),
    message: tx('"{modalidade}" voltou e sua inscrição também. Se o valor já foi devolvido, a organização combina o pagamento de novo.', { modalidade: m.name || '' }),
    link: `/torneios/${base.id}`,
  });
  await auditar(ctx, actor, base, 'tournament_modality_reopened', 'Modalidade reaberta', { modality_id: modalityId, registrations: regs.length });
  return { reopened: regs.length };
}

async function manter(ctx, actor, base, { modalityId, keep }) {
  achar(base, modalityId);
  const FV = ctx.FieldValue;
  await ctx.db.collection(MODS).doc(modalityId).update({
    minimum_ack: keep === false ? FV.delete() : { at_ms: ctx.now, by: actor.uid || 'server' },
    updated_at: FV.serverTimestamp(),
  });
  return { kept: keep !== false };
}

/**
 * Executa o plano (`planMinimum`) item a item, relendo o torneio depois de
 * cada um (a inscrição juntada pode ir junto num cancelamento seguinte).
 * `onlyAuto`: só o que o plano marcou "fazer sozinho" (encerramento).
 */
async function aplicarPlano(ctx, actor, tId, { onlyAuto = false, ids = null } = {}) {
  let base = await carregar(ctx, tId);
  const feitos = [];
  const vistos = new Set();
  for (let volta = 0; volta < 50; volta += 1) {
    const item = P.planMinimum(base).find((x) => !vistos.has(x.id)
      && (x.action === 'merge' || x.action === 'cancel')
      && (!onlyAuto || x.auto)
      && (!ids || ids.includes(x.id)));
    if (!item) break;
    vistos.add(item.id);
    if (item.action === 'merge') await juntar(ctx, actor, base, { from: item.id, to: item.target });
    else await cancelar(ctx, actor, base, { modalityId: item.id, reason: '' });
    feitos.push({ id: item.id, name: item.name, action: item.action, target_name: item.target_name || '' });
    base = await carregar(ctx, tId);
  }
  return feitos;
}

const ACOES = {
  merge: (ctx, actor, base, d) => juntar(ctx, actor, base, { from: String(d.from || ''), to: String(d.to || '') }),
  unmerge: (ctx, actor, base, d) => desfazerJuncao(ctx, actor, base, { to: String(d.to || ''), logId: String(d.logId || '') }),
  cancel: (ctx, actor, base, d) => cancelar(ctx, actor, base, { modalityId: String(d.modalityId || ''), reason: d.reason }),
  reopen: (ctx, actor, base, d) => reabrir(ctx, actor, base, { modalityId: String(d.modalityId || '') }),
  keep: (ctx, actor, base, d) => manter(ctx, actor, base, { modalityId: String(d.modalityId || ''), keep: d.keep !== false }),
  apply_all: async (ctx, actor, base, d) => ({
    done: await aplicarPlano(ctx, actor, base.id, { ids: Array.isArray(d.ids) ? d.ids.map(String).slice(0, 100) : null }),
  }),
};

/** A callable: confere a flag, quem chama e despacha. */
async function acao(ctx, actor, data = {}) {
  const fn = Object.hasOwn(ACOES, data.action) ? ACOES[data.action] : undefined;
  if (!fn) falha('invalid-argument', 'Ação desconhecida.');
  const tId = String(data.tournamentId || '');
  if (!tId || tId.includes('/')) falha('invalid-argument', 'Torneio inválido.');
  if (!(await flagLigada(ctx))) falha('failed-precondition', 'Os padrões de formato estão desligados.');
  const base = await carregar(ctx, tId);
  if (!(await organiza(ctx, actor, base))) falha('permission-denied', 'Só quem organiza o torneio decide as modalidades abaixo do mínimo.');
  if (DEPOIS_DO_ENCERRAMENTO.includes(data.action) && inscricoesAbertas(base.t, ctx.now)) {
    falha('failed-precondition', 'Juntar, cancelar ou manter uma modalidade só depois de encerradas as inscrições: antes disso o número de inscritos ainda muda.');
  }
  return fn(ctx, actor, base, data);
}

// Decidir o mínimo só vale com o número final de inscritos (docs/26 §21):
// desfazer e reabrir seguem livres. A mesma conta de `registrationWindow`
// (aberto, publicado ou rascunho, sem o encerramento vencido).
const DEPOIS_DO_ENCERRAMENTO = ['merge', 'cancel', 'keep', 'apply_all'];
function inscricoesAbertas(t, agora = Date.now()) {
  if (!['draft', 'published', 'registrations_open'].includes(t && t.status)) return false;
  const fecha = typeof t.registration_closes_ms === 'number' ? t.registration_closes_ms : null;
  return !(fecha != null && agora >= fecha);
}

/** No encerramento das inscrições: o que o plano marcou "fazer sozinho". */
async function aoEncerrar(ctx, tId) {
  if (!(await flagLigada(ctx))) return [];
  const actor = { server: true, uid: null };
  const feitos = await aplicarPlano(ctx, actor, tId, { onlyAuto: true });
  const base = await carregar(ctx, tId);
  // O que sobrou para a organização decidir (perguntar, sugestão da plataforma).
  const pendentes = P.planMinimum(base).length;
  if (feitos.length === 0 && pendentes === 0) return feitos;
  const admins = await ctx.db.collection('tournament_admins').where('tournament_id', '==', tId).get();
  const uids = [base.t.creator_uid, ...admins.docs.map((d) => d.data().user_id)];
  // Um aviso só, com uma chave por caso (o texto traduzido é uma marca, não junta).
  let message;
  if (pendentes === 0) message = tx('As inscrições encerraram e {n} modalidade(s) foram juntadas ou canceladas como o plano mandava. Dá para desfazer no Painel do torneio.', { n: feitos.length });
  else if (feitos.length === 0) message = tx('As inscrições encerraram e {n} modalidade(s) ficaram abaixo do mínimo, esperando a sua decisão no Painel do torneio.', { n: pendentes });
  else message = tx('As inscrições encerraram: {feitas} modalidade(s) foram juntadas ou canceladas como o plano mandava e {n} espera(m) a sua decisão no Painel do torneio.', { feitas: feitos.length, n: pendentes });
  await avisar(ctx, uids, {
    title: tx('Modalidades abaixo do mínimo: "{torneio}"', { torneio: nomeT(base) }),
    message,
    link: `/torneios/${tId}/gerenciar?secao=resumo`,
  });
  return feitos;
}

module.exports = { acao, aoEncerrar, aplicarPlano, carregar, ACOES };
