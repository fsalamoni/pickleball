/**
 * SACOLA DO TORNEIO — o servidor (flag `tournament_bag`, docs/64).
 *
 * O torneio usa o FINANCEIRO DO EVENTO (`eventFinance.js`, alvo `tournament`):
 * os ajustes em `event_finance/tournament_{id}` (com `pricing`) e uma
 * participação por ATLETA em `event_dues/tournament_{id}__{pessoa}`. A
 * diferença é que as linhas não são escolhidas: saem das INSCRIÇÕES, pela
 * régua de `tournamentBagPolicy.js` — é o que `sincronizar` grava.
 *
 * Quem é a pessoa: a conta (`uid`); sem conta, o e-mail do contato privado
 * (`e` + hash, o mesmo e-mail em duas inscrições é a mesma pessoa); sem os
 * dois, o lugar na inscrição (`r{inscrição}{lado}`). Quando o lugar ganha uma
 * conta, os pagamentos da participação antiga passam para a da conta.
 *
 * E acerta a SITUAÇÃO das inscrições: coberta pelo que foi pago ⇒ confirmada;
 * acabou de entrar sem estar paga ⇒ aguardando pagamento; coberta só pelo
 * comprovante a verificar ⇒ confirmada provisória, `bag_provisional` (`nextRegPatch`).
 */
const crypto = require('crypto');
const B = require('./tournamentBagPolicy.js');
const P = require('./eventFinancePolicy.js');
const { tx, textoDoAviso, i18nDoAviso } = require('./avisoI18n.js');

const SETTINGS = 'event_finance';
const DUES = 'event_dues';
const REGS = 'tournament_registrations';
/** Os campos da inscrição que mudam a sacola (o resto — check-in, nível, foto — não). */
const CAMPOS = ['status', 'player_a_user_id', 'player_b_user_id', 'player_a_name', 'player_b_name', 'modality_id', 'bag_kept', 'payment_confirmed_at', 'kind', 'user_id', 'team_name'];

const texto = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
const ms = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : Number(v) || 0);
const hash = (email) => crypto.createHash('sha256').update(String(email).trim().toLowerCase()).digest('hex').slice(0, 24);

async function flagLigada(ctx) {
  const s = await ctx.db.collection('platform_settings').doc('global').get();
  return Boolean(s.exists && (s.data().feature_flags || {}).tournament_bag === true);
}

function aviso(ctx, batch, userId, { title, message, link }) {
  if (!userId) return;
  const i18n = i18nDoAviso({ title, message });
  batch.set(ctx.db.collection('notifications').doc(), {
    user_id: userId, title: textoDoAviso(title), message: textoDoAviso(message), ...(i18n ? { i18n } : {}),
    type: 'generic', link, read: false, archived: false, origin: 'server', created_at: ctx.Timestamp.fromMillis(ctx.now),
  });
}

/** A régua do torneio a partir do documento de ajustes (`null` = sacola desligada). */
function reguaDe(raw) {
  if (!raw || raw.enabled !== true) return null;
  const r = B.normalizePricing(raw.pricing || {});
  return r.error ? null : r.pricing;
}

/** Lê o torneio inteiro de uma vez: ajustes, inscrições, modalidades, participações e contatos. */
async function lerTudo(ctx, tid) {
  const key = `tournament_${tid}`;
  const [cfg, regs, mods, dues] = await Promise.all([
    ctx.db.collection(SETTINGS).doc(key).get(),
    ctx.db.collection(REGS).where('tournament_id', '==', tid).get(),
    ctx.db.collection('tournament_modalities').where('tournament_id', '==', tid).get(),
    ctx.db.collection(DUES).where('target_key', '==', key).get(),
  ]);
  const inscricoes = regs.docs.map((d) => ({ id: d.id, ...d.data(), created_ms: ms(d.data().created_at) }));
  return {
    key,
    raw: cfg.exists ? cfg.data() : null,
    regs: inscricoes,
    modalities: Object.fromEntries(mods.docs.map((d) => [d.id, { id: d.id, ...d.data() }])),
    dues: dues.docs.map((d) => ({ id: d.id, ...d.data() })),
  };
}

