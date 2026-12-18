/**
 * Constantes do domínio de torneios de Pickleball.
 *
 * O nome dos enums é mantido em inglês para servir de chave técnica;
 * os rótulos para exibição são em pt-BR e ficam nos mapas *_LABELS.
 */
import { t, tk } from '@/core/i18n';
import { LEVEL_BRACKET_LABEL, LEGACY_SKILL_LEVEL_LABEL } from '@/core/domain/levelBrackets.js';

/**
 * Mapa de rótulos traduzido na LEITURA: o catálogo de idioma chega depois do
 * import, então `t()` roda quando a tela lê `X_LABELS[chave]`. Somente leitura,
 * como o `Object.freeze` de antes.
 */
export const rotulos = (mapa) => new Proxy(mapa, {
  get: (alvo, k) => (typeof alvo[k] === 'string' ? t(alvo[k]) : alvo[k]),
  set: () => false,
  deleteProperty: () => false,
  defineProperty: () => false,
});

/**
 * Formato de inscrição da modalidade.
 *
 * A inscrição é sempre individual (Simples) ou em dupla fixa (Duplas):
 * ou o jogador se inscreve sozinho, ou inscreve a sua dupla. O "Americano"
 * NÃO é um formato de inscrição — é uma estrutura de competição
 * (TOURNAMENT_STAGE_TYPE.AMERICANO) que monta as duplas por rotação a partir
 * de inscrições individuais (Simples).
 */
export const MODALITY_FORMAT = Object.freeze({
  SINGLES: 'singles',
  DOUBLES: 'doubles',
});

export const MODALITY_FORMAT_LABELS = rotulos({
  [MODALITY_FORMAT.SINGLES]: tk('Simples'),
  [MODALITY_FORMAT.DOUBLES]: tk('Duplas'),
});

/** Estrutura de fase do torneio. */
export const TOURNAMENT_STAGE_TYPE = Object.freeze({
  ROUND_ROBIN: 'round_robin',         // pontos corridos (todos contra todos)
  GROUPS: 'groups',                   // grupos seguidos de classificação
  KNOCKOUT: 'knockout',               // chaves (mata-mata)
  DOUBLE_KNOCKOUT: 'double_knockout', // dupla eliminação (winners + losers brackets)
  SWISS: 'swiss',                     // sistema suíço (pareamento por pontuação)
  AMERICANO: 'americano',             // formato americano (rotação)
  MEXICANO: 'mexicano',               // mexicano (rotação dinâmica por classificação)
  // Americano em ETAPAS: a cada etapa os grupos são refeitos, misturando quem
  // ainda não se encontrou; a classificação soma todas as etapas. Ver
  // `domain/americanoEtapas.js` (flag `tournament_americano_etapas`).
  AMERICANO_ETAPAS: 'americano_etapas',
  // UMA rodada de mata-mata, com a origem de cada lado escrita na etapa —
  // montagem por etapas (`domain/stageBuilder.js`, docs/26 §29).
  KNOCKOUT_ROUND: 'knockout_round',
});

export const TOURNAMENT_STAGE_TYPE_LABELS = rotulos({
  [TOURNAMENT_STAGE_TYPE.ROUND_ROBIN]: tk('Pontos corridos'),
  [TOURNAMENT_STAGE_TYPE.GROUPS]: tk('Fase de grupos'),
  [TOURNAMENT_STAGE_TYPE.KNOCKOUT]: tk('Chaves (mata-mata)'),
  [TOURNAMENT_STAGE_TYPE.DOUBLE_KNOCKOUT]: tk('Dupla eliminação'),
  [TOURNAMENT_STAGE_TYPE.SWISS]: tk('Sistema suíço'),
  [TOURNAMENT_STAGE_TYPE.AMERICANO]: tk('Americana (rotação)'),
  [TOURNAMENT_STAGE_TYPE.MEXICANO]: tk('Mexicano (rotação dinâmica)'),
  [TOURNAMENT_STAGE_TYPE.AMERICANO_ETAPAS]: tk('Americano aprimorado em etapas'),
  [TOURNAMENT_STAGE_TYPE.KNOCKOUT_ROUND]: tk('Mata-mata'),
});

