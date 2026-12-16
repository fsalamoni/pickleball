/**
 * O MOTOR DE SUGESTÃO DE MODALIDADES (docs/61 §12, flag `format_planner`).
 *
 * Recebe quem joga (categoria, nível na régua 2.0–8.0, turnos), os turnos do
 * evento (horário e quadras), a duração de cada jogo e o que importa para a
 * organização, e devolve até três cenários DIFERENTES entre si — "Mais jogos",
 * "Mais competitivo", "Mais simples de rodar" —, cada um com as modalidades de
 * cada turno, quantas quadras cada uma usa e quantos jogos cada pessoa faz.
 *
 * As regras que não podem regredir:
 *  - quem não cabe nunca some: vai para `out` com o motivo;
 *  - nenhuma modalidade passa das quadras e do horário do turno;
 *  - faixa de nível é a da lista oficial (`levelBrackets.js`), nunca outra;
 *    nível desconhecido não barra ninguém (entra no grupo menor);
 *  - exceção à regra só com `allowExceptions` (flag `format_exceptions`).
 *
 * Determinístico: as mesmas entradas dão sempre a mesma resposta.
 * Puro — sem React, sem Firebase. Os testes geram centenas de cenários
 * (`planner.scenarios.test.js`) e conferem essas regras em todos.
 */
import { tk } from '@/core/i18n';
import { bracketRange } from '@/core/domain/levelBrackets';
import {
  PLAN_FORMAT, PLAN_FORMATS, PLAN_FORMAT_META, evaluateFormat, minCourtsFor, planFormatChoices, planFormatLabel,
} from './formats.js';

export { PLAN_FORMAT, PLAN_FORMATS, PLAN_FORMAT_META, planFormatChoices, planFormatLabel };

/** As três linhas de cenário. */
export const PLAN_STRATEGY = Object.freeze({
  MORE_GAMES: 'mais_jogos',
  COMPETITIVE: 'competitivo',
  SIMPLE: 'simples',
});

export const PLAN_STRATEGY_META = Object.freeze({
  [PLAN_STRATEGY.MORE_GAMES]: { label: tk('Mais jogos'), body: tk('O máximo de jogos para todo mundo, o mais parecido possível entre as pessoas.') },
  [PLAN_STRATEGY.COMPETITIVE]: { label: tk('Mais competitivo'), body: tk('Modalidades com campeão, separadas por categoria ou por nível quando dá.') },
  [PLAN_STRATEGY.SIMPLE]: { label: tk('Mais simples de rodar'), body: tk('Poucas modalidades e formatos fáceis de conduzir.') },
});

/** O que pode importar para a organização (a ordem escolhida dá o peso). */
export const PLAN_PRIORITY = Object.freeze({
  MAX_GAMES: 'max_games',
  EQUAL_GAMES: 'equal_games',
  BY_LEVEL: 'by_level',
  BY_CATEGORY: 'by_category',
  CHAMPION: 'champion',
  SIMPLE: 'simple',
  FREE_COURT: 'free_court',
});

export const PLAN_PRIORITY_LABEL = Object.freeze({
  [PLAN_PRIORITY.MAX_GAMES]: tk('Máximo de jogos por pessoa'),
  [PLAN_PRIORITY.EQUAL_GAMES]: tk('Todos com o mesmo número de jogos'),
  [PLAN_PRIORITY.BY_LEVEL]: tk('Separar por nível'),
  [PLAN_PRIORITY.BY_CATEGORY]: tk('Separar por categoria (feminina e masculina)'),
  [PLAN_PRIORITY.CHAMPION]: tk('Ter campeão e premiação'),
  [PLAN_PRIORITY.SIMPLE]: tk('Simples de conduzir'),
  [PLAN_PRIORITY.FREE_COURT]: tk('Deixar quadra livre para jogo livre'),
});

/** Ritmos de jogo e a duração estimada de cada um (minutos, com troca de quadra). */
export const MATCH_PACES = Object.freeze([
  Object.freeze({ id: '11', label: tk('1 set até 11'), minutes: 20 }),
  Object.freeze({ id: '15', label: tk('1 set até 15'), minutes: 25 }),
  Object.freeze({ id: 'bo3', label: tk('Melhor de 3 sets até 11'), minutes: 45 }),
]);

/** O turno de quem fica o evento todo. */
export const ALL_TURNS = 'dia';