/** Os e-mails do contato privado dos lugares SEM conta (só das inscrições que cobram). */
async function emailsSemConta(ctx, regs, pricing) {
  const precisa = regs.filter((r) => B.regCharges(r) && r.kind !== 'team'
    && B.regSlots(r, pricing).some((s) => !r[`player_${s}_user_id`]));
  const out = new Map();
  await Promise.all(precisa.map(async (r) => {
    const s = await ctx.db.collection(REGS).doc(r.id).collection('private').doc('contact').get();
    if (s.exists) out.set(r.id, s.data());
  }));
  return out;
}

/** Quem é o atleta de um lugar da inscrição → `{ key, uid, name }`. */
function quemPaga(contatos) {
  return (r, slot) => {
    if (slot === 'owner') {
      const uid = r.user_id || r.created_by || null;
      return uid ? { key: uid, uid, name: r.team_name || r.name || '' } : null;
    }
    const uid = r[`player_${slot}_user_id`] || null;
    const name = r[`player_${slot}_name`] || '';
    if (uid) return { key: uid, uid, name };
    const email = ((contatos.get(r.id) || {})[`player_${slot}_email`] || '').trim();
    if (email) return { key: `e${hash(email)}`, uid: null, name };
    return { key: `r${r.id}${slot}`, uid: null, name };
  };
}

/** Os lugares (`inscrição:lado`) de cada pessoa: é por eles que o pagamento acompanha quem ganhou conta. */
function lugaresDe(regs, pricing, keyOf) {
  const out = new Map();
  regs.filter(B.regCharges).forEach((r) => B.regSlots(r, pricing).forEach((slot) => {
    const who = keyOf(r, slot);
    if (!who) return;
    out.set(who.key, [...(out.get(who.key) || []), `${r.id}:${slot}`]);
  }));
  return out;
}

const mesmo = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Refaz a sacola do torneio. `entering`: ids das inscrições que acabaram de
 * entrar (criadas ou chamadas da lista de espera). `raw`: ajustes a testar
 * no lugar dos gravados (a prévia do "Salvar"). Com `dryRun`, nada é gravado
 * e volta quanto cada pessoa passaria a dever (`changes`).
 *
 * ponytail: lê tudo e grava sem transação; duas escritas quase juntas (o
 * gatilho e uma ação da tesouraria) podem deixar as linhas um instante
 * atrasadas até a próxima escrita no torneio, que as refaz por inteiro. Se pesar,
 * passar a leitura e a gravação para uma transação por torneio.
 */
