#!/usr/bin/env node
/**
 * Grava em `platform_settings/functions_health` o que a vigilância e o deploy
 * viram das Cloud Functions, para o painel admin mostrar (Sistema →
 * Diagnóstico → "Funções no ar"). Do #315 ao #321 o passo de deploy das
 * funções falhou calado (ele é não fatal) e nada na plataforma dizia isso.
 *
 *   node scripts/functions-health.cjs check <esperadas.txt> <publicadas.txt> <faltando.txt> <sem_rotulo.txt> [sobrando.txt]
 *   node scripts/functions-health.cjs deploy ok|falhou [mensagem de erro] [funções que falharam, por vírgula]
 *
 * O documento é público como o resto de `platform_settings` (o painel do
 * ranking lê `ranking_worker` do mesmo jeito): só nomes de funções, contagens,
 * o commit e o link da execução. Usa o firebase-admin das funções
 * (`npm --prefix functions ci`) e a credencial de GOOGLE_APPLICATION_CREDENTIALS.
 * Nunca falha o job: sem gravar, avisa e sai com 0.
 */
const fs = require('node:fs');
const path = require('node:path');

const funcoes = path.join(__dirname, '..', 'functions');
const exigir = (m) => require(require.resolve(m, { paths: [funcoes] }));

const linhas = (arquivo) => (arquivo && fs.existsSync(arquivo)
  ? fs.readFileSync(arquivo, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean)
  : []);