/**
 * Estruturas de competição compatíveis com cada formato de inscrição.
 *
 * - Simples (inscrição individual): aceita todas as estruturas. As estruturas
 *   1×1 (pontos corridos, grupos, chaves, dupla eliminação, suíço) geram jogos
 *   de um jogador contra outro; a Americana (rotação) gera jogos 2×2 montando
 *   duplas a partir dos inscritos individuais.
 * - Duplas (dupla fixa): aceita todas as estruturas EXCETO a Americana, pois a
 *   Americana monta duplas por rotação e isso é incompatível com duplas fixas.
 */
export const STAGE_TYPES_BY_FORMAT = Object.freeze({
  [MODALITY_FORMAT.SINGLES]: Object.freeze([
    TOURNAMENT_STAGE_TYPE.ROUND_ROBIN,
    TOURNAMENT_STAGE_TYPE.GROUPS,
    TOURNAMENT_STAGE_TYPE.KNOCKOUT,
    TOURNAMENT_STAGE_TYPE.DOUBLE_KNOCKOUT,
    TOURNAMENT_STAGE_TYPE.SWISS,
    TOURNAMENT_STAGE_TYPE.AMERICANO,
    TOURNAMENT_STAGE_TYPE.MEXICANO,
    TOURNAMENT_STAGE_TYPE.AMERICANO_ETAPAS,
  ]),
  [MODALITY_FORMAT.DOUBLES]: Object.freeze([
    TOURNAMENT_STAGE_TYPE.ROUND_ROBIN,
    TOURNAMENT_STAGE_TYPE.GROUPS,
    TOURNAMENT_STAGE_TYPE.KNOCKOUT,
    TOURNAMENT_STAGE_TYPE.DOUBLE_KNOCKOUT,
    TOURNAMENT_STAGE_TYPE.SWISS,
  ]),
});

/**
 * Formatos "avançados": só aparecem nos seletores quando a feature flag de
 * funcionalidades avançadas está ligada. (O Mexicano é totalmente suportado
 * pelo motor; fica oculto por padrão para não alterar a experiência atual.)
 */
export const ADVANCED_STAGE_TYPES = Object.freeze([TOURNAMENT_STAGE_TYPE.MEXICANO]);

/**
 * Estruturas disponíveis para um formato de inscrição, filtrando as avançadas
 * conforme a flag. Use nos seletores de UI; a validação/compatibilidade segue
 * usando o conjunto completo `STAGE_TYPES_BY_FORMAT`.
 * @param {string} format
 * @param {boolean} [advancedEnabled]
 * @returns {string[]}
 */
export function availableStageTypes(format, advancedEnabled = false, options = {}) {
  // Formatos atrás de flag própria: só se OFERECE com a flag ligada. Quem já
  // tem a fase gravada num deles continua com ela (o editor acrescenta o tipo
  // atual à lista) — flag tira a opção de escolher, nunca a de manter.
  const all = (STAGE_TYPES_BY_FORMAT[format] || []).filter(
    (t) => t !== TOURNAMENT_STAGE_TYPE.AMERICANO_ETAPAS || options.americanoEtapas === true,
  );
  if (advancedEnabled) return [...all];
  return all.filter((t) => !ADVANCED_STAGE_TYPES.includes(t));
}

/**
 * Modo de divisão dos participantes de uma fase em grupos/chaves.
 *  - SINGLE: a fase é jogada por todos juntos, sem subdivisão (1 grupo único).
 *  - GROUP_COUNT: o admin indica QUANTOS grupos quer; o sistema reparte os
 *    atletas de forma equilibrada (diferença máxima de 1 atleta entre grupos).
 *  - MAX_PER_GROUP: o admin indica o número MÁXIMO de atletas por grupo; o
 *    sistema calcula a menor quantidade de grupos que respeita esse teto e os
 *    mantém equilibrados (diferença máxima de 1 atleta).
 */
export const PHASE_DIVISION_MODE = Object.freeze({
  SINGLE: 'single',
  GROUP_COUNT: 'group_count',
  MAX_PER_GROUP: 'max_per_group',
});

