import { describe, it, expect } from 'vitest';
import { buildTournamentTelaoSlides, TELAO_PAGE } from './telaoSlides.js';

const linhas = (n, p = 'x') => Array.from({ length: n }, (_, i) => ({ key: `${p}${i}`, position: i + 1, label: `${p}${i}` }));

function modalidade({ id = 'm1', stages = [{ type: 'groups' }, { type: 'knockout' }], matches = [], phases = null, standingsFailed = false } = {}) {
  return { modality: { id, name: `Mod ${id}`, stages }, matches, phases, standingsFailed };
}

describe('buildTournamentTelaoSlides', () => {
  it('sem nada: nenhuma tela (tela vazia não entra)', () => {
    expect(buildTournamentTelaoSlides({ modalities: [] })).toEqual([]);
    expect(buildTournamentTelaoSlides({ modalities: [modalidade()] })).toEqual([]);
  });

  it('jogos viram andamento, próximos e resultados, com páginas', () => {
    const jogos = [
      ...Array.from({ length: TELAO_PAGE.andamento + 1 }, (_, i) => ({ id: `a${i}`, status: 'in_progress', group: 'A', round: 1 })),
      { id: 'p1', status: 'scheduled', group: 'A', round: 2 },
      { id: 'r1', status: 'finished', group: 'A', round: 1 },
    ];
    const telas = buildTournamentTelaoSlides({ modalities: [modalidade({ matches: jogos })] });
    expect(telas.map((s) => s.key)).toEqual(['andamento:1', 'andamento:2', 'proximos:1', 'resultados:1']);
    expect(telas[0]).toMatchObject({ page: 1, pages: 2 });
    expect(telas[1].matches).toHaveLength(1);
  });

  it('classificação por fase, só com tabela jogada; grupos repartidos para caber', () => {
    const groups = Array.from({ length: 5 }, (_, i) => ({ name: `Grupo ${i + 1}`, rows: linhas(4, `g${i}`) }));
    const telas = buildTournamentTelaoSlides({
      modalities: [modalidade({
        matches: [{ id: 'j', status: 'finished', group: 'Grupo 1', round: 1, stage_index: 0 }],
        phases: [{ stageIndex: 0, played: true, typeLabel: 'Grupos', groups, exceptionInfo: { x: 1 } }],
      })],
    }).filter((s) => s.kind === 'classificacao');
    expect(telas.map((s) => s.key)).toEqual(['classificacao:m1:0:1', 'classificacao:m1:0:2']);
    expect(telas[0].groups).toHaveLength(TELAO_PAGE.grupos);
    expect(telas[0].exceptionInfo).toEqual({ x: 1 });
    expect(telas[1].exceptionInfo).toBeNull();
    expect(telas[1]).toMatchObject({ page: 2, pages: 2, modalityName: 'Mod m1', phaseNumber: null });
  });

  it('grupo grande continua na tela seguinte, marcado', () => {
    const telas = buildTournamentTelaoSlides({
      modalities: [modalidade({
        stages: [{ type: 'round_robin' }],
        matches: [{ id: 'j', status: 'finished', round: 1, stage_type: 'round_robin' }],
        phases: [{ stageIndex: 0, played: true, groups: [{ name: null, rows: linhas(30) }] }],
      })],
    }).filter((s) => s.kind === 'classificacao');
    expect(telas).toHaveLength(2);
    expect(telas[0].groups[0].rows).toHaveLength(TELAO_PAGE.linhas);
    expect(telas[1].groups[0]).toMatchObject({ cont: true });
  });

  it('mata-mata vira chave, nunca tabela; número da fase quando há várias', () => {
    const ko = [
      { id: 'k1', status: 'finished', round: 1, position: 1, stage_index: 1, stage_type: 'knockout' },
      { id: 'k2', status: 'scheduled', round: 1, position: 2, stage_index: 1, stage_type: 'knockout' },
    ];
    const telas = buildTournamentTelaoSlides({
      modalities: [modalidade({
        matches: [{ id: 'g', status: 'finished', group: 'A', round: 1, stage_index: 0 }, ...ko],
        phases: [
          { stageIndex: 0, played: true, groups: [{ name: 'A', rows: linhas(3) }] },
          { stageIndex: 1, played: true, groups: [{ name: null, rows: linhas(4) }] },
        ],
      })],
    });
    const chave = telas.find((s) => s.kind === 'chave');
    expect(chave).toMatchObject({ key: 'chave:m1:1', stageIndex: 1, phaseNumber: 2, thirdPlace: false });
    expect(chave.matches.map((m) => m.id)).toEqual(['k1', 'k2']);
    expect(telas.filter((s) => s.kind === 'classificacao').map((s) => s.stageIndex)).toEqual([0]);
  });

  it('classificação que não carregou é dita, não some', () => {
    const telas = buildTournamentTelaoSlides({
      modalities: [modalidade({ matches: [{ id: 'j', status: 'finished', group: 'A', round: 1 }], standingsFailed: true })],
    });
    expect(telas.find((s) => s.kind === 'classificacao')).toMatchObject({ key: 'classificacao:m1:erro', error: true });
  });
});
