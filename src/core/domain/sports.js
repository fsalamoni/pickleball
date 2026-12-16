/**
 * ⭐ O CATÁLOGO DE ESPORTES da plataforma — fonte única (docs/62).
 *
 * A plataforma nasceu só de pickleball e passou a receber outros esportes de
 * raquete (decisão do Flavio, 2026-12-15): uma conta, um banco, e o esporte
 * como uma informação a mais em cada coisa (quadra, jogo, torneio, ranking).
 *
 * As quatro regras que este arquivo sustenta:
 *  1. **Sem esporte gravado = pickleball.** Nada do que já existe é migrado:
 *     `sportOf(doc)` e `sportsOf(doc)` respondem pickleball quando o campo
 *     falta. Nunca leia `doc.sport`/`doc.sports` direto numa tela.
 *  2. **Cada esporte novo tem a SUA flag** (`SPORT_META[id].flag`, grupo
 *     "Esportes" do painel). O pickleball não tem flag: está sempre ligado.
 *     Com todas desligadas, `enabledSports` devolve só o pickleball e nenhuma
 *     tela mostra seletor nem selo de esporte (`showsSports`).
 *  3. **A flag tira a opção de ESCOLHER, nunca esconde o que está gravado**:
 *     `sportChoices(flags, atuais)` sempre inclui os esportes que a coisa já
 *     tem, mesmo com a flag deles desligada.
 *  4. **Os ids são GRAVADOS** (`arena_courts.sports`, `arenas.sports`…):
 *     nunca renomeie. Esporte novo entra no fim de `SPORT` e de `SPORT_META`.
 *
 * Os ids só são escritos AQUI: o resto do código usa `SPORT.X`
 * (guarda `src/core/guards/multiEsportes.test.js`).
 *
 * Lógica pura.
 */
import { t, tk } from '@/core/i18n';
import { FEATURE_FLAG } from '@/core/featureFlags';

export const SPORT = Object.freeze({
  PICKLEBALL: 'pickleball',
  BEACH_TENNIS: 'beach_tennis',
  TENNIS: 'tennis',
  PADEL: 'padel',
  BADMINTON: 'badminton',
  TABLE_TENNIS: 'table_tennis',
  SQUASH: 'squash',
});

/** O esporte de tudo o que não diz qual é (regra 1). */
export const DEFAULT_SPORT = SPORT.PICKLEBALL;

/**
 * `flag`: a chave que libera o esporte (ausente = sempre ligado).
 * `venue`: onde se joga — `court` (quadra) ou `table` (mesa).
 * A ordem das chaves é a ordem de exibição.
 */
export const SPORT_META = Object.freeze({
  [SPORT.PICKLEBALL]: Object.freeze({ label: tk('Pickleball'), flag: null, venue: 'court' }),
  [SPORT.BEACH_TENNIS]: Object.freeze({ label: tk('Beach tennis'), flag: FEATURE_FLAG.SPORT_BEACH_TENNIS, venue: 'court' }),
  [SPORT.TENNIS]: Object.freeze({ label: tk('Tênis'), flag: FEATURE_FLAG.SPORT_TENNIS, venue: 'court' }),
  [SPORT.PADEL]: Object.freeze({ label: tk('Padel'), flag: FEATURE_FLAG.SPORT_PADEL, venue: 'court' }),
  [SPORT.BADMINTON]: Object.freeze({ label: tk('Badminton'), flag: FEATURE_FLAG.SPORT_BADMINTON, venue: 'court' }),
  [SPORT.TABLE_TENNIS]: Object.freeze({ label: tk('Tênis de mesa'), flag: FEATURE_FLAG.SPORT_TABLE_TENNIS, venue: 'table' }),
  [SPORT.SQUASH]: Object.freeze({ label: tk('Squash'), flag: FEATURE_FLAG.SPORT_SQUASH, venue: 'court' }),
});

/** Todos os esportes do catálogo, na ordem de exibição. */
export const SPORT_IDS = Object.freeze(Object.keys(SPORT_META));

/** As flags dos esportes, na ordem do catálogo (o grupo "Esportes" do painel). */
export const SPORT_FLAGS = Object.freeze(SPORT_IDS.map((id) => SPORT_META[id].flag).filter(Boolean));

export function isSport(id) {
  return typeof id === 'string' && Object.hasOwn(SPORT_META, id);
}

/** Nome do esporte no idioma da pessoa (id desconhecido aparece como foi gravado). */
export function sportLabel(id) {
  return isSport(id) ? t(SPORT_META[id].label) : String(id || '');
}

/** O esporte se joga em MESA (tênis de mesa)? Decide a palavra na tela: "mesa" no lugar de "quadra". */
export function playsOnTable(id) {
  return isSport(id) && SPORT_META[id].venue === 'table';
}

/**
 * O esporte começa em SIMPLES? Tênis de mesa e squash são, antes de tudo,
 * jogos de um contra um; nos outros o padrão é duplas. É só o ponto de
 * partida: simples e duplas seguem disponíveis em todos.
 */
