/**
 * O VÍDEO AO VIVO da câmera na central, e os ajustes de imagem feitos de lá
 * (docs/53 §5e). Celular preso no alto é só uma câmera: quem organiza vê a
 * imagem dele no PC, confere o enquadramento e mexe no obturador, no brilho,
 * no zoom, no foco e na lente sem subir na escada.
 *
 * O vídeo vai DIRETO do aparelho para a central (WebRTC, ponto a ponto): não
 * passa pelo servidor e não é gravado. O banco só leva o aperto de mão, no
 * mesmo `line_calib/{camId}` da calibração pela central: quem organiza grava
 * a oferta (`rtc_o`), a câmera a resposta (`rtc_a`) — a convidada, pela função
 * `lineGuest`. Os ajustes vão por um canal de dados da própria conexão.
 *
 * Aqui só o que não depende do navegador: o formato das mensagens, qual
 * oferta a câmera atende e a "trilha remota" que a central entrega ao mesmo
 * `WebcamTuning` da câmera, como se a câmera estivesse plugada no PC.
 */

/** Servidor público só para descobrir o endereço (na rede da arena nem é usado). */
export const LIVE_ICE_SERVERS = Object.freeze([{ urls: 'stun:stun.l.google.com:19302' }]);
/** Teto do texto da oferta/resposta (uma oferta comum tem 3–6 mil caracteres). */
export const SDP_MAX = 20000;
/** Sem resposta da câmera nesse tempo, a central desiste (a convidada pergunta de 4 em 4 s). */
export const ANSWER_TIMEOUT_MS = 25000;
/** De quanto em quanto tempo a câmera conta à central como está (ms). */
export const STATE_EVERY_MS = 1000;
/** Um ajuste sem resposta da câmera nesse tempo é dado como recusado. */
export const APPLY_TIMEOUT_MS = 6000;
/**
 * O vídeo para a central é para OLHAR, não para julgar: 15 quadros/s e até
 * 2,5 Mbit/s, com a resolução mantida (a linha tem de aparecer nítida). Quem
 * julga é o próprio aparelho, sobre o vídeo cheio dele.
 */
export const LIVE_ENCODING = Object.freeze({ maxFramerate: 15, maxBitrate: 2_500_000 });

const ID_RE = /^[A-Za-z0-9_-]{8,40}$/;

/** `{ id, sdp }` com cara de oferta/resposta (o que vem do banco é conferido). */
export function validRtc(x) {
  return Boolean(x && typeof x === 'object' && typeof x.id === 'string' && ID_RE.test(x.id)
    && typeof x.sdp === 'string' && x.sdp.length > 0 && x.sdp.length <= SDP_MAX);
}

/** Um id novo para a oferta. */
export function newOfferId(rand = Math.random) {
  return `v${Date.now().toString(36)}${Math.floor(rand() * 1e9).toString(36)}`.slice(0, 40);
}

/**
 * A câmera atende uma oferta? Só a que chegou DEPOIS que ela abriu (a que já
 * estava no documento é de uma conexão antiga, de antes de a página recarregar)
 * e que ela ainda não atendeu.
 * @param {object|null} offer `rtc_o` do documento
 * @param {{ first: boolean, answered: string|null }} seen
 * @returns {{ answer: boolean, seen: { first: boolean, answered: string|null } }}
 */
export function offerToAnswer(offer, seen) {
  const id = validRtc(offer) ? offer.id : null;
  if (seen.first) return { answer: false, seen: { first: false, answered: id } };
  if (!id || id === seen.answered) return { answer: false, seen };
  return { answer: true, seen: { first: false, answered: id } };
}

/** A resposta da câmera é a desta oferta? */
export function answerFor(doc, offerId) {
  const a = doc?.rtc_a;
  return validRtc(a) && a.id === offerId ? a.sdp : null;
}

/** O que a câmera conta à central: o que ela aceita, como está e que lentes tem. */
export function stateMessage({ track, cameras = [], deviceId = null, fps = null, now = Date.now() }) {
  let caps = null;
  let settings = null;
  try { caps = track?.getCapabilities?.() || null; } catch { caps = null; }
  try { settings = track?.getSettings?.() || null; } catch { settings = null; }
  const st = track?.stats;
  const frames = st && Number.isFinite(st.deliveredFrames) ? st.deliveredFrames : null;
  return {
    t: 'state',
    caps: plain(caps),
    settings: plain(settings),
    cams: cameras.slice(0, 12).map((c) => ({ id: String(c.id), label: String(c.label || '').slice(0, 80) })),
    cam: settings?.deviceId || deviceId || null,
    frames,
    fps: Number.isFinite(fps) ? fps : null,
    at: now,
  };
}