async function sincronizar(ctx, tid, { entering = [], dryRun = false, raw: rawTeste } = {}) {
  const tudo = await lerTudo(ctx, tid);
  const raw = rawTeste || tudo.raw;
  const pricing = reguaDe(raw);
  if (!pricing) return { skipped: true };
  const entram = new Set(entering);
  const contatos = await emailsSemConta(ctx, tudo.regs, pricing);
  const keyOf = quemPaga(contatos);
  let regs = tudo.regs;
  const montar = () => B.buildBag({ pricing, regs, modalities: tudo.modalities, keyOf });
  let bag = montar();

  // O limite por atleta: a inscrição que ACABOU de entrar além dele é cancelada (a tela já recusa antes).
  const recusadas = [];
  if (pricing.max_per_athlete && entram.size) {
    bag.forEach((p) => p.lines.slice(pricing.max_per_athlete).forEach((l) => { if (entram.has(l.cat)) recusadas.push(l.cat); }));
    if (recusadas.length) {
      regs = regs.map((r) => (recusadas.includes(r.id) ? { ...r, status: 'cancelled', bag_over_max: true } : r));
      bag = montar();
    }
  }

  const lugares = lugaresDe(regs, pricing, keyOf);
  const atuais = new Map(tudo.dues.map((d) => [d.id, d]));
  const idDe = (pessoa) => `${tudo.key}__${pessoa}`;
  const novos = new Map();
  bag.forEach((p) => {
    const id = idDe(p.key);
    const atual = atuais.get(id) || {
      target_key: tudo.key, target_kind: 'tournament', target_id: tid,
      payments: [], extras: [], adjust_cents: 0, adjust_reason: '', created_ms: ctx.now,
    };
    // `cancelled`/`merged_into` só nascem da fusão abaixo (a organização não cancela participação de torneio).
    novos.set(id, { ...atual, id, cancelled: false, merged_into: null, payer_uid: p.uid || null, payer_name: p.name || atual.payer_name || 'Atleta', lines: p.lines, slot_refs: lugares.get(p.key) || [] });
  });
  // Quem saiu da sacola: os pagamentos acompanham o lugar que ganhou conta; senão, a participação fica sem linhas (o pago vira "a devolver").
  const lugarDono = new Map();
  novos.forEach((d) => d.slot_refs.forEach((s) => lugarDono.set(s, d.id)));
  const fusoes = [];
  atuais.forEach((d) => {
    if (novos.has(d.id) || d.merged_into) return;
    const pago = (d.payments || []).length + (d.proofs || []).length;
    const destino = pago ? (d.slot_refs || []).map((s) => lugarDono.get(s)).find(Boolean) : null;
    if (destino) {
      const alvo = novos.get(destino);
      alvo.payments = [...(alvo.payments || []), ...d.payments];
      // Os comprovantes (docs/64 §8) acompanham o pagamento.
      if ((d.proofs || []).length) alvo.proofs = [...(alvo.proofs || []), ...d.proofs];
      if (!alvo.declared_ms && d.declared_ms) Object.assign(alvo, { declared_ms: d.declared_ms, declared_note: d.declared_note || '' });
      novos.set(d.id, { ...d, lines: [], payments: [], proofs: [], merged_into: destino, cancelled: true, cancelled_reason: 'Unificada com a conta do atleta' });
      fusoes.push({ de: d.id, para: destino });
    } else {
      novos.set(d.id, { ...d, lines: [], slot_refs: [] });
    }
  });

  if (dryRun) {
    const changes = [];
    novos.forEach((d) => {
      const antes = atuais.has(d.id) ? P.dueAmount(atuais.get(d.id)) : 0;
      const depois = P.dueAmount(d);
      if (antes !== depois) changes.push({ id: d.id, name: d.payer_name || '', before_cents: antes, after_cents: depois });
    });
    return { changes };
  }

  // A cobertura de cada inscrição: TODOS os lugares dela cobertos pelo que cada um pagou —
  // e a provisória, contando também os comprovantes a verificar (docs/64 §8).
  const coberta = new Map();
  const provisoria = new Map();
  const somar = (mapa, d, ok) => (d.lines || []).forEach((l) => mapa.set(l.cat, (mapa.has(l.cat) ? mapa.get(l.cat) : true) && ok.has(l.cat)));
  novos.forEach((d) => {
    somar(coberta, d, B.coveredRegs(d, P.paidCents(d)));
    somar(provisoria, d, B.coveredRegs(d, P.paidCents(d) + P.pendingProofCents(d)));
  });

  const escritas = [];
  novos.forEach((d) => {
    const atual = atuais.get(d.id);
    const campos = ['lines', 'payer_uid', 'payer_name', 'slot_refs', 'payments', 'proofs', 'merged_into', 'cancelled'];
    if (atual && campos.every((k) => mesmo(atual[k] || null, d[k] || null))) return;
    const { id, ...resto } = d;
    escritas.push({ ref: ctx.db.collection(DUES).doc(id), data: { ...resto, status: P.dueStatus(resto), amount_cents: P.dueAmount(resto), paid_cents: P.paidCents(resto), updated_ms: ctx.now } });
  });
  const mudancas = [];
  regs.forEach((r) => {
    if (recusadas.includes(r.id)) {
      mudancas.push({ r, patch: { status: 'cancelled', bag_over_max: true, updated_at: ctx.Timestamp.fromMillis(ctx.now) } });
      return;
    }
    const cob = coberta.get(r.id) === true;
    const prox = B.nextRegPatch(r, { covered: cob, provisional: provisoria.get(r.id) === true, entering: entram.has(r.id) });
    if (!prox) return;
    // O dinheiro registrado confirma (ou tira o selo da provisória): a data fica.
    const pago = cob && (prox.status === 'confirmed' || r.bag_provisional === true);
    mudancas.push({ r, patch: { ...prox, ...(pago ? { bag_paid_ms: ctx.now } : {}), updated_at: ctx.Timestamp.fromMillis(ctx.now) } });
  });

  const nomeDoTorneio = recusadas.length
    ? texto(((await ctx.db.collection('tournaments').doc(tid).get()).data() || {}).name || 'Torneio', 60) : '';
  const ops = [
    ...escritas.map((e) => (b) => b.set(e.ref, e.data)),
    ...mudancas.map(({ r, patch }) => (b) => {
      b.update(ctx.db.collection(REGS).doc(r.id), patch);
      if (patch.bag_over_max) {
        aviso(ctx, b, r.created_by || r.player_a_user_id, {
          title: tx('Inscrição não aceita: {torneio}', { torneio: nomeDoTorneio }),
          message: tx('O torneio aceita até {n} inscrições por atleta. A inscrição que passou do limite foi cancelada.', { n: pricing.max_per_athlete }),
          link: `/torneios/${tid}`,
        });
      }
    }),
  ];
  for (let i = 0; i < ops.length; i += 150) {
    const b = ctx.db.batch();
    ops.slice(i, i + 150).forEach((op) => op(b));
    await b.commit(); // eslint-disable-line no-await-in-loop
  }
  return { dues: escritas.length, registrations: mudancas.length, merged: fusoes.length, refused: recusadas.length };
}

