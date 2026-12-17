/**
 * A VARREDURA DIÁRIA DA SACOLA (docs/64 §9), às 8h de Brasília. Duas tarefas,
 * cada uma com o MOTIVO de ler (docs/60 §3): nunca o banco inteiro.
 *
 * 1. "Hoje é o último dia": só os torneios cujo prazo de pagamento cai HOJE
 *    (duas consultas de intervalo num campo só: o prazo do financeiro e o da
 *    aba Geral). Avisa quem ainda deve e não mandou comprovante que cubra o
 *    que falta. Um aviso por pessoa e torneio (id determinístico).
 * 2. O arquivo do comprovante é apagado 90 dias depois do torneio: só as
 *    participações marcadas `proof_files` (as que ainda guardam arquivo). O
 *    registro do comprovante (valor, data, situação) continua.
 */
const P = require('./eventFinancePolicy.js');
const { tx, textoDoAviso, i18nDoAviso } = require('./avisoI18n.js');

const SETTINGS = 'event_finance';
const DUES = 'event_dues';
const DIA = 86400000;
const GUARDA_DIAS = 90;

const diaBR = (ms) => new Date(ms - 3 * 3600000).toISOString().slice(0, 10);
const inicioDoDia = (dia) => Date.parse(`${dia}T00:00:00-03:00`);

/** O dia (Brasília) em que o torneio acaba: fim, ou início. `null` sem data. */
function diaDoTorneio(t) {
  const v = (t && (t.ends_at || t.starts_at)) || null;
  if (!v) return null;
  if (typeof v === 'string') return /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null;
  const ms = typeof v.toMillis === 'function' ? v.toMillis() : Number(v);
  return Number.isFinite(ms) && ms > 0 ? diaBR(ms) : null;
}

/** Pode apagar os arquivos? Encerrado/cancelado ou com a data passada há 90 dias. */
function arquivosVencidos(t, now) {
  if (!t) return true; // o torneio foi apagado: a limpeza dele já leva tudo; aqui, só o que sobrou
  const dia = diaDoTorneio(t);
  if (!dia) return false; // sem data não há "90 dias depois": guarda
  return now >= inicioDoDia(dia) + (GUARDA_DIAS + 1) * DIA;
}

async function flagLigada(ctx) {
  const g = await ctx.db.collection('platform_settings').doc('global').get();
  return Boolean(g.exists && (g.data().feature_flags || {}).tournament_bag === true);
}

async function ultimoDia(ctx) {
  const hoje = diaBR(ctx.now);
  const de = inicioDoDia(hoje);
  const ate = de + DIA - 1;
  const [cfgs, tors] = await Promise.all([
    ctx.db.collection(SETTINGS).where('pay_by_ms', '>=', de).where('pay_by_ms', '<=', ate).get(),
    ctx.db.collection('tournaments').where('payment_deadline_ms', '>=', de).where('payment_deadline_ms', '<=', ate).get(),
  ]);
  const ids = new Set();
  cfgs.docs.forEach((d) => { if (d.id.startsWith('tournament_')) ids.add(d.id.slice('tournament_'.length)); });
  tors.docs.forEach((d) => ids.add(d.id));
  let avisos = 0;
  for (const id of ids) {
    const key = `tournament_${id}`;
    // eslint-disable-next-line no-await-in-loop
    const [cs, ts] = await Promise.all([ctx.db.collection(SETTINGS).doc(key).get(), ctx.db.collection('tournaments').doc(id).get()]);
    if (!cs.exists || cs.data().enabled !== true || !ts.exists) continue;
    const t = ts.data();
    if (t.archived === true || ['draft', 'finished', 'cancelled'].includes(t.status)) continue;
    // O prazo do financeiro vence o da aba Geral (como na tela).
    const prazo = cs.data().pay_by_ms || (Number(t.payment_deadline_ms) > 0 ? Number(t.payment_deadline_ms) : null);
    if (P.payWindow(prazo, ctx.now) !== 'last_day') continue;
    // eslint-disable-next-line no-await-in-loop
    const dues = await ctx.db.collection(DUES).where('target_key', '==', key).get();
    const alvos = dues.docs.map((d) => d.data())
      .filter((d) => d.payer_uid && P.dueBalance(d) > P.pendingProofCents(d));
    if (!alvos.length) continue;
    const refs = alvos.map((d) => ctx.db.collection('notifications').doc(`bag_lastday_${key}_${d.payer_uid}`.slice(0, 300)));
    // eslint-disable-next-line no-await-in-loop
    const existe = await Promise.allSettled(refs.map((r) => r.get()));
    const hora = new Date(prazo - 3 * 3600000).toISOString().slice(11, 16);
    const w = ctx.db.batch();
    let n = 0;
    alvos.forEach((d, i) => {
      if (existe[i].status !== 'fulfilled' || existe[i].value.exists) return;
      const title = tx('Hoje é o último dia para pagar: {torneio}', { torneio: t.name || t.title || '' });
      const message = tx('O prazo para pagar as suas inscrições termina hoje às {hora}. Depois dele, só a organização registra o pagamento.', { hora });
      const i18n = i18nDoAviso({ title, message });
      w.set(refs[i], {
        user_id: d.payer_uid, title: textoDoAviso(title), message: textoDoAviso(message), ...(i18n ? { i18n } : {}),
        type: 'generic', link: `/torneios/${id}?sacola=1`, read: false, archived: false, origin: 'server', created_at: ctx.Timestamp.fromMillis(ctx.now),
      });
      n += 1;
    });
    // eslint-disable-next-line no-await-in-loop
    if (n) await w.commit();
    avisos += n;
  }
  return { torneios: ids.size, avisos };
}

async function apagarArquivos(ctx) {
  const s = await ctx.db.collection(DUES).where('proof_files', '==', true).get();
  const porTorneio = new Map();
  s.docs.forEach((d) => {
    const x = d.data();
    if (x.target_kind !== 'tournament' || !x.target_id) return;
    if (!porTorneio.has(x.target_id)) porTorneio.set(x.target_id, []);
    porTorneio.get(x.target_id).push(d);
  });
  let arquivos = 0;
  let participacoes = 0;
  for (const [id, docs] of porTorneio) {
    // eslint-disable-next-line no-await-in-loop
    const ts = await ctx.db.collection('tournaments').doc(id).get();
    if (!arquivosVencidos(ts.exists ? ts.data() : null, ctx.now)) continue;
    for (const d of docs) {
      const due = d.data();
      const proofs = Array.isArray(due.proofs) ? due.proofs : [];
      const caminhos = proofs.filter((p) => p.path && !p.purged_ms).map((p) => p.path);
      if (ctx.bucket) {
        // eslint-disable-next-line no-await-in-loop
        await Promise.all(caminhos.map((c) => ctx.bucket.file(c).delete({ ignoreNotFound: true }).catch(() => null)));
      }
      // eslint-disable-next-line no-await-in-loop
      await d.ref.update({
        proofs: proofs.map((p) => (p.path && !p.purged_ms ? { ...p, path: null, purged_ms: ctx.now } : p)),
        proof_files: false,
        updated_ms: ctx.now,
      });
      arquivos += caminhos.length;
      participacoes += 1;
    }
  }
  return { participacoes, arquivos };
}

async function daily(ctx) {
  if (!(await flagLigada(ctx))) return { desligada: true };
  const [avisos, limpeza] = await Promise.all([ultimoDia(ctx), apagarArquivos(ctx)]);
  return { avisos, limpeza };
}

module.exports = { daily, ultimoDia, apagarArquivos, arquivosVencidos, diaDoTorneio, GUARDA_DIAS };
