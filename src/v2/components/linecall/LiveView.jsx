/**
 * LiveView — na CENTRAL, o vídeo AO VIVO de uma câmera e os ajustes de imagem
 * dela, feitos daqui (docs/53 §5e). Celular preso no alto é só uma câmera:
 * enquadrar, conferir os pontos da calibração sobre a quadra, mexer no
 * obturador, no brilho, no zoom, no foco e na lente — tudo do PC.
 */

import React, { useEffect, useRef } from 'react';
import { X, RefreshCw, Loader2, Maximize, Video } from 'lucide-react';

import { V2Surface, V2Button, V2Badge, V2ErrorState } from '@/v2/ui/primitives';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { useLiveView } from '@/modules/linecall/hooks/useLiveView';
import WebcamTuning from './WebcamTuning';
import { t, tk } from '@/core/i18n';

const FALHA = {
  'no-answer': tk('A câmera não respondeu. Confira se a página da câmera está aberta no aparelho (com a tela ligada) e tente de novo.'),
  lost: tk('O vídeo caiu. Os dois aparelhos precisam estar na internet; no mesmo Wi-Fi a conexão é mais firme.'),
  unsupported: tk('Este navegador não recebe vídeo ao vivo. Use o Chrome ou o Edge atualizados.'),
  error: tk('Não deu para abrir o vídeo desta câmera. Tente de novo.'),
};

/** Os pontos da calibração que a câmera tem, sobre o vídeo (em pixels do vídeo dela). */
function Pontos({ doc }) {
  const vw = doc?.vw;
  const vh = doc?.vh;
  const cantos = doc?.cur?.corners;
  if (!vw || !vh || !Array.isArray(cantos) || !cantos.length) return null;
  const r = Math.max(vw, vh) / 90;
  return (
    <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${vw} ${vh}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      {cantos.length === 4 && (
        <polygon points={cantos.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke="#38bdf8" strokeWidth={r / 3} strokeDasharray={`${r} ${r / 2}`} />
      )}
      {cantos.map((p, i) => (
        <g key={i}>
          <circle cx={p.x} cy={p.y} r={r} fill="#0ea5e9" stroke="#fff" strokeWidth={r / 4} />
          <text x={p.x} y={p.y + r / 2.6} textAnchor="middle" fontSize={r * 1.1} fontWeight="700" fill="#fff">{i + 1}</text>
        </g>
      ))}
    </svg>
  );
}

/**
 * @param {{ host: string, cam: object|null, positionLabel: string, onClose: Function }} props
 */
export default function LiveView({ host, cam, positionLabel, onClose }) {
  const { user } = useAuth();
  const v = useLiveView(host, cam, user?.uid);
  const videoRef = useRef(null);
  const boxRef = useRef(null);

  useEffect(() => {
    if (videoRef.current && v.stream) videoRef.current.srcObject = v.stream;
  }, [v.stream]);

  const telaCheia = () => boxRef.current?.requestFullscreen?.().catch(() => {});
  const proporcao = v.camDoc?.vw && v.camDoc?.vh ? `${v.camDoc.vw} / ${v.camDoc.vh}` : '16 / 9';

  let corpo;
  if (!cam) {
    corpo = <p className="text-sm text-gray-600">{t('Esta câmera saiu do ar. Abra a página da câmera de novo no aparelho.')}</p>;
  } else if (v.status === 'failed') {
    corpo = <V2ErrorState inline title={t('Ver ao vivo')} description={t(FALHA[v.failure] || FALHA.error)} onRetry={v.retry} />;
  } else {
    corpo = (
      <div className="space-y-3">
        <div ref={boxRef} className="relative mx-auto w-full overflow-hidden rounded-2xl bg-ink" style={{ aspectRatio: proporcao }}>
          <video ref={videoRef} className="h-full w-full object-contain" autoPlay muted playsInline />
          {v.stream && <Pontos doc={v.camDoc} />}
          {!v.stream && (
            <p className="absolute inset-0 flex items-center justify-center gap-2 p-4 text-center text-sm text-white" role="status">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              {t('Conectando à câmera… Leva alguns segundos com a página da câmera aberta no aparelho.')}
            </p>
          )}
        </div>
        {v.stream && (
          <div className="flex flex-wrap items-center gap-2">
            <V2Badge tone="green"><Video className="mr-1 inline h-3 w-3" aria-hidden="true" />{t('Ao vivo')}</V2Badge>
            <V2Button type="button" size="sm" variant="ghost" onClick={telaCheia}>
              <Maximize className="mr-1.5 h-4 w-4" /> {t('Tela cheia')}
            </V2Button>
            {v.camDoc?.cur?.corners?.length > 0 && (
              <span className="text-xs text-gray-500">{t('Os pontos azuis são a calibração que a câmera tem agora.')}</span>
            )}
          </div>
        )}
        {v.cams.length > 1 && (
          <div className="space-y-2">
            <p className="text-sm font-semibold text-ink">{t('Lente do aparelho')}</p>
            <div className="flex flex-wrap gap-2" role="group" aria-label={t('Lente do aparelho')}>
              {v.cams.map((c) => (
                <V2Button key={c.id} type="button" size="sm" variant={c.id === v.cam ? 'primary' : 'secondary'} aria-pressed={c.id === v.cam} onClick={() => v.switchCam(c.id)}>
                  {c.label}
                </V2Button>
              ))}
            </div>
            <p className="text-sm text-gray-500">{t('Troque a lente antes de calibrar: trocar depois desfaz a calibração.')}</p>
          </div>
        )}
        {v.track && <WebcamTuning track={v.track} announcedFps={v.track.getSettings()?.frameRate} />}
      </div>
    );
  }

  return (
    <V2Surface className="space-y-3 p-4" data-dica="linhas-central-ao-vivo">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t('Ver ao vivo')}</p>
          <p className="text-base font-semibold text-ink">{positionLabel}{cam?.name ? ` · ${cam.name}` : ''}</p>
          <p className="text-sm text-gray-600">{t('O vídeo vem direto do aparelho, sem passar pelo servidor, e não é gravado. Os ajustes daqui valem no aparelho.')}</p>
        </div>
        <span className="flex shrink-0 gap-1">
          {v.status === 'live' && (
            <V2Button type="button" size="sm" variant="ghost" onClick={v.retry} aria-label={t('Reconectar')}>
              <RefreshCw className="h-4 w-4" />
            </V2Button>
          )}
          <V2Button type="button" size="sm" variant="ghost" onClick={onClose} aria-label={t('Fechar')}>
            <X className="h-4 w-4" />
          </V2Button>
        </span>
      </div>
      {corpo}
    </V2Surface>
  );
}
