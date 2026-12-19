import { describe, it, expect } from 'vitest';
import {
  regulationDrift,
  buildRegulation, regulationText, fingerprintOf, dayRulesOf, DAY_RULES_DEFAULTS, REGULATION_SECTIONS,
} from './regulation.js';

const torneio = (extra = {}) => ({
  id: 't1', name: 'Open de Verão', status: 'registrations_open', visibility: 'public',
  starts_at: '2027-01-16', ends_at: '2027-01-17', venue: 'Arena Sol', city: 'Porto Alegre', state: 'RS',
  registration_opens_ms: Date.UTC(2026, 11, 1, 12), registration_closes_ms: Date.UTC(2027, 0, 10, 23),
  tiebreak_order: ['wins', 'head_to_head', 'balance'],
  ...extra,
});
const modalidade = (extra = {}) => ({
  id: 'm1', name: 'Duplas Masculinas 3.5', format: 'doubles', gender: 'male', max_entries: 16, entry_fee_cents: 8000,
  stages: [{ type: 'groups', division_mode: 'group_count', group_count: 2, qualifiers_per_group: 2 }, { type: 'knockout' }],
  ...extra,
});
const ids = (r) => r.sections.map((s) => s.id);
const texto = (r, id) => JSON.stringify(r.sections.find((s) => s.id === id)?.blocks || null);

describe('buildRegulation', () => {
  it('gera as seções na ordem do regulamento, com título e impressão', () => {
    const r = buildRegulation({ tournament: torneio(), modalities: [modalidade()] });
    const ordem = REGULATION_SECTIONS.map((s) => s.id).filter((id) => ids(r).includes(id));
    expect(ids(r)).toEqual(ordem);
    expect(ids(r)).toEqual(expect.arrayContaining(['apresentacao', 'regras', 'modalidades', 'valores', 'formato', 'desempate', 'horarios', 'alteracoes']));
    r.sections.forEach((s) => {
      expect(s.title).toBeTruthy();
      expect(s.fingerprint).toMatch(/^[0-9a-f]{8}$/);
      expect(s.blocks.length).toBeGreaterThan(0);
    });
  });

  it('seção sem dado não aparece: premiação, antidopagem, exceções, mínimo', () => {
    const r = buildRegulation({ tournament: torneio(), modalities: [modalidade()] });
    ['premiacao', 'antidopagem', 'excecoes', 'minimo'].forEach((id) => expect(ids(r)).not.toContain(id));
  });

  it('modalidade cancelada sai da tabela e aparece no mínimo', () => {
    const r = buildRegulation({
      tournament: torneio(),
      modalities: [modalidade(), modalidade({ id: 'm2', name: 'Simples 4.0', closed: { kind: 'cancelled' } })],
    });
    expect(texto(r, 'modalidades')).not.toContain('Simples 4.0');
    expect(texto(r, 'minimo')).toContain('Simples 4.0');
  });

  it('o mínimo com junção diz para onde vai', () => {
    const r = buildRegulation({
      tournament: torneio(),
      modalities: [
        modalidade({ minimum_plan: { count: 4, action: 'merge', targets: ['m2'] } }),
        modalidade({ id: 'm2', name: 'Duplas Masculinas 4.0' }),
      ],
    });
    expect(texto(r, 'minimo')).toContain('Duplas Masculinas 4.0');
  });

  it('torneio chancelado ganha antidopagem, a federação e o filiado', () => {
    const r = buildRegulation({
      tournament: torneio({ federation_sanction: { status: 'approved', federation_name: 'FGP', requires_membership: true, tier_name: 'FGP 500' } }),
      modalities: [modalidade()],
    });
    expect(ids(r)).toContain('antidopagem');
    expect(texto(r, 'elegibilidade')).toContain('FGP');
    expect(texto(r, 'ranking')).toContain('FGP 500');
  });

  it('sacola por número de inscrições mostra a tabela e a devolução', () => {
    const r = buildRegulation({
      tournament: torneio({ bag: { on: true, mode: 'count', tiers: [10000, 7500, 5000], refund: 'credit', max_per_athlete: 3 } }),
      modalities: [modalidade()],
    });
    expect(texto(r, 'valores')).toContain('número de inscrições');
    expect(texto(r, 'desistencia')).toContain('crédito');
    expect(texto(r, 'inscricoes')).toContain('3');
  });

  it('sem valor nenhum, as inscrições são gratuitas', () => {
    const r = buildRegulation({ tournament: torneio(), modalities: [modalidade({ entry_fee_cents: 0 })] });
    expect(texto(r, 'valores')).toContain('gratuitas');
  });

  it('modalidades com as mesmas fases viram um bloco só', () => {
    const r = buildRegulation({ tournament: torneio(), modalities: [modalidade(), modalidade({ id: 'm2', name: 'Duplas Femininas 3.5', gender: 'female' })] });
    const formato = r.sections.find((s) => s.id === 'formato');
    expect(formato.blocks.filter((b) => b.kind === 'list')).toHaveLength(1);
  });

  it('premiação publicada aparece por modalidade', () => {
    const r = buildRegulation({
      tournament: torneio({ awards_public: [{ id: 'a', kind: 'money', name: '', modality_id: 'm1', place: '1', prize_cents: 50000 }] }),
      modalities: [modalidade()],
    });
    expect(texto(r, 'premiacao')).toContain('Duplas Masculinas 3.5');
  });

  it('regras do dia: o padrão por baixo e null cala a frase', () => {
    expect(dayRulesOf(null)).toEqual(DAY_RULES_DEFAULTS);
    const com = buildRegulation({ tournament: torneio(), modalities: [modalidade()] });
    const sem = buildRegulation({ tournament: torneio(), modalities: [modalidade()], dayRules: { wo_minutes: null } });
    expect(texto(com, 'horarios')).toContain('15');
    expect(texto(sem, 'horarios')).not.toContain('15 minutos');
    const h = (r) => r.sections.find((s) => s.id === 'horarios').fingerprint;
    expect(h(com)).not.toBe(h(sem));
  });

  it('a impressão muda só na seção cujo dado mudou', () => {
    const a = buildRegulation({ tournament: torneio(), modalities: [modalidade()] });
    const b = buildRegulation({ tournament: torneio({ tiebreak_order: ['wins', 'balance', 'head_to_head'] }), modalities: [modalidade()] });
    const mudou = a.sections.filter((s, i) => s.fingerprint !== b.sections[i].fingerprint).map((s) => s.id);
    expect(mudou).toEqual(['desempate']);
  });

  it('torneio privado não conta no ranking', () => {
    const r = buildRegulation({ tournament: torneio({ visibility: 'private' }), modalities: [modalidade()] });
    expect(texto(r, 'ranking')).toContain('privado');
  });

  it('sem modalidades, o regulamento ainda sai (sem as seções que dependem delas)', () => {
    const r = buildRegulation({ tournament: torneio(), modalities: [] });
    expect(ids(r)).toContain('apresentacao');
    expect(ids(r)).not.toContain('modalidades');
    expect(ids(r)).not.toContain('formato');
  });
});

