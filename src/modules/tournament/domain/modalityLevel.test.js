/**
 * O nível na modalidade, no esporte dela (docs/62 §5I). Cobre a fonte única e
 * os vizinhos que passaram a perguntar a ela: elegibilidade, força do inscrito,
 * conversores de cadastro → inscrição e a cópia da inscrição.
 */
import { describe, expect, it } from 'vitest';
import { SPORT } from '@/core/domain/sports';
import { SKILL_LEVEL } from './constants.js';
import {
  defaultModalityLevel, modalityLevelLabel, modalityLevelOptions, modalityLevelTerm,
  playerLevelLabel, playerLevelOptions, playerLevelRank, playerLevelValue, registrationLevelMeta,
} from './modalityLevel.js';
import { evaluatePlayerEligibility } from './eligibility.js';
import { registrationToEntrant } from './registrationEntrant.js';
import { platformUserToPlayerFields } from './adminAthleteRegistration.js';
import { publicProfileToPartnerFields } from './partnerInvite.js';
import { duplicatedRegistrationFields } from './duplication.js';

const pickle = { skill_level: SKILL_LEVEL.INTERMEDIATE };
const tenis = { sport: SPORT.TENNIS, skill_level: 'c3' };

describe('categoria da modalidade', () => {
  it('pickleball segue com as faixas oficiais e nasce intermediária', () => {
    expect(defaultModalityLevel(pickle)).toBe(SKILL_LEVEL.INTERMEDIATE);
    expect(modalityLevelOptions(pickle).some((o) => o.value === 'c3')).toBe(false);
    expect(modalityLevelLabel(pickle)).toBeTruthy();
  });

  it('outro esporte oferece os níveis DELE mais OPEN, e nasce OPEN', () => {
    expect(defaultModalityLevel(tenis)).toBe(SKILL_LEVEL.OPEN);
    const valores = modalityLevelOptions(tenis).map((o) => o.value);
    expect(valores).toEqual(expect.arrayContaining(['beginner', 'c5', 'c1', 'pro', SKILL_LEVEL.OPEN]));
    expect(valores).not.toContain(SKILL_LEVEL.INTERMEDIATE);
    expect(modalityLevelLabel(tenis)).toBe('3ª classe');
    expect(modalityLevelTerm(tenis)).toBe('Classe');
  });

  it('o valor já gravado nunca sai do seletor', () => {
    expect(modalityLevelOptions(tenis, 'antigo').map((o) => o.value)).toContain('antigo');
  });
});

describe('nível do jogador', () => {
  it('pickleball usa a tabela de nivelamento', () => {
    expect(playerLevelOptions(pickle).some((o) => o.value === 'intermediario')).toBe(true);
    expect(playerLevelRank(pickle, 'intermediario')).toBeGreaterThanOrEqual(0);
    expect(playerLevelValue(pickle, 'intermediario')).toBeGreaterThan(2);
  });

  it('outro esporte usa a lista dele; código de pickleball é desconhecido ali', () => {
    expect(playerLevelOptions(tenis).map((o) => o.value)).toContain('c2');
    expect(playerLevelLabel(tenis, 'c2')).toBe('2ª classe');
    expect(playerLevelRank(tenis, 'intermediario')).toBe(-1);
    expect(playerLevelValue(tenis, 'intermediario')).toBeNull();
    expect(playerLevelValue(tenis, 'c1')).toBeGreaterThan(playerLevelValue(tenis, 'c5'));
  });

  it('⭐ o "pro" de um esporte não é lido pela tabela do outro', () => {
    const reg = { player_a_level: 'pro', player_b_level: 'beginner' };
    expect(registrationLevelMeta(pickle, reg)).toEqual({ level: 'pro', partner_level: 'beginner' });
    const meta = registrationLevelMeta(tenis, reg);
    expect(meta.level).toBeNull();
    expect(meta.level_value).toBe(playerLevelValue(tenis, 'pro'));
    expect(registrationLevelMeta(tenis, reg, { doubles: false }).partner_level_value).toBeNull();
  });
});

describe('vizinhos', () => {
  it('a força do inscrito segue o nível do esporte da modalidade', () => {
    const forte = registrationToEntrant({ id: 'a', player_a_level: 'c1', player_b_level: 'c1' }, { modality: tenis });
    const fraco = registrationToEntrant({ id: 'b', player_a_level: 'c5', player_b_level: 'beginner' }, { modality: tenis });
    expect(forte.strength).toBeGreaterThan(fraco.strength);
  });

  it('a elegibilidade avisa pela classe do esporte, e nunca pelo nível de pickleball', () => {
    const perfil = (nivel) => ({ leveling_level: 'pro', sports: [SPORT.TENNIS], sport_levels: { [SPORT.TENNIS]: nivel } });
    expect(evaluatePlayerEligibility(tenis, perfil('c3')).warnings).toEqual([]);
    expect(evaluatePlayerEligibility(tenis, perfil('c5')).warnings[0]).toMatch(/inferior/);
    expect(evaluatePlayerEligibility(tenis, perfil('c1')).warnings[0]).toMatch(/superior/);
    // Sem nível declarado no esporte, ou categoria OPEN: nenhum aviso.
    expect(evaluatePlayerEligibility(tenis, { leveling_level: 'pro' }).warnings).toEqual([]);
    expect(evaluatePlayerEligibility({ ...tenis, skill_level: SKILL_LEVEL.OPEN }, perfil('c5')).warnings).toEqual([]);
  });

  it('o cadastro vira inscrição com o nível do esporte da modalidade', () => {
    const conta = { uid: 'u1', full_name: 'Ana', leveling_level: 'avancado', sports: [SPORT.TENNIS], sport_levels: { [SPORT.TENNIS]: 'c2' } };
    expect(platformUserToPlayerFields(conta).level).toBe('avancado');
    expect(platformUserToPlayerFields(conta, tenis).level).toBe('c2');
    expect(platformUserToPlayerFields({ ...conta, sports: [] }, tenis).level).toBe('');
    expect(publicProfileToPartnerFields(conta, tenis).level).toBe('c2');
  });

  it('a inscrição duplicada leva a cópia do esporte; a de pickleball segue sem o campo', () => {
    expect(duplicatedRegistrationFields({ format: 'doubles', sport: SPORT.TENNIS }).sport).toBe(SPORT.TENNIS);
    expect('sport' in duplicatedRegistrationFields({ format: 'doubles' })).toBe(false);
  });
});
