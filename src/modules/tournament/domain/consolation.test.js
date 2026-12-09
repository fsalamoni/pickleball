import { describe, it, expect } from 'vitest';
import { knockoutNextRound, luckyLoserPlan, isMatchDecided } from './progression.js';
import { isConsolationMatch, CONSOLATION_BRACKET } from './luckyLoser.js';
import {
  consolationOf, describeConsolation, exceptionsForType, stagesWithConsolation,
} from './americanoExceptions.js';
import { normalizePhase } from './phases.js';
import { buildKnockoutDiagram } from './bracketLayout.js';
import { modalityPlacement } from './podium.js';
import { isModalityComplete } from './tournamentCompletion.js';
import { MATCH_STATUS } from './constants.js';

let seq = 0;
function jogo(round, position, a, b, extra = {}) {
  seq += 1;
  return {
    id: `cs${seq}`, stage_index: 0, stage_type: 'knockout', round, position,
    side_a: a, side_b: b, side_a_ids: a ? [a] : [], side_b_ids: b ? [b] : [],
    status: a && b ? MATCH_STATUS.SCHEDULED : MATCH_STATUS.WALKOVER, winner_side: null, ...extra,
  };
}
const decide = (m, lado) => ({ ...m, status: MATCH_STATUS.FINISHED, winner_side: lado });
const wo = (m, lado) => ({ ...m, status: MATCH_STATUS.WALKOVER, walkover: lado, winner_side: lado });
// Grava os jogos que o avanço manda criar, decidindo-os por uma regra.
const gravar = (novos) => novos.map((m) => jogo(m.round, m.position,
  [].concat(m.side_a ?? [])[0] ?? null, [].concat(m.side_b ?? [])[0] ?? null, { bracket: m.bracket || null }));

// Chave de 8 pela ordem canônica: 1×8, 4×5, 2×7, 3×6.
const primeiraRodada8 = () => [
  jogo(1, 1, 's1', 's8'), jogo(1, 2, 's4', 's5'), jogo(1, 3, 's2', 's7'), jogo(1, 4, 's3', 's6'),
];

