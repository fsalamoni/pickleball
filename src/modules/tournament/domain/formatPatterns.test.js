import { describe, it, expect } from 'vitest';
import {
  FACTORY_PATTERNS, MINIMUM_ACTION, PATTERN_KIND,
  normalizePattern, normalizePatterns, validatePattern, bandFor, patternOutcome,
  simulatePattern, patternApplies, patternsFor, platformPatterns, buildFormatRule,
  formatRuleOutcome, modalityKind, bandLabel, describeStages, withNextVersion,
  followPatch, followedBand, publicPatternsOf, factoryPatternsByStages, patternByStages,
  defaultPatternOf, defaultRuleFor, defaultFollowPatch, defaultCoverage, followsTournamentDefault,
  americanoGaps, withAmericanoGapsCovered,
} from './formatPatterns.js';
import { americanoComplementOf, complementApplies } from './americanoExceptions.js';
import { TOURNAMENT_STAGE_TYPE as T, PHASE_DIVISION_MODE } from './constants.js';
import { toStageBuilt } from './stageBuilderEdit.js';
import { isStageBuilt } from './stageBuilderConfig.js';

const rr = { type: T.ROUND_ROBIN, division_mode: PHASE_DIVISION_MODE.SINGLE };
const base = (extra = {}) => normalizePattern({
  id: 'x', name: 'Meu padrão',
  minimum: { count: 4, action: MINIMUM_ACTION.MERGE },
  bands: [{ from: 4, to: 5, stages: [rr] }, { from: 6, to: 7, stages: [{ type: T.GROUPS, division_mode: PHASE_DIVISION_MODE.GROUP_COUNT, group_count: 2 }, { type: T.KNOCKOUT }] }],
  ...extra,
});

describe('padrões de fábrica', () => {
  it('todos são válidos e têm id único', () => {
    FACTORY_PATTERNS.forEach((p) => expect(validatePattern(p).errors).toEqual([]));
    expect(new Set(FACTORY_PATTERNS.map((p) => p.id)).size).toBe(FACTORY_PATTERNS.length);
  });

  it('o padrão cobre de 4 em diante sem buraco', () => {
    const p = FACTORY_PATTERNS.find((x) => x.id === 'pr_padrao');
    simulatePattern(p, { from: 4, to: 60 }).forEach((o) => expect(o.kind).toBe('band'));
    expect(patternOutcome(p, 3).kind).toBe('below');
  });

  it('o Americano cobre 6, 7 e 11 com o jogo de complemento (e só eles)', () => {
    const p = FACTORY_PATTERNS.find((x) => x.id === 'pr_americano');
    const saidas = simulatePattern(p, { from: 4, to: 40 });
    expect(saidas.filter((o) => o.kind === 'open')).toEqual([]);
    const comExcecao = saidas.filter((o) => americanoComplementOf(o.stages[0])).map((o) => o.count);
    expect(comExcecao).toEqual([6, 7, 11]);
    expect(americanoGaps(p)).toEqual([]);
    // Em toda faixa, a exceção só VALE onde o número não fecha.
    saidas.forEach((o) => {
      const vale = complementApplies(o.stages[0], [o.count]);
      expect(vale === true).toBe([6, 7, 11].includes(o.count));
    });
  });

  it('cobre os buracos de um padrão de Americano copiando a faixa de baixo com a exceção', () => {
    const am = { type: T.AMERICANO, division_mode: PHASE_DIVISION_MODE.SINGLE };
    const et = { type: T.AMERICANO_ETAPAS, max_per_group: 4, etapa_count: 3 };
    const p = normalizePattern({ name: 'Meu', applies: { kinds: ['singles'] }, minimum: { count: 4 }, bands: [
      { from: 4, to: 5, stages: [am] }, { from: 8, to: 10, stages: [et] }, { from: 12, to: 20, stages: [et] },
    ] });
    expect(americanoGaps(p)).toEqual([6, 7, 11]);
    const c = withAmericanoGapsCovered(p);
    expect(c.bands.map((b) => [b.from, b.to])).toEqual([[4, 5], [6, 7], [8, 10], [11, 11], [12, 20]]);
    expect(c.bands[1].stages[0].type).toBe(T.AMERICANO);
    expect(c.bands[3].stages[0].type).toBe(T.AMERICANO_ETAPAS);
    expect(americanoComplementOf(c.bands[1].stages[0])).toMatchObject({ opponents: 'worst', count: 'drop_worst' });
    expect(validatePattern(c).errors).toEqual([]);
    expect(americanoGaps(c)).toEqual([]);
    // Padrão sem Americano: nada a cobrir.
    const rr = normalizePattern({ name: 'X', bands: [{ from: 2, to: 4, stages: [{ type: T.ROUND_ROBIN }] }, { from: 8, to: 9, stages: [{ type: T.ROUND_ROBIN }] }] });
    expect(americanoGaps(rr)).toEqual([]);
  });
});

