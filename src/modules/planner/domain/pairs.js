/**
 * Sugerir DUPLAS (docs/61 §13, flag `format_planner`).
 *
 * Domínio puro: recebe as pessoas (id, sexo de jogo e nível na régua 2.0–8.0)
 * e devolve as duplas sugeridas, quem sobrou e por quê. Nada de banco aqui —
 * gravar é da tela (inscrições do torneio ou o `partner_id` do dia de jogo).
 *
 * Tipos: aberta, mista (1 homem + 1 mulher), feminina e masculina.
 * Critérios:
 * - `balanced` (duplas parelhas): todas as duplas com SOMA de nível parecida —
 *   o jogo entre duplas fica equilibrado. Padrão para o social.
 * - `similar` (nível parecido): forte com forte, para separar por nível.
 * - `mentor` (forte com iniciante): cada dupla junta alguém da metade de cima
 *   com alguém da de baixo, com a mesma distância entre os dois.
 *
 * Como calcula: um encaixe inicial pela ordem de nível (o ótimo conhecido de
 * cada critério) seguido de trocas de parceiro entre duplas (2-opt) enquanto o
 * custo cair. O custo de cada dupla depende só dela (a média das somas é
 * constante para um mesmo grupo), então cada troca custa O(1) e cabe no
 * celular para 100+ pessoas. Duplas combinadas (`fixed`) não se mexem;
 * "não pôr juntos" (`avoid`) pesa tanto que só fica se não houver saída.
 *
 * Nível desconhecido entra no MEIO (a mediana dos conhecidos; sem nenhum,
 * 3,5) e a dupla sai marcada `unknown`. Número ímpar ou sobra de um sexo na
 * mista: sai quem deixa o melhor encaixe para os demais, com o motivo.
 */

export const PAIR_KIND = Object.freeze({ OPEN: 'open', MIXED: 'mixed', FEMALE: 'female', MALE: 'male' });
export const PAIR_KINDS = Object.freeze(Object.values(PAIR_KIND));

export const PAIR_CRITERION = Object.freeze({ BALANCED: 'balanced', SIMILAR: 'similar', MENTOR: 'mentor' });
export const PAIR_CRITERIA = Object.freeze(Object.values(PAIR_CRITERION));

export const PAIR_LEFT_REASON = Object.freeze({
  ODD: 'odd', // número ímpar: alguém fica sem dupla
  SURPLUS: 'surplus', // na mista, sobra de um dos sexos
  GENDER: 'gender', // o sexo não cabe no tipo (ex.: homem na feminina)
  GENDER_UNKNOWN: 'gender_unknown', // sexo de jogo não informado (só na aberta ele não importa)
});

export const PAIR_ISSUE = Object.freeze({ GENDER: 'gender', AVOID: 'avoid' });

export const DEFAULT_LEVEL = 3.5;
const AVOID_PENALTY = 1000;
const MAX_PASSES = 40;
const EPS = 1e-9;

const keyOf = (x, y) => (x < y ? `${x}|${y}` : `${y}|${x}`);
const isGender = (g) => g === 'male' || g === 'female';

function fits(kind, gender) {
  if (kind === PAIR_KIND.OPEN) return true;
  if (kind === PAIR_KIND.MIXED) return isGender(gender);
  return gender === kind;
}

/** Mediana dos níveis conhecidos (o "meio" onde entra quem não tem nível). */
export function fillLevel(people = []) {
  const vs = people.map((p) => p.level).filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (vs.length === 0) return DEFAULT_LEVEL;
  const m = Math.floor(vs.length / 2);
  return vs.length % 2 ? vs[m] : (vs[m - 1] + vs[m]) / 2;
}

/**
 * Remonta cada dupla com nível, soma, desconhecido e problemas — usado pela
 * sugestão e depois de toda troca manual (a tela troca, o domínio confere).
 */