describe('chave de consolação (exceção à regra)', () => {
  it('nasce quando os primeiros jogos terminam, com os perdedores pela ordem de cabeça', () => {
    const r1 = primeiraRodada8();
    const parcial = [decide(r1[0], 'a'), decide(r1[1], 'a'), decide(r1[2], 'a'), r1[3]];
    const antes = knockoutNextRound(parcial, { consolation: true });
    expect((antes.matches || []).filter((m) => m.bracket === CONSOLATION_BRACKET)).toHaveLength(0);

    const todos = r1.map((m) => decide(m, 'a'));
    const res = knockoutNextRound(todos, { consolation: true });
    const cons = res.matches.filter((m) => m.bracket === CONSOLATION_BRACKET);
    expect(cons).toHaveLength(2);
    // Perdedores: 8, 5, 7, 6 → na consolação o 5 (melhor) pega o 8.
    expect(cons.map((m) => [m.side_a, m.side_b])).toEqual([['s5', 's8'], ['s6', 's7']]);
    expect(cons.every((m) => m.round === 1 && !m.bye)).toBe(true);
  });

  it('sem a exceção, nada muda', () => {
    const res = knockoutNextRound(primeiraRodada8().map((m) => decide(m, 'a')));
    expect(res.matches.some((m) => m.bracket)).toBe(false);
  });

  it('quem passou direto entra se perder o 1º jogo que disputou', () => {
    // 6 inscritos numa chave de 8: os cabeças 1 e 2 passam direto.
    const r1 = [jogo(1, 1, 's1', null), decide(jogo(1, 2, 's4', 's5'), 'a'),
      jogo(1, 3, 's2', null), decide(jogo(1, 4, 's3', 's6'), 'a')];
    const r2 = gravar(knockoutNextRound(r1, { consolation: true }).matches);
    expect(r2.filter(isConsolationMatch)).toHaveLength(0); // espera a 2ª rodada
    const jogados = [...r1, decide(r2[0], 'b'), decide(r2[1], 'a')]; // s4 vence s1; s2 vence s3
    const res = knockoutNextRound(jogados, { consolation: true });
    const cons = res.matches.filter(isConsolationMatch);
    const nomes = cons.flatMap((m) => [m.side_a, m.side_b]).filter(Boolean).sort();
    expect(nomes).toEqual(['s1', 's5', 's6']); // s3 já tinha jogado (e vencido) o 1º
    expect(cons.find((m) => m.bye).side_a).toBe('s1'); // o bye vai ao melhor
  });

  it('quem perdeu por W.O. não entra', () => {
    const r1 = primeiraRodada8().map((m, i) => (i === 0 ? wo(m, 'a') : decide(m, 'a')));
    const cons = knockoutNextRound(r1, { consolation: true }).matches.filter(isConsolationMatch);
    const nomes = cons.flatMap((m) => [m.side_a, m.side_b]).filter(Boolean);
    expect(nomes).not.toContain('s8');
    expect(nomes.sort()).toEqual(['s5', 's6', 's7']);
  });

  it('a fase só termina quando a consolação tem campeão; o pódio a ignora', () => {
    let jogos = primeiraRodada8().map((m) => decide(m, 'a'));
    for (let i = 0; i < 6; i += 1) {
      const res = knockoutNextRound(jogos, { consolation: true });
      if (!res.matches) break;
      jogos = [...jogos, ...gravar(res.matches).map((m) => (m.side_a_ids.length && m.side_b_ids.length ? decide(m, 'a') : m))];
      // A final principal decidida com a consolação ainda aberta: não é o fim.
    }
    const consFinal = jogos.filter(isConsolationMatch).find((m) => m.round === 2);
    expect(consFinal && isMatchDecided(consFinal)).toBe(true);
    expect(knockoutNextRound(jogos, { consolation: true }).complete).toBe(true);
    const semFinalCons = jogos.map((m) => (m === consFinal
      ? { ...m, status: MATCH_STATUS.SCHEDULED, winner_side: null } : m));
    expect(knockoutNextRound(semFinalCons, { consolation: true }).pending).toBe(true);

    const modality = { stages: [{ type: 'knockout', exceptions: [{ kind: 'consolation' }] }] };
    expect(isModalityComplete(modality, semFinalCons)).toBe(false);
    expect(isModalityComplete(modality, jogos)).toBe(true);
    const podio = modalityPlacement({ modality, matches: jogos });
    expect(podio.get('s1').position).toBe(1);
    expect(podio.get('s5').position).toBeNull(); // venceu a consolação, sem pódio
  });

  it('chave de até 4 vagas não tem consolação', () => {
    const jogos = [decide(jogo(1, 1, 'a', 'd'), 'a'), decide(jogo(1, 2, 'b', 'c'), 'a')];
    const res = knockoutNextRound(jogos, { consolation: true });
    expect(res.matches.filter(isConsolationMatch)).toHaveLength(0);
  });

  it('o desenho ganha a seção da consolação, numerada depois da principal', () => {
    const r1 = primeiraRodada8().map((m) => decide(m, 'a'));
    const cons = gravar(knockoutNextRound(r1, { consolation: true }).matches.filter(isConsolationMatch));
    const d = buildKnockoutDiagram([...r1, ...cons]);
    expect(d.sections.map((s) => s.key)).toEqual(['principal', 'consolacao']);
    expect(d.sections[0].title).toBeTruthy();
    const nums = d.sections[1].columns.flatMap((c) => c.cells.map((x) => x.number));
    expect(Math.min(...nums)).toBe(8); // 7 jogos na principal
    expect(d.sections[1].columns.at(-1).cells[0].placeholder).toBe(true);
  });

  it('lucky loser não mexe em quem já está na consolação', () => {
    const r1 = primeiraRodada8().map((m) => decide(m, 'a'));
    const cons = gravar(knockoutNextRound(r1, { consolation: true }).matches.filter(isConsolationMatch));
    expect(luckyLoserPlan([...r1, ...cons], r1[0].id).error).toBeTruthy();
    expect(luckyLoserPlan([...r1, ...cons], cons[0].id).error).toBeTruthy();
  });

  it('a exceção vale só no mata-mata e liga/desliga sem tocar nas outras', () => {
    expect(exceptionsForType('knockout', [{ kind: 'consolation' }])).toEqual([{ kind: 'consolation' }]);
    expect(exceptionsForType('groups', [{ kind: 'consolation' }])).toEqual([]);
    const stages = [{ type: 'groups' }, { type: 'knockout', third_place: true }];
    const ligada = stagesWithConsolation(stages, 1, true);
    expect(consolationOf(normalizePhase(ligada[1]))).toEqual({ kind: 'consolation' });
    expect(ligada[0]).toBe(stages[0]);
    const desligada = stagesWithConsolation(ligada, 1, false);
    expect(desligada[1].exceptions).toBeUndefined();
    expect(describeConsolation({ kind: 'consolation' }).lines.length).toBeGreaterThan(1);
  });
});