// Só o que atravessa JSON (as capacidades do Chrome são objetos comuns, mas sem garantia).
function plain(o) {
  if (!o || typeof o !== 'object') return null;
  try { return JSON.parse(JSON.stringify(o)); } catch { return null; }
}

/**
 * As restrições que a central pode pedir: só as de imagem (obturador, brilho,
 * foco, cor, zoom, quadros) — nada de trocar o aparelho por aqui.
 */
const ALLOWED = new Set([
  'exposureMode', 'exposureTime', 'exposureCompensation', 'focusMode', 'focusDistance',
  'whiteBalanceMode', 'colorTemperature', 'zoom', 'torch', 'brightness', 'width', 'height', 'frameRate',
]);
export function safeConstraints(c) {
  const limpa = (o) => {
    if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
    const out = {};
    Object.keys(o).forEach((k) => {
      const v = o[k];
      if (!ALLOWED.has(k)) return;
      if (typeof v === 'string' || typeof v === 'boolean' || Number.isFinite(v)) out[k] = v;
      else if (v && typeof v === 'object' && !Array.isArray(v)) {
        const r = {};
        ['ideal', 'min', 'max', 'exact'].forEach((q) => { if (Number.isFinite(v[q])) r[q] = v[q]; });
        if (Object.keys(r).length) out[k] = r;
      }
    });
    return Object.keys(out).length ? out : null;
  };
  if (!c || typeof c !== 'object') return null;
  const top = limpa(c) || {};
  const adv = (Array.isArray(c.advanced) ? c.advanced : []).slice(0, 6).map(limpa).filter(Boolean);
  if (adv.length) top.advanced = adv;
  return Object.keys(top).length ? top : null;
}

/**
 * A TRILHA REMOTA: o que a central entrega ao `WebcamTuning`, com a mesma
 * cara de uma `MediaStreamTrack` (capacidades, configuração, `applyConstraints`
 * e `stats`). Cada ajuste vai à câmera pelo canal de dados e só resolve quando
 * ela responde. Os quadros entregues são estimados entre uma notícia e outra
 * da câmera, para a conta de "quadros por segundo" não pular.
 * @param {(msg: object) => void} send
 * @param {object} state a primeira notícia da câmera (`stateMessage`)
 */
export function createRemoteTrack(send, state, { now = () => Date.now(), timeoutMs = APPLY_TIMEOUT_MS } = {}) {
  let caps = state?.caps || null;
  let settings = state?.settings || null;
  let last = null; // { frames, at (relógio da câmera), got (relógio daqui) }
  let rate = null;
  let seq = 0;
  const waiting = new Map();
  const track = {
    kind: 'video',
    readyState: 'live',
    remote: true,
    getCapabilities: () => caps,
    getSettings: () => settings,
    applyConstraints: (c) => new Promise((resolve, reject) => {
      const safe = safeConstraints(c);
      if (!safe) { reject(new Error('constraints')); return; }
      seq += 1;
      const id = seq;
      const timer = setTimeout(() => { waiting.delete(id); reject(new Error('timeout')); }, timeoutMs);
      waiting.set(id, { resolve, reject, timer });
      try { send({ t: 'set', id, c: safe }); } catch (e) { clearTimeout(timer); waiting.delete(id); reject(e); }
    }),
    get stats() {
      if (!last || rate === null) return null;
      return { deliveredFrames: Math.round(last.frames + (rate * (now() - last.got)) / 1000) };
    },
    /** Notícia nova da câmera. */
    update(msg) {
      if (!msg) return;
      if (msg.caps) caps = msg.caps;
      if (msg.settings) settings = msg.settings;
      if (Number.isFinite(msg.frames) && Number.isFinite(msg.at)) {
        if (last && msg.at > last.at && msg.frames >= last.frames) rate = ((msg.frames - last.frames) * 1000) / (msg.at - last.at);
        last = { frames: msg.frames, at: msg.at, got: now() };
      }
    },
    /** A câmera respondeu a um ajuste. */
    ack(msg) {
      const w = waiting.get(msg?.id);
      if (!w) return;
      waiting.delete(msg.id);
      clearTimeout(w.timer);
      if (msg.settings) settings = msg.settings;
      if (msg.ok) w.resolve(); else w.reject(new Error(msg.error || 'refused'));
    },
    stop() {
      waiting.forEach((w) => { clearTimeout(w.timer); w.reject(new Error('closed')); });
      waiting.clear();
      track.readyState = 'ended';
    },
  };
  track.update(state);
  return track;
}