describe('fingerprintOf e regulationText', () => {
  it('a ordem das chaves não muda a impressão', () => {
    expect(fingerprintOf({ a: 1, b: [1, 2] })).toBe(fingerprintOf({ b: [1, 2], a: 1 }));
    expect(fingerprintOf({ a: 1 })).not.toBe(fingerprintOf({ a: 2 }));
  });

  it('o texto corrido numera as seções', () => {
    const r = buildRegulation({ tournament: torneio(), modalities: [modalidade()] });
    const txt = regulationText({ title: 'Regulamento', sections: r.sections });
    expect(txt.startsWith('Regulamento')).toBe(true);
    expect(txt).toContain('1. Apresentação');
    expect(txt).toContain('• ');
  });
});

describe('regulationDrift', () => {
  it('compara a impressão publicada com a de agora, seção a seção', () => {
    const pub = { fingerprints: ['apresentacao:aa', 'desempate:bb', 'premiacao:cc'] };
    const agora = [{ id: 'apresentacao', fingerprint: 'aa' }, { id: 'desempate', fingerprint: 'zz' }, { id: 'local', fingerprint: 'dd' }];
    expect(regulationDrift(pub, agora).sort()).toEqual(['desempate', 'local', 'premiacao']);
    expect(regulationDrift(pub, [{ id: 'apresentacao', fingerprint: 'aa' }, { id: 'desempate', fingerprint: 'bb' }, { id: 'premiacao', fingerprint: 'cc' }])).toEqual([]);
  });
  it('regulamento próprio ou sem espelho não tem com o que comparar', () => {
    expect(regulationDrift({ fingerprints: [] }, [{ id: 'x', fingerprint: '1' }])).toEqual([]);
    expect(regulationDrift(null, [{ id: 'x', fingerprint: '1' }])).toEqual([]);
  });
  it('a mesma configuração gera a mesma impressão (o Painel não acusa à toa)', () => {
    const tournament = { name: 'Open', status: 'published' };
    const a = buildRegulation({ tournament, modalities: [] }).sections;
    const pub = { fingerprints: a.map((x) => `${x.id}:${x.fingerprint}`) };
    expect(regulationDrift(pub, buildRegulation({ tournament, modalities: [] }).sections)).toEqual([]);
    expect(regulationDrift(pub, buildRegulation({ tournament: { ...tournament, name: 'Outro' }, modalities: [] }).sections).length).toBeGreaterThan(0);
  });
});