export const PHASE_DIVISION_MODE_LABELS = rotulos({
  [PHASE_DIVISION_MODE.SINGLE]: tk('Grupo único (todos juntos)'),
  [PHASE_DIVISION_MODE.GROUP_COUNT]: tk('Número de grupos'),
  [PHASE_DIVISION_MODE.MAX_PER_GROUP]: tk('Máximo de atletas por grupo'),
});

/**
 * Critério de quem se classifica de cada grupo para a fase seguinte.
 *  - OVERALL: passam os N melhores classificados do grupo, independente de
 *    gênero (ex.: "os dois melhores").
 *  - BY_GENDER: passa o melhor masculino e a melhor feminina (N de cada
 *    gênero), úteis para depois formar duplas mistas (ex.: melhor M + melhor F).
 */
export const PHASE_QUALIFIER_MODE = Object.freeze({
  OVERALL: 'overall',
  BY_GENDER: 'by_gender',
});

export const PHASE_QUALIFIER_MODE_LABELS = rotulos({
  [PHASE_QUALIFIER_MODE.OVERALL]: tk('Melhores classificados (geral)'),
  [PHASE_QUALIFIER_MODE.BY_GENDER]: tk('Melhor(es) de cada gênero (M e F)'),
});

/**
 * Como os classificados da fase anterior alimentam ESTA fase.
 *  - INHERIT_GROUPS: cada grupo anterior vira uma "fonte"; útil para chaves em
 *    que o vencedor/classificado do grupo A enfrenta o do grupo B.
 *  - MERGE_GROUPS: agrupa K grupos anteriores em um novo grupo (A+B → "AB").
 *  - POOL_ALL: junta todos os classificados num único pote e redistribui
 *    conforme o modo de divisão desta fase.
 */
export const PHASE_FEED_MODE = Object.freeze({
  INHERIT_GROUPS: 'inherit_groups',
  MERGE_GROUPS: 'merge_groups',
  POOL_ALL: 'pool_all',
});

export const PHASE_FEED_MODE_LABELS = rotulos({
  [PHASE_FEED_MODE.INHERIT_GROUPS]: tk('Por grupo da fase anterior'),
  [PHASE_FEED_MODE.MERGE_GROUPS]: tk('Fundir grupos (A+B → AB)'),
  [PHASE_FEED_MODE.POOL_ALL]: tk('Juntar todos e redividir'),
});

/**
 * Quando os classificados de cada grupo são um homem + uma mulher
 * (BY_GENDER, 1 de cada), o sistema pode formar uma dupla mista por grupo.
 *  - NONE: cada classificado avança individualmente.
 *  - MIXED_BY_GROUP: forma uma dupla mista (melhor M + melhor F) por grupo.
 *  - PAIR_TOP_TWO: forma uma dupla com os dois melhores classificados do grupo.
 */
export const PHASE_PAIRING_MODE = Object.freeze({
  NONE: 'none',
  MIXED_BY_GROUP: 'mixed_by_group',
  PAIR_TOP_TWO: 'pair_top_two',
});

export const PHASE_PAIRING_MODE_LABELS = rotulos({
  [PHASE_PAIRING_MODE.NONE]: tk('Avançam individualmente'),
  [PHASE_PAIRING_MODE.MIXED_BY_GROUP]: tk('Formar dupla mista por grupo (M + F)'),
  [PHASE_PAIRING_MODE.PAIR_TOP_TWO]: tk('Formar dupla com os 2 melhores do grupo'),
});

/**
 * Como uma fase de CHAVE alimentada pela fase anterior monta os confrontos:
 *  - STANDARD: cabeças-de-chave espalhadas (1ºs colocados em lados opostos,
 *    encontrando-se só nas fases finais) — o chaveamento clássico de
 *    "grupos + mata-mata".
 *  - ADJACENT: pareia os grupos na ordem (vencedor do A × vencedor do B,
 *    C × D…) — o chaveamento "cruzado" por grupos.
 */
export const PHASE_BRACKET_SEEDING = Object.freeze({
  STANDARD: 'standard',
  ADJACENT: 'adjacent',
});

export const PHASE_BRACKET_SEEDING_LABELS = rotulos({
  [PHASE_BRACKET_SEEDING.STANDARD]: tk('Cabeças-de-chave espalhadas (clássico)'),
  [PHASE_BRACKET_SEEDING.ADJACENT]: tk('Cruzado por grupos (A×B, C×D)'),
});