describe('normalização', () => {
  it('ordena faixas, limita textos e corrige números', () => {
    const p = normalizePattern({ name: '  A  ', bands: [{ from: 8, to: 3, stages: [rr] }, { from: 1, to: 2, stages: [rr] }] });
    expect(p.name).toBe('A');
    expect(p.bands.map((b) => [b.from, b.to])).toEqual([[2, 2], [8, 8]]);
    expect(p.applies.kinds).toEqual([PATTERN_KIND.DOUBLES]);
    expect(p.minimum).toEqual({ count: 2, action: MINIMUM_ACTION.ASK, auto: false });
  });

  it('"fazer sozinho" só vale para cancelar ou juntar', () => {
    expect(normalizePattern({ minimum: { action: 'keep', auto: true } }).minimum.auto).toBe(false);
    expect(normalizePattern({ minimum: { action: 'merge', auto: true } }).minimum.auto).toBe(true);
  });

  it('campos em aberto ficam null', () => {
    expect(normalizePattern({}).defaults).toEqual({ max_entries: null, entry_fee_cents: null, court_count: null, dupr_submit: null, notes: null });
    expect(normalizePattern({ defaults: { entry_fee_cents: '3550', max_entries: 16 } }).defaults).toMatchObject({ entry_fee_cents: 3550, max_entries: 16 });
    expect(normalizePattern({ defaults: { entry_fee_cents: 0 } }).defaults.entry_fee_cents).toBe(0);
  });

  it('a lista descarta sem id e repetidos', () => {
    expect(normalizePatterns([{ id: 'a' }, { id: 'a' }, {}, { id: 'b' }]).map((p) => p.id)).toEqual(['a', 'b']);
  });
});

describe('validação', () => {
  it('sobreposição é erro, buraco é aviso', () => {
    const sob = validatePattern(base({ bands: [{ from: 4, to: 6, stages: [rr] }, { from: 6, to: 8, stages: [rr] }] }));
    expect(sob.valid).toBe(false);
    const buraco = validatePattern(base({ bands: [{ from: 4, to: 5, stages: [rr] }, { from: 8, to: 9, stages: [rr] }] }));
    expect(buraco.valid).toBe(true);
    expect(buraco.warnings.join(' ')).toMatch(/6 a 7/);
  });

  it('grupo pequeno demais na faixa é erro', () => {
    const r = validatePattern(base({ bands: [{ from: 4, to: 8, stages: [{ type: T.GROUPS, division_mode: PHASE_DIVISION_MODE.GROUP_COUNT, group_count: 2 }, { type: T.KNOCKOUT }] }] }));
    expect(r.valid).toBe(false);
  });

  it('Americano em duplas é recusado; em simples só onde fecha', () => {
    const am = { type: T.AMERICANO, division_mode: PHASE_DIVISION_MODE.SINGLE };
    expect(validatePattern(base({ bands: [{ from: 4, to: 5, stages: [am] }] })).valid).toBe(false);
    expect(validatePattern(base({ applies: { kinds: ['singles'] }, bands: [{ from: 4, to: 5, stages: [am] }] })).valid).toBe(true);
    expect(validatePattern(base({ applies: { kinds: ['singles'] }, bands: [{ from: 4, to: 6, stages: [am] }] })).valid).toBe(false);
  });

  it('lista de nomes e grupos à mão só onde cabem', () => {
    const lista = { ...rr, direct_entry: { mode: 'manual', ids: ['a'] } };
    expect(validatePattern(base({ bands: [{ from: 4, to: 5, stages: [rr, lista] }] })).valid).toBe(false);
    const mao = { type: T.GROUPS, custom_group_sizes: [4, 3] };
    expect(validatePattern(base({ bands: [{ from: 7, to: 8, stages: [mao, { type: T.KNOCKOUT }] }] })).valid).toBe(false);
    expect(validatePattern(base({ bands: [{ from: 7, to: 7, stages: [mao, { type: T.KNOCKOUT }] }] })).valid).toBe(true);
    expect(validatePattern(base({ bands: [{ from: 8, to: 8, stages: [mao, { type: T.KNOCKOUT }] }] })).valid).toBe(false);
  });

  it('sem nome é erro', () => {
    expect(validatePattern(base({ name: '' })).valid).toBe(false);
  });
});

