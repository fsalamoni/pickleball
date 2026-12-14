/**
 * OCORRÊNCIAS — o que deu errado no servidor, agrupado e classificado por
 * gravidade, para o admin saber sem ter de olhar o log (docs/60 §4).
 *
 * Cada fato vira (ou soma em) UM documento `ops_incidents/{assinatura}`. A
 * assinatura é a origem (o nome da função) + a mensagem limpa (sem números,
 * ids nem e-mails): a mesma falha 500 vezes é uma ocorrência com contagem 500.
 * Só o servidor grava e lê (sem regra; o painel usa a callable `opsIncidents`).
 *
 * Gravidade (a de entrada é o piso; a ocorrência só sobe enquanto aberta):
 *   P1 avisa na hora (e de novo a cada 6 h, se continuar);
 *   P2 avisa quando chega a 3 na janela de 1 h (uma vez por janela);
 *   P3 não avisa — vira P2 com 10 na janela; P2 que segue repetindo há mais
 *      de 1 h vira P1;
 *   P4 só registra.
 * Ocorrência resolvida que volta a acontecer reabre (e avisa de novo se P1/P2).
 *
 * Duas portas de entrada, ligadas em `index.js`:
 *   - `logger.error` de qualquer módulo registra P3 (`instalarNoLogger`);
 *   - agenda ou gatilho que TERMINA com erro registra P2 (`vigiar`).
 * Para não custar caro numa rajada, cada instância grava a mesma assinatura no
 * máximo uma vez por minuto (as outras somam na gravação seguinte).
 */
const crypto = require('node:crypto');
const { tx, textoDoAviso, i18nDoAviso } = require('./avisoI18n');

const COL = 'ops_incidents';
const GRAVIDADES = Object.freeze(['P1', 'P2', 'P3', 'P4']);
const JANELA_MS = 60 * 60 * 1000;
const P2_LIMIAR = 3;
const P3_PARA_P2 = 10;
const P2_PARA_P1_MS = 60 * 60 * 1000;
const P1_REAVISO_MS = 6 * 60 * 60 * 1000;
const INTERVALO_GRAVACAO_MS = 60 * 1000;

const nivel = (g) => (GRAVIDADES.indexOf(g) < 0 ? 2 : GRAVIDADES.indexOf(g));
const maisGrave = (a, b) => (nivel(a) <= nivel(b) ? a : b);

/** Mensagem sem o que varia de uma vez para outra (e sem dado pessoal). */
function limparMensagem(m) {
  return String(m == null ? '' : m)
    // eslint-disable-next-line no-control-regex
    .replace(/\u001b\[[0-9;]*m/g, '')
    .replace(/[^\s@]+@[^\s@]+/g, '<email>')
    // id de documento/uid: 20+ caracteres COM algarismo (nome de função, como
    // `tournamentScheduleWorker`, não tem e precisa continuar legível).
    .replace(/\b(?=[A-Za-z_-]*\d)[A-Za-z0-9_-]{20,}\b/g, '<id>')
    .replace(/\d+/g, '#')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);
}

function assinatura(origem, mensagem) {
  return crypto.createHash('sha1').update(`${origem}|${limparMensagem(mensagem)}`).digest('hex').slice(0, 24);
}

/**
 * Próximo estado da ocorrência (puro). `n` é quantas vezes aconteceu desde a
 * última gravação desta instância.
 * @returns {{ doc: object, avisar: boolean }}
 */
function proximoEstado(atual, { origem, mensagem, gravidade = 'P3', n = 1 }, agora) {
  const aberta = Boolean(atual && atual.status === 'open');
  const doc = aberta ? { ...atual } : {
    origem,
    mensagem: limparMensagem(mensagem),
    gravidade_base: gravidade,
    gravidade,
    status: 'open',
    opened_ms: agora,
    first_ms: (atual && atual.first_ms) || agora,
    count: (atual && atual.count) || 0,
    window_start_ms: agora,
    window_count: 0,
    notified_ms: null,
    notified_gravidade: null,
    reopened: Boolean(atual),
    resolved_ms: null,
    resolved_by: null,
    resolved_note: null,
  };
  if (agora - doc.window_start_ms > JANELA_MS) {
    doc.window_start_ms = agora;
    doc.window_count = 0;
  }
  doc.count += n;
  doc.window_count += n;
  doc.last_ms = agora;

  let g = maisGrave(doc.gravidade || gravidade, gravidade);
  if (g === 'P3' && doc.window_count >= P3_PARA_P2) g = 'P2';
  if (g === 'P2' && agora - doc.opened_ms >= P2_PARA_P1_MS && doc.window_count >= P2_LIMIAR) g = 'P1';
  doc.gravidade = g;

  let avisar = false;
  if (g === 'P1') {
    avisar = !doc.notified_ms || doc.notified_gravidade !== 'P1' || agora - doc.notified_ms >= P1_REAVISO_MS;
  } else if (g === 'P2') {
    avisar = doc.window_count >= P2_LIMIAR && (!doc.notified_ms || doc.notified_ms < doc.window_start_ms);
  }
  if (avisar) {
    doc.notified_ms = agora;
    doc.notified_gravidade = g;
  }
  return { doc, avisar };
}