/** Limite de segurança para o número de fases de uma modalidade. */
export const MAX_PHASES_PER_MODALITY = 6;

/**
 * Limite de ETAPAS guardadas — o que `normalizePhases` aceita. É maior que o
 * do editor antigo porque na montagem por etapas cada rodada do mata-mata é
 * uma etapa (grupos + 32 avos + … + final cabem em 12).
 */
export const MAX_STAGES_PER_MODALITY = 12;

/** Conjunto de regras oficiais aplicáveis. */
export const RULESET = Object.freeze({
  CBP: 'cbp', // Confederação Brasileira de Pickleball
  USAP: 'usap', // USA Pickleball
});

export const RULESET_LABELS = rotulos({
  [RULESET.CBP]: tk('Regras Brasileiras (CBP)'),
  [RULESET.USAP]: tk('Regras Americanas (USAP)'),
});

/** Pontuação alvo de um game. */
export const TARGET_SCORE = Object.freeze({
  ELEVEN: 11,
  FIFTEEN: 15,
  TWENTY_ONE: 21,
});

/** Visibilidade/acesso do torneio. */
export const TOURNAMENT_VISIBILITY = Object.freeze({
  PUBLIC: 'public',
  PRIVATE: 'private',
});

export const TOURNAMENT_VISIBILITY_LABELS = rotulos({
  [TOURNAMENT_VISIBILITY.PUBLIC]: tk('Público'),
  [TOURNAMENT_VISIBILITY.PRIVATE]: tk('Privado'),
});

/** Categoria de nível. */
export const SKILL_LEVEL = Object.freeze({
  BEGINNER: 'beginner',
  INTERMEDIATE: 'intermediate',
  INTERMEDIATE_PLUS: 'intermediate_plus',
  ADVANCED: 'advanced',
  PRO: 'pro',
  OPEN: 'open',
  ELITE: 'elite',
});

/**
 * O nome da categoria de nível. Desde 2026-11-12 é a lista OFICIAL de faixas
 * da plataforma (`core/domain/levelBrackets.js` — a mesma da Carreira e da
 * liga); os níveis antigos que não estão nela (`intermediate_plus`, `elite`)
 * seguem com o nome de antes. Nada é migrado.
 */
export const SKILL_LEVEL_LABELS = rotulos({ ...LEVEL_BRACKET_LABEL, ...LEGACY_SKILL_LEVEL_LABEL });

/** Categoria por gênero (CBP). */
export const GENDER_CATEGORY = Object.freeze({
  MALE: 'male',
  FEMALE: 'female',
  MIXED: 'mixed',
  OPEN: 'open',
});

export const GENDER_CATEGORY_LABELS = rotulos({
  [GENDER_CATEGORY.MALE]: tk('Masculino'),
  [GENDER_CATEGORY.FEMALE]: tk('Feminino'),
  [GENDER_CATEGORY.MIXED]: tk('Misto'),
  [GENDER_CATEGORY.OPEN]: tk('Aberto'),
});

/**
 * Preferência do jogador sobre em qual categoria deseja competir quando o
 * torneio tem chaves separadas por categoria (ex.: duplas masculinas,
 * duplas femininas, mistas). Trata-se exclusivamente de uma preferência
 * competitiva — não está relacionada à identidade de gênero da pessoa.
 */
export const COMPETITION_GENDER = Object.freeze({
  MALE: 'male',
  FEMALE: 'female',
});

export const COMPETITION_GENDER_LABELS = rotulos({
  [COMPETITION_GENDER.MALE]: tk('Competir na categoria masculina'),
  [COMPETITION_GENDER.FEMALE]: tk('Competir na categoria feminina'),
});

/**
 * Faixa etária: a LISTA PADRÃO da plataforma (a que todo torneio recebe).
 * O catálogo completo, com a regra de idade de cada faixa, é `AGE_BRACKETS`
 * (`tournamentLists.js`, docs/26 §22). Os ids são GRAVADOS: nunca renomeie.
 */
