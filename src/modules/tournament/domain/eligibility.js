/**
 * Regras de elegibilidade do jogador em uma modalidade.
 *
 * Cada modalidade declara critérios de gênero, faixa etária e nível.
 * Este módulo expõe funções puras para validar se um jogador (perfil)
 * atende aos critérios e produzir mensagens claras para a UI.
 *
 * Idade: a faixa da modalidade sai de `ageCategoryOf` (`tournamentLists.js`),
 * que conhece o catálogo (Sub-10 … 90+) e a linha própria do torneio
 * (`age_category: 'custom'` + `age_min`/`age_max`). A data em que a idade é
 * contada é a do torneio (`tournaments.age_ref`): na inscrição (padrão) ou em
 * 31/12 do ano do torneio.
 *
 * Gênero (categoria competitiva, não identidade):
 *  - "open"  → qualquer pessoa
 *  - "male"  → competition_gender = "male"
 *  - "female"→ competition_gender = "female"
 *  - "mixed" → em duplas, requer um "male" + um "female"
 *
 * Nível: a categoria é uma faixa da lista OFICIAL (`core/domain/levelBrackets`).
 * As numéricas são comparadas com o DUPR do perfil; as descritivas e os níveis
 * antigos, pelo intervalo de antes. OPEN nunca avisa. A engine não bloqueia,
 * apenas devolve um aviso (a auto-declaração do jogador é aceita).
 */

import {
  GENDER_CATEGORY,
  GENDER_CATEGORY_LABELS,
  COMPETITION_GENDER,
  MODALITY_FORMAT,
  SKILL_LEVEL_LABELS,
  SKILL_LEVEL_USAP_RANGE,
} from './constants.js';
import { calculateAge } from '@/core/lib/profileValidation';
import { t, tk, fmtNumero } from '@/core/i18n';
import { declaredLevelIn, isDefaultSport } from '@/core/domain/sports';
import { modalityLevelLabel, playerLevelLabel, playerLevelRank } from './modalityLevel.js';
import { bracketRange } from '@/core/domain/levelBrackets.js';
import { ageCategoryOf, ageReferenceDate, ageReferenceText } from './tournamentLists.js';

/**
 * A idade confere com a faixa? A faixa (nome e regra) sai de `ageCategoryOf`
 * — catálogo ou linha própria do torneio — e a idade é contada na data que o
 * torneio escolheu (`ageReferenceDate`: no dia da inscrição, como sempre,
 * quando o torneio não diz nada).
 */
function ageIssue(faixa, profile, tournament) {
  const { label, min, max } = faixa;
  if (min == null && max == null) return null;
  const birthDate = profile?.birth_date || null;
  // Sem data de nascimento, vale a idade já calculada do perfil PÚBLICO
  // (`athlete_profiles.age`, a de hoje): é o que o explorador tem de outra
  // pessoa. Ela não sabe a idade em 31/12, então a mensagem fala da de hoje.
  const publica = !birthDate && Number.isFinite(profile?.age) ? profile.age : null;
  const age = birthDate ? calculateAge(birthDate, ageReferenceDate(tournament)) : publica;
  if (age == null) {
    return t('Esta modalidade tem categoria de idade ({label}). Informe sua data de nascimento no perfil para se inscrever.', { label });
  }
  const quando = birthDate ? ageReferenceText(tournament) : null;
  if (min != null && age < min) {
    return quando
      ? t('Categoria {label} exige idade mínima de {min} anos {quando} (você terá {age}).', { label, min, age, quando })
      : t('Categoria {label} exige idade mínima de {min} anos (você tem {age}).', { label, min, age });
  }
  if (max != null && age > max) {
    return quando
      ? t('Categoria {label} exige idade máxima de {max} anos {quando} (você terá {age}).', { label, max, age, quando })
      : t('Categoria {label} exige idade máxima de {max} anos (você tem {age}).', { label, max, age });
  }
  return null;
}

function genderIssueForSingle(category, profile) {
  const label = GENDER_CATEGORY_LABELS[category];
  const declared = profile?.competition_gender;
  if (category === GENDER_CATEGORY.MALE && declared !== COMPETITION_GENDER.MALE) {
    return t('Esta modalidade é {label}. Defina "Competir na categoria masculina" no seu perfil.', { label });
  }
  if (category === GENDER_CATEGORY.FEMALE && declared !== COMPETITION_GENDER.FEMALE) {
    return t('Esta modalidade é {label}. Defina "Competir na categoria feminina" no seu perfil.', { label });
  }
  return null;
}

/**
 * O intervalo da categoria: o da faixa oficial (numérica) ou, nas descritivas
 * e nas antigas, o intervalo de antes. OPEN é aberta: nunca avisa.
 */
