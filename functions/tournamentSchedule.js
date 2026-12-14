/**
 * PRAZOS DO TORNEIO NO SERVIDOR (2026-11-07).
 *
 * 1. `runScheduleWorker` (a cada 5 min): vira o status que as datas mandam —
 *    publicado com a abertura vencida → inscrições abertas; aberto (ou
 *    publicado) com o encerramento vencido → inscrições encerradas. Nunca
 *    reabre o que a organização encerrou nem mexe em rascunho.
 * 2. `onTournamentUpdated` (gatilho): quando as inscrições de um torneio
 *    PÚBLICO abrem — à mão ou pela data —, avisa a comunidade UMA vez
 *    (`registrations_open_notified`); quando a virada foi pela data, avisa a
 *    organização.
 *
 * `dueScheduleChange` é CÓPIA de `src/modules/tournament/domain/registrationWindow.js`
 * (o pacote de Functions é publicado isolado), com teste de paridade.
 */
const { tx, textoDoAviso, i18nDoAviso } = require('./avisoI18n.js');

const OPEN = 'registrations_open';
const CLOSED = 'registrations_closed';
const PUBLISHED = 'published';

const instante = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** `'open'`, `'close'` ou `null` — ver o lado do cliente. */
function dueScheduleChange(t, agora) {
  if (!t || t.archived === true) return null;
  const abre = instante(t.registration_opens_ms);
  const fecha = instante(t.registration_closes_ms);
  const fechou = fecha != null && agora >= fecha;
  if ((t.status === PUBLISHED || t.status === OPEN) && fechou) return 'close';
  if (t.status === PUBLISHED && abre != null && agora >= abre) return 'open';
  return null;
}

/**
 * A próxima data em que este torneio vai precisar virar (ms), ou `null`.
 * Datas já vencidas contam como "agora" (a passada ainda não as virou).
 */
function proximaVirada(t) {
  if (!t || t.archived === true) return null;
  const abre = instante(t.registration_opens_ms);
  const fecha = instante(t.registration_closes_ms);
  if (t.status === OPEN) return fecha;
  if (t.status !== PUBLISHED) return null;
  if (abre != null && fecha != null) return Math.min(abre, fecha);
  return abre ?? fecha;
}

// Sentinela (docs/60 §5.5): a passada só lê os torneios quando há uma data
// devida, quando um torneio mudou de data/status (o gatilho baixa a sentinela)
// ou na conferência de hora em hora — antes lia todos os publicados e abertos
// a cada 5 min, e essa lista só cresce (torneio esquecido fica "aberto").
const SENTINELA = ['platform_settings', 'tournament_schedule'];
const CONFERENCIA_MS = 60 * 60 * 1000;

/** Por que a passada precisa ler os torneios agora (`null` = não precisa). */
function motivoDaVarredura(sentinela, agora) {
  const s = sentinela || {};
  if (typeof s.scanned_ms !== 'number') return 'sem_sentinela';
  if (agora - s.scanned_ms >= CONFERENCIA_MS) return 'conferencia';
  if (typeof s.next_due_ms === 'number' && agora >= s.next_due_ms) return 'data_devida';
  return null;
}

const refSentinela = (ctx) => ctx.db.collection(SENTINELA[0]).doc(SENTINELA[1]);

/** Gatilho: um torneio passou a ter uma data a cumprir — baixa a sentinela. */
async function marcarProximaVirada(ctx, antes, depois) {
  const proxima = proximaVirada(depois);
  if (proxima == null || proxima === proximaVirada(antes)) return;
  const ref = refSentinela(ctx);
  await ctx.db.runTransaction(async (tr) => {
    const s = (await tr.get(ref)).data() || {};
    const atual = typeof s.next_due_ms === 'number' ? s.next_due_ms : Infinity;
    tr.set(ref, { next_due_ms: Math.min(atual, proxima), touched_ms: ctx.now }, { merge: true });
  });
}

