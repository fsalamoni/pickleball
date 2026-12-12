/**
 * O telão que RODA AS TELAS sozinho (docs/14 §6): a regra das escolhas —
 * quanto tempo cada tela fica, quais tipos de tela entram — e a navegação
 * entre elas. Puro; quem monta a lista de telas é o telão (torneio ou evento).
 *
 * A escolha mora na URL (`?rodar=1&tempo=20&telas=andamento,chave`) — assim
 * quem organiza copia o link pronto para a TV — e, na falta dela, no que o
 * navegador guardou (`viewPreference`). **Nada vai para o banco.**
 */

/** Os tipos de tela, na ordem em que aparecem nas escolhas. Valores de URL: contrato. */
export const TELAO_SLIDE_KINDS = Object.freeze([
  'andamento', 'proximos', 'resultados', 'classificacao', 'chave', 'dia_de_jogo',
]);

/** Os tempos por tela oferecidos (segundos). */
export const ROTATION_SECONDS = Object.freeze([10, 15, 20, 30, 45, 60]);
export const DEFAULT_ROTATION_SECONDS = 20;

const KINDS = new Set(TELAO_SLIDE_KINDS);

function normSeconds(v) {
  const n = Number(v);
  return ROTATION_SECONDS.includes(n) ? n : null;
}

function normKinds(v) {
  if (v == null) return null;
  const lista = (Array.isArray(v) ? v : String(v).split(','))
    .map((k) => String(k).trim()).filter((k) => KINDS.has(k));
  // Nenhum tipo válido não é escolha: uma lista vazia deixaria o telão sem
  // tela nenhuma — vale o padrão (todos).
  return lista.length ? TELAO_SLIDE_KINDS.filter((k) => lista.includes(k)) : null;
}

/**
 * As escolhas valendo: a URL vence o que foi guardado, que vence o padrão.
 * @param {{ rodar?: string|null, tempo?: string|null, telas?: string|null }} [url]
 * @param {{ on?: boolean, seconds?: number, kinds?: string[] }|null} [saved]
 * @returns {{ on: boolean, seconds: number, kinds: string[] }}
 */
export function resolveRotation(url = {}, saved = null) {
  const rodar = url?.rodar;
  const on = rodar === '1' ? true : rodar === '0' ? false : Boolean(saved?.on);
  const seconds = normSeconds(url?.tempo) ?? normSeconds(saved?.seconds) ?? DEFAULT_ROTATION_SECONDS;
  const kinds = normKinds(url?.telas) ?? normKinds(saved?.kinds) ?? [...TELAO_SLIDE_KINDS];
  return { on, seconds, kinds };
}

/**
 * Os parâmetros de URL das escolhas — só o que difere do padrão, para o link
 * ficar curto.
 */
export function rotationParams({ on, seconds, kinds }) {
  const p = { rodar: on ? '1' : '0' };
  if (normSeconds(seconds) && seconds !== DEFAULT_ROTATION_SECONDS) p.tempo = String(seconds);
  const ks = normKinds(kinds);
  if (ks && ks.length < TELAO_SLIDE_KINDS.length) p.telas = ks.join(',');
  return p;
}

/** As telas dos tipos escolhidos. */
export function slidesOfKinds(slides = [], kinds = TELAO_SLIDE_KINDS) {
  const ks = new Set(kinds || TELAO_SLIDE_KINDS);
  return (slides || []).filter((s) => ks.has(s.kind));
}

/**
 * A posição da tela atual. A lista muda enquanto o telão roda (um jogo
 * termina, uma fase começa): a tela atual é seguida pela CHAVE, e a que sumiu
 * cede o lugar à que ocupa agora a posição dela (`lastIndex`).
 * @returns {number} -1 quando não há telas
 */
export function slideIndex(slides = [], key = null, lastIndex = 0) {
  if (!slides.length) return -1;
  const i = slides.findIndex((s) => s.key === key);
  if (i >= 0) return i;
  return Math.min(Math.max(0, Number(lastIndex) || 0), slides.length - 1);
}

/**
 * A chave da tela seguinte (`step` 1) ou anterior (−1), dando a volta. Se a
 * tela atual sumiu, a seguinte é a que agora ocupa a posição dela.
 */
export function stepSlide(slides = [], key = null, step = 1, lastIndex = 0) {
  if (!slides.length) return null;
  const n = slides.length;
  const i = slides.findIndex((s) => s.key === key);
  const base = i >= 0 ? i : Math.min(Math.max(0, Number(lastIndex) || 0), n - 1) - (step > 0 ? 1 : 0);
  return slides[(((base + step) % n) + n) % n].key;
}
