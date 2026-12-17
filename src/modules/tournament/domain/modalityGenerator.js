/**
 * Gerar modalidades a partir das listas do torneio (docs/26 §22.6, flag
 * `tournament_lists`): formatos × gêneros × faixas etárias × níveis viram uma
 * prévia, cada linha com nome editável, e as marcadas são criadas pelo mesmo
 * `createModality` de "Nova modalidade". Domínio puro: recebe as opções já
 * com rótulo (as da tela) e devolve as combinações.
 */
import { AGE_CATEGORY, GENDER_CATEGORY, MODALITY_FORMAT } from './constants.js';
import { ageChoiceFields } from './tournamentLists.js';
import { levelChoiceFields } from './modalityLevel.js';

export const GENERATOR_MAX = 60;
const NAME_MAX = 80;

const chave = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * @param {{ formats, genders, ages, levels }} escolhas  listas de `{ value, label }`
 * @param {{ ageList?, levelList?, existingNames?: string[] }} ctx
 * @returns {{ rows: Array<{ key, name, fields, duplicate }>, skipped: number, tooMany: boolean }}
 */
export function generateModalities({ formats = [], genders = [], ages = [], levels = [] } = {}, ctx = {}) {
  const { ageList = null, levelList = null, existingNames = [] } = ctx;
  const existentes = new Set(existingNames.map(chave));
  const vistas = new Set();
  const rows = [];
  let skipped = 0;
  let total = 0;
  for (const f of formats) for (const g of genders) for (const a of ages) for (const l of levels) {
    // Simples misto não existe: um jogador por lado não faz "um de cada".
    if (f.value === MODALITY_FORMAT.SINGLES && g.value === GENDER_CATEGORY.MIXED) { skipped += 1; continue; }
    total += 1;
    if (rows.length >= GENERATOR_MAX) continue;
    const partes = [f.label, g.label, a.value === AGE_CATEGORY.OPEN ? '' : a.label, l.label];
    const name = partes.filter(Boolean).join(' ').slice(0, NAME_MAX);
    const key = `${f.value}|${g.value}|${a.value}|${l.value}`;
    rows.push({
      key,
      name,
      fields: {
        format: f.value,
        gender_category: g.value,
        ...ageChoiceFields(a.value, ageList),
        ...levelChoiceFields(l.value, levelList),
      },
      duplicate: existentes.has(chave(name)) || vistas.has(chave(name)),
    });
    vistas.add(chave(name));
  }
  return { rows, skipped, tooMany: total > GENERATOR_MAX };
}

/** O nome que vai gravar: o digitado (aparado) ou, vazio, o sugerido. */
export const generatedName = (row, typed) => (String(typed ?? '').trim() || row.name).slice(0, NAME_MAX);