describe('faixa e resultado', () => {
  it('bandFor e patternOutcome', () => {
    const p = base();
    expect(bandFor(p, 5).from).toBe(4);
    expect(patternOutcome(p, 3)).toMatchObject({ kind: 'below', action: MINIMUM_ACTION.MERGE });
    expect(patternOutcome(p, 6)).toMatchObject({ kind: 'band', index: 1 });
    expect(patternOutcome(p, 9).kind).toBe('open');
  });

  it('faixa sem teto vale para qualquer número acima', () => {
    const p = base({ bands: [{ from: 4, to: null, stages: [rr] }] });
    expect(patternOutcome(p, 400).kind).toBe('band');
  });
});

describe('a que modalidade serve', () => {
  it('tipo e esporte', () => {
    expect(modalityKind({ format: 'singles' })).toBe('singles');
    expect(modalityKind({ format: 'doubles', team_config: {} })).toBe('team');
    const p = base({ applies: { kinds: ['doubles'], sport: 'pickleball' } });
    expect(patternApplies(p, { format: 'doubles' })).toBe(true);
    expect(patternApplies(p, { format: 'doubles', sport: 'padel' })).toBe(false);
    expect(patternApplies(p, { format: 'singles' })).toBe(false);
    expect(patternsFor(FACTORY_PATTERNS, { format: 'doubles', team_config: { x: 1 } }).map((x) => x.id)).toEqual(['pr_equipes']);
  });
});

describe('plataforma e fotografia', () => {
  it('sem documento valem os de fábrica; lista vazia é escolha', () => {
    expect(platformPatterns(undefined)).toBe(FACTORY_PATTERNS);
    expect(platformPatterns({})).toBe(FACTORY_PATTERNS);
    expect(platformPatterns({ patterns: [] })).toEqual([]);
  });

  it('a fotografia não muda com o padrão', () => {
    const p = base();
    const rule = buildFormatRule({ origin: 'tournament', pattern: p });
    p.bands[0].stages = [];
    expect(rule).toMatchObject({ origin: 'tournament', pattern_id: 'x', version: 1, name: 'Meu padrão' });
    expect(formatRuleOutcome(rule, 4).stages[0].type).toBe(T.ROUND_ROBIN);
    expect(formatRuleOutcome(null, 4).kind).toBe('open');
  });
});

describe('textos e versão', () => {
  it('nome da faixa e fases numa linha', () => {
    expect(bandLabel({ from: 6, to: 7 })).toBe('Faixa 6 a 7');
    expect(bandLabel({ from: 8, to: 8 })).toBe('Faixa 8');
    expect(bandLabel({ from: 25, to: null })).toBe('Faixa 25 ou mais');
    const linha = describeStages(base().bands[1].stages, 7);
    expect(linha).toContain('2 grupos');
    expect(linha).toContain('passam 2 por grupo');
    expect(linha).toContain('→');
  });

  it('a versão sobe só quando algo muda', () => {
    const p = base();
    expect(withNextVersion(p, { ...p }).version).toBe(1);
    expect(withNextVersion(p, { ...p, name: 'Outro' }).version).toBe(2);
  });
});

describe('a modalidade que segue o padrão', () => {
  const p = base();
  const regra = buildFormatRule({ origin: 'tournament', pattern: p });

  it('troca as fases quando o número de inscritos muda de faixa', () => {
    const m = { format_rule: regra, stages: p.bands[0].stages };
    expect(followPatch(m, 5)).toBeNull();
    expect(followPatch(m, 7).stages).toEqual(p.bands[1].stages);
  });

  it('abaixo do mínimo, fora das faixas ou sem padrão: não mexe', () => {
    const m = { format_rule: regra, stages: [] };
    expect(followPatch(m, 2)).toBeNull();
    expect(followPatch(m, 30)).toBeNull();
    expect(followPatch({ stages: [] }, 5)).toBeNull();
  });

  it('a ordem das chaves gravadas não conta como mudança', () => {
    const invertida = p.bands[0].stages.map((s) => Object.fromEntries(Object.entries(s).reverse()));
    expect(followPatch({ format_rule: regra, stages: invertida }, 4)).toBeNull();
  });

  it('a faixa de partida: a do número atual, a primeira abaixo do mínimo, nenhuma fora', () => {
    expect(followedBand(p, 6).from).toBe(6);
    expect(followedBand(p, 0).from).toBe(4);
    expect(followedBand(p, 40)).toBeNull();
  });
});

