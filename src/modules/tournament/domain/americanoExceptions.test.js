import { describe, it, expect } from 'vitest';
import { buildAmericanoRotation, generateDraw } from './draw.js';
import { buildStandings } from './ranking.js';
import { normalizePhase } from './phases.js';
import { explainStage } from './formatExplain.js';
import { effectiveTiebreakOrder } from './tournamentTiebreak.js';
import { etapasProgress } from './americanoEtapas.js';
import {
  COMPLEMENT_COUNT,
  COMPLEMENT_OPPONENTS,
  EXCEPTION_KIND,
  americanoComplementOf,
  americanoComplementGameOf,
  complementPerGameOf,
  americanoFits,
  americanoMissingPairs,
  americanoNeedsComplement,
  complementSkip,
  describeAmericanoComplement,
  nearestAmericanoSizes,
  normalizeExceptions,
  pickComplementOpponents,
  planComplementMatches,
  stagesWithComplement,
} from './americanoExceptions.js';

const jogadores = (n) => Array.from({ length: n }, (_, i) => `p${i + 1}`);
const dupla = (a, b) => [a, b].sort().join('|');

/** Transforma a escala em jogos gravados (ids), todos encerrados com placar. */
function gravar(escala, placar = () => [11, 5]) {
  return escala.map((m, i) => {
    const [a, b] = placar(m, i);
    return {
      round: m.round,
      side_a: m.side_a.join(' + '),
      side_b: m.side_b.join(' + '),
      side_a_ids: m.side_a,
      side_b_ids: m.side_b,
      status: 'finished',
      games: [{ a, b }],
    };
  });
}

describe('americanoExceptions — tamanhos', () => {
  it('fecha só com N ≡ 0 ou 1 (mod 4)', () => {
    expect([4, 5, 8, 9, 12, 13].every(americanoFits)).toBe(true);
    expect([6, 7, 10, 11, 14, 15].some(americanoFits)).toBe(false);
  });

  it('o complemento vale de 6 inscritos para cima', () => {
    expect(americanoNeedsComplement(7)).toBe(true);
    expect(americanoNeedsComplement(6)).toBe(true);
    expect(americanoNeedsComplement(3)).toBe(false);
    expect(americanoNeedsComplement(8)).toBe(false);
  });

  it('diz os tamanhos que fecham mais perto', () => {
    expect(nearestAmericanoSizes(7)).toEqual({ below: 5, above: 8 });
    expect(nearestAmericanoSizes(10)).toEqual({ below: 9, above: 12 });
  });
});

describe('americanoExceptions — configuração na fase', () => {
  it('normaliza com os padrões (os dois últimos, descartar o pior)', () => {
    expect(normalizeExceptions([{ kind: EXCEPTION_KIND.AMERICANO_COMPLEMENT }])).toEqual([
      { kind: EXCEPTION_KIND.AMERICANO_COMPLEMENT, opponents: COMPLEMENT_OPPONENTS.WORST, count: COMPLEMENT_COUNT.DROP_WORST },
    ]);
    expect(normalizeExceptions([{ kind: 'outra' }])).toEqual([]);
    expect(normalizeExceptions(null)).toEqual([]);
  });

  it('só o Americano guarda a exceção; ausente, nada muda', () => {
    const base = { type: 'americano', name: 'Fase 1' };
    expect(normalizePhase(base).exceptions).toBeUndefined();
    const com = normalizePhase({ ...base, exceptions: [{ kind: EXCEPTION_KIND.AMERICANO_COMPLEMENT, count: 'count_all' }] });
    expect(americanoComplementOf(com)).toMatchObject({ count: 'count_all', opponents: 'worst' });
    const grupos = normalizePhase({ type: 'groups', exceptions: [{ kind: EXCEPTION_KIND.AMERICANO_COMPLEMENT }] });
    expect(grupos.exceptions).toBeUndefined();
  });

  it('liga e desliga numa fase sem tocar nas outras', () => {
    const stages = [{ type: 'americano' }, { type: 'single_elim' }];
    const ligado = stagesWithComplement(stages, 0, { kind: EXCEPTION_KIND.AMERICANO_COMPLEMENT });
    expect(ligado[0].exceptions).toHaveLength(1);
    expect(ligado[1]).toBe(stages[1]);
    const desligado = stagesWithComplement(ligado, 0, null);
    expect(desligado[0].exceptions).toBeUndefined();
  });
});

