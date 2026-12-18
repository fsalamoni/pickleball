import { describe, it, expect } from 'vitest';
import { agendaSlide, buildTournamentTelaoSlides, modalityStartsAt, TELAO_PAGE, tournamentAgendaRows } from './telaoSlides.js';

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

  it('modalidade montada por etapas: UMA chave ligada, já antes do mata-mata', () => {
    const stages = [
      { type: 'groups', division_mode: 'group_count', group_count: 2, qualifiers_per_group: 2 },
      { type: 'knockout_round', name: 'Semifinal', slots: [
        { a: { kind: 'group', stage: 0, group: 0, pos: 1 }, b: { kind: 'group', stage: 0, group: 1, pos: 2 } },
        { a: { kind: 'group', stage: 0, group: 1, pos: 1 }, b: { kind: 'group', stage: 0, group: 0, pos: 2 } },
      ] },
      { type: 'knockout_round', name: 'Final', slots: [
        { a: { kind: 'winner', stage: 1, game: 1 }, b: { kind: 'winner', stage: 1, game: 2 }, final: true },
      ] },
    ];
    const telas = buildTournamentTelaoSlides({
      modalities: [modalidade({
        stages,
        matches: [{ id: 'g', status: 'finished', group: 'A', round: 1, stage_index: 0 }],
        phases: [{ stageIndex: 0, played: true, groups: [{ name: 'A', rows: linhas(3) }] }],
      })],
    });
    const chaves = telas.filter((s) => s.kind === 'chave');
    expect(chaves).toHaveLength(1);
    expect(chaves[0]).toMatchObject({ key: 'chave:m1:1', stageIndex: 1, matches: [] });
    expect(chaves[0].diagram.sections[0].columns.map((c) => c.label)).toEqual(['Semifinal', 'Final']);
  });

  it('classificação que não carregou é dita, não some', () => {
    const telas = buildTournamentTelaoSlides({
      modalities: [modalidade({ matches: [{ id: 'j', status: 'finished', group: 'A', round: 1 }], standingsFailed: true })],
    });
    expect(telas.find((s) => s.kind === 'classificacao')).toMatchObject({ key: 'classificacao:m1:erro', error: true });
  });
});

describe('janela dos próximos e programação (docs/14 §6.2–6.4)', () => {
  const agora = new Date('2026-12-12T09:00:00').getTime();
  const as = (h) => new Date(`2026-12-12T${h}:00`).toISOString();

  it('próximos só na janela; o resto vira "mais N a partir das…"', () => {
    const jogos = [
      { id: 'p1', status: 'scheduled', scheduled_at: as('09:20'), court_index: 3 },
      { id: 'p2', status: 'scheduled', scheduled_at: as('13:00'), court_index: 3 },
    ];
    const telas = buildTournamentTelaoSlides({ modalities: [modalidade({ matches: jogos })] }, { now: agora, windowMinutes: 60 });
    const prox = telas.find((s) => s.kind === 'proximos');
    expect(prox.matches.map((m) => m.id)).toEqual(['p1']);
    expect(prox).toMatchObject({ later: 1, laterFrom: new Date(as('13:00')).getTime(), windowMinutes: 60 });
  });

  it('nada na janela: a tela continua, vazia, dizendo quando começa', () => {
    const jogos = [{ id: 'p2', status: 'scheduled', scheduled_at: as('13:00') }];
    const telas = buildTournamentTelaoSlides({ modalities: [modalidade({ matches: jogos })] }, { now: agora, windowMinutes: 30 });
    expect(telas.find((s) => s.kind === 'proximos')).toMatchObject({ matches: [], later: 1 });
    expect(modalityStartsAt({}, jogos)).toBe(new Date(as('13:00')).getTime());
    expect(modalityStartsAt({}, [{ status: 'in_progress' }])).toBeNull();
    expect(modalityStartsAt({ play_date: '2026-12-12', play_start_time: '14:00' }, [])).toBe(new Date(as('14:00')).getTime());
  });

  it('programação: uma linha por modalidade, com as quadras escolhidas; só com duas ou mais', () => {
    const board = {
      modalities: [
        { modality: { id: 'a', name: 'Mista', court_numbers: [2, 3] }, matches: [{ status: 'in_progress', court_index: 2 }] },
        { modality: { id: 'b', name: 'Feminina', play_date: '2026-12-12', play_start_time: '14:00' }, matches: [] },
      ],
    };
    const rows = tournamentAgendaRows(board);
    expect(rows.map((r) => [r.name, r.courts, r.status])).toEqual([['Mista', [2, 3], 'andamento'], ['Feminina', [], 'a_comecar']]);
    expect(agendaSlide(rows)).toMatchObject({ kind: 'agenda' });
    expect(agendaSlide(rows.slice(0, 1))).toBeNull();
    expect(buildTournamentTelaoSlides(board, { now: agora }).some((s) => s.kind === 'agenda')).toBe(true);
    expect(buildTournamentTelaoSlides(board, { now: agora, agenda: false }).some((s) => s.kind === 'agenda')).toBe(false);
  });

  it('o patrocinador com imagem do telão (ou quem apresenta o evento) ganha tela própria (docs/65 §5.5)', () => {
    const LOGO = 'https://firebasestorage.googleapis.com/v0/b/x/o/uploads%2Fu%2Fpatrocinio%2Fa.png';
    const tournament = { sponsors: [
      { id: 'a', name: 'Alfa', screen_url: LOGO }, { id: 'b', name: 'Beta', presents: 'event', logo_url: LOGO }, { id: 'c', name: 'Gama', logo_url: LOGO },
    ] };
    const telas = buildTournamentTelaoSlides({ tournament, modalities: [] }).filter((s) => s.kind === 'patrocinio');
    expect(telas.map((s) => s.sponsor.name)).toEqual(['Alfa', 'Beta']);
  });
});
