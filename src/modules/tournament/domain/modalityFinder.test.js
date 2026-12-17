import { describe, expect, it } from 'vitest';
import {
  FIT, activeFilterCount, applyFinder, buildFacets, facetValues, finderStateFromParams, finderStateToParams,
  groupModalities, matchesSearch, modalityFit, normalizeSearch, sortModalities, finderStatsFrom, pairFit, profileFromPublic,
} from './modalityFinder.js';

describe('finderStatsFrom', () => {
  const regs = [
    { modality_id: 'a', status: 'confirmed', user_id: 'u1' },
    { modality_id: 'a', status: 'confirmed', user_id: 'u2' },
    { modality_id: 'b', status: 'cancelled', user_id: 'u1' },
  ];
  it('conta as vagas e acha as minhas numa lista só', () => {
    const s = finderStatsFrom([{ id: 'a', max_entries: 2 }, { id: 'b', max_entries: 8 }], regs, 'u1');
    expect(s.a).toMatchObject({ mine: true, occupied: 2, max: 2, full: true });
    expect(s.b.occupied).toBe(0);
  });
  it('inscrições que falharam não viram números', () => {
    expect(finderStatsFrom([{ id: 'a' }], regs, 'u1', true)).toEqual({});
  });
});

const M = [
  { id: 'a', name: 'Masculino 3.5', format: 'doubles', gender_category: 'male', age_category: 'open', skill_level: '3.500-3.999', entry_fee_cents: 8000, play_date: '2027-01-10' },
  { id: 'b', name: 'Feminino 50+', format: 'doubles', gender_category: 'female', age_category: '50plus', skill_level: 'open', entry_fee_cents: 0, play_date: '2027-01-09' },
  { id: 'c', name: 'Mistas Iniciante', format: 'doubles', gender_category: 'mixed', age_category: 'open', skill_level: 'beginner', entry_fee_cents: 5000 },
  { id: 'd', name: 'Simples Aberto', format: 'singles', gender_category: 'open', age_category: 'u19', entry_fee_cents: 3000, play_date: '2027-01-10' },
];
const stats = { a: { mine: true, full: false, max: 16, occupied: 4 }, b: { full: true, max: 8, occupied: 8 }, c: { full: false, unlimited: true }, d: { full: false, max: 8, occupied: 7 } };
const ctx = { stats };

describe('busca', () => {
  it('ignora acento e caixa, e cada palavra precisa aparecer', () => {
    expect(normalizeSearch('Mistás')).toBe('mistas');
    expect(matchesSearch(M[2], 'mistas inic', ctx)).toBe(true);
    expect(matchesSearch(M[2], 'mistas avançado', ctx)).toBe(false);
  });
  it('acha pelo nome do filtro, não só pelo nome da modalidade', () => {
    expect(applyFinder(M, { q: 'simples' }, ctx).map((m) => m.id)).toEqual(['d']);
  });
});

describe('filtros', () => {
  it('OU dentro do filtro, E entre filtros', () => {
    expect(applyFinder(M, { filters: { categoria: ['male', 'female'] } }, ctx).map((m) => m.id)).toEqual(['a', 'b']);
    expect(applyFinder(M, { filters: { categoria: ['male', 'female'], valor: ['gratuita'] } }, ctx).map((m) => m.id)).toEqual(['b']);
  });
  it('situação vem dos números da tela', () => {
    expect(applyFinder(M, { filters: { situacao: ['minhas'] } }, ctx).map((m) => m.id)).toEqual(['a']);
    expect(applyFinder(M, { filters: { situacao: ['lotada'] } }, ctx).map((m) => m.id)).toEqual(['b']);
  });
  it('a contagem de uma opção considera os OUTROS filtros, não o dela', () => {
    const facets = buildFacets(M, { filters: { categoria: ['male'], valor: ['paga'] } }, ctx);
    const cat = facets.find((f) => f.id === 'categoria');
    // pagas: a (male), c (mixed), d (open)
    expect(cat.options.find((o) => o.key === 'male')).toMatchObject({ count: 1, selected: true });
    expect(cat.options.find((o) => o.key === 'female').count).toBe(0);
    expect(cat.options.map((o) => o.key)).toEqual(['male', 'female', 'mixed', 'open']);
  });
  it('filtro em que todas são iguais não aparece', () => {
    const iguais = M.map((m) => ({ ...m, entry_fee_cents: 1000 }));
    expect(buildFacets(iguais, {}, ctx).some((f) => f.id === 'valor')).toBe(false);
  });
  it('faixa etária em ordem: Open, Sub-19, 50+', () => {
    const idade = buildFacets(M, {}, ctx).find((f) => f.id === 'idade');
    expect(idade.options.map((o) => o.key)).toEqual(['open', 'u19', '50plus']);
  });
  it('conta filtros ligados', () => {
    expect(activeFilterCount({})).toBe(0);
    expect(activeFilterCount({ categoria: ['male', 'female'], valor: ['paga'] })).toBe(3);
  });
});

