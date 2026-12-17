/**
 * Perguntas da inscrição (docs/26 §22.5, flag `tournament_lists`).
 *
 * Quem organiza define até 10 perguntas no torneio (tamanho da camiseta,
 * almoço, transporte…). As PERGUNTAS ficam em `tournaments.registration_questions`
 * — o documento é público, e uma pergunta não é dado pessoal. As RESPOSTAS
 * ficam em `tournament_registrations/{rid}/private/answers`, que só quem
 * organiza e quem é da inscrição leem (a regra de `private/{docId}` já existia).
 *
 * Resposta por jogador: `{ a: { q1: 'M' }, b: { q1: 'G' } }`.
 * Domínio puro, sem React nem Firebase.
 */
import { t, tk } from '@/core/i18n';

export const QUESTION_KIND = Object.freeze({ CHOICE: 'choice', YESNO: 'yesno', TEXT: 'text' });
export const QUESTION_KINDS = Object.freeze([
  { value: QUESTION_KIND.CHOICE, label: tk('Escolher uma opção') },
  { value: QUESTION_KIND.YESNO, label: tk('Sim ou não') },
  { value: QUESTION_KIND.TEXT, label: tk('Resposta curta') },
]);

export const MAX_QUESTIONS = 10;
export const MAX_OPTIONS = 12;
export const MAX_LABEL = 80;
export const MAX_OPTION = 40;
export const MAX_TEXT_ANSWER = 200;

const KINDS = new Set(Object.values(QUESTION_KIND));
const texto = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/**
 * Normaliza a lista gravada/digitada. Ids estáveis (`q1`, `q2`…): o id de
 * uma pergunta que já existe é mantido — é a chave das respostas gravadas.
 */
export function normalizeQuestions(list) {
  if (!Array.isArray(list)) return [];
  const usados = new Set();
  const out = [];
  for (const raw of list.slice(0, MAX_QUESTIONS)) {
    if (!raw || typeof raw !== 'object') continue;
    const kind = KINDS.has(raw.kind) ? raw.kind : QUESTION_KIND.TEXT;
    let id = /^q\d{1,3}$/.test(raw.id) && !usados.has(raw.id) ? raw.id : null;
    if (!id) {
      let n = 1;
      while (usados.has(`q${n}`) || list.some((q) => q?.id === `q${n}` && q !== raw)) n += 1;
      id = `q${n}`;
    }
    usados.add(id);
    const q = { id, label: texto(raw.label, MAX_LABEL), kind, required: raw.required === true };
    if (kind === QUESTION_KIND.CHOICE) {
      const opts = [];
      for (const o of Array.isArray(raw.options) ? raw.options : []) {
        const v = texto(o, MAX_OPTION);
        if (v && !opts.includes(v)) opts.push(v);
        if (opts.length >= MAX_OPTIONS) break;
      }
      q.options = opts;
    }
    out.push(q);
  }
  return out;
}

/** Rascunho do editor: as opções como texto separado por vírgula. */
export function questionsToDraft(list) {
  return normalizeQuestions(list).map((q) => ({ ...q, optionsText: (q.options || []).join(', ') }));
}

/** Do rascunho para gravar. */
export function draftToQuestions(draft) {
  return normalizeQuestions((draft || []).map(({ optionsText, ...q }) => ({
    ...q,
    options: q.kind === QUESTION_KIND.CHOICE ? String(optionsText || '').split(/[,;\n]/) : undefined,
  })));
}

/** Primeiro problema da lista, ou '' quando dá para salvar. */
export function questionsError(list) {
  const qs = normalizeQuestions(list);
  for (let i = 0; i < qs.length; i += 1) {
    const q = qs[i];
    if (!q.label) return t('A pergunta {n} está sem texto.', { n: i + 1 });
    if (q.kind === QUESTION_KIND.CHOICE && (q.options || []).length < 2) {
      return t('A pergunta "{label}" precisa de pelo menos duas opções.', { label: q.label });
    }
  }
  return '';
}

