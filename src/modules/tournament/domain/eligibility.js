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
 * Nível: a categoria (faixa oficial, descritiva, antiga ou nome próprio) e o
 * jogador passam pela TABELA DE PADRONIZAÇÃO (`core/domain/levelStandard.js`):
 * serve quem confere pelo nível declarado, pelo DUPR OU pelo nível 2–8 da
 * plataforma. OPEN nunca avisa. Categoria ACIMA do
 * nível registrado é sempre permitida, com aviso; ABAIXO barra a
 * auto-inscrição (só a organização inscreve, e a lista marca a exceção).
 */

import {
  GENDER_CATEGORY,
  GENDER_CATEGORY_LABELS,
  COMPETITION_GENDER,
  MODALITY_FORMAT,
} from './constants.js';
import { calculateAge } from '@/core/lib/profileValidation';
import { t, tk } from '@/core/i18n';
import { declaredLevelIn, isDefaultSport } from '@/core/domain/sports';
import { modalityLevelLabel, playerLevelLabel, playerLevelRank } from './modalityLevel.js';
import { categoryBand, playerVsCategory } from '@/core/domain/levelStandard.js';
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
 * JOGAR PARA CIMA É SEMPRE PERMITIDO; para baixo, não (regra da USA
 * Pickleball, adotada pela plataforma). A categoria acima do nível registrado
 * entra com um aviso; abaixo, só a organização inscreve — e a lista dos
 * inscritos marca a exceção (`registrationLevelGaps`).
 */
const AVISO_ACIMA = tk('A categoria {v1} está acima do seu nível registrado ({v2}). Você pode se inscrever: jogar numa categoria mais alta é sempre permitido.');
const ERRO_ABAIXO = tk('A categoria {v1} está abaixo do seu nível registrado ({v2}). Pela regra, só se joga para cima. Se o seu nível mudou, atualize o perfil; se for um caso especial, fale com a organização.');

/** O nível do atleta numa modalidade de OUTRO esporte: a posição na lista dele. */
function sportGap(modality, code) {
  const pede = playerLevelRank(modality, modality.skill_level);
  const tenho = playerLevelRank(modality, code);
  if (pede < 0 || tenho < 0 || pede === tenho) return null;
  return { side: tenho < pede ? 'up' : 'down', category: modalityLevelLabel(modality), player: playerLevelLabel(modality, code) };
}

/**
 * No pickleball, pela TABELA DE PADRONIZAÇÃO (`core/domain/levelStandard.js`):
 * serve quem confere em QUALQUER um — nível declarado, DUPR ou nível 2–8 da
 * plataforma (`platform_rating`, quando a tela o conhece).
 */
function standardGap(modality, { dupr = null, platform = null, declared = null } = {}) {
  const categoria = categoryBand(modality.skill_level, modality.level_label);
  const r = playerVsCategory(categoria, {
    dupr, platform, declared, declaredLabel: declared ? playerLevelLabel(modality, declared) : '',
  });
  if (!r || !r.side) return null;
  return { side: r.side, category: modalityLevelLabel(modality), player: r.value, range: categoria.range };
}

/**
 * Onde fica a CATEGORIA da modalidade em relação ao nível registrado do
 * atleta: `{ side: 'up' }` = categoria acima (jogar para cima), `'down'` =
 * abaixo; `null` quando confere, é OPEN ou um dos lados não tem nível
 * conhecido (nível desconhecido nunca barra ninguém).
 *
 * @returns {{ side: 'up'|'down', category: string, player: string }|null}
 */
export function levelGap(modality, profile) {
  if (!modality?.skill_level || !profile) return null;
  if (!isDefaultSport(modality)) return sportGap(modality, declaredLevelIn(profile, modality));
  return standardGap(modality, {
    dupr: profile.dupr_rating,
    platform: profile.platform_rating,
    declared: profile.leveling_level || null,
  });
}

/**
 * O mesmo, pelos níveis GRAVADOS na inscrição (`player_a_level`/
 * `player_b_level`), para a organização ver na lista quem joga fora do nível.
 * → `[{ slot: 'a'|'b', name, side, category, player }]` (vazio = nada a marcar).
 */
export function registrationLevelGaps(modality, reg) {
  if (!modality?.skill_level || !reg || reg.kind === 'team') return [];
  const lados = modality.format === MODALITY_FORMAT.DOUBLES ? ['a', 'b'] : ['a'];
  return lados.flatMap((slot) => {
    const code = reg[`player_${slot}_level`];
    if (!code) return [];
    const gap = isDefaultSport(modality) ? standardGap(modality, { declared: code }) : sportGap(modality, code);
    return gap ? [{ slot, name: reg[`player_${slot}_name`] || '', ...gap }] : [];
  });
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

  // Nível: para cima só avisa; para baixo barra a auto-inscrição (a
  // organização, que inscreve fora da regra, vê o erro como aviso).
  const gap = levelGap(modality, profile);
  if (gap) {
    const msg = t(gap.side === 'up' ? AVISO_ACIMA : ERRO_ABAIXO, { v1: gap.category, v2: gap.player });
    (gap.side === 'up' ? warnings : errors).push(msg);
  }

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