/* ------------------------------ Estado da instância ------------------------------ */

const estado = {
  db: null, // () => Firestore
  log: console,
  pendentes: [],
  ultimaGravacao: new Map(), // assinatura → ms
  acumulado: new Map(), // assinatura → vezes não gravadas
};

/** Nome da função que está rodando (2ª geração: `FUNCTION_TARGET`). */
const nomeDaFuncao = () => process.env.FUNCTION_TARGET || process.env.K_SERVICE || 'desconhecida';

async function avisarAdmins(db, doc, agora) {
  const adm = await db.collection('users').where('role', '==', 'platform_admin').get();
  if (adm.empty) return 0;
  const title = tx('Ocorrência {gravidade} no servidor', { gravidade: doc.gravidade });
  const message = tx('{origem}: {mensagem} ({vezes} vez(es) na última hora)', {
    origem: doc.origem, mensagem: doc.mensagem.slice(0, 200), vezes: doc.window_count,
  });
  const i18n = i18nDoAviso({ title, message });
  const lote = db.batch();
  adm.docs.forEach((u) => {
    lote.set(db.collection('notifications').doc(), {
      user_id: u.id, title: textoDoAviso(title), message: textoDoAviso(message), type: 'ops_incident',
      link: '/admin/painel?tab=ocorrencias', read: false, archived: false, origin: 'server',
      essential: doc.gravidade === 'P1', created_at: new Date(agora), created_at_ms: agora,
      ...(i18n ? { i18n } : {}),
    });
  });
  await lote.commit();
  return adm.size;
}

/**
 * Registra (ou soma) uma ocorrência. Nunca lança: registrar falha não pode
 * derrubar quem estava registrando.
 */
async function registrarOcorrencia(entrada, opts = {}) {
  const db = opts.db || (estado.db && estado.db());
  if (!db) return { gravada: false };
  const agora = (opts.agora || Date.now)();
  const origem = entrada.origem || nomeDaFuncao();
  const id = assinatura(origem, entrada.mensagem);
  const ultima = estado.ultimaGravacao.get(id) || 0;
  const somadas = (estado.acumulado.get(id) || 0) + 1;
  // P1 nunca espera; o resto grava no máximo uma vez por minuto por instância.
  if (entrada.gravidade !== 'P1' && agora - ultima < INTERVALO_GRAVACAO_MS) {
    estado.acumulado.set(id, somadas);
    return { gravada: false, motivo: 'agrupada' };
  }
  estado.ultimaGravacao.set(id, agora);
  estado.acumulado.delete(id);
  try {
    const ref = db.collection(COL).doc(id);
    const r = await db.runTransaction(async (t) => {
      const snap = await t.get(ref);
      const res = proximoEstado(snap.exists ? snap.data() : null, { ...entrada, origem, n: somadas }, agora);
      if (entrada.detalhe) res.doc.detalhe = limparMensagem(entrada.detalhe).slice(0, 300);
      t.set(ref, res.doc);
      return res;
    });
    if (r.avisar) await avisarAdmins(db, r.doc, agora);
    return { gravada: true, id, ...r };
  } catch (err) {
    estado.log.warn('Ocorrência não registrada.', String(err && err.message || err));
    return { gravada: false, motivo: 'falha' };
  }
}

/** Dispara sem esperar, mas guarda a promessa para a função esperar no fim. */
function registrarDepois(entrada) {
  const p = registrarOcorrencia(entrada);
  estado.pendentes.push(p);
  return p;
}

/** Espera os registros desta execução (a instância pode congelar depois). */
async function esvaziar() {
  const lista = estado.pendentes.splice(0);
  if (lista.length) await Promise.allSettled(lista);
}

/** Texto do erro a partir dos argumentos do logger. */
function mensagemDosArgs(args) {
  const partes = [];
  args.forEach((a) => {
    if (typeof a === 'string') partes.push(a);
    else if (a instanceof Error) partes.push(a.message);
    else if (a && typeof a.message === 'string') partes.push(a.message);
  });
  return partes.join(' — ') || 'erro sem mensagem';
}

