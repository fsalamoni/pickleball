/**
 * ⭐ A TABELA DE PADRONIZAÇÃO de níveis da plataforma (decisão do Flavio,
 * 2026-12-17). Toda forma de dizer um nível — a categoria do torneio (faixa
 * oficial, descritiva, antiga ou um nome próprio como "Intermediário A"), o
 * nível que a pessoa DECLAROU no cadastro, o DUPR e o nível 2–8 da plataforma —
 * cai numa das seis FAIXAS abaixo, e é por elas que se diz se alguém serve
 * para uma categoria.
 *
 *   | faixa             | DUPR ou nível 2–8         | declarou            |
 *   |-------------------|---------------------------|---------------------|
 *   | Iniciante         | até 2,999                 | iniciante           |
 *   | Intermediário     | 3,000 a 3,999             | intermediário       |
 *   |   básico (A)      | 3,000 a 3,499             | intermediário (A)   |
 *   |   plus (B)        | 3,500 a 3,999             | intermediário plus  |
 *   | Avançado          | 4,000 a 4,499             | avançado            |
 *   | PRO               | 4,500 em diante           | PRO (ou Open 5.0+)  |
 *
 * A pessoa SERVE para a categoria quando QUALQUER um dos três confere: o nível
 * declarado, o DUPR ou o nível 2–8 da plataforma (regra do Flavio: "aqueles que
 * se declararam como … ou … DUPR … ou … nível 2-8"). Os intervalos são
 * fechados embaixo e abertos em cima (3,999 é intermediário; 4,000 já é
 * avançado), então quem está "no meio" nunca cai num buraco entre faixas.
 * OPEN não tem faixa: serve para todo mundo. Nada é gravado nem migrado — a
 * tabela só LÊ o que já existe.
 *
 * Lógica pura, sem I/O.
 */
import { t, tk, fmtNumero } from '@/core/i18n';

export const LEVEL_BAND = Object.freeze({
  BEGINNER: 'beginner',
  INTERMEDIATE: 'intermediate',
  INTERMEDIATE_A: 'intermediate_a',
  INTERMEDIATE_B: 'intermediate_b',
  ADVANCED: 'advanced',
  PRO: 'pro',
});

/** `[mínimo, teto)` de cada faixa — o teto NÃO entra. */
export const LEVEL_BAND_RANGE = Object.freeze({
  beginner: Object.freeze([0, 3]),
  intermediate: Object.freeze([3, 4]),
  intermediate_a: Object.freeze([3, 3.5]),
  intermediate_b: Object.freeze([3.5, 4]),
  advanced: Object.freeze([4, 4.5]),
  pro: Object.freeze([4.5, Infinity]),
});

export const LEVEL_BAND_LABEL = Object.freeze({
  beginner: tk('Iniciante'),
  intermediate: tk('Intermediário'),
  intermediate_a: tk('Intermediário básico (A)'),
  intermediate_b: tk('Intermediário plus (B)'),
  advanced: tk('Avançado'),
  pro: tk('PRO'),
});

/** Todo código conhecido → faixa. `null` = aberto (OPEN): serve para todos. */
const CODE_BAND = Object.freeze({
  // A lista oficial de faixas (`levelBrackets.js`).
  '2.000-2.999': 'beginner',
  '3.000-3.499': 'intermediate_a',
  '3.500-3.999': 'intermediate_b',
  '3.000-3.999': 'intermediate',
  '4.000-4.499': 'advanced',
  '4.500+': 'pro',
  beginner: 'beginner',
  intermediate: 'intermediate',
  advanced: 'advanced',
  pro: 'pro',
  open: null,
  // Os antigos da categoria do torneio.
  intermediate_plus: 'intermediate_b',
  elite: 'pro',
  // O nível DECLARADO no cadastro (`leveling_level`, tabela de nivelamento).
  iniciante_1: 'beginner',
  iniciante_2: 'beginner',
  iniciante_plus: 'beginner',
  intermediario: 'intermediate',
  intermediario_plus: 'intermediate_b',
  avancado: 'advanced',
});

/** O nível declarado "Open (5.0+)" é um nível de jogador, não uma categoria aberta. */
const DECLARED_OPEN = 'pro';

const semAcento = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** A faixa (a mais estreita) que contém um número da régua 2–8. */
export function bandOfNumber(n) {
  const v = Number(n);
  if (!Number.isFinite(v) || v <= 0) return null;
  if (v < 3) return 'beginner';
  if (v < 3.5) return 'intermediate_a';
  if (v < 4) return 'intermediate_b';
  if (v < 4.5) return 'advanced';
  return 'pro';
}

/** "3,999" → 4 (o teto aberto); "3.5" → 3,5. */
const tetoAberto = (n) => (Math.round(n * 1000) % 1000 % 500 === 499 ? Math.round(n * 1000 + 1) / 1000 : n);

/**
 * Lê um nome livre ("Intermediário A", "Inter B", "3.0–3.5", "4,5+", "Open").
 * → `{ range, band }`, `{ open: true }` ou `null` (não deu para entender).
 */