export const AGE_CATEGORY = Object.freeze({
  OPEN: 'open',
  U19: 'u19',
  A35: '35plus',
  A50: '50plus',
  A60: '60plus',
  A70: '70plus',
});

/**
 * O nome de TODA faixa do catálogo (a padrão e as que o torneio pode
 * escolher). Para mostrar a faixa de uma modalidade use `ageCategoryText`
 * (`tournamentLists.js`): a linha própria do torneio não está aqui.
 */
export const AGE_CATEGORY_LABELS = rotulos({
  [AGE_CATEGORY.OPEN]: tk('Open'),
  u10: tk('Sub-10'),
  u12: tk('Sub-12'),
  u14: tk('Sub-14'),
  u16: tk('Sub-16'),
  u18: tk('Sub-18'),
  [AGE_CATEGORY.U19]: tk('Sub-19'),
  '19plus': '19+',
  '30plus': '30+',
  [AGE_CATEGORY.A35]: '35+',
  '40plus': '40+',
  '45plus': '45+',
  [AGE_CATEGORY.A50]: '50+',
  '55plus': '55+',
  [AGE_CATEGORY.A60]: '60+',
  '65plus': '65+',
  [AGE_CATEGORY.A70]: '70+',
  '75plus': '75+',
  '80plus': '80+',
  '85plus': '85+',
  '90plus': '90+',
});

/** Status do torneio. */
export const TOURNAMENT_STATUS = Object.freeze({
  DRAFT: 'draft',
  // Publicado: visível, com as inscrições ainda por abrir (abrem sozinhas na
  // data marcada — `registrationWindow.js`).
  PUBLISHED: 'published',
  REGISTRATIONS_OPEN: 'registrations_open',
  REGISTRATIONS_CLOSED: 'registrations_closed',
  IN_PROGRESS: 'in_progress',
  FINISHED: 'finished',
  CANCELLED: 'cancelled',
});

/**
 * Os status que quem é de fora pode ver — todos menos o rascunho. Toda
 * CONSULTA de torneios que não é do admin da plataforma filtra
 * `where('status', 'in', VISIBLE_TOURNAMENT_STATUSES)`: sem o filtro a regra
 * do banco recusa a consulta inteira (o rascunho poderia estar no resultado).
 */
export const VISIBLE_TOURNAMENT_STATUSES = Object.freeze([
  'published', 'registrations_open', 'registrations_closed', 'in_progress', 'finished', 'cancelled',
]);

export const TOURNAMENT_STATUS_LABELS = rotulos({
  [TOURNAMENT_STATUS.DRAFT]: tk('Rascunho'),
  [TOURNAMENT_STATUS.PUBLISHED]: tk('Inscrições em breve'),
  [TOURNAMENT_STATUS.REGISTRATIONS_OPEN]: tk('Inscrições abertas'),
  [TOURNAMENT_STATUS.REGISTRATIONS_CLOSED]: tk('Inscrições encerradas'),
  [TOURNAMENT_STATUS.IN_PROGRESS]: tk('Em andamento'),
  [TOURNAMENT_STATUS.FINISHED]: tk('Encerrado'),
  [TOURNAMENT_STATUS.CANCELLED]: tk('Cancelado'),
});

/** Status de uma inscrição em uma modalidade. */
export const REGISTRATION_STATUS = Object.freeze({
  PENDING_PAYMENT: 'pending_payment',
  CONFIRMED: 'confirmed',
  CHECKED_IN: 'checked_in',
  WAITLIST: 'waitlist',
  CANCELLED: 'cancelled',
  WITHDRAWN: 'withdrawn',
});

export const REGISTRATION_STATUS_LABELS = rotulos({
  [REGISTRATION_STATUS.PENDING_PAYMENT]: tk('Pagamento pendente'),
  [REGISTRATION_STATUS.CONFIRMED]: tk('Confirmada'),
  [REGISTRATION_STATUS.CHECKED_IN]: tk('Check-in feito'),
  [REGISTRATION_STATUS.WAITLIST]: tk('Lista de espera'),
  [REGISTRATION_STATUS.CANCELLED]: tk('Cancelada'),
  [REGISTRATION_STATUS.WITHDRAWN]: tk('Desistência (WO)'),
});

