/**
 * Respostas às perguntas da inscrição (docs/26 §22.5), FORA do documento
 * público: `tournament_registrations/{rid}/private/answers`. A regra de
 * `private/{docId}` (a mesma do contato) deixa ler e gravar quem organiza e
 * quem é da inscrição — nenhuma regra nova.
 *
 * Ao contrário do contato, a leitura em lote NÃO esconde a falha: resposta
 * que não deu para ler não é "ninguém respondeu" (docs/27).
 */
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '@/core/config/firebase';
import { normalizeAnswers } from '../domain/registrationQuestions.js';

const refRespostas = (rid) => doc(db, 'tournament_registrations', rid, 'private', 'answers');
const LOTE = 25;

/** Grava (mescla) as respostas já normalizadas pelas perguntas do torneio. */
export async function saveRegistrationAnswers(registrationId, questions, answers) {
  const limpo = normalizeAnswers(questions, answers);
  if (!registrationId || Object.keys(limpo).length === 0) return false;
  await setDoc(refRespostas(registrationId), { ...limpo, updated_at: serverTimestamp() }, { merge: true });
  return true;
}

/**
 * Respostas de várias inscrições. Devolve `{ answers: Map, failed }` —
 * `failed` conta as que não deu para ler, e a tela diz isso.
 */
export async function fetchRegistrationAnswers(registrations = []) {
  const ids = (registrations || []).map((r) => r?.id).filter(Boolean);
  const answers = new Map();
  let failed = 0;
  for (let i = 0; i < ids.length; i += LOTE) {
    const lote = ids.slice(i, i + LOTE);
    const res = await Promise.allSettled(lote.map((id) => getDoc(refRespostas(id))));
    res.forEach((r, k) => {
      if (r.status === 'rejected') { failed += 1; return; }
      if (r.value.exists()) {
        const { a, b } = r.value.data();
        answers.set(lote[k], { a, b });
      }
    });
  }
  return { answers, failed };
}