describe('montagem por etapas no regulamento (docs/26 §32)', () => {
  // O exemplo do pedido: 3 grupos de 3; o 1º de A e o de B vão direto à
  // semifinal, o 1º de C e o melhor 2º disputam a outra vaga.
  const stages = [
    { type: 'groups', division_mode: 'group_count', group_count: 3, qualifiers_per_group: 1, phase_no: 1, phase_name: 'Classificatória' },
    { type: 'knockout_round', phase_no: 2, name: 'Quartas', slots: [{ a: { kind: 'group', stage: 0, group: 2, pos: 1 }, b: { kind: 'best', stage: 0, pos: 2, rank: 1 } }] },
    { type: 'knockout_round', phase_no: 2, name: 'Semifinal', slots: [
      { a: { kind: 'group', stage: 0, group: 0, pos: 1 }, b: { kind: 'winner', stage: 1, game: 1 } },
      { a: { kind: 'group', stage: 0, group: 1, pos: 1 }, b: { kind: 'group', stage: 0, group: 1, pos: 2 } },
    ] },
    { type: 'knockout_round', phase_no: 2, name: 'Final', slots: [{ a: { kind: 'winner', stage: 2, game: 1 }, b: { kind: 'winner', stage: 2, game: 2 }, final: true }] },
  ];
  const r = buildRegulation({ tournament: torneio(), modalities: [modalidade({ stages })] });
  const txt = texto(r, 'formato');

  it('descreve cada etapa com o nome da fase e jogo a jogo', () => {
    expect(txt).toContain('Fase 1 · Classificatória — Fase de grupos');
    expect(txt).toContain('Fase 2 — Semifinal');
    expect(txt).toContain('J1');
    expect(txt).toContain('(final)');
    expect(txt).toContain('Entram direto nesta etapa');
  });

  it('não repete "quem passa de fase" antes de um mata-mata montado à mão', () => {
    expect(txt).not.toContain('Quem passa de fase');
  });
});

describe('regulamento: padrão do torneio e formato específico (docs/26 §21.8)', () => {
  const padrao = { id: 'p1', name: 'Padrão Copa', applies: { kinds: ['doubles'] }, bands: [{ from: 4, to: null, stages: [{ type: 'round_robin' }] }] };
  const seguindo = modalidade({ id: 'm2', name: 'Duplas Mistas', format_rule: { origin: 'tournament', pattern_id: 'p1', version: 1, name: 'Padrão Copa', from_tournament: true, snapshot: padrao } });
  const r = buildRegulation({
    tournament: torneio({ format_patterns: [padrao], format_default: { origin: 'tournament', pattern_id: 'p1' } }),
    modalities: [modalidade(), seguindo],
  });
  const txt = texto(r, 'formato');

  it('diz qual é o padrão, quem o segue e quem tem formato próprio', () => {
    expect(txt).toContain('O formato padrão deste torneio é “Padrão Copa”');
    expect(txt).toContain('Seguem o padrão do torneio: Duplas Mistas');
    expect(txt).toContain('Têm formato específico, definido pela organização: Duplas Masculinas 3.5');
    // O padrão seguido aparece com a tabela, mesmo não público.
    expect(txt).toContain('o formato depende do número de inscritos');
  });

  it('o nome é o do padrão escolhido hoje, não o de uma modalidade que seguia outro', () => {
    const velho = modalidade({ id: 'm3', name: 'Simples', format_rule: { origin: 'tournament', pattern_id: 'p0', version: 1, name: 'Padrão antigo', from_tournament: true, snapshot: padrao } });
    const r2 = buildRegulation({
      tournament: torneio({ format_patterns: [padrao], format_default: { origin: 'tournament', pattern_id: 'p1' } }),
      modalities: [velho, seguindo],
    });
    expect(texto(r2, 'formato')).toContain('O formato padrão deste torneio é “Padrão Copa”');
  });

  it('o mínimo diz que juntar ou cancelar só depois do encerramento', () => {
    const m = buildRegulation({ tournament: torneio(), modalities: [modalidade({ minimum_plan: { count: 4, action: 'cancel' } })] });
    expect(texto(m, 'minimo')).toContain('só é decidido depois que as inscrições se encerram');
  });
});