export const DEFAULT_TURNS = Object.freeze([
  Object.freeze({ id: 'manha', label: tk('Manhã'), start: '08:00', end: '12:00', courts: 4 }),
  Object.freeze({ id: 'tarde', label: tk('Tarde'), start: '14:00', end: '18:00', courts: 4 }),
]);

/** Motivos de quem fica de fora de um turno. */
export const OUT_REASON = Object.freeze({
  FEW: 'few', // menos de 4 pessoas no turno
  UNPAIRED: 'unpaired', // número ímpar numa modalidade de duplas fixas
  NO_TURN: 'no_turn', // marcada num turno que não existe
  NO_FIT: 'no_fit', // nenhum formato coube nas quadras e no horário
});

/** As faixas oficiais que não se sobrepõem, em ordem (`levelBrackets.js`). */
export const LEVEL_BANDS = Object.freeze(['2.000-2.999', '3.000-3.499', '3.500-3.999', '4.000-4.499', '4.500+']);

const minutos = (hhmm) => {
  const [h, m] = String(hhmm || '').split(':').map(Number);
  return Number.isFinite(h) ? h * 60 + (Number.isFinite(m) ? m : 0) : NaN;
};

/** Quantos jogos seguidos cabem numa quadra no turno. */
export function turnSlots(turn, matchMinutes) {
  const total = minutos(turn?.end) - minutos(turn?.start);
  const dur = Math.max(5, Math.floor(Number(matchMinutes) || 0));
  return Number.isFinite(total) && total > 0 ? Math.floor(total / dur) : 0;
}

/** O teto do turno: jogos possíveis e, com `present` pessoas, o máximo de jogos por pessoa (`perCourt`: 4 em duplas, 2 em simples). */
export function turnCapacity(turn, present, matchMinutes, perCourt = 4) {
  const slots = turnSlots(turn, matchMinutes);
  const courts = Math.max(0, Math.floor(Number(turn?.courts) || 0));
  const matches = slots * courts;
  return { slots, courts, matches, perPerson: present > 0 ? Math.floor((perCourt * matches) / present) : 0 };
}

/** O índice da faixa (0 a 4) de um nível, ou `null` quando ele é desconhecido. */
export function bandOf(level) {
  const n = Number(level);
  if (level == null || !Number.isFinite(n) || n <= 0) return null;
  for (let i = LEVEL_BANDS.length - 1; i >= 0; i -= 1) {
    if (n >= bracketRange(LEVEL_BANDS[i]).min) return i;
  }
  return 0;
}

/** Quem está em cada turno (quem marcou "dia todo" está em todos). */
export function peopleByTurn(people, turns) {
  const ids = new Set((turns || []).map((t) => t.id));
  const porTurno = new Map((turns || []).map((t) => [t.id, []]));
  const semTurno = [];
  (people || []).forEach((p) => {
    const marcados = (p.turns && p.turns.length ? p.turns : [ALL_TURNS]);
    const daPessoa = marcados.includes(ALL_TURNS) ? [...ids] : marcados.filter((x) => ids.has(x));
    if (!daPessoa.length) semTurno.push(p.id);
    daPessoa.forEach((t) => porTurno.get(t).push(p.id));
  });
  return { porTurno, semTurno };
}

/** Divide `lista` (já com a faixa de cada um) em `k` grupos de faixas vizinhas, o mais parecidos em tamanho. */
function porFaixas(lista, k, nFaixas) {
  const conhecidos = lista.filter((p) => p.band != null);
  const desconhecidos = lista.filter((p) => p.band == null);
  let melhor = null;
  const cortes = (inicio, faltam, acc) => {
    if (faltam === 0) {
      const limites = [...acc, nFaixas];
      const grupos = [];
      let de = 0;
      limites.forEach((ate) => { grupos.push({ from: de, to: ate - 1, people: conhecidos.filter((p) => p.band >= de && p.band < ate) }); de = ate; });
      if (grupos.some((g) => g.people.length === 0)) return;
      // Nível desconhecido entra no grupo menor (não barra ninguém).
      desconhecidos.forEach((p) => {
        const menor = grupos.reduce((a, b) => (b.people.length < a.people.length ? b : a));
        menor.people = [...menor.people, p];
      });
      if (grupos.some((g) => g.people.length < 4)) return;
      const tamanhos = grupos.map((g) => g.people.length);
      const custo = Math.max(...tamanhos) - Math.min(...tamanhos);
      if (!melhor || custo < melhor.custo) melhor = { custo, grupos };
      return;
    }
    for (let c = inicio; c <= nFaixas - faltam; c += 1) cortes(c + 1, faltam - 1, [...acc, c]);
  };
  cortes(1, k - 1, []);
  return melhor?.grupos || null;
}