/**
 * Liga as ocorrências ao `logger.error` de todos os módulos (o objeto do
 * logger é compartilhado pelo cache do `require`, e todo módulo chama
 * `logger.error(...)` pela propriedade). Idempotente.
 */
function instalarNoLogger(logger, { db }) {
  estado.db = db;
  estado.log = logger;
  if (logger.error && logger.error.__ocorrencias) return;
  const original = logger.error.bind(logger);
  const novo = (...args) => {
    original(...args);
    registrarDepois({ mensagem: mensagemDosArgs(args), gravidade: 'P3' });
  };
  novo.__ocorrencias = true;
  logger.error = novo;
}

const FREIO_JANELA_MS = 60 * 1000;

/**
 * Conta os disparos do mesmo documento numa janela de 1 min e diz se passou
 * do limite. Um gatilho que escreve no próprio documento dispara de novo para
 * sempre (a fatura sobe sem ninguém ver); rajada legítima toca documentos
 * DIFERENTES, por isso a conta é por documento.
 */
function freado(disparos, chave, limite, agora) {
  if (disparos.size > 500) {
    for (const [k, v] of disparos) if (agora - v.inicio >= FREIO_JANELA_MS) disparos.delete(k);
  }
  const atual = disparos.get(chave);
  if (!atual || agora - atual.inicio >= FREIO_JANELA_MS) {
    disparos.set(chave, { inicio: agora, n: 1 });
    return false;
  }
  atual.n += 1;
  return atual.n > limite;
}

/**
 * O que um aviso do orçamento do Google Cloud (Pub/Sub) vira. O Google manda
 * a mensagem várias vezes por dia; só a que traz `alertThresholdExceeded`
 * cruzou um limite. Sem números na mensagem: ela é a assinatura que agrupa.
 */
function ocorrenciaDoOrcamento(dados) {
  const limite = Number(dados && dados.alertThresholdExceeded);
  if (!Number.isFinite(limite) || limite <= 0) return null;
  const custo = Number(dados.costAmount);
  const orcamento = Number(dados.budgetAmount);
  const detalhe = Number.isFinite(custo) && Number.isFinite(orcamento)
    ? `${dados.currencyCode || ''} ${custo.toFixed(2)} de ${orcamento.toFixed(2)}`.trim()
    : undefined;
  if (limite >= 1) return { origem: 'orcamento', mensagem: 'o gasto do mês passou do orçamento', gravidade: 'P1', detalhe };
  if (limite >= 0.9) return { origem: 'orcamento', mensagem: 'o gasto do mês está quase no orçamento', gravidade: 'P1', detalhe };
  return { origem: 'orcamento', mensagem: 'o gasto do mês passou de um alerta do orçamento', gravidade: 'P2', detalhe };
}

/**
 * Embrulha uma fábrica de função (`onSchedule`, `onDocumentWritten`…): o
 * handler que termina com erro vira ocorrência P2, e toda execução espera os
 * registros antes de terminar. `ignorar(err)` diz o que não é ocorrência (o
 * `HttpsError` de uma callable é resposta à pessoa, não defeito).
 */
function vigiar(fabrica, { gravidade = 'P2', ignorar = () => false, freio = 0 } = {}) {
  return (...args) => {
    const i = args.length - 1;
    const handler = args[i];
    if (typeof handler !== 'function') return fabrica(...args);
    const disparos = new Map(); // documento → { inicio, n } (por função e instância)
    args[i] = async (...ev) => {
      const docPath = freio && ev[0] && typeof ev[0].document === 'string' ? ev[0].document : null;
      if (docPath && freado(disparos, docPath, freio, Date.now())) {
        registrarDepois({ mensagem: `freio de laço: o mesmo documento disparou mais de ${freio} vezes em 1 min; execução pulada`, gravidade: 'P1', detalhe: docPath });
        await esvaziar();
        return undefined;
      }
      try {
        return await handler(...ev);
      } catch (err) {
        if (!ignorar(err)) registrarDepois({ mensagem: `terminou com erro: ${mensagemDosArgs([err])}`, gravidade });
        throw err;
      } finally {
        await esvaziar();
      }
    };
    return fabrica(...args);
  };
}

/* ------------------------------ Interruptores ------------------------------ */

/** Famílias que o admin pode pausar sem deploy (`platform_settings/ops.paused`). */
const INTERRUPTORES = Object.freeze(['avatar_ai', 'external_messaging', 'dupr_submit']);
const CACHE_INTERRUPTORES_MS = 60 * 1000;
let cacheInterruptores = { em: 0, valor: {} };