// LGPD art. 5º II/11: dado sensível (saúde, religião…) e documento pedem
// cuidado que um formulário de torneio não tem. Avisa, não bloqueia.
const SENSIVEIS = [
  'saude', 'doenca', 'alergi', 'remedio', 'medicament', 'deficien', 'religi', 'raca', 'etnia',
  'orientacao sexual', 'cpf', 'rg ', 'identidade', 'gravid', 'plano de saude', 'sangue',
];
const semAcento = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** As perguntas que parecem pedir dado sensível (aviso na tela). */
export function sensitiveQuestions(list) {
  return normalizeQuestions(list).filter((q) => {
    const s = `${semAcento(q.label)} `;
    return SENSIVEIS.some((p) => s.includes(p));
  });
}

function respostaDe(q, raw) {
  if (q.kind === QUESTION_KIND.YESNO) return raw === 'yes' || raw === 'no' ? raw : null;
  if (q.kind === QUESTION_KIND.CHOICE) return (q.options || []).includes(raw) ? raw : null;
  const v = texto(raw, MAX_TEXT_ANSWER);
  return v || null;
}

/** Só as perguntas conhecidas e valores válidos; `{ a: {...}, b: {...} }`. */
export function normalizeAnswers(questions, answers, { slots = ['a', 'b'] } = {}) {
  const qs = normalizeQuestions(questions);
  const out = {};
  for (const slot of slots) {
    const doLado = answers?.[slot];
    if (!doLado || typeof doLado !== 'object') continue;
    const lado = {};
    for (const q of qs) {
      const v = respostaDe(q, doLado[q.id]);
      if (v != null) lado[q.id] = v;
    }
    if (Object.keys(lado).length) out[slot] = lado;
  }
  return out;
}

/** As perguntas obrigatórias sem resposta de um lado. */
export function missingAnswers(questions, answers, slot = 'a') {
  const ok = normalizeAnswers(questions, answers, { slots: [slot] })[slot] || {};
  return normalizeQuestions(questions).filter((q) => q.required && ok[q.id] == null);
}

/** Texto de uma resposta para a tela e a planilha. */
export function answerText(q, value) {
  if (value == null || value === '') return '';
  if (q?.kind === QUESTION_KIND.YESNO) return value === 'yes' ? t('Sim') : t('Não');
  return String(value);
}

/**
 * Contagem por opção (escolha e sim/não) e por respondidas (texto), somando
 * os dois lados. `answersById`: Map id da inscrição → respostas.
 */
export function answersSummary(questions, registrations, answersById) {
  const qs = normalizeQuestions(questions);
  return qs.map((q) => {
    const counts = new Map();
    if (q.kind === QUESTION_KIND.CHOICE) q.options.forEach((o) => counts.set(o, 0));
    if (q.kind === QUESTION_KIND.YESNO) { counts.set('yes', 0); counts.set('no', 0); }
    let answered = 0;
    let people = 0;
    for (const r of registrations || []) {
      const ans = normalizeAnswers(qs, answersById?.get?.(r.id));
      const lados = r.player_b_name || r.player_b_user_id ? ['a', 'b'] : ['a'];
      for (const s of lados) {
        people += 1;
        const v = ans[s]?.[q.id];
        if (v == null) continue;
        answered += 1;
        if (counts.has(v)) counts.set(v, counts.get(v) + 1);
      }
    }
    const rows = [...counts.entries()].map(([value, count]) => ({ value, label: answerText(q, value), count }));
    return { question: q, answered, people, rows };
  });
}

/** Cabeçalhos extras da planilha: uma coluna por pergunta e jogador. */
export function answerColumns(questions) {
  return normalizeQuestions(questions).flatMap((q) => [
    { q, slot: 'a', header: `${q.label} (A)` },
    { q, slot: 'b', header: `${q.label} (B)` },
  ]);
}