describe('escala quase completa (sobra uma dupla)', () => {
  [6, 7, 10, 11, 14, 15].forEach((n) => {
    it(`N=${n}: cada dupla joga no máximo uma vez e sobra exatamente uma`, () => {
      const escala = buildAmericanoRotation(jogadores(n), { seed: 'fixo', allowIncomplete: true });
      const total = (n * (n - 1)) / 2;
      expect(escala).toHaveLength((total - 1) / 2);
      const vistas = new Set();
      escala.forEach((m) => {
        expect(new Set([...m.side_a, ...m.side_b]).size).toBe(4);
        [m.side_a, m.side_b].forEach(([a, b]) => {
          const k = dupla(a, b);
          expect(vistas.has(k)).toBe(false);
          vistas.add(k);
        });
      });
      expect(vistas.size).toBe(total - 1);
      // Por rodada, ninguém joga duas vezes.
      const porRodada = new Map();
      escala.forEach((m) => {
        const set = porRodada.get(m.round) || new Set();
        [...m.side_a, ...m.side_b].forEach((p) => {
          expect(set.has(p)).toBe(false);
          set.add(p);
        });
        porRodada.set(m.round, set);
      });
    });
  });

  it('N=7: cinco atletas jogam 6 vezes e dois jogam 5', () => {
    const escala = buildAmericanoRotation(jogadores(7), { seed: 'fixo', allowIncomplete: true });
    const conta = new Map();
    escala.forEach((m) => [...m.side_a, ...m.side_b].forEach((p) => conta.set(p, (conta.get(p) || 0) + 1)));
    const valores = [...conta.values()].sort();
    expect(valores).toEqual([5, 5, 6, 6, 6, 6, 6]);
  });

  it('sem a exceção, o número que não fecha continua recusado', () => {
    expect(() => buildAmericanoRotation(jogadores(7), { seed: 'fixo' })).toThrow();
  });

  it('o sorteio aceita com a exceção, mas não em ida e volta', () => {
    const participants = jogadores(7);
    expect(generateDraw({ stageType: 'americano', participants, seed: 's', americanoIncomplete: true }).matches)
      .toHaveLength(10);
    expect(() => generateDraw({ stageType: 'americano', participants, seed: 's', legs: 2, americanoIncomplete: true }))
      .toThrow();
  });
});

