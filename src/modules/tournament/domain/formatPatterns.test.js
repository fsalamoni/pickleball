import { describe, it, expect } from 'vitest';
import {
  FACTORY_PATTERNS, MINIMUM_ACTION, PATTERN_KIND,
  normalizePattern, normalizePatterns, validatePattern, bandFor, patternOutcome,
  simulatePattern, patternApplies, patternsFor, platformPatterns, buildFormatRule,
  formatRuleOutcome, modalityKind, bandLabel, describeStages, withNextVersion,
  followPatch, followedBand, publicPatternsOf, factoryPatternsByStages, patternByStages,
} from './formatPatterns.js';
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

  it('o Americano deixa em aberto só onde não fecha', () => {
    const p = FACTORY_PATTERNS.find((x) => x.id === 'pr_americano');
    const abertos = simulatePattern(p, { from: 4, to: 20 }).filter((o) => o.kind === 'open').map((o) => o.count);
    expect(abertos).toEqual([6, 7, 11]);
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
