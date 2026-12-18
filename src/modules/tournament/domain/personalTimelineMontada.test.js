import { describe, expect, it } from 'vitest';
import { projecaoMontada } from './personalTimeline.js';
import { eliminationFromFeeder } from './stageBuilder.js';
import { normalizePhase } from './phases.js';

// 2 grupos de 2 classificados: semifinal (J1, J2), final (J3) e 3º lugar (J4).
const grupos = normalizePhase({ type: 'groups', division_mode: 'group_count', group_count: 2, qualifiers_per_group: 2 }, { isFirst: true });
const { stages } = eliminationFromFeeder({ feeder: grupos, feederIndex: 0, startIndex: 1, thirdPlace: true });
const fases = [grupos, ...stages.map((s) => normalizePhase(s))];
const finalNome = fases[2].name;

const g = (id, a, b, extra = {}) => ({ id, stage_index: 0, group: id.startsWith('ga') ? 'A' : 'B', side_a_ids: [a], side_b_ids: [b], ...extra });
const semi = (pos, a, b, extra = {}) => ({ id: `s${pos}`, stage_index: 1, position: pos, side_a_ids: [a], side_b_ids: [b], ...extra });
const feito = { status: 'finished', winner_side: 'a' };

describe('projeção na chave montada por etapas', () => {
  it('nos grupos: o mata-mata vem sozinho', () => {
    const p = projecaoMontada(fases, [g('ga1', 'r1', 'r2')], 'r1');
    expect(p.kind).toBe('next_phase');
    expect(p.text).toMatch(/sozinho/);
  });

  it('não se classificou: diz que parou nos grupos', () => {
    const jogos = [g('ga1', 'r1', 'r5', feito), g('gb1', 'r2', 'r3', feito), semi(1, 'r1', 'r3'), semi(2, 'r2', 'r4')];
    expect(projecaoMontada(fases, jogos, 'r5').kind).toBe('eliminated');
  });

  it('na semifinal: se vencer, a final contra quem sai do outro jogo', () => {
    const jogos = [semi(1, 'r1', 'r4'), semi(2, 'r2', 'r3')];
    const p = projecaoMontada(fases, jogos, 'r1');
    expect(p).toMatchObject({ kind: 'if_win', roundLabel: finalNome, opponent: 'r2 ou r3' });
  });

  it('venceu a semifinal: espera a final contra o vencedor do outro jogo', () => {
    const jogos = [semi(1, 'r1', 'r4', feito), semi(2, 'r2', 'r3', { status: 'finished', winner_side: 'b' })];
    expect(projecaoMontada(fases, jogos, 'r1')).toMatchObject({ kind: 'waiting', opponent: 'r3' });
  });

  it('perdeu a semifinal: o que vem é a disputa de 3º lugar', () => {
    const jogos = [semi(1, 'r4', 'r1', feito), semi(2, 'r2', 'r3')];
    expect(projecaoMontada(fases, jogos, 'r1').kind).toBe('third_place');
  });

  it('venceu a final: campeão', () => {
    const jogos = [
      semi(1, 'r1', 'r4', feito), semi(2, 'r2', 'r3', feito),
      { id: 'f', stage_index: 2, position: 1, side_a_ids: ['r1'], side_b_ids: ['r2'], ...feito },
    ];
    expect(projecaoMontada(fases, jogos, 'r1').kind).toBe('champion');
  });
});
