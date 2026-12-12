/**
 * OS NÚMEROS DAS QUADRAS do local (docs/26 §17, docs/25 §17).
 *
 * Uma modalidade de torneio ou um dia de jogo usa N quadras. Sem dizer quais,
 * elas se chamam "Quadra 1…N" — e duas modalidades no mesmo horário apareciam
 * as duas na "Quadra 1". Com `court_numbers` (lista opcional de inteiros) quem
 * organiza diz QUAIS quadras do local cada uma usa: a 1ª quadra da modalidade
 * é a primeira da lista, e assim por diante.
 *
 * - Ausente (dado antigo) = 1…N, como sempre foi. Nada é migrado.
 * - A ordem é a de quem digitou: "3, 1" quer dizer que a 1ª quadra é a 3.
 * - Repetido e fora de 1…MAX somem; o texto inválido é devolvido para a tela
 *   DIZER o que não entendeu, nunca engolir calado.
 *
 * Puro, sem I/O.
 */

export const MAX_COURT_NUMBER = 50;

const okNum = (n) => Number.isInteger(n) && n >= 1 && n <= MAX_COURT_NUMBER;

/**
 * Lê o que a pessoa digitou ("3, 4", "1-3", "2 e 5") ou uma lista.
 * @returns {{ numbers: number[], invalid: string[] }}
 */
export function parseCourtNumbers(value) {
  const numbers = [];
  const invalid = [];
  const add = (n) => { if (!numbers.includes(n)) numbers.push(n); };
  if (Array.isArray(value)) {
    value.forEach((v) => { const n = Number(v); if (okNum(n)) add(n); else invalid.push(String(v)); });
    return { numbers, invalid };
  }
  const tokens = String(value ?? '').split(/[,;/\s]+|\be\b/i).map((s) => s.trim()).filter(Boolean);
  tokens.forEach((tok) => {
    const faixa = /^(\d{1,3})\s*[-–]\s*(\d{1,3})$/.exec(tok);
    if (faixa) {
      const [de, ate] = [Number(faixa[1]), Number(faixa[2])];
      if (okNum(de) && okNum(ate) && de <= ate && ate - de < MAX_COURT_NUMBER) {
        for (let n = de; n <= ate; n += 1) add(n);
        return;
      }
    }
    const n = /^\d{1,3}$/.test(tok) ? Number(tok) : NaN;
    if (okNum(n)) add(n); else invalid.push(tok);
  });
  return { numbers, invalid };
}

/** O que se grava: a lista válida, ou `null` (vale 1…N). */
export function normalizeCourtNumbers(value) {
  if (value == null || value === '') return null;
  const { numbers } = parseCourtNumbers(value);
  return numbers.length ? numbers : null;
}

/** "3, 4" — para pôr de volta no campo. */
export const courtNumbersText = (numbers) => (Array.isArray(numbers) ? numbers.join(', ') : '');

/** O número no local da k-ésima quadra (1-based); sem lista, o próprio k. */
export function courtNumberAt(numbers, k) {
  const i = Math.trunc(Number(k));
  if (!Number.isFinite(i) || i < 1) return k;
  const lista = Array.isArray(numbers) ? numbers : null;
  return lista && okNum(Number(lista[i - 1])) ? Number(lista[i - 1]) : i;
}

/** As quadras do local que algo usa: a lista, ou 1…count. */
export function courtsInUse(count, numbers) {
  const lista = normalizeCourtNumbers(numbers);
  if (lista) return lista;
  const n = Math.max(1, Math.min(MAX_COURT_NUMBER, Math.trunc(Number(count)) || 1));
  return Array.from({ length: n }, (_, i) => i + 1);
}

/**
 * Quem usa a MESMA quadra ao MESMO tempo. Cada item:
 * `{ key, label, start, end, courts, explicit }` — `start`/`end` em ms
 * (`end` ausente = até o fim do dia de `start`), `courts` os números do local,
 * `explicit` se quem organiza disse quais quadras (sem isso, "Quadra 1" é só
 * a contagem, e a saída é dizer quais).
 *
 * Encostar não é sobrepor (18h–20h e 20h–22h convivem). Item sem horário não
 * entra: não dá para afirmar conflito do que não tem hora.
 *
 * @returns {Array<{ a: object, b: object, courts: number[], explicit: boolean }>}
 */
export function findCourtConflicts(items = []) {
  const fimDoDia = (ms) => { const d = new Date(ms); d.setHours(23, 59, 59, 999); return d.getTime(); };
  const lista = (items || [])
    .filter((x) => x && Number.isFinite(x.start))
    .map((x) => ({ ...x, end: Number.isFinite(x.end) && x.end > x.start ? x.end : fimDoDia(x.start) }));
  const out = [];
  for (let i = 0; i < lista.length; i += 1) {
    for (let j = i + 1; j < lista.length; j += 1) {
      const a = lista[i];
      const b = lista[j];
      if (!(a.start < b.end && b.start < a.end)) continue;
      const bs = new Set(b.courts || []);
      const courts = (a.courts || []).filter((c) => bs.has(c));
      if (courts.length) out.push({ a, b, courts, explicit: Boolean(a.explicit && b.explicit) });
    }
  }
  return out;
}