export function startsInSingles(id) {
  return id === SPORT.TABLE_TENNIS || id === SPORT.SQUASH;
}

/** O esporte de um documento com campo `sport` (ausente = pickleball). */
export function sportOf(doc) {
  const s = doc?.sport;
  return typeof s === 'string' && s ? s : DEFAULT_SPORT;
}

/**
 * O campo `sport` de um documento NOVO (dia de jogo, convite), pronto para
 * espalhar: o pickleball não grava nada — com as flags de esporte desligadas
 * o documento é o de sempre (regra 2). Id desconhecido também não grava.
 */
export function sportField(id) {
  return isSport(id) && id !== DEFAULT_SPORT ? { sport: id } : {};
}

/**
 * A LISTA de esportes de uma coisa (professor, clube) numa edição: só
 * pickleball (ou nada) = `null`, que o serviço apaga (pickleball não grava
 * nada). Sem lista na entrada, nada é tocado.
 */
export function sportsPatch(list) {
  if (!Array.isArray(list)) return {};
  const lista = normalizeSports(list);
  return { sports: lista.some((s) => s !== DEFAULT_SPORT) ? lista : null };
}

/** O mesmo campo numa EDIÇÃO: voltar ao pickleball apaga a marca (`null`). */
export function sportPatch(id) {
  return { sport: sportField(id).sport || null };
}

/** O documento é de pickleball? (sem esporte gravado = pickleball) */
export function isDefaultSport(doc) {
  return sportOf(doc) === DEFAULT_SPORT;
}

/** Só os conhecidos, sem repetição, na ordem do catálogo. Para GRAVAR. */
export function normalizeSports(list) {
  const set = new Set(Array.isArray(list) ? list : []);
  return SPORT_IDS.filter((id) => set.has(id));
}

/**
 * Os esportes de um documento com campo `sports[]` (ausente ou vazio =
 * pickleball). Um id que este código não conhece continua na lista, no fim:
 * o que está gravado não some.
 */
export function sportsOf(doc) {
  const raw = Array.isArray(doc?.sports) ? doc.sports.filter((s) => typeof s === 'string' && s) : [];
  if (raw.length === 0) return [DEFAULT_SPORT];
  const conhecidos = normalizeSports(raw);
  const outros = [...new Set(raw.filter((s) => !isSport(s)))];
  return [...conhecidos, ...outros];
}

/**
 * O nível que a pessoa DECLAROU em cada esporte que joga (`sport_levels`, um
 * id do catálogo `sportLevels.js` por esporte). O pickleball não mora aqui:
 * tem a régua própria (`leveling_level`, DUPR). Só entram os esportes da
 * lista — a gravação é por `merge`, e o nível de um esporte que a pessoa
 * tirou fica no documento sem valer.
 */
export function sportLevelsOf(doc, sports = sportsOf(doc)) {
  const raw = doc?.sport_levels;
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const id of sports) {
    const v = raw[id];
    if (id !== DEFAULT_SPORT && isSport(id) && typeof v === 'string' && v && v.length <= 20) out[id] = v;
  }
  return out;
}

/**
 * O nível que o perfil declara PARA o esporte de um documento (modalidade,
 * inscrição). No pickleball é o que quem chama já lia (`pickleballLevel`, o
 * código de nível do cadastro); em outro esporte é o que a pessoa declarou
 * NAQUELE esporte, e na falta dele `null` — o nível de pickleball nunca entra
 * no lugar (docs/62 §5D).
 */
export function declaredLevelIn(profile, doc, pickleballLevel = null) {
  if (isDefaultSport(doc)) return pickleballLevel;
  return sportLevelsOf(profile)[sportOf(doc)] || null;
}

/** Os esportes liberados na plataforma: o pickleball e os de flag ligada. */
export function enabledSports(flags) {
  return SPORT_IDS.filter((id) => {
    const { flag } = SPORT_META[id];
    return !flag || Boolean(flags?.[flag]);
  });
}

/**
 * O que um seletor oferece: os liberados MAIS os que a coisa já tem
 * (regra 3). Só o pickleball ⇒ a tela não mostra seletor.
 */
export function sportChoices(flags, current = []) {
  const set = new Set([...enabledSports(flags), ...(Array.isArray(current) ? current : [])]);
  return [...SPORT_IDS.filter((id) => set.has(id)), ...[...set].filter((id) => !isSport(id))];
}

/**
 * A tela fala de esporte? Só quando há mais de um esporte liberado, ou quando
 * a coisa mostrada não é (só) de pickleball. Com as flags desligadas e tudo
 * de pickleball, nada muda na tela (regra 2).
 */
export function showsSports(flags, sports = []) {
  if (enabledSports(flags).length > 1) return true;
  return (Array.isArray(sports) ? sports : []).some((s) => s && s !== DEFAULT_SPORT);
}