const faixaDe = (g, bands) => {
  if (!g) return {};
  // Outro esporte (docs/62 §5K): a faixa é a posição dos níveis DELE, da mais fraca à mais forte.
  if (bands) return { bandFrom: g.from, bandTo: g.to };
  const min = g.from === 0 ? null : bracketRange(LEVEL_BANDS[g.from]).min;
  const max = g.to === LEVEL_BANDS.length - 1 ? null : bracketRange(LEVEL_BANDS[g.to]).max;
  return { levelMin: min, levelMax: max };
};

/**
 * As formas de dividir quem está num turno: todos juntos, por categoria, por
 * nível (2 ou 3 faixas) e por categoria e nível. Só entram divisões em que
 * todo grupo tem ao menos 4 pessoas.
 *
 * `bands` (outro esporte): quantos níveis o esporte tem; cada pessoa já traz a
 * posição do dela em `band` (ou `null`) e o nível de pickleball não é lido.
 *
 * @param {Array<{ id: string, gender: 'female'|'male'|null, level: number|null, band?: number|null }>} people
 * @param {number} [bands]
 */
export function segmentations(people, bands = 0) {
  const nFaixas = bands || LEVEL_BANDS.length;
  const faixaDaPessoa = (p) => (bands ? (Number.isInteger(p.band) && p.band >= 0 && p.band < bands ? p.band : null) : bandOf(p.level));
  const lista = (people || []).map((p) => ({ ...p, band: faixaDaPessoa(p) }));
  const ids = (g) => g.map((p) => p.id);
  const saidas = [{ key: 'todos', byLevel: false, byCategory: false, segments: [{ gender: null, people: ids(lista) }] }];
  [2, 3].forEach((k) => {
    const grupos = porFaixas(lista, k, nFaixas);
    if (grupos) {
      saidas.push({ key: `nivel${k}`, byLevel: true, byCategory: false, segments: grupos.map((g) => ({ gender: null, ...faixaDe(g, bands), people: ids(g.people) })) });
    }
  });
  const fem = lista.filter((p) => p.gender === 'female');
  const masc = lista.filter((p) => p.gender === 'male');
  const semCategoria = lista.length - fem.length - masc.length;
  if (!semCategoria && fem.length >= 4 && masc.length >= 4) {
    saidas.push({
      key: 'categoria', byLevel: false, byCategory: true,
      segments: [{ gender: 'female', people: ids(fem) }, { gender: 'male', people: ids(masc) }],
    });
    const dividir = (grupo, gender) => {
      const g = grupo.length >= 8 ? porFaixas(grupo, 2, nFaixas) : null;
      return g ? g.map((x) => ({ gender, ...faixaDe(x, bands), people: ids(x.people) })) : [{ gender, people: ids(grupo) }];
    };
    const segs = [...dividir(fem, 'female'), ...dividir(masc, 'male')];
    if (segs.length > 2) saidas.push({ key: 'categoria_nivel', byLevel: true, byCategory: true, segments: segs });
  }
  return saidas;
}

const PESOS_DA_LINHA = Object.freeze({
  [PLAN_STRATEGY.MORE_GAMES]: { minGames: 3, avgGames: 3, equality: 1.5, simple: 0.3 },
  [PLAN_STRATEGY.COMPETITIVE]: { champion: 3, byLevel: 1.5, byCategory: 1.5, minGames: 1, equality: 0.5, simple: -0.5 },
  [PLAN_STRATEGY.SIMPLE]: { simple: 3, minGames: 1, avgGames: 0.8, equality: 0.5, champion: -0.5 },
});

const METRICA_DA_PRIORIDADE = Object.freeze({
  [PLAN_PRIORITY.MAX_GAMES]: 'avgGames',
  [PLAN_PRIORITY.EQUAL_GAMES]: 'equality',
  [PLAN_PRIORITY.BY_LEVEL]: 'byLevel',
  [PLAN_PRIORITY.BY_CATEGORY]: 'byCategory',
  [PLAN_PRIORITY.CHAMPION]: 'champion',
  [PLAN_PRIORITY.SIMPLE]: 'simple',
  [PLAN_PRIORITY.FREE_COURT]: 'freeCourt',
});