/** O log da CLI vem com códigos de cor do terminal: fora, antes de gravar. */
// eslint-disable-next-line no-control-regex
const semCor = (texto) => String(texto || '').replace(/\x1b\[[0-9;]*m/g, '').trim();

function execucao() {
  const { GITHUB_SERVER_URL, GITHUB_REPOSITORY, GITHUB_RUN_ID, GITHUB_SHA } = process.env;
  return {
    commit: (GITHUB_SHA || '').slice(0, 12) || null,
    run_url: GITHUB_RUN_ID ? `${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}` : null,
  };
}

/** O que gravar, a partir dos argumentos. Exportado para o teste. */
function montar(argv, agora) {
  const [modo, ...resto] = argv;
  if (modo === 'check') {
    const [esperadas, publicadas, faltando, semRotulo, sobrando] = resto;
    const falta = linhas(faltando);
    const esperadasNoAr = new Set(linhas(publicadas));
    return {
      check: {
        at: agora,
        expected: linhas(esperadas).length,
        // 🐞 Contava TUDO o que há na região ("133 de 131"): as funções
        // antigas que o código não exporta mais entravam na conta. Agora é
        // quantas das ESPERADAS estão no ar; as que sobram vão em `extra`.
        published: linhas(esperadas).filter((f) => esperadasNoAr.has(f)).length,
        missing: falta.slice(0, 100),
        unlabeled: linhas(semRotulo).slice(0, 100),
        extra: linhas(sobrando).slice(0, 100),
        ...execucao(),
      },
    };
  }
  if (modo === 'deploy' && resto[0] === 'pulado') {
    // O código das funções não mudou desde o último deploy bom (docs/60 §5.1):
    // nada foi publicado. Não toca em `at`/`ok`/`commit`, que seguem dizendo
    // qual versão está no ar.
    const { commit } = execucao();
    return { deploy: { skipped_at: agora, skipped_commit: commit } };
  }
  if (modo === 'deploy') {
    const ok = resto[0] === 'ok';
    const failed = ok ? [] : String(resto[2] || '').split(',').map((f) => f.trim()).filter((f) => /^[A-Za-z0-9_]+$/.test(f)).slice(0, 100);
    // `last_ok_at` só entra no sucesso: no merge, a falha preserva o anterior.
    // `failed` vazio numa falha = a CLI não apontou função: o deploy inteiro não saiu.
    // `source` = a impressão do código publicado (FUNCTIONS_SOURCE, calculada
    // no workflow). Só o deploy completo e bom a grava; numa falha ela some,
    // e o próximo deploy publica tudo de novo.
    const source = ok ? (String(process.env.FUNCTIONS_SOURCE || '').trim() || null) : null;
    return { deploy: { at: agora, ok, error: ok ? null : semCor(resto[1]).slice(0, 500) || null, failed, source, ...execucao(), ...(ok ? { last_ok_at: agora } : {}) } };
  }
  throw new Error(`modo desconhecido: ${modo}`);
}

/**
 * A impressão do código das funções no ar, se o último deploy saiu INTEIRO.
 * Qualquer dúvida (sem registro, falha, lista de falhas) devolve '' e o deploy
 * publica tudo — o erro aqui só pode custar um build a mais, nunca uma função
 * desatualizada.
 */
function fonteNoAr(doc) {
  const d = doc && doc.deploy;
  if (!d || d.ok !== true) return '';
  if (Array.isArray(d.failed) && d.failed.length) return '';
  return typeof d.source === 'string' ? d.source : '';
}

/**
 * A vigilância viu função APAGADA (e a publica de novo): eventos de resultado
 * escritos nesse intervalo se perderam. Pede a conferência do ranking na hora
 * (`motivoDaConferencia` → 'pedido', functions/rankingCatchUp.js).
 */
function pedidoDeConferencia(argv, agoraMs) {
  const [modo, , , faltando] = argv;
  if (modo !== 'check' || linhas(faltando).length === 0) return null;
  return { catchup_requested_ms: agoraMs };
}

/**
 * Ocorrência P1 (docs/60 §4): função que sumiu ou deploy das funções que
 * falhou avisam o admin na hora, pelo mesmo registro das falhas do servidor
 * (`functions/ops.js`). Deploy bom, pulado ou vigilância sem falta: nada.
 */
function ocorrenciaDoRegistro(argv) {
  const [modo, ...resto] = argv;
  if (modo === 'check') {
    const falta = linhas(resto[2]);
    if (falta.length === 0) return null;
    return { origem: 'vigilancia', gravidade: 'P1', mensagem: `funções sumiram e foram republicadas: ${falta.slice(0, 10).join(', ')}` };
  }
  if (modo === 'deploy' && resto[0] === 'falhou') {
    return { origem: 'deploy', gravidade: 'P1', mensagem: `deploy das funções falhou: ${semCor(resto[1]).slice(0, 200) || 'sem mensagem'}` };
  }
  return null;
}

function banco() {
  const { initializeApp } = exigir('firebase-admin/app');
  const { getFirestore, FieldValue } = exigir('firebase-admin/firestore');
  initializeApp({ projectId: process.env.FIREBASE_PROJECT_ID || undefined });
  return { db: getFirestore('pickleball'), FieldValue };
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv[0] === 'fonte') {
    // Imprime a impressão do código no ar (ou nada). Usado pelo deploy.
    const { db } = banco();
    const snap = await db.doc('platform_settings/functions_health').get();
    process.stdout.write(fonteNoAr(snap.exists ? snap.data() : null));
    return;
  }
  const agora = new Date();
  const dados = montar(argv, agora);
  const { db, FieldValue } = banco();
  await db.doc('platform_settings/functions_health')
    .set({ ...dados, updated_at: FieldValue.serverTimestamp() }, { merge: true });
  console.log('Registro das funções gravado em platform_settings/functions_health.');
  const ocorrencia = ocorrenciaDoRegistro(argv);
  if (ocorrencia) {
    const r = await require(path.join(funcoes, 'ops.js')).registrarOcorrencia(ocorrencia, { db });
    console.log(r.gravada ? 'Ocorrência P1 registrada (o admin é avisado).' : 'Não deu para registrar a ocorrência.');
  }
  const pedido = pedidoDeConferencia(argv, agora.getTime());
  if (pedido) {
    await db.doc('platform_settings/ranking_worker').set(pedido, { merge: true });
    console.log('Funções recriadas: conferência do ranking pedida (platform_settings/ranking_worker).');
  }
}

if (require.main === module) {
  main().catch((e) => {
    // `fonte` falhando não imprime nada na saída (só no erro): o deploy
    // publica tudo, que é o lado seguro.
    const dizer = process.argv[2] === 'fonte' ? console.error : console.log;
    dizer(`::warning title=Registro das funções::Não deu para ler/gravar platform_settings (${e.message}). O painel admin mostra o registro anterior.`);
  });
}

module.exports = { montar, fonteNoAr, pedidoDeConferencia, ocorrenciaDoRegistro };