describe('publicPatternsOf (Regras do torneio)', () => {
  it('mostra os públicos do torneio e os que uma modalidade segue com a cópia pública', () => {
    const pub = { id: 'a', name: 'Clube', public: true, bands: [] };
    const priv = { id: 'b', name: 'Interno', public: false, bands: [] };
    const plat = { id: 'p', name: 'Padrão PickleRush', public: true, bands: [] };
    const out = publicPatternsOf({ format_patterns: [pub, priv] }, [
      { name: 'Duplas 4.0', format_rule: { origin: 'tournament', pattern_id: 'a', snapshot: pub } },
      { name: 'Duplas 3.0', format_rule: { origin: 'tournament', pattern_id: 'b', snapshot: priv } },
      { name: 'Mista', format_rule: { origin: 'platform', pattern_id: 'p', snapshot: plat } },
      { name: 'À mão' },
    ]);
    expect(out.map((o) => [o.key, o.modalities])).toEqual([
      ['tournament:a', ['Duplas 4.0']],
      ['platform:p', ['Mista']],
    ]);
  });

  it('sem nada público, nada a mostrar', () => {
    expect(publicPatternsOf({}, [])).toEqual([]);
  });
});

describe('padrão montado por etapas (docs/26 §32)', () => {
  const grupos = { type: T.GROUPS, division_mode: PHASE_DIVISION_MODE.GROUP_COUNT, group_count: 2, qualifiers_per_group: 2 };
  const montado = () => toStageBuilt([grupos, { type: T.KNOCKOUT }], { expected: 8 });

  it('aceita a chave montada e a descreve pelo nome das rodadas', () => {
    const p = base({ bands: [{ from: 8, to: 8, stages: montado() }] });
    expect(validatePattern(p).errors).toEqual([]);
    const linha = describeStages(p.bands[0].stages, 8);
    expect(linha).toContain('Final');
    expect(linha).not.toContain('passam');
  });

  it('recusa lado escolhido a dedo e ligação quebrada', () => {
    const s = montado();
    const ko = s.findIndex((x) => x.type === 'knockout_round');
    const troca = (lado) => s.map((x, i) => (i === ko ? { ...x, slots: [{ ...x.slots[0], a: lado }, ...x.slots.slice(1)] } : x));
    expect(validatePattern(base({ bands: [{ from: 8, to: 8, stages: troca({ kind: 'pick', id: null }) }] })).valid).toBe(false);
    expect(validatePattern(base({ bands: [{ from: 8, to: 8, stages: troca({ kind: 'winner', stage: ko + 3, game: 1 }) }] })).valid).toBe(false);
  });
});

describe('padrões de fábrica montados por etapas (docs/26 §32, parte 5)', () => {
  const porEtapas = factoryPatternsByStages();

  it('mesmos ids e faixas; TODA faixa vira fase com etapas, e segue válida', () => {
    expect(porEtapas.map((p) => p.id)).toEqual(FACTORY_PATTERNS.map((p) => p.id));
    porEtapas.forEach((p, i) => {
      expect(validatePattern(p).valid).toBe(true);
      p.bands.forEach((b, j) => {
        const antes = FACTORY_PATTERNS[i].bands[j];
        expect([b.from, b.to]).toEqual([antes.from, antes.to]);
        expect(isStageBuilt(b.stages)).toBe(true);
        const tinhaChave = antes.stages.some((s) => s.type === T.KNOCKOUT);
        if (!tinhaChave) expect(b.stages.map((s) => s.type)).toEqual(antes.stages.map((s) => s.type));
      });
    });
  });

  it('padrão gravado no formato antigo abre por etapas; o já montado fica igual', () => {
    const antigo = FACTORY_PATTERNS.find((p) => p.id === 'pr_padrao');
    const aberto = patternByStages(antigo);
    expect(aberto.bands.every((b) => isStageBuilt(b.stages))).toBe(true);
    expect(validatePattern(aberto).valid).toBe(true);
    expect(patternByStages(aberto).bands).toEqual(aberto.bands);
  });

  it('7 a 10 em dois grupos: semifinal cruzada, final e 3º lugar', () => {
    const b = porEtapas.find((p) => p.id === 'pr_padrao').bands.find((x) => x.from === 7);
    const ko = b.stages.filter((s) => s.type === 'knockout_round');
    expect(ko.map((s) => s.slots.length)).toEqual([2, 2]);
    expect(ko[1].slots.some((x) => x.final) && ko[1].slots.some((x) => x.third_place)).toBe(true);
  });

  it('a plataforma só troca os de fábrica com a montagem ligada', () => {
    expect(platformPatterns(null)).toBe(FACTORY_PATTERNS);
    expect(platformPatterns(null, { stageBuilder: true })[0].bands).toEqual(porEtapas[0].bands);
    expect(platformPatterns({ patterns: [] }, { stageBuilder: true })).toEqual([]);
  });
});

