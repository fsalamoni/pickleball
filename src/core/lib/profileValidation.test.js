import { describe, it, expect } from 'vitest';
import {
  validateRequiredProfile, isRequiredProfileComplete, normalizeFullName, isFullName,
  missingRegistrationFields, isRegistrationComplete,
  hasDeclaredLevel, parseDuprRating, REGISTRATION_FIELD_LABELS,
  missingPickleballLevel, missingSportLevels, sportsFormErrors,
} from './profileValidation.js';

const fullProfile = {
  platform_name: 'Ana Souza',
  birth_date: '1990-05-10',
  phone: '(11) 99999-9999',
  pickleball_experience: '1_2_anos',
  gender: 'female',
  city: 'São Paulo',
  state: 'SP',
  court_side: 'left',
  interests: ['play_tournaments'],
};

describe('validateRequiredProfile (essenciais)', () => {
  it('exige nome, nascimento, telefone e experiência', () => {
    expect(validateRequiredProfile({}).isValid).toBe(false);
    expect(validateRequiredProfile({
      platformName: 'Ana Souza', birthDate: '1990-05-10', phone: '11999999999', pickleballExperience: 'x',
    }).isValid).toBe(true);
  });
});

describe('isRegistrationComplete / missingRegistrationFields', () => {
  it('perfil completo passa', () => {
    expect(isRegistrationComplete(fullProfile)).toBe(true);
    expect(missingRegistrationFields(fullProfile)).toEqual([]);
  });

  it('detecta cada campo faltante do cadastro completo', () => {
    expect(missingRegistrationFields({ ...fullProfile, gender: '' })).toEqual(['gender']);
    expect(missingRegistrationFields({ ...fullProfile, city: '' })).toEqual(['city']);
    expect(missingRegistrationFields({ ...fullProfile, state: '' })).toEqual(['state']);
    expect(missingRegistrationFields({ ...fullProfile, court_side: '' })).toEqual(['court_side']);
    expect(missingRegistrationFields({ ...fullProfile, interests: [] })).toEqual(['interests']);
  });

  it('essenciais ausentes também entram em missing', () => {
    const m = missingRegistrationFields({ ...fullProfile, platform_name: '', phone: '' });
    expect(m).toContain('platform_name');
    expect(m).toContain('phone');
  });

  it('essenciais completos mas cadastro incompleto: isRequiredProfileComplete true, isRegistrationComplete false', () => {
    const essentialsOnly = {
      platform_name: 'Ana Souza', birth_date: '1990-05-10', phone: '11999999999', pickleball_experience: 'x',
    };
    expect(isRequiredProfileComplete(essentialsOnly)).toBe(true);
    expect(isRegistrationComplete(essentialsOnly)).toBe(false);
  });
});

describe('cadastro essencial (flag essential_profile)', () => {
  const essencial = { essencial: true };

  it('⭐ sem a flag, nada muda: categoria e nível continuam opcionais', () => {
    expect(missingRegistrationFields(fullProfile)).toEqual([]);
    expect(isRegistrationComplete({ ...fullProfile, state: 'São' })).toBe(true); // UF solta, como sempre
  });

  it('⭐ com a flag, exige a categoria em que joga e o nível', () => {
    expect(missingRegistrationFields(fullProfile, essencial)).toEqual(['competition_gender', 'level']);
    const pronto = { ...fullProfile, competition_gender: 'female', leveling_level: 'intermediate' };
    expect(isRegistrationComplete(pronto, essencial)).toBe(true);
  });

  it('a categoria precisa ser masculina ou feminina (não serve "Prefiro não informar")', () => {
    const base = { ...fullProfile, leveling_level: 'x' };
    expect(missingRegistrationFields({ ...base, competition_gender: 'prefer_not_to_say' }, essencial)).toEqual(['competition_gender']);
    expect(missingRegistrationFields({ ...base, competition_gender: 'male' }, essencial)).toEqual([]);
  });

  it('o nível vale pela autoindicação, pelo teste ou por um rating DUPR válido', () => {
    const base = { ...fullProfile, competition_gender: 'male' };
    expect(isRegistrationComplete({ ...base, leveling_level: 'beginner' }, essencial)).toBe(true);
    expect(isRegistrationComplete({ ...base, dupr_rating: 3.5 }, essencial)).toBe(true);
    expect(isRegistrationComplete({ ...base, dupr_rating: 9 }, essencial)).toBe(false);
    expect(isRegistrationComplete({ ...base, dupr_rating: '' }, essencial)).toBe(false);
    expect(isRegistrationComplete({ ...base, leveling_level: '   ' }, essencial)).toBe(false);
  });

  it('⭐ com a flag, a UF tem de ser uma UF de verdade (aceita minúscula)', () => {
    const base = { ...fullProfile, competition_gender: 'male', leveling_level: 'x' };
    expect(missingRegistrationFields({ ...base, state: 'XX' }, essencial)).toEqual(['state']);
    expect(missingRegistrationFields({ ...base, state: 'sp' }, essencial)).toEqual([]);
  });

  it('todo campo que pode faltar tem nome para a tela', () => {
    const todos = missingRegistrationFields({ interests: [] }, essencial);
    for (const campo of todos) expect(REGISTRATION_FIELD_LABELS[campo]).toBeTruthy();
  });

  it('hasDeclaredLevel e parseDuprRating', () => {
    expect(hasDeclaredLevel({})).toBe(false);
    expect(hasDeclaredLevel({ leveling_level: 'advanced' })).toBe(true);
    expect(parseDuprRating('3,5')).toBe(3.5);
    expect(parseDuprRating('')).toBeNull();
    expect(parseDuprRating('abc')).toBeNull();
    // Fora da faixa não é limitado ao teto: não é rating (a tela pergunta).
    expect(parseDuprRating('12')).toBeNull();
    expect(parseDuprRating('4525')).toBeNull();
    expect(parseDuprRating('4.525')).toBe(4.525);
  });
});

