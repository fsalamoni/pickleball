/**
 * useLiveView — a CENTRAL vendo uma câmera ao vivo e ajustando a imagem dela
 * (docs/53 §5e). Abre a conexão direta com o aparelho (a oferta vai por
 * `line_calib`), recebe o vídeo e entrega uma "trilha remota" ao mesmo
 * `WebcamTuning` da câmera: cada ajuste vai ao aparelho e volta com o resultado.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { logger } from '@/core/lib/logger';
import { createRemoteTrack } from '../domain/liveView.js';
import { camDocId } from '../services/lineCallSync.js';
import { openViewer } from '../services/liveViewService.js';

/**
 * @param {string} host  o caminho da quadra
 * @param {{ uid: string, position: string }|null} cam  a câmera no ar
 * @param {string} uid   quem organiza
 */
export function useLiveView(host, cam, uid) {
  const camId = cam ? camDocId(cam.uid, cam.position) : null;
  const [status, setStatus] = useState('connecting'); // connecting | live | failed
  const [failure, setFailure] = useState(null); // no-answer | lost | unsupported | error
  const [stream, setStream] = useState(null);
  const [track, setTrack] = useState(null);
  const [info, setInfo] = useState({ cams: [], cam: null, fps: null });
  const [camDoc, setCamDoc] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const handle = useRef(null);
  const trackRef = useRef(null);

  useEffect(() => {
    if (!camId || !uid) return undefined;
    setStatus('connecting'); setFailure(null); setStream(null); setTrack(null); trackRef.current = null;
    let vivo = true;
    const falhou = (code) => { if (vivo) { setStatus('failed'); setFailure(code); } };
    const onMessage = (msg) => {
      if (msg?.t === 'ack') { trackRef.current?.ack(msg); return; }
      if (msg?.t !== 'state') return;
      // Outra lente = outra câmera: os ajustes começam de novo (trilha nova).
      if (!trackRef.current || trackRef.current.camKey !== msg.cam) {
        trackRef.current?.stop();
        const nova = createRemoteTrack((m) => handle.current?.send(m), msg);
        nova.camKey = msg.cam;
        trackRef.current = nova;
        setTrack(nova);
      } else {
        trackRef.current.update(msg);
      }
      setInfo((old) => {
        const cams = msg.cams || [];
        const same = old.cam === msg.cam && old.fps === msg.fps && old.cams.length === cams.length;
        return same ? old : { cams, cam: msg.cam, fps: msg.fps };
      });
    };
    let h;
    try {
      h = openViewer({
        host, camId, uid,
        onTrack: (s) => { if (vivo) { setStream(s); setStatus('live'); } },
        onMessage,
        onDoc: (d) => { if (vivo) setCamDoc(d); },
        onState: (s) => {
          if (s === 'open') handle.current?.send({ t: 'hello' });
          if (s === 'failed' || s === 'closed') falhou('lost');
        },
      });
    } catch (e) {
      falhou(e?.message === 'webrtc-unsupported' ? 'unsupported' : 'error');
      return undefined;
    }
    handle.current = h;
    h.ready.catch((e) => {
      logger.warn('linhas: vídeo ao vivo da câmera', e);
      falhou(e?.message === 'no-answer' ? 'no-answer' : 'error');
    });
    return () => {
      vivo = false;
      trackRef.current?.stop();
      h.close();
      if (handle.current === h) handle.current = null;
    };
  }, [host, camId, uid, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const switchCam = useCallback((id) => handle.current?.send({ t: 'cam', id }), []);

  return useMemo(() => ({
    status, failure, stream, track, ...info, camDoc, retry, switchCam,
  }), [status, failure, stream, track, info, camDoc, retry, switchCam]);
}