describe('padrão do torneio (docs/26 §21.8)', () => {
  const p1 = base({ id: 'p1', name: 'Padrão A', applies: { kinds: [PATTERN_KIND.DOUBLES] } });
  const torneio = { format_patterns: [p1], format_default: { origin: 'tournament', pattern_id: 'p1' } };

  it('acha o padrão do torneio ou da plataforma; sumido ou sem lista = null', () => {
    expect(defaultPatternOf(torneio).pattern.name).toBe('Padrão A');
    expect(defaultPatternOf({ format_default: { origin: 'platform', pattern_id: 'p1' } }, [p1]).origin).toBe('platform');
    expect(defaultPatternOf({ format_default: { origin: 'platform', pattern_id: 'p1' } }, null)).toBeNull();
    expect(defaultPatternOf({ format_patterns: [p1], format_default: { origin: 'tournament', pattern_id: 'nao' } })).toBeNull();
    expect(defaultPatternOf({})).toBeNull();
  });

  it('seguir traz as fases da faixa; deixar de seguir só tira a marca; nada a mudar = null', () => {
    const def = defaultPatternOf(torneio);
    const m = { id: 'm', name: 'Dupla', format: 'doubles', stages: [] };
    const seguir = defaultFollowPatch(m, def, true, 6);
    expect(seguir.format_rule).toMatchObject({ from_tournament: true, pattern_id: 'p1' });
    expect(seguir.stages).toHaveLength(2);
    const seguindo = { ...m, ...seguir };
    expect(followsTournamentDefault(seguindo)).toBe(true);
    expect(defaultFollowPatch(seguindo, def, true, 6)).toBeNull();
    expect(defaultFollowPatch(seguindo, def, false, 6)).toEqual({ format_rule: null });
    expect(defaultFollowPatch(m, def, false, 6)).toBeNull();
    // Versão nova do padrão: quem segue recebe a nova.
    const novo = { origin: 'tournament', pattern: { ...def.pattern, version: def.pattern.version + 1 } };
    expect(defaultFollowPatch(seguindo, novo, true, 6).format_rule.version).toBe(def.pattern.version + 1);
    // Padrão de duplas não serve para simples.
    expect(defaultRuleFor(def, { format: 'singles' })).toBeNull();
    expect(defaultFollowPatch({ format: 'singles' }, def, true, 6)).toBeNull();
    // Seguia o padrão anterior e o novo não serve: passa a formato específico.
    expect(defaultFollowPatch({ format: 'singles', format_rule: { from_tournament: true } }, def, true, 6)).toEqual({ format_rule: null });
  });

  it('quem segue e quem tem formato próprio', () => {
    const lista = [{ name: 'A', format_rule: { from_tournament: true } }, { name: 'B', format_rule: { pattern_id: 'x' } }, { name: 'C' }];
    expect(defaultCoverage(lista)).toEqual({ following: ['A'], own: ['B', 'C'] });
  });

  it('o regulamento vê o padrão que uma modalidade segue mesmo não público', () => {
    const m = { name: 'Dupla', format_rule: buildFormatRule({ origin: 'tournament', pattern: { ...p1, public: false } }) };
    expect(publicPatternsOf({}, [m])).toHaveLength(0);
    expect(publicPatternsOf({}, [m], { includeUsed: true })[0].modalities).toEqual(['Dupla']);
  });
});