function modalityRange(skill) {
  const r = bracketRange(skill);
  if (r) return [r.min, r.max ?? Infinity];
  if (skill === 'open') return null;
  return SKILL_LEVEL_USAP_RANGE[skill] || null;
}

/** O nível do atleta: o DUPR do perfil; na falta, o código de nível antigo. */
function playerLevel(profile) {
  const d = Number(profile?.dupr_rating);
  if (Number.isFinite(d) && d >= 2 && d <= 8) return { range: [d, d], label: t('DUPR {n}', { n: fmtNumero(d, { minimumFractionDigits: 3, maximumFractionDigits: 3 }) }) };
  const r = SKILL_LEVEL_USAP_RANGE[profile?.leveling_level];
  return r ? { range: r, label: SKILL_LEVEL_LABELS[profile.leveling_level] } : null;
}

const AVISO_INFERIOR = tk('O nível recomendado é {v1}. Seu nível atual ({v2}) é inferior — a organização pode validar a inscrição.');
const AVISO_SUPERIOR = tk('O nível recomendado é {v1}. Seu nível atual ({v2}) é superior — a organização pode validar a inscrição.');

/**
 * Modalidade de OUTRO esporte: compara a categoria com o nível que a pessoa
 * declarou NAQUELE esporte (docs/62 §5I). Categoria OPEN, ou nível
 * desconhecido de um dos lados, não avisa nada.
 */
function sportLevelWarning(modality, profile) {
  const meu = declaredLevelIn(profile, modality);
  const pede = playerLevelRank(modality, modality.skill_level);
  const tenho = playerLevelRank(modality, meu);
  if (pede < 0 || tenho < 0 || pede === tenho) return null;
  return t(tenho < pede ? AVISO_INFERIOR : AVISO_SUPERIOR, { v1: modalityLevelLabel(modality), v2: playerLevelLabel(modality, meu) });
}

/** Só AVISA: a categoria de nível nunca barra a inscrição. */
function levelWarning(modality, profile) {
  if (!modality?.skill_level || !profile) return null;
  if (!isDefaultSport(modality)) return sportLevelWarning(modality, profile);
  if (modality.skill_level === profile.leveling_level) return null;
  const range = modalityRange(modality.skill_level);
  const jogador = playerLevel(profile);
  if (!range || !jogador) return null;
  const [pMin, pMax] = jogador.range;
  const v1 = SKILL_LEVEL_LABELS[modality.skill_level];
  if (pMax < range[0]) {
    return t(AVISO_INFERIOR, { v1, v2: jogador.label });
  }
  if (pMin > range[1]) {
    return t(AVISO_SUPERIOR, { v1, v2: jogador.label });
  }
  return null;
}

/**
 * Valida um jogador individual contra a modalidade. Retorna { errors, warnings }.
 *
 * @param {object} modality
 * @param {object} profile - userProfile (precisa ter birth_date, competition_gender, leveling_level quando aplicável)
 * @param {{ tournament?: object }} [opts] - o torneio decide em que data a idade é contada (docs/26 §22)
 */
export function evaluatePlayerEligibility(modality, profile, { tournament = null } = {}) {
  const errors = [];
  const warnings = [];

  const ageErr = ageIssue(ageCategoryOf(modality), profile, tournament);
  if (ageErr) errors.push(ageErr);

  if (modality.gender_category && modality.gender_category !== GENDER_CATEGORY.OPEN
      && modality.gender_category !== GENDER_CATEGORY.MIXED) {
    const issue = genderIssueForSingle(modality.gender_category, profile);
    if (issue) errors.push(issue);
  }

  // Para Mista em formato não-duplas (raro), apenas avisa que não há checagem de dupla.
  const warn = levelWarning(modality, profile);
  if (warn) warnings.push(warn);

  return { errors, warnings };
}

/**
 * Para Duplas Mistas: exige um jogador masculino + um feminino.
 *
 * @param {object} modality
 * @param {object} profileA
 * @param {object} profileB - pode ser nulo (parceiro provisório sem conta) → emite aviso
 */
export function evaluateMixedDoublesEligibility(modality, profileA, profileB) {
  const errors = [];
  const warnings = [];

  if (modality?.gender_category !== GENDER_CATEGORY.MIXED) return { errors, warnings };
  if (modality?.format !== MODALITY_FORMAT.DOUBLES) return { errors, warnings };

  const a = profileA?.competition_gender;
  const b = profileB?.competition_gender;

  if (!profileB) {
    warnings.push(t('Duplas Mistas exigem um jogador masculino e outra feminina. Como o parceiro(a) ainda não tem perfil na plataforma, a organização pode pedir confirmação na hora.'));
    return { errors, warnings };
  }
  if (!a || !b) {
    errors.push(t('Para Duplas Mistas é necessário que ambos os jogadores tenham definido a categoria competitiva (masculino/feminino) no perfil.'));
    return { errors, warnings };
  }
  if (a === b) {
    errors.push(t('Duplas Mistas exigem um jogador masculino e outra feminina.'));
  }
  return { errors, warnings };
}

