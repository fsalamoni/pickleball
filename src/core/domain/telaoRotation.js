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
  'andamento', 'proximos', 'resultados', 'classificacao', 'chave', 'dia_de_jogo', 'agenda', 'patrocinio',
]);

/** Os tempos por tela oferecidos (segundos). */
export const ROTATION_SECONDS = Object.freeze([10, 15, 20, 30, 45, 60]);
export const DEFAULT_ROTATION_SECONDS = 20;

/**
 * A JANELA dos próximos jogos (minutos; `0` = todos): "Próximos" mostra só o
 * que começa até agora + janela. É também a distância que separa uma parte do
 * evento "perto" de uma "distante". URL `janela`.
 */
export const WINDOW_MINUTES = Object.freeze([30, 45, 60, 90, 120, 0]);
export const DEFAULT_WINDOW_MINUTES = 60;

/**
 * De quanto em quanto tempo uma parte DISTANTE (começa depois da janela)
 * aparece na rotação (minutos; `0` = sempre, como as outras). URL `distantes`.
 */
export const DISTANT_EVERY_MINUTES = Object.freeze([0, 5, 10, 15, 30]);
export const DEFAULT_DISTANT_EVERY = 10;

function normFrom(lista, v) {
  if (v == null || v === '') return null;
  const n = Number(v);
  return lista.includes(n) ? n : null;
}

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
 * @param {{ rodar?: string|null, tempo?: string|null, telas?: string|null, janela?: string|null, distantes?: string|null }} [url]
 * @param {{ on?: boolean, seconds?: number, kinds?: string[], window?: number, distantEvery?: number }|null} [saved]
 * @returns {{ on: boolean, seconds: number, kinds: string[], window: number, distantEvery: number }}
 */
export function resolveRotation(url = {}, saved = null) {
  const rodar = url?.rodar;
  const on = rodar === '1' ? true : rodar === '0' ? false : Boolean(saved?.on);
  const seconds = normSeconds(url?.tempo) ?? normSeconds(saved?.seconds) ?? DEFAULT_ROTATION_SECONDS;
  const kinds = normKinds(url?.telas) ?? normKinds(saved?.kinds) ?? [...TELAO_SLIDE_KINDS];
  const window = normFrom(WINDOW_MINUTES, url?.janela) ?? normFrom(WINDOW_MINUTES, saved?.window) ?? DEFAULT_WINDOW_MINUTES;
  const distantEvery = normFrom(DISTANT_EVERY_MINUTES, url?.distantes)
    ?? normFrom(DISTANT_EVERY_MINUTES, saved?.distantEvery) ?? DEFAULT_DISTANT_EVERY;
  return { on, seconds, kinds, window, distantEvery };
}

/**
 * Os parâmetros de URL das escolhas — só o que difere do padrão, para o link
 * ficar curto.
 */
export function rotationParams({ on, seconds, kinds, window, distantEvery }) {
  const p = { rodar: on ? '1' : '0' };
  if (normSeconds(seconds) && seconds !== DEFAULT_ROTATION_SECONDS) p.tempo = String(seconds);
  const ks = normKinds(kinds);
  if (ks && ks.length < TELAO_SLIDE_KINDS.length) p.telas = ks.join(',');
  const j = normFrom(WINDOW_MINUTES, window);
  if (j != null && j !== DEFAULT_WINDOW_MINUTES) p.janela = String(j);
  const d = normFrom(DISTANT_EVERY_MINUTES, distantEvery);
  if (d != null && d !== DEFAULT_DISTANT_EVERY) p.distantes = String(d);
  return p;
}

/** Quando a tela começa (ms), ou `null` se ela já está valendo. */
export const slideStartsAt = (s) => {
  const v = Number(s?.startsAt ?? (s?.kind === 'dia_de_jogo' ? s?.at : null));
  return Number.isFinite(v) && v > 0 ? v : null;
};

/**
 * A parte do evento que só começa DEPOIS da janela (docs/14 §6.3): a do
 * torneio que ainda não teve jogo, o dia de jogo da tarde visto de manhã.
 * Sem janela (`0` = todos), uma hora é a distância.
 */
export function isDistantSlide(slide, { now, windowMinutes }) {
  const inicio = slideStartsAt(slide);
  if (inicio == null || !Number.isFinite(Number(now))) return false;
  const janela = Number(windowMinutes) > 0 ? Number(windowMinutes) : 60;
  return inicio > Number(now) + janela * 60000;
}

/**
 * As telas que RODAM agora. As distantes entram só de `distantEvery` em
 * `distantEvery` minutos — `due` diz se é a vez delas (quem roda as telas
 * guarda quando elas passaram pela última vez); `0` = sempre.
 * @returns {{ list: object[], distant: string[] }} `distant`: as chaves das distantes da lista
 */
export function rotationPlaylist(slides = [], { now, windowMinutes, distantEvery, due = true } = {}) {
  const distantes = (slides || []).filter((s) => isDistantSlide(s, { now, windowMinutes }));
  const mostrar = !Number(distantEvery) || due;
  // Só distantes: elas são tudo o que há para mostrar — rodam sempre.
  const perto = (slides || []).filter((s) => !distantes.includes(s));
  const list = mostrar || perto.length === 0 ? [...(slides || [])] : perto;
  return { list, distant: list.filter((s) => distantes.includes(s)).map((s) => s.key) };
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