describe('serve para você (régua da inscrição)', () => {
  const homem = { birth_date: '1990-05-01', competition_gender: 'male', dupr_rating: 3.7 };
  it('serve, barra pela categoria e não sabe sem o dado', () => {
    expect(modalityFit(M[0], homem).status).toBe(FIT.FITS);
    expect(modalityFit(M[1], homem).status).toBe(FIT.BLOCKED);
    expect(modalityFit(M[0], { birth_date: '1990-05-01' }).status).toBe(FIT.UNKNOWN);
    expect(modalityFit(M[0], null)).toBe(null);
  });
  it('nível: categoria acima avisa, abaixo barra (só se joga para cima)', () => {
    expect(modalityFit(M[0], { ...homem, dupr_rating: 3.2 }).status).toBe(FIT.WARN);
    expect(modalityFit(M[0], { ...homem, dupr_rating: 4.6 }).status).toBe(FIT.BLOCKED);
  });
  it('"para você" esconde só o que barra', () => {
    const fitOf = (m) => modalityFit(m, { ...homem, dupr_rating: 2.2 });
    expect(applyFinder(M, { forPerson: true }, { ...ctx, fitOf }).map((m) => m.id)).toEqual(['a', 'c']);
  });
});

describe('agrupar e ordenar', () => {
  it('agrupa por categoria na ordem natural; outro esporte vem depois', () => {
    expect(groupModalities(M, 'categoria', ctx).map((g) => g.key)).toEqual(['|male', '|female', '|mixed', '|open']);
    const comPadel = [...M, { id: 'p', name: 'Padel', sport: 'padel', gender_category: 'male' }];
    const g = groupModalities(comPadel, 'categoria', { ...ctx, multiSport: true });
    expect(g.at(-1).items.map((m) => m.id)).toEqual(['p']);
  });
  it('sem grupos é uma lista só', () => {
    expect(groupModalities(M, 'nenhum', ctx)).toHaveLength(1);
  });
  it('ordena por vagas, data e valor sem mexer na lista', () => {
    expect(sortModalities(M, 'vagas', ctx).map((m) => m.id)).toEqual(['c', 'a', 'd', 'b']);
    expect(sortModalities(M, 'data', ctx).map((m) => m.id)).toEqual(['b', 'a', 'd', 'c']);
    expect(sortModalities(M, 'valor', ctx).map((m) => m.id)).toEqual(['b', 'd', 'c', 'a']);
    expect(M.map((m) => m.id)).toEqual(['a', 'b', 'c', 'd']);
  });
  it('dia sem data é "a definir" e fica por último', () => {
    expect(facetValues('dia', M[2], ctx)[0].key).toBe('sem-data');
  });
});

describe('endereço', () => {
  it('vai e volta sem perder os outros parâmetros', () => {
    const state = { q: 'mista', filters: { categoria: ['female', 'mixed'] }, forPerson: true };
    const p = finderStateToParams(state, new URLSearchParams('aba=x'));
    expect(p.get('aba')).toBe('x');
    expect(finderStateFromParams(p)).toEqual(state);
    const limpo = finderStateToParams({ q: '', filters: {}, forPerson: false }, p);
    expect(limpo.toString()).toBe('aba=x');
  });
});

describe('para outra pessoa e com a minha dupla', () => {
  const homem = { birth_date: '1990-05-01', competition_gender: 'male', dupr_rating: 3.7 };
  const ela = profileFromPublic({ age: 55, competition_gender: 'female', dupr_rating: 3.6, email: 'x@y' });
  it('o perfil público leva só o que a régua usa, e a idade calculada vale', () => {
    expect(ela).not.toHaveProperty('email');
    expect(modalityFit(M[1], ela).status).toBe(FIT.FITS);
    expect(modalityFit(M[1], profileFromPublic({ age: 40, competition_gender: 'female' })).status).toBe(FIT.BLOCKED);
    expect(modalityFit(M[1], profileFromPublic({ competition_gender: 'female' })).status).toBe(FIT.UNKNOWN);
    expect(profileFromPublic(null)).toBe(null);
  });
  it('a dupla: misto pede um homem e uma mulher, simples não é juntos, vale o pior', () => {
    expect(pairFit({ ...M[2], skill_level: 'open' }, homem, ela).status).toBe(FIT.FITS);
    expect(pairFit(M[2], homem, { ...homem }).status).toBe(FIT.BLOCKED);
    expect(pairFit({ ...M[2], skill_level: 'open' }, homem, { age: 30 }).status).toBe(FIT.UNKNOWN);
    expect(pairFit(M[3], homem, ela).status).toBe(FIT.BLOCKED);
    expect(pairFit(M[0], homem, ela).status).toBe(FIT.BLOCKED);
  });
  it('o endereço guarda a pessoa e a dupla', () => {
    for (const para of ['eu', 'abc123', 'dupla-abc123']) {
      const st = finderStateFromParams(new URLSearchParams(`para=${para}`));
      expect(finderStateToParams(st, new URLSearchParams()).get('para')).toBe(para);
    }
    expect(finderStateFromParams(new URLSearchParams('para=abc123')).person).toEqual({ kind: 'other', uid: 'abc123' });
    expect(finderStateFromParams(new URLSearchParams('para=a/b')).forPerson).toBe(false);
  });
});