/**
 * Gêneros de competição aceitos na LISTA de uma modalidade.
 *  - open   → null (qualquer)
 *  - male   → ['male']
 *  - female → ['female']
 *  - mixed  → null (a lista aceita ambos; a checagem do par é no envio)
 *
 * @returns {string[]|null} lista de gêneros aceitos, ou null para "qualquer".
 */
export function allowedCompetitionGenders(modality) {
  const cat = modality?.gender_category;
  if (cat === GENDER_CATEGORY.MALE) return [COMPETITION_GENDER.MALE];
  if (cat === GENDER_CATEGORY.FEMALE) return [COMPETITION_GENDER.FEMALE];
  return null;
}

/**
 * O atleta pode aparecer na lista de inscrição da modalidade, pelo gênero?
 * Gênero desconhecido → true: não escondemos atletas sem gênero definido (o
 * bloqueio de gênero é aplicado no envio, quando o gênero é conhecido). Assim
 * a lista deixa de mostrar o gênero OPOSTO em modalidades masculinas/femininas,
 * sem ocultar atletas reais que ainda não declararam a categoria competitiva.
 *
 * @param {string|null|undefined} competitionGender
 * @param {object} modality
 * @returns {boolean}
 */
export function athleteAllowedByGender(competitionGender, modality) {
  const allowed = allowedCompetitionGenders(modality);
  if (!allowed) return true; // open/mixed: qualquer gênero na lista
  if (!competitionGender) return true; // desconhecido: não filtra da lista
  return allowed.includes(competitionGender);
}

/**
 * Erros de gênero que BLOQUEIAM a inscrição (inclusive para admin — gênero é
 * categórico, não é apenas recomendação). Só bloqueia quando o gênero do
 * jogador é conhecido e conflita com a modalidade.
 *  - masculina/feminina: cada jogador informado precisa ser do gênero da categoria.
 *  - mista (duplas): os dois não podem ser do mesmo gênero.
 *
 * @param {object} modality
 * @param {{ aGender?: string|null, bGender?: string|null, isDoubles?: boolean }} players
 * @returns {string[]} mensagens de erro (vazio = ok)
 */
export function genderRegistrationErrors(modality, { aGender, bGender, isDoubles = false } = {}) {
  const cat = modality?.gender_category;
  const errors = [];
  if (cat === GENDER_CATEGORY.MALE || cat === GENDER_CATEGORY.FEMALE) {
    const required = cat === GENDER_CATEGORY.MALE ? COMPETITION_GENDER.MALE : COMPETITION_GENDER.FEMALE;
    const label = GENDER_CATEGORY_LABELS[cat];
    if (aGender && aGender !== required) errors.push(t('Jogador A: esta modalidade é {label} — só aceita atletas dessa categoria.', { label }));
    if (isDoubles && bGender && bGender !== required) errors.push(t('Jogador B: esta modalidade é {label} — só aceita atletas dessa categoria.', { label }));
  } else if (cat === GENDER_CATEGORY.MIXED && isDoubles) {
    if (aGender && bGender && aGender === bGender) {
      errors.push(t('Duplas Mistas exigem um jogador masculino e uma feminina.'));
    }
  }
  return errors;
}

/**
 * Avalia ambos os jogadores (A e B) de uma inscrição. Concatena os resultados.
 */
export function evaluateRegistrationEligibility(modality, profileA, profileB, opts = {}) {
  const issues = { errors: [], warnings: [] };
  const a = evaluatePlayerEligibility(modality, profileA, opts);
  a.errors.forEach((e) => issues.errors.push(t('Jogador A: {e}', { e })));
  a.warnings.forEach((w) => issues.warnings.push(t('Jogador A: {w}', { w })));

  if (modality?.format === MODALITY_FORMAT.DOUBLES && profileB !== undefined) {
    if (profileB) {
      const b = evaluatePlayerEligibility(modality, profileB, opts);
      b.errors.forEach((e) => issues.errors.push(t('Jogador B: {e}', { e })));
      b.warnings.forEach((w) => issues.warnings.push(t('Jogador B: {w}', { w })));
    }
    const mixed = evaluateMixedDoublesEligibility(modality, profileA, profileB);
    issues.errors.push(...mixed.errors);
    issues.warnings.push(...mixed.warnings);
  }

  return issues;
}