/** Os pesos das prioridades escolhidas: a primeira pesa mais. */
function pesosDasPrioridades(priorities) {
  const lista = (priorities || []).filter((p) => METRICA_DA_PRIORIDADE[p]);
  const pesos = {};
  lista.forEach((p, i) => { pesos[METRICA_DA_PRIORIDADE[p]] = (pesos[METRICA_DA_PRIORIDADE[p]] || 0) + (lista.length - i) * 0.8; });
  return pesos;
}

const somarPesos = (a, b) => {
  const out = { ...a };
  Object.entries(b).forEach(([k, v]) => { out[k] = (out[k] || 0) + v; });
  return out;
};

/**
 * Distribui as quadras de um turno entre as modalidades escolhidas e calcula
 * os jogos de cada uma. `null` quando não cabe.
 */
function encaixar(escolhas, courts, slots, guardarQuadra) {
  const fixas = escolhas.filter((e) => !e.option.fill);
  const flex = escolhas.filter((e) => e.option.fill);
  let usadas = 0;
  const alocadas = new Map();
  for (const e of fixas) {
    const c = minCourtsFor(e.option, slots);
    if (c == null) return null;
    alocadas.set(e, c);
    usadas += c;
  }
  flex.forEach((e) => { alocadas.set(e, 1); usadas += 1; });
  if (usadas > courts) return null;
  let sobra = courts - usadas;
  // Quadra livre: com a prioridade, guarda uma para jogo livre se der.
  const reservar = guardarQuadra && sobra > 0 ? 1 : 0;
  sobra -= reservar;
  // As quadras a mais vão para quem tem mais gente por quadra (só onde cabem mais jogos ao mesmo tempo).
  while (sobra > 0) {
    const candidatos = flex.filter((e) => alocadas.get(e) < e.option.maxCourts);
    if (!candidatos.length) break;
    const alvo = candidatos.reduce((a, b) => (b.option.people / alocadas.get(b) > a.option.people / alocadas.get(a) ? b : a));
    alocadas.set(alvo, alocadas.get(alvo) + 1);
    sobra -= 1;
  }
  const segmentos = [];
  for (const e of escolhas) {
    const c = alocadas.get(e);
    if (e.option.fill) {
      const r = e.option.fill(c, slots);
      if (!r) return null;
      segmentos.push({ ...e.segment, format: e.option.format, singles: e.option.singles, courts: c, exception: e.option.exception, groups: e.option.groups || null, pairs: null, unpaired: 0, ...r });
    } else {
      segmentos.push({
        ...e.segment, format: e.option.format, singles: e.option.singles, courts: c, exception: e.option.exception, groups: e.option.groups || null,
        pairs: e.option.pairs || null, unpaired: e.option.unpaired, matches: e.option.matches,
        slots: e.option.slotsFor(c), games: e.option.games,
      });
    }
  }
  return { segments: segmentos, freeCourts: sobra + reservar };
}

/** As medidas de um turno montado (de 0 a 1 quando dá), para dar a nota. */
function medir(plano, present, cap) {
  const teto = Math.max(1, cap.perPerson);
  const jogando = plano.segments.reduce((s, g) => s + g.people.length - g.unpaired, 0);
  const minimos = plano.segments.filter((g) => g.people.length > g.unpaired).map((g) => g.games.min);
  const maximos = plano.segments.filter((g) => g.people.length > g.unpaired).map((g) => g.games.max);
  const minG = minimos.length ? Math.min(...minimos) : 0;
  const maxG = maximos.length ? Math.max(...maximos) : 0;
  const soma = plano.segments.reduce((s, g) => s + ((g.games.min + g.games.max) / 2) * (g.people.length - g.unpaired), 0);
  const comCampeao = plano.segments.filter((g) => PLAN_FORMAT_META[g.format].champion).reduce((s, g) => s + g.people.length, 0);
  const esforco = plano.segments.reduce((s, g) => s + (PLAN_FORMAT_META[g.format].effort - 1), 0);
  return {
    out: plano.out.reduce((s, o) => s + o.count, 0),
    minGames: minG / teto,
    avgGames: jogando ? soma / jogando / teto : 0,
    equality: maxG ? 1 - (maxG - minG) / maxG : 1,
    byLevel: plano.byLevel ? 1 : 0,
    byCategory: plano.byCategory ? 1 : 0,
    champion: present ? comCampeao / present : 0,
    simple: 1 / (plano.segments.length + esforco / 2),
    freeCourt: plano.freeCourts > 0 ? 1 : 0,
    exceptions: plano.segments.filter((g) => g.exception).length,
  };
}