describe('o jogo de complemento', () => {
  const escala = buildAmericanoRotation(jogadores(7), { seed: 'fixo', allowIncomplete: true });
  const jogos = gravar(escala);

  it('acha a dupla que faltou', () => {
    const faltas = americanoMissingPairs(jogos);
    expect(faltas).toHaveLength(1);
    expect(faltas[0].covered).toBe(false);
    expect(faltas[0].regularDone).toBe(true);
    const todas = new Set();
    escala.forEach((m) => { todas.add(dupla(...m.side_a)); todas.add(dupla(...m.side_b)); });
    expect(todas.has(dupla(...faltas[0].pair))).toBe(false);
  });

  it('chama os dois últimos da tabela, fora a dupla', () => {
    expect(pickComplementOpponents({ ranked: ['a', 'b', 'c', 'd', 'e'], pair: ['e', 'b'], rule: 'worst' }))
      .toEqual({ borrowed: ['c', 'd'] });
    expect(pickComplementOpponents({ ranked: ['a', 'b', 'c', 'd'], pair: ['a', 'b'], rule: 'manual', manual: ['a', 'c'] }).error)
      .toBeTruthy();
    expect(pickComplementOpponents({ ranked: ['a', 'b', 'c', 'd'], pair: ['a', 'b'], rule: 'manual', manual: ['c', 'd'] }))
      .toEqual({ borrowed: ['c', 'd'] });
    const sorteio = pickComplementOpponents({ ranked: ['a', 'b', 'c', 'd', 'e'], pair: ['a', 'b'], rule: 'random', seed: 'x' });
    expect(sorteio.borrowed).toHaveLength(2);
    expect(sorteio.borrowed.every((id) => ['c', 'd', 'e'].includes(id))).toBe(true);
  });

  it('planeja o jogo na rodada seguinte, com a marca da exceção', () => {
    const ranked = jogadores(7);
    const { matches, error } = planComplementMatches({ matches: jogos, standings: [ranked], rule: 'worst' });
    expect(error).toBeUndefined();
    expect(matches).toHaveLength(1);
    const c = matches[0];
    const faltou = americanoMissingPairs(jogos)[0].pair;
    expect(c.side_a).toEqual(faltou);
    expect(c.round).toBe(Math.max(...escala.map((m) => m.round)) + 1);
    expect(c.exception).toMatchObject({ kind: EXCEPTION_KIND.AMERICANO_COMPLEMENT, pair: faltou, opponents: 'worst' });
    expect(c.side_b.some((id) => faltou.includes(id))).toBe(false);
  });

  it('não chama os dois últimos antes de o grupo terminar', () => {
    const emAndamento = jogos.map((m, i) => (i === 0 ? { ...m, status: 'scheduled', games: [] } : m));
    expect(planComplementMatches({ matches: emAndamento, standings: [jogadores(7)], rule: 'worst' }).error).toBeTruthy();
    // Sorteio não depende da tabela.
    expect(planComplementMatches({ matches: emAndamento, standings: [jogadores(7)], rule: 'random' }).matches).toHaveLength(1);
  });

  it('não gera de novo o que já existe', () => {
    const { matches } = planComplementMatches({ matches: jogos, standings: [jogadores(7)], rule: 'worst' });
    const comComplemento = [...jogos, { ...matches[0], status: 'scheduled' }];
    expect(americanoMissingPairs(comComplemento)[0].covered).toBe(true);
    expect(planComplementMatches({ matches: comComplemento, standings: [jogadores(7)], rule: 'worst' }).error).toBeTruthy();
  });
});

describe('o que a classificação conta', () => {
  // 4 atletas fictícios bastam para provar a regra: x e y emprestados.
  const regular = [
    { side_a_ids: ['x', 'a'], side_b_ids: ['y', 'b'], status: 'finished', games: [{ a: 11, b: 9 }] },
    { side_a_ids: ['x', 'b'], side_b_ids: ['y', 'a'], status: 'finished', games: [{ a: 3, b: 11 }] },
  ];
  const complemento = {
    side_a_ids: ['a', 'b'], side_b_ids: ['x', 'y'], status: 'finished', games: [{ a: 11, b: 7 }],
    exception: { kind: EXCEPTION_KIND.AMERICANO_COMPLEMENT, pair: ['a', 'b'], borrowed: ['x', 'y'] },
  };
  const jogos = [...regular, complemento];
  const ids = ['a', 'b', 'x', 'y'];
  const linha = (tabela, id) => tabela.find((r) => r.participant_id === id);

  it('descartar o pior: cada emprestado fica com o mesmo número de jogos', () => {
    const skip = complementSkip(jogos, {}, COMPLEMENT_COUNT.DROP_WORST);
    // x: pior é a derrota por 3×11 (jogo 2); y: pior é a derrota por 9×11 (jogo 1)… ou o complemento (7×11, pior saldo).
    expect(skip(regular[1], 'x')).toBe(true);
    expect(skip(complemento, 'y')).toBe(true);
    expect(skip(complemento, 'a')).toBe(false);
    const tabela = buildStandings(jogos, ids, {}, { skip });
    const jogados = (id) => { const r = linha(tabela, id); return r.played; };
    expect(jogados('x')).toBe(jogados('y'));
    expect(jogados('a')).toBe(3);
  });

  it('contar todos: nada é pulado', () => {
    expect(complementSkip(jogos, {}, COMPLEMENT_COUNT.COUNT_ALL)).toBeNull();
  });

  it('só a dupla: o complemento sai da conta dos emprestados', () => {
    const skip = complementSkip(jogos, {}, COMPLEMENT_COUNT.ONLY_PAIR);
    expect(skip(complemento, 'x')).toBe(true);
    expect(skip(complemento, 'a')).toBe(false);
    expect(skip(regular[0], 'x')).toBe(false);
  });

  it('complemento ainda não jogado não muda nada', () => {
    expect(complementSkip([...regular, { ...complemento, status: 'scheduled', games: [] }], {}, 'drop_worst')).toBeNull();
  });
});

