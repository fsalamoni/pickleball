import { describe, it, expect } from 'vitest';
import {
  evaluatePlayerEligibility,
  levelGap,
  registrationLevelGaps,
  evaluateMixedDoublesEligibility,
  evaluateRegistrationEligibility,
  allowedCompetitionGenders,
  athleteAllowedByGender,
  genderRegistrationErrors,
} from './eligibility.js';
import {
  AGE_CATEGORY,
  GENDER_CATEGORY,
  MODALITY_FORMAT,
  COMPETITION_GENDER,
  SKILL_LEVEL,
} from './constants.js';

function birthDateForAge(age) {
  const d = new Date();
  d.setFullYear(d.getFullYear() - age);
  // Garante que o aniversário já passou neste ano
  d.setMonth(0);
  d.setDate(1);
  return d.toISOString().slice(0, 10);
}

describe('eligibility', () => {
  describe('idade', () => {
    it('aceita Open para qualquer idade', () => {
      const m = { age_category: AGE_CATEGORY.OPEN, gender_category: GENDER_CATEGORY.OPEN };
      const r = evaluatePlayerEligibility(m, { birth_date: birthDateForAge(12) });
      expect(r.errors).toHaveLength(0);
    });

    it('Sub-19 aceita 18 anos e rejeita 19+', () => {
      const m = { age_category: AGE_CATEGORY.U19, gender_category: GENDER_CATEGORY.OPEN };
      expect(evaluatePlayerEligibility(m, { birth_date: birthDateForAge(18) }).errors).toHaveLength(0);
      expect(evaluatePlayerEligibility(m, { birth_date: birthDateForAge(19) }).errors.length).toBeGreaterThan(0);
    });

    it('35+ rejeita 34 e aceita 35', () => {
      const m = { age_category: AGE_CATEGORY.A35, gender_category: GENDER_CATEGORY.OPEN };
      expect(evaluatePlayerEligibility(m, { birth_date: birthDateForAge(34) }).errors.length).toBeGreaterThan(0);
      expect(evaluatePlayerEligibility(m, { birth_date: birthDateForAge(35) }).errors).toHaveLength(0);
    });

    it('60+ rejeita 50 e aceita 70', () => {
      const m = { age_category: AGE_CATEGORY.A60, gender_category: GENDER_CATEGORY.OPEN };
      expect(evaluatePlayerEligibility(m, { birth_date: birthDateForAge(50) }).errors.length).toBeGreaterThan(0);
      expect(evaluatePlayerEligibility(m, { birth_date: birthDateForAge(70) }).errors).toHaveLength(0);
    });

    it('pede data de nascimento quando categoria != Open', () => {
      const m = { age_category: AGE_CATEGORY.A50, gender_category: GENDER_CATEGORY.OPEN };
      const r = evaluatePlayerEligibility(m, {});
      expect(r.errors[0]).toMatch(/data de nascimento/i);
    });

    it('idade no ano (31/12): quem faz 35 até o fim do ano entra no 35+', () => {
      const ano = new Date().getFullYear();
      const m = { age_category: AGE_CATEGORY.A35, gender_category: GENDER_CATEGORY.OPEN };
      const perfil = { birth_date: `${ano - 35}-12-30` };
      // Na inscrição ainda tem 34 (o aniversário é em 30/12, depois de hoje na maior parte do ano).
      const hoje = new Date();
      if (hoje.getMonth() < 11 || hoje.getDate() < 30) {
        expect(evaluatePlayerEligibility(m, perfil).errors.length).toBeGreaterThan(0);
      }
      const torneio = { age_ref: 'dec31', starts_at: `${ano}-06-01` };
      expect(evaluatePlayerEligibility(m, perfil, { tournament: torneio }).errors).toHaveLength(0);
    });

    it('idade no ano (31/12): o Sub-19 recusa quem faz 19 até o fim do ano, dizendo a data', () => {
      const ano = new Date().getFullYear();
      const m = { age_category: AGE_CATEGORY.U19, gender_category: GENDER_CATEGORY.OPEN };
      const torneio = { age_ref: 'dec31', starts_at: `${ano}-06-01` };
      const r = evaluatePlayerEligibility(m, { birth_date: `${ano - 19}-12-30` }, { tournament: torneio });
      expect(r.errors[0]).toMatch(`31/12/${ano}`);
    });

    it('faixa própria do torneio usa a idade mínima e máxima gravadas', () => {
      const m = { age_category: 'custom', age_label: 'Master 55', age_min: 55, age_max: 64, gender_category: GENDER_CATEGORY.OPEN };
      expect(evaluatePlayerEligibility(m, { birth_date: birthDateForAge(54) }).errors[0]).toMatch('Master 55');
      expect(evaluatePlayerEligibility(m, { birth_date: birthDateForAge(60) }).errors).toHaveLength(0);
      expect(evaluatePlayerEligibility(m, { birth_date: birthDateForAge(65) }).errors.length).toBeGreaterThan(0);
    });
  });

  describe('gênero (single)', () => {
    it('Masculino exige competition_gender = male', () => {
      const m = { age_category: AGE_CATEGORY.OPEN, gender_category: GENDER_CATEGORY.MALE };
      expect(evaluatePlayerEligibility(m, { competition_gender: COMPETITION_GENDER.MALE }).errors).toHaveLength(0);
      expect(evaluatePlayerEligibility(m, { competition_gender: COMPETITION_GENDER.FEMALE }).errors.length).toBeGreaterThan(0);
      expect(evaluatePlayerEligibility(m, {}).errors.length).toBeGreaterThan(0);
    });

    it('Feminino exige competition_gender = female', () => {
      const m = { age_category: AGE_CATEGORY.OPEN, gender_category: GENDER_CATEGORY.FEMALE };
      expect(evaluatePlayerEligibility(m, { competition_gender: COMPETITION_GENDER.FEMALE }).errors).toHaveLength(0);
      expect(evaluatePlayerEligibility(m, { competition_gender: COMPETITION_GENDER.MALE }).errors.length).toBeGreaterThan(0);
    });

    it('Aberto aceita qualquer gênero', () => {
      const m = { age_category: AGE_CATEGORY.OPEN, gender_category: GENDER_CATEGORY.OPEN };
      expect(evaluatePlayerEligibility(m, {}).errors).toHaveLength(0);
    });
  });

  describe('Duplas Mistas', () => {
    const modality = {
      format: MODALITY_FORMAT.DOUBLES,
      gender_category: GENDER_CATEGORY.MIXED,
      age_category: AGE_CATEGORY.OPEN,
    };

    it('exige um homem + uma mulher', () => {
      const ok = evaluateMixedDoublesEligibility(
        modality,
        { competition_gender: COMPETITION_GENDER.MALE },
        { competition_gender: COMPETITION_GENDER.FEMALE },
      );
      expect(ok.errors).toHaveLength(0);
    });

    it('rejeita dois homens', () => {
      const bad = evaluateMixedDoublesEligibility(
        modality,
        { competition_gender: COMPETITION_GENDER.MALE },
        { competition_gender: COMPETITION_GENDER.MALE },
      );
      expect(bad.errors.length).toBeGreaterThan(0);
    });

    it('avisa quando o parceiro ainda não tem perfil na plataforma', () => {
      const r = evaluateMixedDoublesEligibility(
        modality,
        { competition_gender: COMPETITION_GENDER.MALE },
        null,
      );
      expect(r.warnings.length).toBeGreaterThan(0);
    });
  });

  describe('nível pela tabela de padronização (relato do Flavio, 2026-12-17)', () => {
    const inter = {
      format: MODALITY_FORMAT.DOUBLES, gender_category: GENDER_CATEGORY.MIXED, skill_level: SKILL_LEVEL.INTERMEDIATE,
    };
    it('intermediário com DUPR 3,27 serve no Intermediário, sem aviso', () => {
      const r = evaluatePlayerEligibility(inter, { dupr_rating: 3.27, leveling_level: 'intermediario' });
      expect(r).toEqual({ errors: [], warnings: [] });
    });
    it('o nível declarado do cadastro (códigos em português) conta', () => {
      expect(levelGap(inter, { leveling_level: 'intermediario_plus' })).toBeNull();
      expect(levelGap(inter, { leveling_level: 'iniciante_plus' })).toMatchObject({ side: 'up' });
      expect(levelGap({ ...inter, skill_level: SKILL_LEVEL.BEGINNER }, { leveling_level: 'avancado' })).toMatchObject({ side: 'down' });
    });
    it('o nível 2–8 da plataforma também confere', () => {
      const avancado = { ...inter, skill_level: SKILL_LEVEL.ADVANCED };
      expect(levelGap(avancado, { dupr_rating: 3.8, platform_rating: 4.1 })).toBeNull();
    });
    it('a categoria própria "Intermediário A" é entendida', () => {
      const a = { ...inter, skill_level: 'other', level_label: 'Intermediário A' };
      expect(levelGap(a, { dupr_rating: 3.27 })).toBeNull();
      expect(levelGap(a, { dupr_rating: 3.6 })).toMatchObject({ side: 'down' });
    });
  });

  describe('nível: para cima sempre pode, para baixo só a organização', () => {
    const iniciante = {
      format: MODALITY_FORMAT.SINGLES,
      age_category: AGE_CATEGORY.OPEN,
      gender_category: GENDER_CATEGORY.OPEN,
      skill_level: SKILL_LEVEL.BEGINNER,
    };

    it('categoria abaixo do nível registrado barra a auto-inscrição, com o motivo', () => {
      const r = evaluatePlayerEligibility(iniciante, { leveling_level: SKILL_LEVEL.PRO });
      expect(r.warnings).toHaveLength(0);
      expect(r.errors[0]).toMatch(/abaixo do seu nível registrado.*só se joga para cima/);
    });

    it('categoria acima do nível registrado é permitida, com o aviso', () => {
      const m = { ...iniciante, skill_level: SKILL_LEVEL.PRO };
      const r = evaluatePlayerEligibility(m, { leveling_level: SKILL_LEVEL.BEGINNER });
      expect(r.errors).toHaveLength(0);
      expect(r.warnings[0]).toMatch(/acima do seu nível registrado.*sempre permitido/);
    });

    it('faixa oficial numérica: compara com o DUPR do perfil', () => {
      const m = { format: MODALITY_FORMAT.SINGLES, skill_level: '3.500-3.999' };
      const acimaDele = evaluatePlayerEligibility(m, { dupr_rating: 3.2 });
      expect(acimaDele.errors).toHaveLength(0);
      expect(acimaDele.warnings[0]).toMatch(/acima do seu nível registrado \(DUPR 3,200\)/);
      expect(evaluatePlayerEligibility(m, { dupr_rating: 4.2 }).errors[0]).toMatch(/abaixo do seu nível registrado \(DUPR 4,200\)/);
      const confere = evaluatePlayerEligibility(m, { dupr_rating: 3.7 });
      expect([...confere.warnings, ...confere.errors]).toHaveLength(0);
      // Nível desconhecido nunca barra ninguém.
      const semNivel = evaluatePlayerEligibility(m, {});
      expect([...semNivel.warnings, ...semNivel.errors]).toHaveLength(0);
    });

    it('OPEN nunca avisa', () => {
      const m = { format: MODALITY_FORMAT.SINGLES, skill_level: 'open' };
      const r = evaluatePlayerEligibility(m, { dupr_rating: 7.9 });
      expect([...r.warnings, ...r.errors]).toHaveLength(0);
    });

    it('a lista dos inscritos marca quem joga fora do nível, pelo nível gravado', () => {
      const m = { format: MODALITY_FORMAT.DOUBLES, skill_level: SKILL_LEVEL.INTERMEDIATE };
      const reg = {
        player_a_name: 'Ana', player_a_level: SKILL_LEVEL.BEGINNER,
        player_b_name: 'Bia', player_b_level: SKILL_LEVEL.PRO,
      };
      const gaps = registrationLevelGaps(m, reg);
      expect(gaps.map((g) => [g.slot, g.side])).toEqual([['a', 'up'], ['b', 'down']]);
      expect(registrationLevelGaps(m, { player_a_level: SKILL_LEVEL.INTERMEDIATE })).toEqual([]);
      expect(registrationLevelGaps({ ...m, format: MODALITY_FORMAT.SINGLES }, reg).map((g) => g.slot)).toEqual(['a']);
      expect(registrationLevelGaps({ ...m, skill_level: 'open' }, reg)).toEqual([]);
      expect(registrationLevelGaps(m, { kind: 'team', player_a_level: SKILL_LEVEL.PRO })).toEqual([]);
    });
  });

  describe('evaluateRegistrationEligibility (orquestrador)', () => {
    it('combina erros do jogador A e do jogador B em duplas mistas', () => {
      const modality = {
        format: MODALITY_FORMAT.DOUBLES,
        gender_category: GENDER_CATEGORY.MIXED,
        age_category: AGE_CATEGORY.A50,
      };
      const r = evaluateRegistrationEligibility(
        modality,
        { competition_gender: COMPETITION_GENDER.MALE, birth_date: birthDateForAge(40) },
        { competition_gender: COMPETITION_GENDER.FEMALE, birth_date: birthDateForAge(55) },
      );
      // A tem 40, abaixo de 50 → erro
      expect(r.errors.some((e) => /Jogador A.*50/.test(e))).toBe(true);
      // B tem 55, OK
      // Mistas: combinação válida (M + F), nenhum erro adicional
    });
  });

  describe('filtro de gênero da lista (athleteAllowedByGender)', () => {
    it('masculina: aceita homem, rejeita mulher, e não esconde gênero desconhecido', () => {
      const m = { gender_category: GENDER_CATEGORY.MALE };
      expect(athleteAllowedByGender(COMPETITION_GENDER.MALE, m)).toBe(true);
      expect(athleteAllowedByGender(COMPETITION_GENDER.FEMALE, m)).toBe(false);
      expect(athleteAllowedByGender(null, m)).toBe(true);
      expect(athleteAllowedByGender('', m)).toBe(true);
    });

    it('feminina: aceita mulher, rejeita homem', () => {
      const m = { gender_category: GENDER_CATEGORY.FEMALE };
      expect(athleteAllowedByGender(COMPETITION_GENDER.FEMALE, m)).toBe(true);
      expect(athleteAllowedByGender(COMPETITION_GENDER.MALE, m)).toBe(false);
    });

    it('aberta e mista aceitam ambos os gêneros na lista', () => {
      for (const cat of [GENDER_CATEGORY.OPEN, GENDER_CATEGORY.MIXED]) {
        const m = { gender_category: cat };
        expect(athleteAllowedByGender(COMPETITION_GENDER.MALE, m)).toBe(true);
        expect(athleteAllowedByGender(COMPETITION_GENDER.FEMALE, m)).toBe(true);
      }
      expect(allowedCompetitionGenders({ gender_category: GENDER_CATEGORY.OPEN })).toBe(null);
      expect(allowedCompetitionGenders({ gender_category: GENDER_CATEGORY.MIXED })).toBe(null);
    });
  });

  describe('bloqueio de gênero no envio (genderRegistrationErrors)', () => {
    it('masculina bloqueia jogador feminino (inclusive admin)', () => {
      const m = { gender_category: GENDER_CATEGORY.MALE, format: MODALITY_FORMAT.SINGLES };
      expect(genderRegistrationErrors(m, { aGender: COMPETITION_GENDER.FEMALE })).toHaveLength(1);
      expect(genderRegistrationErrors(m, { aGender: COMPETITION_GENDER.MALE })).toHaveLength(0);
    });

    it('feminina bloqueia jogador masculino', () => {
      const m = { gender_category: GENDER_CATEGORY.FEMALE };
      expect(genderRegistrationErrors(m, { aGender: COMPETITION_GENDER.MALE })).toHaveLength(1);
    });

    it('masculina em duplas exige ambos masculinos', () => {
      const m = { gender_category: GENDER_CATEGORY.MALE };
      expect(genderRegistrationErrors(m, {
        aGender: COMPETITION_GENDER.MALE,
        bGender: COMPETITION_GENDER.FEMALE,
        isDoubles: true,
      })).toHaveLength(1);
      expect(genderRegistrationErrors(m, {
        aGender: COMPETITION_GENDER.MALE,
        bGender: COMPETITION_GENDER.MALE,
        isDoubles: true,
      })).toHaveLength(0);
    });

    it('mista em duplas exige um de cada gênero', () => {
      const m = { gender_category: GENDER_CATEGORY.MIXED };
      expect(genderRegistrationErrors(m, {
        aGender: COMPETITION_GENDER.MALE,
        bGender: COMPETITION_GENDER.MALE,
        isDoubles: true,
      })).toHaveLength(1);
      expect(genderRegistrationErrors(m, {
        aGender: COMPETITION_GENDER.MALE,
        bGender: COMPETITION_GENDER.FEMALE,
        isDoubles: true,
      })).toHaveLength(0);
    });

    it('aberta nunca bloqueia por gênero; desconhecido também não', () => {
      const open = { gender_category: GENDER_CATEGORY.OPEN };
      expect(genderRegistrationErrors(open, { aGender: COMPETITION_GENDER.MALE })).toHaveLength(0);
      const male = { gender_category: GENDER_CATEGORY.MALE };
      expect(genderRegistrationErrors(male, { aGender: '' })).toHaveLength(0);
      expect(genderRegistrationErrors(male, { aGender: null })).toHaveLength(0);
    });
  });
});
