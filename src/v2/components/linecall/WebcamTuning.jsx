/**
 * WebcamTuning — o obturador da webcam e os quadros que ela ENTREGA de verdade
 * (`domain/webcamTuning.js`). Só aparece com câmera do aparelho (USB, celular);
 * a câmera IP chega pela ponte e não aceita esses ajustes.
 */

import React, { useEffect, useRef, useState } from 'react';
import { Aperture, Lock, Maximize } from 'lucide-react';

import { V2Button, V2Badge } from '@/v2/ui/primitives';
import {
  shutterOptions, shutterConstraints, deliveredFps, fpsShortfall, lockOptions, lockConstraints, wideZoom,
} from '@/modules/linecall/domain/webcamTuning';
import { t } from '@/core/i18n';

const lerStats = (track) => {
  const st = track?.stats;
  return st && Number.isFinite(st.deliveredFrames) ? { deliveredFrames: st.deliveredFrames, at: performance.now() } : null;
};

/** Uma faixa de ajuste que a câmera aceita (zoom, brilho): `{ min, max, step }`, ou null. */
const faixa = (r) => (r && Number.isFinite(r.min) && Number.isFinite(r.max) && r.max > r.min
  ? { min: r.min, max: r.max, step: Number.isFinite(r.step) && r.step > 0 ? r.step : (r.max - r.min) / 100 }
  : null);

/** Um controle deslizante que só manda o ajuste quando a pessoa para de arrastar. */
function Deslizante({ label, r, value, onApply }) {
  const [v, setV] = useState(value ?? r.min);
  const timer = useRef(null);
  useEffect(() => { if (Number.isFinite(value)) setV(value); }, [value]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const mudar = (n) => {
    setV(n);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => onApply(n), 250);
  };
  return (
    <label className="flex items-center gap-3 text-sm text-ink">
      <span className="w-20 shrink-0 font-medium">{label}</span>
      <input type="range" className="min-w-0 flex-1" min={r.min} max={r.max} step={r.step} value={v} onChange={(e) => mudar(Number(e.target.value))} />
      <span className="w-12 shrink-0 text-right text-gray-500">{Math.round(v * 10) / 10}</span>
    </label>
  );
}

/**
 * @param {{ stream?: MediaStream, track?: object, announcedFps?: number }} props
 *   `track`: a câmera de OUTRO aparelho, vista pela central (`createRemoteTrack`):
 *   os ajustes vão até ela e voltam com o resultado (docs/53 §5e)
 */