function nota(m, pesos) {
  let s = -1000 * m.out - 0.15 * m.exceptions;
  Object.entries(pesos).forEach(([k, w]) => { s += w * (m[k] || 0); });
  return s;
}

const assinatura = (plano) => `${plano.key}:${plano.segments.map((g) => `${g.format}/${g.people.length}/${g.courts}`).join(',')}:${plano.freeCourts}`;
/** O desenho do turno sem as quadras: dois cenários só são diferentes se o desenho muda. */
const estrutura = (plano) => `${plano.key}:${plano.segments.map((g) => `${g.format}/${g.people.length}`).join(',')}`;

/**
 * Todos os jeitos de montar um turno, com as medidas de cada um (sem nota —
 * cada linha de cenário pesa de um jeito).
 */
function montagensDoTurno(turn, ids, peopleById, ctx) {
  const cap = turnCapacity(turn, ids.length, ctx.matchMinutes, ctx.singles ? 2 : 4);
  if (ids.length < 4 || cap.slots < 1 || cap.courts < 1) {
    const motivo = ids.length < 4 ? OUT_REASON.FEW : OUT_REASON.NO_FIT;
    const plano = { key: 'nenhum', byLevel: false, byCategory: false, segments: [], freeCourts: cap.courts, out: ids.length ? [{ ids, count: ids.length, reason: motivo }] : [] };
    return { cap, montagens: [{ plano, medidas: medir(plano, ids.length, cap) }] };
  }
  const pessoas = ids.map((id) => peopleById.get(id));
  const montagens = [];
  const vistos = new Set();
  segmentations(pessoas, ctx.bands).forEach((div) => {
    const opcoes = div.segments.map((segment) => ctx.formats
      .map((f) => evaluateFormat(f, segment.people.length, { allowExceptions: ctx.allowExceptions, singles: ctx.singles }))
      .filter(Boolean)
      .filter((o) => (o.fill ? Boolean(o.fill(Math.min(o.maxCourts, cap.courts), cap.slots)) : minCourtsFor(o, cap.slots) != null))
      .map((option) => ({ segment, option })));
    if (opcoes.some((o) => !o.length)) return;
    const percorrer = (i, acc) => {
      if (i === opcoes.length) {
        [false, true].forEach((guardar) => {
          const r = encaixar(acc, cap.courts, cap.slots, guardar);
          if (!r) return;
          const out = r.segments.filter((g) => g.unpaired).map((g) => ({ ids: [], count: g.unpaired, reason: OUT_REASON.UNPAIRED, segment: g.people.length }));
          const plano = { key: div.key, byLevel: div.byLevel, byCategory: div.byCategory, ...r, out };
          const sig = assinatura(plano);
          if (vistos.has(sig)) return;
          vistos.add(sig);
          montagens.push({ plano, medidas: medir(plano, ids.length, cap) });
        });
        return;
      }
      opcoes[i].forEach((o) => percorrer(i + 1, [...acc, o]));
    };
    percorrer(0, []);
  });
  if (!montagens.length) {
    const plano = { key: 'nenhum', byLevel: false, byCategory: false, segments: [], freeCourts: cap.courts, out: [{ ids, count: ids.length, reason: OUT_REASON.NO_FIT }] };
    montagens.push({ plano, medidas: medir(plano, ids.length, cap) });
  }
  return { cap, montagens };
}

/**
 * Sugere os cenários.
 *
 * @param {{
 *   people: Array<{ id: string, gender?: string|null, level?: number|null, band?: number|null, turns?: string[] }>,
 *   turns: Array<{ id: string, start: string, end: string, courts: number }>,
 *   matchMinutes: number,
 *   priorities?: string[],
 *   formats?: string[],
 *   allowExceptions?: boolean,
 *   singles?: boolean,   // jogo de um contra um (docs/62 §5K)
 *   bands?: number,      // outro esporte: quantos níveis ele tem (a pessoa traz `band`)
 *   max?: number,
 * }} input
 */