function fromText(texto) {
  const s = semAcento(texto);
  if (!s) return null;
  if (/\b(open|aberto|aberta|livre)\b/.test(s)) return { open: true };
  const nums = (s.match(/\d+(?:[.,]\d+)?/g) || []).map((x) => Number(x.replace(',', '.'))).filter((x) => x >= 1 && x <= 8);
  if (nums.length >= 2 && nums[1] > nums[0]) return { range: [nums[0], tetoAberto(nums[1])], band: null };
  if (nums.length === 1 && /\+|acima|mais/.test(s)) return { range: [nums[0], Infinity], band: null };
  let band = null;
  if (/inic|beginner|estreante/.test(s)) band = 'beginner';
  else if (/\binter/.test(s)) {
    if (/plus|\+|\bb\b|avanc|alto|superior/.test(s)) band = 'intermediate_b';
    else if (/\ba\b|basic|baixo|inferior/.test(s)) band = 'intermediate_a';
    else band = 'intermediate';
  } else if (/avanc|advanced/.test(s)) band = 'advanced';
  else if (/\bpro\b|elite|profission/.test(s)) band = 'pro';
  if (band) return { range: LEVEL_BAND_RANGE[band], band };
  if (nums.length === 1) {
    const b = bandOfNumber(nums[0]);
    return b ? { range: LEVEL_BAND_RANGE[b], band: b } : null;
  }
  return null;
}

/**
 * A faixa de uma CATEGORIA (código gravado e, na categoria própria, o nome).
 * → `{ range: [min, teto), band }`, `{ open: true }` (serve para todos) ou
 * `null` (desconhecida: nunca barra ninguém).
 */
export function categoryBand(code, label = '') {
  if (!code) return null;
  if (Object.prototype.hasOwnProperty.call(CODE_BAND, code)) {
    const band = CODE_BAND[code];
    return band ? { range: LEVEL_BAND_RANGE[band], band } : { open: true };
  }
  return fromText(code === 'other' ? label : `${code} ${label}`);
}

/** A faixa do nível DECLARADO de um jogador (código do cadastro ou nome). */
export function declaredBand(code) {
  if (!code) return null;
  if (code === 'open') return { range: LEVEL_BAND_RANGE[DECLARED_OPEN], band: DECLARED_OPEN };
  const r = categoryBand(code);
  return r && !r.open ? r : null;
}

const dentro = (n, [min, teto]) => n >= min && n < teto;
const sobrepoe = ([a, b], [c, d]) => a < d && c < b;
const numero = (v) => {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 1 && n <= 8 ? n : null;
};
const fmt3 = (n) => fmtNumero(n, { minimumFractionDigits: 3, maximumFractionDigits: 3 });

/**
 * O jogador serve para a categoria? Confere os três: DUPR, nível 2–8 da
 * plataforma e nível declarado — QUALQUER um que confira basta.
 *
 * @param {{ range: number[] }|{ open: true }|null} category `categoryBand(...)`
 * @param {{ dupr?: number|null, platform?: number|null, declared?: string|null, declaredLabel?: string }} player
 * @returns {{ side: null|'up'|'down', by: 'dupr'|'platform'|'declared', value: string }|null}
 *   `side: null` = serve (por `by`); `'up'` = a categoria está ACIMA do
 *   jogador; `'down'` = abaixo. `null` = categoria aberta/desconhecida ou
 *   nada se sabe do jogador. Sem nenhum que confira, quem decide o lado é o
 *   mais confiável que se conhece: DUPR → nível 2–8 → declarado.
 */
export function playerVsCategory(category, { dupr = null, platform = null, declared = null, declaredLabel = '' } = {}) {
  if (!category || category.open || !category.range) return null;
  const range = category.range;
  const fontes = [];
  const d = numero(dupr);
  if (d != null) fontes.push({ by: 'dupr', min: d, max: d, value: t('DUPR {n}', { n: fmt3(d) }) });
  const p = numero(platform);
  if (p != null) fontes.push({ by: 'platform', min: p, max: p, value: t('nível 2–8 da plataforma {n}', { n: fmt3(p) }) });
  const dec = declaredBand(declared);
  if (dec) fontes.push({ by: 'declared', min: dec.range[0], max: dec.range[1], faixa: dec.range, value: declaredLabel || t(LEVEL_BAND_LABEL[dec.band] || '') || String(declared) });
  if (fontes.length === 0) return null;
  const confere = fontes.find((f) => (f.faixa ? sobrepoe(f.faixa, range) : dentro(f.min, range)));
  if (confere) return { side: null, by: confere.by, value: confere.value };
  const f = fontes[0];
  const abaixo = f.faixa ? f.max <= range[0] : f.min < range[0];
  return { side: abaixo ? 'up' : 'down', by: f.by, value: f.value };
}

/** "de 3,000 a 3,999", "até 2,999", "a partir de 4,500" — para explicar a faixa. */
export function bandRangeText(range) {
  if (!range) return '';
  const [min, teto] = range;
  const ate = teto === Infinity ? null : Math.round((teto - 0.001) * 1000) / 1000;
  if (ate == null) return t('a partir de {n}', { n: fmt3(min) });
  if (min <= 0) return t('até {n}', { n: fmt3(ate) });
  return t('de {de} a {ate}', { de: fmt3(min), ate: fmt3(ate) });
}