describe('o aviso', () => {
  it('descreve a regra escolhida', () => {
    const d = describeAmericanoComplement({ opponents: 'worst', count: 'drop_worst' });
    expect(d.title).toMatch(/complemento/);
    expect(d.lines.join(' ')).toMatch(/dois últimos/);
    expect(d.lines.join(' ')).toMatch(/descartado/);
    expect(describeAmericanoComplement(null)).toBeNull();
  });

  it('a explicação da fase passa de erro a aviso com a exceção', () => {
    const sem = explainStage({ stageType: 'americano', playerCount: 7 });
    const com = explainStage({ stageType: 'americano', playerCount: 7, americanoComplement: true });
    expect(sem.status).toBe('error');
    expect(com.status).toBe('warn');
  });
});

describe('sem jogo de complemento: média por jogo (per_game)', () => {
  const fase = normalizePhase({ type: 'americano', exceptions: [{ kind: EXCEPTION_KIND.AMERICANO_COMPLEMENT, count: 'per_game' }] });

  it('grava o modo e não pede jogo de complemento', () => {
    expect(americanoComplementOf(fase)).toMatchObject({ count: COMPLEMENT_COUNT.PER_GAME });
    expect(americanoComplementGameOf(fase)).toBeNull();
    expect(complementPerGameOf(fase)).toBe(true);
    const comJogo = normalizePhase({ type: 'americano', exceptions: [{ kind: EXCEPTION_KIND.AMERICANO_COMPLEMENT }] });
    expect(americanoComplementGameOf(comJogo)).toMatchObject({ count: COMPLEMENT_COUNT.DROP_WORST });
    expect(complementPerGameOf(comJogo)).toBe(false);
  });

  it('a fase classifica por média por jogo; com o jogo, a ordem de sempre', () => {
    const torneio = { tiebreak_order: ['wins', 'balance'] };
    expect(effectiveTiebreakOrder(torneio, fase)).toEqual(['win_rate', 'balance_rate']);
    const comJogo = normalizePhase({ type: 'americano', exceptions: [{ kind: EXCEPTION_KIND.AMERICANO_COMPLEMENT }] });
    expect(effectiveTiebreakOrder(torneio, comJogo)).toEqual(['wins', 'balance']);
  });

  it('o aviso diz que não há jogo extra e que a conta é por média', () => {
    const d = describeAmericanoComplement(americanoComplementOf(fase));
    expect(d.title).toMatch(/média/);
    expect(d.lines.join(' ')).toMatch(/Não há jogo de complemento/);
    expect(d.lines.join(' ')).not.toMatch(/contra/);
  });

  it('Americano em etapas: a etapa fecha sem esperar jogo de complemento', () => {
    const etapas = normalizePhase({ type: 'americano_etapas', etapa_count: 2, exceptions: [{ kind: EXCEPTION_KIND.AMERICANO_COMPLEMENT, count: 'per_game' }] });
    const escala = buildAmericanoRotation(jogadores(7), { seed: 'fixo', allowIncomplete: true })
      .map((m) => ({ ...m, group: 'Etapa 1 · Grupo A' }));
    expect(etapasProgress(gravar(escala).map((m, i) => ({ ...m, group: escala[i].group })), etapas))
      .toMatchObject({ atual: 1, complementoPendente: 0, pendentes: 0 });
  });
});