export function describePairs(pairs, byId, { kind = PAIR_KIND.OPEN, avoid = [], fixed = [], fill = DEFAULT_LEVEL } = {}) {
  const evitar = new Set(avoid.map(([x, y]) => keyOf(x, y)));
  const combinadas = new Set(fixed.map(([x, y]) => keyOf(x, y)));
  return pairs.map(([x, y]) => {
    const px = byId.get(x) || {};
    const py = byId.get(y) || {};
    const lx = Number.isFinite(px.level) ? px.level : fill;
    const ly = Number.isFinite(py.level) ? py.level : fill;
    // Na mista o homem vem primeiro; nas demais, o de nível maior.
    const trocar = kind === PAIR_KIND.MIXED ? (px.gender === 'female' && py.gender === 'male') : ly > lx;
    const [a, b, la, lb] = trocar ? [y, x, ly, lx] : [x, y, lx, ly];
    const issues = [];
    const sexoOk = kind === PAIR_KIND.MIXED
      ? isGender(px.gender) && isGender(py.gender) && px.gender !== py.gender
      : fits(kind, px.gender) && fits(kind, py.gender);
    if (!sexoOk) issues.push(PAIR_ISSUE.GENDER);
    if (evitar.has(keyOf(x, y))) issues.push(PAIR_ISSUE.AVOID);
    return {
      a, b,
      levels: [la, lb],
      sum: Math.round((la + lb) * 1000) / 1000,
      unknown: !Number.isFinite(px.level) || !Number.isFinite(py.level),
      fixed: combinadas.has(keyOf(x, y)),
      issues,
    };
  });
}

/** Diferença entre a maior e a menor soma — o "quão parelhas" estão as duplas. */
export function sumsSpread(pairs = []) {
  if (pairs.length < 2) return 0;
  const s = pairs.map((p) => p.sum);
  return Math.round((Math.max(...s) - Math.min(...s)) * 1000) / 1000;
}

/**
 * O encaixe inicial de cada critério, sobre listas já em ordem de nível
 * (maior primeiro). Quem não cabe (número ímpar, sobra de um sexo) começa de
 * fora — os últimos da lista — e a busca local decide quem fica de fora.
 */
function initialPairs(kind, criterion, ord, lv) {
  const out = [];
  if (kind === PAIR_KIND.MIXED) {
    const men = ord.filter((id) => lv.gender(id) === 'male');
    const women = ord.filter((id) => lv.gender(id) === 'female');
    const m = Math.min(men.length, women.length);
    for (let i = 0; i < m; i += 1) {
      out.push([men[i], criterion === PAIR_CRITERION.SIMILAR ? women[i] : women[m - 1 - i]]);
    }
    return { pairs: out, out: [...men.slice(m), ...women.slice(m)] };
  }
  const n = ord.length - (ord.length % 2);
  const h = n / 2;
  for (let i = 0; i < h; i += 1) {
    if (criterion === PAIR_CRITERION.SIMILAR) out.push([ord[2 * i], ord[2 * i + 1]]);
    else if (criterion === PAIR_CRITERION.MENTOR) out.push([ord[i], ord[i + h]]);
    else out.push([ord[i], ord[n - 1 - i]]);
  }
  return { pairs: out, out: ord.slice(n) };
}

/**
 * Melhora o encaixe por trocas locais enquanto o custo cair: parceiro entre
 * duas duplas, ou alguém de uma dupla com quem está de fora (na mista, sempre
 * do mesmo sexo). Devolve `{ pairs, out }`.
 */
function arrange(kind, criterion, pool, lv, mean, evitar) {
  const ord = [...pool].sort((x, y) => (lv(y) - lv(x)) || (x < y ? -1 : x > y ? 1 : 0));
  const { pairs, out } = initialPairs(kind, criterion, ord, lv);
  const gap = pairs.length ? pairs.reduce((s, [x, y]) => s + Math.abs(lv(x) - lv(y)), 0) / pairs.length : 0;
  const pc = (x, y) => {
    const d = lv(x) - lv(y);
    let c;
    if (criterion === PAIR_CRITERION.SIMILAR) c = d * d;
    else if (criterion === PAIR_CRITERION.MENTOR) c = (Math.abs(d) - gap) ** 2;
    else c = (lv(x) + lv(y) - mean) ** 2;
    return evitar.has(keyOf(x, y)) ? c + AVOID_PENALTY : c;
  };
  const mesmoLado = (x, y) => kind !== PAIR_KIND.MIXED || lv.gender(x) === lv.gender(y);

  for (let pass = 0; pass < MAX_PASSES; pass += 1) {
    let melhorou = false;
    for (let i = 0; i < pairs.length; i += 1) {
      for (let j = i + 1; j < pairs.length; j += 1) {
        const [a1, b1] = pairs[i];
        const [a2, b2] = pairs[j];
        const agora = pc(a1, b1) + pc(a2, b2);
        // Na mista o par é sempre [homem, mulher]: só troca a mulher.
        const opcoes = kind === PAIR_KIND.MIXED
          ? [[[a1, b2], [a2, b1]]]
          : [[[a1, b2], [a2, b1]], [[a1, a2], [b1, b2]]];
        for (const [p, q] of opcoes) {
          if (pc(p[0], p[1]) + pc(q[0], q[1]) < agora - EPS) {
            pairs[i] = p;
            pairs[j] = q;
            melhorou = true;
            break;
          }
        }
      }
      for (let k = 0; k < out.length; k += 1) {
        const [a, b] = pairs[i];
        const u = out[k];
        const agora = pc(a, b);
        if (mesmoLado(u, a) && pc(u, b) < agora - EPS) {
          pairs[i] = [u, b];
          out[k] = a;
          melhorou = true;
        } else if (mesmoLado(u, b) && pc(a, u) < agora - EPS) {
          pairs[i] = [a, u];
          out[k] = b;
          melhorou = true;
        }
      }
    }
    if (!melhorou) break;
  }
  return { pairs, out };
}