describe('nome completo', () => {
  it('normaliza iniciais e mantém partículas minúsculas', () => {
    expect(normalizeFullName('  maRIA  da   SILVA-souza ')).toBe('Maria da Silva-Souza');
    expect(normalizeFullName("JOÃO d'ávila e OLIVEIRA")).toBe("João D'Ávila e Oliveira");
    expect(normalizeFullName('DE souza')).toBe('De Souza');
  });
  it('exige ao menos dois nomes', () => {
    expect(isFullName('Maria')).toBe(false);
    expect(isFullName('Maria Silva')).toBe(true);
    const r = validateRequiredProfile({ platformName: 'Maria', birthDate: '1990-01-01', phone: '11999999999', pickleballExperience: 'x' });
    expect(r.errors.platformName).toMatch(/dois nomes/);
  });
});

describe('esportes e nível por esporte no cadastro (docs/62 §5B)', () => {
  const essencial = { essencial: true };
  const base = { ...fullProfile, competition_gender: 'female' };

  it('⭐ sem esportes gravados a pessoa é do pickleball: a exigência é a de sempre', () => {
    expect(missingPickleballLevel(base)).toBe(true);
    expect(missingSportLevels(base)).toBe(false);
    expect(missingRegistrationFields(base, essencial)).toEqual(['level']);
  });

  it('quem não joga pickleball não deve o nível de pickleball, e deve o do seu esporte', () => {
    const padel = { ...base, sports: ['padel'] };
    expect(missingPickleballLevel(padel)).toBe(false);
    expect(missingRegistrationFields(padel, essencial)).toEqual(['sport_levels']);
    expect(missingRegistrationFields({ ...padel, sport_levels: { padel: 'c5' } }, essencial)).toEqual([]);
  });

  it('quem joga os dois deve os dois níveis; nível de esporte fora da lista não conta', () => {
    const dois = { ...base, sports: ['pickleball', 'tennis'], sport_levels: { padel: 'c5' } };
    expect(missingRegistrationFields(dois, essencial)).toEqual(['level', 'sport_levels']);
    expect(missingRegistrationFields({ ...dois, leveling_level: 'beginner', sport_levels: { tennis: 'c3' } }, essencial)).toEqual([]);
  });

  it('sem a flag do cadastro essencial, esporte não torna nada obrigatório', () => {
    expect(missingRegistrationFields({ ...fullProfile, sports: ['padel'] })).toEqual([]);
  });

  it('sportsFormErrors: pelo menos um esporte, e nível em cada um que não é pickleball', () => {
    expect(sportsFormErrors([], {})).toEqual({ sports: expect.any(String) });
    expect(sportsFormErrors(['pickleball'], {})).toEqual({});
    expect(Object.keys(sportsFormErrors(['pickleball', 'padel', 'squash'], { padel: 'c5' }))).toEqual(['squash']);
    expect(REGISTRATION_FIELD_LABELS.sport_levels).toBeTruthy();
  });
});