export default function WebcamTuning({ stream, track: remoteTrack = null, announcedFps }) {
  const track = remoteTrack || stream?.getVideoTracks?.()[0];
  const [caps, setCaps] = useState(null);
  const [atual, setAtual] = useState(null); // id do tempo escolhido; null = automático
  const [erro, setErro] = useState(false);
  const [entregue, setEntregue] = useState(null);
  const [travado, setTravado] = useState(false);
  const [largo, setLargo] = useState(false);

  useEffect(() => {
    try { setCaps(track?.getCapabilities?.() || null); } catch { setCaps(null); }
    setAtual(null);
    setTravado(false);
    setLargo(false);
  }, [track]);

  // Mede os quadros que chegaram, de 2 em 2 segundos.
  useEffect(() => {
    if (!track) return undefined;
    let antes = lerStats(track);
    // A câmera de outro aparelho só diz os quadros depois da segunda notícia: espera.
    if (!antes && !track.remote) return undefined;
    const id = setInterval(() => {
      const agora = lerStats(track);
      const n = deliveredFps(antes, agora);
      if (n !== null) setEntregue(n);
      antes = agora;
    }, 2000);
    return () => clearInterval(id);
  }, [track]);

  const opcoes = shutterOptions(caps);
  const aplicar = async (step) => {
    setErro(false);
    try {
      await track.applyConstraints(shutterConstraints(step, caps));
      setAtual(step?.id || null);
    } catch {
      setErro(true);
    }
  };
  const curto = fpsShortfall(announcedFps, entregue);
  const trava = lockOptions(caps);
  const podeTravar = trava.focus || trava.color;
  const grande = wideZoom(caps);
  const mudar = async (constraints, ok) => {
    setErro(false);
    if (!constraints) return;
    try {
      await track.applyConstraints(constraints);
      ok();
    } catch {
      setErro(true);
    }
  };
  // Foco e cor, um de cada vez: a câmera que recusa um não perde o outro.
  const travar = async (on) => {
    setErro(false);
    const partes = lockConstraints(caps, track?.getSettings?.(), on)?.advanced || [];
    let ok = 0;
    // Em sequência: dois ajustes ao mesmo tempo na mesma câmera se atropelam.
    await partes.reduce((fila, p) => fila.then(() => track.applyConstraints({ advanced: [p] }).then(() => { ok += 1; }, () => {})), Promise.resolve());
    if (ok) setTravado(on);
    if (ok < partes.length) setErro(ok ? 'parcial' : true);
  };
  const angular = (on) => mudar({ advanced: [{ zoom: on ? grande : 1 }] }, () => setLargo(on));
  const zoom = faixa(caps?.zoom);
  const brilho = faixa(caps?.exposureCompensation);
  const agora = (() => { try { return track?.getSettings?.() || {}; } catch { return {}; } })();
  const deslizar = (k) => (n) => mudar({ advanced: [{ [k]: n }] }, () => {});
  if (!opcoes.length && entregue === null && !podeTravar && grande === null && !zoom && !brilho) return null;

  return (
    <div className="space-y-2 rounded-2xl bg-paper p-3" data-dica="linhas-webcam-ajuste">
      {entregue !== null && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-ink" aria-live="polite">
          <V2Badge tone={curto ? 'amber' : 'green'}>{t('Chegando {n} quadros/s', { n: entregue })}</V2Badge>
          {curto && t('A câmera anuncia {a}, mas entrega {n}: falta luz (ela alonga a exposição). Acenda mais luz ou use um obturador mais curto.', { a: Math.round(announcedFps), n: entregue })}
        </p>
      )}
      {opcoes.length > 0 && (
        <div className="space-y-2">
          <p className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Aperture className="h-4 w-4" aria-hidden="true" /> {t('Obturador (bola nítida)')}
          </p>
          <div className="flex flex-wrap gap-2" role="group" aria-label={t('Obturador (bola nítida)')}>
            <V2Button type="button" size="sm" variant={atual === null ? 'primary' : 'secondary'} aria-pressed={atual === null} onClick={() => aplicar(null)}>
              {t('Automático')}
            </V2Button>
            {opcoes.map((o) => (
              <V2Button key={o.id} type="button" size="sm" variant={atual === o.id ? 'primary' : 'secondary'} aria-pressed={atual === o.id} onClick={() => aplicar(o)}>
                {o.label} s
              </V2Button>
            ))}
          </div>
          <p className="text-sm text-gray-500">{t('Mais curto deixa a bola nítida e escurece a imagem. Comece por 1/500 e confira se a quadra continua clara.')}</p>
        </div>
      )}
      {(podeTravar || grande !== null) && (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            {grande !== null && (
              <V2Button type="button" size="sm" variant={largo ? 'primary' : 'secondary'} aria-pressed={largo} onClick={() => angular(!largo)}>
                <Maximize className="mr-1.5 h-4 w-4" aria-hidden="true" />
                {t('Grande-angular ({z}×)', { z: String(grande).replace('.', ',') })}
              </V2Button>
            )}
            {podeTravar && (
              <V2Button type="button" size="sm" variant={travado ? 'primary' : 'secondary'} aria-pressed={travado} onClick={() => travar(!travado)}>
                <Lock className="mr-1.5 h-4 w-4" aria-hidden="true" />
                {travado ? t('Foco e cor travados') : t('Travar foco e cor')}
              </V2Button>
            )}
          </div>
          <p className="text-sm text-gray-500">
            {t('Escolha a lente antes de calibrar (trocar depois desfaz a calibração). Com a quadra enquadrada e nítida, trave o foco e a cor: o foco automático mexe na imagem quando alguém passa perto da câmera.')}
          </p>
        </div>
      )}
      {(zoom || brilho) && (
        <div className="space-y-2">
          {zoom && <Deslizante label={t('Zoom')} r={zoom} value={agora.zoom} onApply={deslizar('zoom')} />}
          {brilho && <Deslizante label={t('Brilho')} r={brilho} value={agora.exposureCompensation} onApply={deslizar('exposureCompensation')} />}
          <p className="text-sm text-gray-500">{t('O zoom aproxima sem mexer na câmera; o brilho clareia ou escurece com o obturador no automático.')}</p>
        </div>
      )}
      {erro === 'parcial' &&<p className="text-sm text-amber-700" role="status">{t('A câmera travou só uma parte (o foco ou a cor); a outra ela segue ajustando sozinha. A imagem continua normal.')}</p>}
      {erro === true && <p className="text-sm text-red-700" role="alert">{t('A câmera não aceitou esse ajuste. A imagem continua normal; ajuste pelo programa da câmera (OBSBOT Center, Logi Tune) se precisar.')}</p>}
    </div>
  );
}
