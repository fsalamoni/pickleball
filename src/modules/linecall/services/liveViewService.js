/**
 * O vídeo ao vivo da câmera na central (docs/53 §5e), pelo navegador:
 * WebRTC direto entre o aparelho que filma e a central. O banco leva só o
 * aperto de mão (`line_calib/{camId}`: `rtc_o` de quem organiza, `rtc_a` da
 * câmera); o vídeo e os ajustes não passam por servidor nenhum.
 *
 * Sem "trickle": cada lado espera os próprios endereços (na rede da arena é
 * imediato) e manda tudo de uma vez — a câmera convidada só fala com o banco
 * pela função, de tempos em tempos.
 */
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '@/core/config/firebase';
import { hostPath } from './lineCallSync.js';
import { watchCameraCalib } from './lineCalibService.js';
import {
  LIVE_ICE_SERVERS, LIVE_ENCODING, ANSWER_TIMEOUT_MS, newOfferId, answerFor,
} from '../domain/liveView.js';

const esperar = (ms) => new Promise((r) => { setTimeout(r, ms); });

async function esperarEnderecos(pc, ms = 2500) {
  if (pc.iceGatheringState === 'complete') return;
  await Promise.race([
    new Promise((r) => pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') r(); })),
    esperar(ms),
  ]);
}

const lerJson = (fn) => (e) => { try { fn(JSON.parse(e.data)); } catch { /* mensagem estranha: ignora */ } };

/**
 * A CENTRAL pede o vídeo de uma câmera. Devolve na hora o controle da conexão;
 * `ready` resolve quando a câmera responde (ou falha: `no-answer`).
 * @param {{ host: string, camId: string, uid: string, onTrack: Function, onMessage: Function,
 *   onState: Function, onDoc?: Function }} o  `onDoc`: cada versão do documento da câmera
 */
export function openViewer({ host, camId, uid, onTrack, onMessage, onState, onDoc, Pc = globalThis.RTCPeerConnection }) {
  if (!Pc) throw new Error('webrtc-unsupported');
  const pc = new Pc({ iceServers: LIVE_ICE_SERVERS });
  const dc = pc.createDataChannel('ajustes');
  let unsub = null;
  let timer = null;
  let fechado = false;
  dc.onmessage = lerJson(onMessage);
  dc.onopen = () => onState('open');
  dc.onclose = () => { if (!fechado) onState('closed'); };
  pc.ontrack = (e) => onTrack(e.streams?.[0] || new MediaStream([e.track]));
  pc.onconnectionstatechange = () => onState(pc.connectionState);
  pc.addTransceiver('video', { direction: 'recvonly' });

  const ready = (async () => {
    await pc.setLocalDescription(await pc.createOffer());
    await esperarEnderecos(pc);
    const id = newOfferId();
    const resposta = new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error('no-answer')), ANSWER_TIMEOUT_MS);
      unsub = watchCameraCalib(host, camId, (d) => {
        onDoc?.(d);
        const sdp = answerFor(d, id);
        if (sdp) { clearTimeout(timer); resolve(sdp); }
      }, reject);
    });
    await updateDoc(doc(db, hostPath(host), 'line_calib', camId), { rtc_o: { id, sdp: pc.localDescription.sdp }, by: uid });
    const sdp = await resposta;
    if (fechado) return;
    await pc.setRemoteDescription({ type: 'answer', sdp });
  })();

  return {
    ready,
    send: (msg) => { if (dc.readyState === 'open') dc.send(JSON.stringify(msg)); },
    close: () => {
      fechado = true;
      clearTimeout(timer);
      unsub?.();
      try { dc.close(); } catch { /* já fechado */ }
      pc.close();
    },
  };
}

/** O vídeo para a central é para OLHAR: menos quadros, mesma resolução (`LIVE_ENCODING`). */
async function limitar(sender) {
  try {
    const p = sender.getParameters();
    if (!p.encodings?.length) p.encodings = [{}];
    Object.assign(p.encodings[0], LIVE_ENCODING);
    p.degradationPreference = 'maintain-resolution';
    await sender.setParameters(p);
  } catch { /* navegador sem ajuste: vai como der */ }
}

/**
 * A CÂMERA atende a oferta da central: manda o vídeo e abre o canal dos
 * ajustes. `write` grava a resposta (no banco ou pela função, para a convidada).
 * @param {{ offer: { id: string, sdp: string }, stream: MediaStream, write: Function,
 *   onMessage: Function, onOpen: Function, onClose: Function }} o
 */
export async function answerViewer({ offer, stream, write, onMessage, onOpen, onClose, Pc = globalThis.RTCPeerConnection }) {
  if (!Pc) throw new Error('webrtc-unsupported');
  const pc = new Pc({ iceServers: LIVE_ICE_SERVERS });
  let dc = null;
  let fechado = false;
  const fim = () => { if (!fechado) { fechado = true; onClose(); } };
  pc.ondatachannel = (e) => {
    dc = e.channel;
    dc.onmessage = lerJson(onMessage);
    dc.onopen = () => onOpen();
    dc.onclose = fim;
  };
  pc.onconnectionstatechange = () => { if (['failed', 'closed'].includes(pc.connectionState)) fim(); };
  try {
    await pc.setRemoteDescription({ type: 'offer', sdp: offer.sdp });
    const sender = pc.addTrack(stream.getVideoTracks()[0], stream);
    await pc.setLocalDescription(await pc.createAnswer());
    await limitar(sender);
    await esperarEnderecos(pc);
    await write({ rtc_a: { id: offer.id, sdp: pc.localDescription.sdp } });
    return {
      send: (msg) => { if (dc?.readyState === 'open') dc.send(JSON.stringify(msg)); },
      // Trocou de câmera/lente: o vídeo novo segue pela MESMA conexão.
      replace: (track) => sender.replaceTrack(track).catch(() => {}),
      close: () => { fechado = true; try { dc?.close(); } catch { /* já fechado */ } pc.close(); },
    };
  } catch (e) {
    pc.close();
    throw e;
  }
}