export function suggestScenarios(input = {}) {
  const turns = (input.turns || []).filter((t) => t && t.id);
  const people = (input.people || []).filter((p) => p && p.id);
  const ctx = {
    matchMinutes: Math.max(5, Number(input.matchMinutes) || 20),
    formats: (input.formats && input.formats.length ? input.formats : PLAN_FORMATS).filter((f) => PLAN_FORMATS.includes(f)),
    allowExceptions: Boolean(input.allowExceptions),
    singles: Boolean(input.singles),
    bands: Math.max(0, Math.floor(Number(input.bands) || 0)),
  };
  const max = Math.max(1, Math.min(3, Math.floor(Number(input.max) || 3)));
  const peopleById = new Map(people.map((p) => [p.id, { id: p.id, gender: p.gender || null, level: p.level ?? null, band: p.band ?? null }]));
  const { porTurno, semTurno } = peopleByTurn(people, turns);
  const turnos = turns.map((turn) => ({ turn, ids: porTurno.get(turn.id), ...montagensDoTurno(turn, porTurno.get(turn.id), peopleById, ctx) }));
  const prioridades = pesosDasPrioridades(input.priorities);

  // Cada linha escolhe, em cada turno, as melhores montagens pelo seu peso.
  const linhas = Object.values(PLAN_STRATEGY).map((strategy) => {
    const pesos = somarPesos(PESOS_DA_LINHA[strategy], prioridades);
    const ordem = turnos.map((t) => [...t.montagens].sort((a, b) => nota(b.medidas, pesos) - nota(a.medidas, pesos)));
    return { strategy, pesos, ordem };
  });

  const montarCenario = (strategy, escolhidas) => {
    const porPessoa = new Map(people.map((p) => [p.id, { min: 0, max: 0, turns: 0 }]));
    const turnosDoCenario = turnos.map((t, i) => {
      const plano = escolhidas[i].plano;
      plano.segments.forEach((g) => g.people.forEach((id) => {
        const p = porPessoa.get(id);
        p.min += g.games.min; p.max += g.games.max; p.turns += 1;
      }));
      return { turnId: t.turn.id, present: t.ids.length, capacity: t.cap, ...plano };
    });
    const jogam = [...porPessoa.values()].filter((p) => p.turns > 0);
    const out = [
      ...semTurno.length ? [{ turnId: null, ids: semTurno, count: semTurno.length, reason: OUT_REASON.NO_TURN }] : [],
      ...turnosDoCenario.flatMap((t) => t.out.map((o) => ({ turnId: t.turnId, ...o }))),
    ];
    return {
      id: strategy,
      strategy,
      turns: turnosDoCenario,
      perPerson: Object.fromEntries(porPessoa),
      games: {
        min: jogam.length ? Math.min(...jogam.map((p) => p.min)) : 0,
        max: jogam.length ? Math.max(...jogam.map((p) => p.max)) : 0,
        avg: jogam.length ? jogam.reduce((s, p) => s + (p.min + p.max) / 2, 0) / jogam.length : 0,
      },
      out,
      exceptions: [...new Set(turnosDoCenario.flatMap((t) => t.segments.map((g) => g.exception).filter(Boolean)))],
      signature: turnosDoCenario.map((t) => estrutura(t)).join('|'),
      score: escolhidas.reduce((s, m) => s + nota(m.medidas, somarPesos({ minGames: 1, avgGames: 1 }, prioridades)), 0),
    };
  };

  const escolhidos = [];
  const assinaturas = new Set();
  // Participação é obrigatória: um cenário só deixa alguém de fora quando NENHUM consegue evitar.
  const foraDe = (c) => c.out.reduce((s, o) => s + o.count, 0);
  const minimoFora = semTurno.length + turnos.reduce((s, t) => s + Math.min(...t.montagens.map((m) => m.medidas.out)), 0);
  linhas.forEach(({ strategy, ordem }) => {
    // A melhor do jeito da linha; se repetir um cenário já escolhido, troca um turno pela montagem seguinte.
    const tentativas = [ordem.map(() => 0)];
    ordem.forEach((lista, i) => { for (let r = 1; r < Math.min(lista.length, 6); r += 1) tentativas.push(ordem.map((_, j) => (j === i ? r : 0))); });
    for (const idx of tentativas) {
      const cenario = montarCenario(strategy, idx.map((r, i) => ordem[i][r]));
      if (assinaturas.has(cenario.signature) || foraDe(cenario) > minimoFora) continue;
      assinaturas.add(cenario.signature);
      escolhidos.push(cenario);
      break;
    }
  });

  const scenarios = escolhidos
    .sort((a, b) => (b.score - a.score) || a.strategy.localeCompare(b.strategy))
    .slice(0, max);
  return {
    capacity: turnos.map((t) => ({ turnId: t.turn.id, present: t.ids.length, ...t.cap })),
    scenarios,
  };
}