/** Status de um jogo. */
export const MATCH_STATUS = Object.freeze({
  SCHEDULED: 'scheduled',
  IN_PROGRESS: 'in_progress',
  FINISHED: 'finished',
  WALKOVER: 'walkover',
  CANCELLED: 'cancelled',
});

export const MATCH_STATUS_LABELS = rotulos({
  [MATCH_STATUS.SCHEDULED]: tk('Agendado'),
  [MATCH_STATUS.IN_PROGRESS]: tk('Em andamento'),
  [MATCH_STATUS.FINISHED]: tk('Encerrado'),
  [MATCH_STATUS.WALKOVER]: tk('WO'),
  [MATCH_STATUS.CANCELLED]: tk('Cancelado'),
});

/** Papel de admin de torneio. */
export const TOURNAMENT_ADMIN_ROLE = Object.freeze({
  OWNER: 'owner',
  ADMIN: 'admin',
});

export const TOURNAMENT_USER_ROLE = Object.freeze({
  OWNER: 'owner',
  ADMIN: 'admin',
  PLAYER: 'player',
  PUBLIC: 'public',
});

/** Capacidade máxima por modalidade. Requisito do produto: até 500 inscritos. */
export const MAX_REGISTRATIONS_PER_MODALITY = 500;

export const REGISTRATION_PROVISIONAL_LABEL = tk('Provisório');

/** Tempo de experiência do usuário em pickleball. */
export const PICKLEBALL_EXPERIENCE = Object.freeze({
  UP_TO_6_MONTHS: 'up_to_6_months',
  SIX_TO_TWELVE_MONTHS: 'six_to_twelve_months',
  ONE_TO_TWO_YEARS: 'one_to_two_years',
  MORE_THAN_TWO_YEARS: 'more_than_two_years',
});

export const PICKLEBALL_EXPERIENCE_LABELS = rotulos({
  [PICKLEBALL_EXPERIENCE.UP_TO_6_MONTHS]: tk('6 meses ou menos'),
  [PICKLEBALL_EXPERIENCE.SIX_TO_TWELVE_MONTHS]: tk('Entre 6 meses e 1 ano'),
  [PICKLEBALL_EXPERIENCE.ONE_TO_TWO_YEARS]: tk('Entre 1 e 2 anos'),
  [PICKLEBALL_EXPERIENCE.MORE_THAN_TWO_YEARS]: tk('Mais de 2 anos'),
});

/** Status de uma quadra. */
export const COURT_STATUS = Object.freeze({
  AVAILABLE: 'available',
  IN_USE: 'in_use',
  MAINTENANCE: 'maintenance',
  CLOSED: 'closed',
});

export const COURT_STATUS_LABELS = rotulos({
  [COURT_STATUS.AVAILABLE]: tk('Disponível'),
  [COURT_STATUS.IN_USE]: tk('Em uso'),
  [COURT_STATUS.MAINTENANCE]: tk('Manutenção'),
  [COURT_STATUS.CLOSED]: tk('Fechada'),
});

/** Templates de torneio pré-configurados. */
export const TOURNAMENT_TEMPLATE = Object.freeze({
  ROUND_ROBIN_SIMPLE: 'round_robin_simple',
  GROUPS_THEN_KO: 'groups_then_ko',
  SINGLE_KO: 'single_ko',
  DOUBLE_KO: 'double_ko',
  SWISS_THEN_KO: 'swiss_then_ko',
  AMERICANO_OPEN: 'americano_open',
});

export const TOURNAMENT_TEMPLATE_LABELS = rotulos({
  [TOURNAMENT_TEMPLATE.ROUND_ROBIN_SIMPLE]: tk('Pontos corridos (simples)'),
  [TOURNAMENT_TEMPLATE.GROUPS_THEN_KO]: tk('Grupos + mata-mata'),
  [TOURNAMENT_TEMPLATE.SINGLE_KO]: tk('Eliminação simples'),
  [TOURNAMENT_TEMPLATE.DOUBLE_KO]: tk('Dupla eliminação'),
  [TOURNAMENT_TEMPLATE.SWISS_THEN_KO]: tk('Suíço + mata-mata'),
  [TOURNAMENT_TEMPLATE.AMERICANO_OPEN]: tk('Americana aberta'),
});