/**
 * O gatilho da inscrição: sai sem ler nada quando nada que muda a sacola
 * mudou; com a sacola ligada, marca a cancelada depois do prazo de devolução
 * (`bag_kept`: segue contando) e refaz a sacola do torneio.
 */
async function onRegistrationWritten(ctx, antes, depois, id) {
  const r = depois || antes;
  if (!r || !r.tournament_id) return null;
  if (antes && depois && CAMPOS.every((k) => mesmo(antes[k] === undefined ? null : antes[k], depois[k] === undefined ? null : depois[k]))) return null;
  const cfg = await ctx.db.collection(SETTINGS).doc(`tournament_${r.tournament_id}`).get();
  const pricing = cfg.exists ? reguaDe(cfg.data()) : null;
  if (!pricing || !(await flagLigada(ctx))) return null;
  // Modalidade cancelada pela organização (docs/26 §21): o dinheiro sempre volta.
  if (antes && depois && depois.status === 'cancelled' && antes.status !== 'cancelled' && B.regCharges(antes)
    && depois.cancel_origin !== 'modality'
    && pricing.no_refund_after_ms && ctx.now > pricing.no_refund_after_ms && depois.bag_kept !== true) {
    // A próxima escrita (esta) dispara o gatilho de novo e a sacola é refeita lá.
    await ctx.db.collection(REGS).doc(id).update({ bag_kept: true });
    return { kept: true };
  }
  const entrou = Boolean(depois) && depois.status === 'confirmed' && (!antes || antes.status === 'waitlist');
  return sincronizar(ctx, r.tournament_id, { entering: entrou ? [id] : [] });
}

/** O torneio foi APAGADO: a sacola vai junto (`eventFinance.cleanupFinance`, chamado pelo index). */
module.exports = { sincronizar, onRegistrationWritten, reguaDe, flagLigada, CAMPOS };