/**
 * Sugere as duplas.
 *
 * @param {Array<{ id: string, gender?: 'male'|'female'|null, level?: number|null }>} people
 * @param {{ kind?: string, criterion?: string, fixed?: Array<[string, string]>, avoid?: Array<[string, string]> }} [opts]
 * @returns {{ pairs: Array<object>, left: Array<{ id: string, reason: string }>, ignoredFixed: Array<[string, string]>, avoidBroken: number, fill: number, spread: number }}
 */
export function suggestPairs(people = [], { kind = PAIR_KIND.OPEN, criterion = PAIR_CRITERION.BALANCED, fixed = [], avoid = [] } = {}) {
  const byId = new Map();
  for (const p of people) if (p?.id && !byId.has(p.id)) byId.set(p.id, p);
  const left = [];
  const elegiveis = [];
  for (const p of byId.values()) {
    if (fits(kind, p.gender)) elegiveis.push(p);
    else left.push({ id: p.id, reason: isGender(p.gender) ? PAIR_LEFT_REASON.GENDER : PAIR_LEFT_REASON.GENDER_UNKNOWN });
  }
  const fill = fillLevel(elegiveis);
  const lv = (id) => {
    const v = byId.get(id)?.level;
    return Number.isFinite(v) ? v : fill;
  };
  lv.gender = (id) => byId.get(id)?.gender;

  // Duplas combinadas: valem se as duas pessoas estão no grupo e cabem no tipo.
  const usados = new Set();
  const fixedPairs = [];
  const ignoredFixed = [];
  const okId = new Set(elegiveis.map((p) => p.id));
  for (const par of fixed) {
    const [x, y] = par || [];
    const valido = x && y && x !== y && okId.has(x) && okId.has(y) && !usados.has(x) && !usados.has(y)
      && (kind !== PAIR_KIND.MIXED || lv.gender(x) !== lv.gender(y));
    if (valido) {
      fixedPairs.push([x, y]);
      usados.add(x);
      usados.add(y);
    } else if (x || y) ignoredFixed.push([x, y]);
  }
  const evitar = new Set(avoid.filter((p) => p?.[0] && p?.[1]).map(([x, y]) => keyOf(x, y)));

  // A soma-alvo das duplas parelhas: duas vezes o nível médio do grupo.
  const mean = elegiveis.length ? (2 * elegiveis.reduce((s, p) => s + lv(p.id), 0)) / elegiveis.length : 0;
  const pool = elegiveis.map((p) => p.id).filter((id) => !usados.has(id));
  const { pairs: livres, out } = arrange(kind, criterion, pool, lv, mean, evitar);
  for (const id of [...out].sort()) {
    left.push({ id, reason: kind === PAIR_KIND.MIXED ? PAIR_LEFT_REASON.SURPLUS : PAIR_LEFT_REASON.ODD });
  }

  const pairs = describePairs([...fixedPairs, ...livres], byId, { kind, avoid, fixed: fixedPairs, fill })
    .sort((p, q) => (q.sum - p.sum) || (p.a < q.a ? -1 : 1));
  return {
    pairs,
    left,
    ignoredFixed,
    avoidBroken: pairs.filter((p) => p.issues.includes(PAIR_ISSUE.AVOID)).length,
    fill,
    spread: sumsSpread(pairs),
  };
}

/**
 * Troca duas pessoas de lugar (entre duplas, ou entre uma dupla e quem
 * sobrou). Devolve as novas listas de ids — a tela chama `describePairs`
 * para saber o que a troca causou.
 *
 * @param {{ pairs: Array<{ a: string, b: string }>, left: Array<{ id: string, reason: string }> }} state
 */
export function swapPeople(state, x, y) {
  if (!x || !y || x === y) return state;
  const troca = (id) => (id === x ? y : id === y ? x : id);
  return {
    pairs: state.pairs.map((p) => ({ ...p, a: troca(p.a), b: troca(p.b) })),
    left: state.left.map((l) => ({ ...l, id: troca(l.id) })),
  };
}
