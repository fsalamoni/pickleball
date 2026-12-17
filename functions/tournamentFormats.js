/**
 * PADRÕES DE FORMATO — a modalidade acompanha o número de inscritos
 * (docs/26 §21, gatilho `tournamentFormatFollow`).
 *
 * A modalidade que segue um padrão (`format_rule`) troca de fases quando o
 * número de inscrições ATIVAS muda de faixa, até o sorteio: com jogo gravado
 * na modalidade o formato é o sorteado e nada muda. Recalcula do zero a cada
 * vez (idempotente), então rajadas de inscrições terminam no formato certo.
 */
const { ATIVAS, ajusteDoPadrao } = require('./tournamentFormatsPolicy');

const MODALIDADES = 'tournament_modalities';

/** Refaz o formato de uma modalidade; devolve o ajuste gravado, ou `null`. */
async function seguirPadrao({ db, FieldValue }, modalityId) {
  const ref = db.collection(MODALIDADES).doc(modalityId);
  const snap = await ref.get();
  if (!snap.exists) return null;
  const modalidade = snap.data();
  if (!modalidade.format_rule || !modalidade.format_rule.snapshot || modalidade.closed) return null;
  const jogos = await db.collection('tournament_matches').where('modality_id', '==', modalityId).limit(1).get();
  if (!jogos.empty) return null;
  const regs = await db.collection('tournament_registrations').where('modality_id', '==', modalityId).get();
  const n = regs.docs.filter((d) => ATIVAS.includes(d.data().status)).length;
  const ajuste = ajusteDoPadrao(modalidade, n);
  if (!ajuste) return null;
  await ref.update({ ...ajuste, 'format_rule.applied_count': n, updated_at: FieldValue.serverTimestamp() });
  return ajuste;
}

/** Gatilho da inscrição: só a situação e a modalidade mudam a contagem. */
async function onRegistrationWritten(ctx, antes, depois) {
  const mudou = !antes || !depois || antes.status !== depois.status || antes.modality_id !== depois.modality_id;
  if (!mudou) return;
  const ids = [...new Set([antes && antes.modality_id, depois && depois.modality_id].filter(Boolean))];
  for (const id of ids) await seguirPadrao(ctx, id);
}

module.exports = { seguirPadrao, onRegistrationWritten };