/** Vira o status dos torneios com a data vencida. Devolve quantos virou. */
async function runScheduleWorker(ctx) {
  const ref = refSentinela(ctx);
  if (!motivoDaVarredura((await ref.get()).data(), ctx.now)) return 0;
  const inicio = ctx.now;
  const snaps = await Promise.all([PUBLISHED, OPEN].map((s) => ctx.db.collection('tournaments').where('status', '==', s).get()));
  let virados = 0;
  let proxima = Infinity;
  for (const snap of snaps) {
    for (const d of snap.docs) {
      const t = d.data();
      const mudanca = dueScheduleChange(t, ctx.now);
      const depois = mudanca ? { ...t, status: mudanca === 'open' ? OPEN : CLOSED } : t;
      const p = proximaVirada(depois);
      if (p != null) proxima = Math.min(proxima, p);
      if (!mudanca) continue;
      await d.ref.update({
        status: depois.status,
        schedule_change: mudanca,
        schedule_changed_ms: ctx.now,
        updated_at: ctx.Timestamp.fromMillis(ctx.now),
      });
      virados += 1;
    }
  }
  // Quem o gatilho marcou durante a leitura pode não ter entrado na conta.
  await ctx.db.runTransaction(async (tr) => {
    const s = (await tr.get(ref)).data() || {};
    const marcado = typeof s.touched_ms === 'number' && s.touched_ms >= inicio && typeof s.next_due_ms === 'number';
    const next = marcado ? Math.min(proxima, s.next_due_ms) : proxima;
    tr.set(ref, { next_due_ms: Number.isFinite(next) ? next : null, scanned_ms: ctx.now }, { merge: true });
  });
  return virados;
}

function aviso(ctx, batch, userId, { title, message, link, type, essential = false }) {
  const i18n = i18nDoAviso({ title, message });
  batch.set(ctx.db.collection('notifications').doc(), {
    user_id: userId, title: textoDoAviso(title), message: textoDoAviso(message), ...(i18n ? { i18n } : {}),
    type, link, read: false, archived: false, origin: 'server', essential,
    created_at: ctx.Timestamp.fromMillis(ctx.now),
  });
}

/** Grava os avisos em lotes de 400 (o teto do lote é 500). */
async function avisar(ctx, uids, conteudo) {
  const unicos = [...new Set(uids.filter(Boolean))];
  for (let i = 0; i < unicos.length; i += 400) {
    const batch = ctx.db.batch();
    unicos.slice(i, i + 400).forEach((uid) => aviso(ctx, batch, uid, conteudo));
    await batch.commit();
  }
  return unicos.length;
}

/** A comunidade: o diretório de atletas, sem os ocultados pela moderação (como `listAthletes`). */
async function comunidade(ctx) {
  const snap = await ctx.db.collection('athlete_profiles').where('directory_listed', '==', true).get();
  return snap.docs.filter((d) => d.data().hidden !== true).map((d) => d.id);
}

/** Quem organiza: o criador e os administradores do torneio. */
async function organizacao(ctx, id, t) {
  const snap = await ctx.db.collection('tournament_admins').where('tournament_id', '==', id).get();
  return [t.creator_uid, ...snap.docs.map((d) => d.data().user_id)];
}

async function onTournamentUpdated(ctx, antes, depois, id) {
  if (!antes || !depois || depois.archived === true) return;
  const nome = String(depois.name || 'Torneio').slice(0, 60);
  const abriu = depois.status === OPEN && antes.status !== OPEN;

  if (abriu && depois.visibility === 'public' && depois.registrations_open_notified !== true) {
    // Marca antes de avisar: um gatilho repetido não manda o aviso duas vezes.
    await ctx.db.collection('tournaments').doc(id).update({ registrations_open_notified: true });
    await avisar(ctx, await comunidade(ctx), {
      title: tx('Inscrições abertas: "{torneio}"', { torneio: nome }),
      message: tx('Um torneio público está com inscrições abertas. Toque para ver e participar.'),
      type: 'tournament_open',
      link: `/torneios/${id}`,
    });
  }

  const pelaData = depois.schedule_changed_ms && depois.schedule_changed_ms !== antes.schedule_changed_ms;
  if (pelaData && (depois.schedule_change === 'open' || depois.schedule_change === 'close')) {
    await avisar(ctx, await organizacao(ctx, id, depois), depois.schedule_change === 'open'
      ? {
        title: tx('As inscrições de "{torneio}" abriram', { torneio: nome }),
        message: tx('Abriram sozinhas, na data e hora marcadas.'),
        type: 'tournament_open', link: `/torneios/${id}`,
      }
      : {
        title: tx('As inscrições de "{torneio}" encerraram', { torneio: nome }),
        message: tx('Encerraram sozinhas, na data e hora marcadas. Já dá para conferir as inscrições e sortear.'),
        type: 'tournament_open', link: `/torneios/${id}`,
      });
  }
}

module.exports = {
  dueScheduleChange, runScheduleWorker, onTournamentUpdated,
  proximaVirada, motivoDaVarredura, marcarProximaVirada,
};