/**
 * A família está pausada pelo admin? Lido com cache de 1 min por instância.
 * Na falha da leitura, NÃO pausa (o interruptor é freio de custo, não porta).
 */
async function pausado(db, chave, agora = Date.now()) {
  if (agora - cacheInterruptores.em > CACHE_INTERRUPTORES_MS) {
    try {
      const snap = await db.collection('platform_settings').doc('ops').get();
      cacheInterruptores = { em: agora, valor: (snap.exists && snap.data().paused) || {} };
    } catch (_) {
      cacheInterruptores = { em: agora, valor: {} };
    }
  }
  return cacheInterruptores.valor[chave] === true;
}

/* ------------------------------ Callable do painel ------------------------------ */

const ABERTAS_MAX = 200;

/**
 * Ações do painel (só o admin da plataforma, conferido por quem chama):
 *   list    → as ocorrências abertas e as resolvidas nos últimos 7 dias;
 *   resolve → fecha uma, com nota (volta a abrir se acontecer de novo);
 *   pause   → liga/desliga um interruptor de emergência, com motivo e auditoria.
 */
async function acaoDoPainel(db, uid, data, agora = Date.now(), ator = {}) {
  const acao = data && data.action;
  if (acao === 'list') {
    const [abertas, resolvidas, cfg] = await Promise.all([
      db.collection(COL).where('status', '==', 'open').get(),
      // Um campo por consulta: dispensa índice composto.
      db.collection(COL).where('resolved_ms', '>=', agora - 7 * 24 * 3600e3).get(),
      db.collection('platform_settings').doc('ops').get(),
    ]);
    const pausas = (cfg.exists && cfg.data().paused) || {};
    const paused = Object.fromEntries(INTERRUPTORES.map((k) => [k, pausas[k] === true]));
    const lista = (s) => s.docs.map((d) => ({ id: d.id, ...d.data() }));
    return {
      open: lista(abertas).slice(0, ABERTAS_MAX),
      resolved: lista(resolvidas).filter((o) => o.status === 'resolved').slice(0, ABERTAS_MAX),
      paused,
    };
  }
  if (acao === 'resolve') {
    const id = typeof data.id === 'string' ? data.id : '';
    if (!/^[0-9a-f]{24}$/.test(id)) return { ok: false, error: 'id' };
    const ref = db.collection(COL).doc(id);
    const snap = await ref.get();
    if (!snap.exists) return { ok: false, error: 'not-found' };
    await ref.set({
      status: 'resolved', resolved_ms: agora, resolved_by: uid,
      resolved_note: String(data.note || '').slice(0, 300),
    }, { merge: true });
    return { ok: true };
  }
  if (acao === 'pause') {
    const chave = data.key;
    if (!INTERRUPTORES.includes(chave)) return { ok: false, error: 'key' };
    const motivo = String(data.reason || '').trim().slice(0, 300);
    if (motivo.length < 5) return { ok: false, error: 'reason' };
    const ligado = data.on === true;
    await db.collection('platform_settings').doc('ops').set({
      paused: { [chave]: ligado },
    }, { merge: true });
    await db.collection('audit_logs').add({
      log_number: Number(`${agora}${Math.floor(Math.random() * 900 + 100)}`),
      action: ligado ? 'ops_pause_on' : 'ops_pause_off',
      action_label: ligado ? 'Pausou um serviço automático' : 'Retomou um serviço automático',
      actor_id: uid, actor_name: ator.name || ator.email || uid, actor_email: ator.email || '',
      tournament_id: null, details: { key: chave, reason: motivo },
      created_at: new Date(agora), created_at_ms: agora,
    });
    cacheInterruptores = { em: 0, valor: {} };
    return { ok: true };
  }
  return { ok: false, error: 'action' };
}

module.exports = {
  COL, GRAVIDADES, JANELA_MS, P2_LIMIAR, P3_PARA_P2, P2_PARA_P1_MS, P1_REAVISO_MS, INTERRUPTORES,
  limparMensagem, assinatura, proximoEstado, mensagemDosArgs, freado, ocorrenciaDoOrcamento,
  registrarOcorrencia, registrarDepois, esvaziar, instalarNoLogger, vigiar, pausado, acaoDoPainel,
  __reset: () => {
    estado.pendentes = []; estado.ultimaGravacao.clear(); estado.acumulado.clear();
    cacheInterruptores = { em: 0, valor: {} };
  },
};
