/**
 * useLiveViewCamera — o lado da CÂMERA do vídeo ao vivo na central (docs/53
 * §5e). Atende a oferta que quem organiza grava em `line_calib` (`rtc_o`),
 * manda o vídeo direto para a central e executa os ajustes de imagem que
 * chegam pelo canal de dados — obturador, brilho, zoom, foco, cor e a troca de
 * lente —, respondendo a cada um com como a câmera ficou.
 */
import { useEffect, useRef, useState } from 'react';
import { logger } from '@/core/lib/logger';
import { offerToAnswer, stateMessage, safeConstraints, STATE_EVERY_MS } from '../domain/liveView.js';
import { answerViewer } from '../services/liveViewService.js';

/**
 * @param {{ calibSync: object|null, remote: object|null, stream: MediaStream|null,
 *   cameras: Array, start: Function, deviceId: () => any, fps: number }} o
 * @returns {{ watching: boolean }} a central está vendo esta câmera agora
 */
export function useLiveViewCamera({ calibSync, remote, stream, cameras, start, deviceId, fps }) {
  const [watching, setWatching] = useState(false);
  const conn = useRef(null);
  const seen = useRef({ first: true, answered: null });
  // O que os ajustes e as notícias leem na hora (sem refazer a conexão).
  const now = useRef({});
  now.current = { stream, cameras, start, deviceId, fps };

  const fechar = () => { conn.current?.close(); conn.current = null; setWatching(false); };
  useEffect(() => { seen.current = { first: true, answered: null }; return fechar; }, [calibSync]);

  const estado = () => stateMessage({
    track: now.current.stream?.getVideoTracks?.()[0],
    cameras: now.current.cameras,
    deviceId: typeof now.current.deviceId === 'function' ? now.current.deviceId() : null,
    fps: now.current.fps,
  });

  // Uma oferta nova da central: atende (a anterior, se houver, sai).
  useEffect(() => {
    if (!calibSync || !stream) return;
    const r = offerToAnswer(remote?.rtc_o, seen.current);
    seen.current = r.seen;
    if (!r.answer) return;
    fechar();
    const offer = remote.rtc_o;
    let mine = null;
    const responder = async (msg) => {
      const c = mine;
      if (!c) return;
      if (msg?.t === 'set') {
        const track = now.current.stream?.getVideoTracks?.()[0];
        const safe = safeConstraints(msg.c);
        let ok = false;
        let error = null;
        try {
          if (!track || !safe) throw new Error('constraints');
          await track.applyConstraints(safe);
          ok = true;
        } catch (e) { error = e?.name || 'refused'; }
        c.send({ t: 'ack', id: msg.id, ok, error, settings: estado().settings });
      } else if (msg?.t === 'cam') {
        // Trocar a lente: só para uma das câmeras que este aparelho tem.
        if (now.current.cameras.some((k) => k.id === msg.id)) now.current.start(msg.id);
      } else if (msg?.t === 'hello') {
        c.send(estado());
      }
    };
    answerViewer({
      offer,
      stream,
      write: (f) => calibSync.write(f),
      onMessage: responder,
      onOpen: () => { setWatching(true); mine?.send(estado()); },
      onClose: () => { if (conn.current === mine) fechar(); },
    }).then((c) => { mine = c; conn.current = c; }, (e) => logger.warn('linhas: vídeo ao vivo para a central', e));
  }, [remote, calibSync, stream]);

  // Trocou de câmera ou a câmera voltou sozinha: o vídeo novo segue pela mesma conexão.
  useEffect(() => {
    const track = stream?.getVideoTracks?.()[0];
    if (!conn.current || !track) return;
    conn.current.replace(track);
    conn.current.send(estado());
  }, [stream]);

  // Enquanto a central olha, a câmera conta como está (quadros entregues, ajustes).
  useEffect(() => {
    if (!watching) return undefined;
    const id = setInterval(() => conn.current?.send(estado()), STATE_EVERY_MS);
    return () => clearInterval(id);
  }, [watching]);

  return { watching };
}
