/**
 * Ver a câmera AO VIVO pela central (docs/53 §5e): quem organiza abre "Ver ao
 * vivo" na linha da câmera e ajusta a imagem do aparelho dali — lente, zoom,
 * obturador. Cada ajuste vai ao aparelho pelo canal da conexão; sem resposta,
 * a tela diz o que conferir.
 */
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('@/modules/linecall/services/alertSound', () => ({ playTones: vi.fn(), unlockAlertSound: vi.fn() }));
vi.mock('@/core/lib/FirebaseAuthContext', () => ({ useAuth: () => ({ user: { uid: 'org' } }) }));
vi.mock('@/modules/linecall/hooks/useLineControlLive', () => ({ useNow: () => 5_000 }));
vi.mock('./CameraInvite', () => ({ default: () => null }));
vi.mock('@/modules/linecall/services/lineCalibService', () => ({ setCameraRun: vi.fn(() => Promise.resolve()), watchCameraCalib: vi.fn(() => () => {}) }));
const live = { opts: null, sent: [], fail: null };
vi.mock('@/modules/linecall/services/liveViewService', () => ({
  openViewer: vi.fn((o) => {
    live.opts = o;
    return {
      ready: live.fail ? Promise.reject(new Error(live.fail)) : new Promise(() => {}),
      send: (m) => live.sent.push(m),
      close: vi.fn(),
    };
  }),
}));

const { default: LineCentral } = await import('./LineCentral.jsx');

const GD = { id: 'game_days/G1/line_courts/court-1', line_control_layout: 'solo_fundo' };
const cam = { uid: 'cam1', position: 'fundo_a', name: 'Convidado', calibrated: true, analyzing: false, fps: 60, seen_ms: 5_000 };
const ESTADO = {
  t: 'state',
  caps: { zoom: { min: 0.5, max: 8, step: 0.1 }, exposureMode: ['continuous', 'manual'], exposureTime: { min: 1, max: 1000 } },
  settings: { zoom: 1, frameRate: 60 },
  cams: [{ id: 'traseira', label: 'Traseira' }, { id: 'ultra', label: 'Ultra grande-angular' }],
  cam: 'traseira',
  frames: 0,
  at: 0,
};

let container;
let root;
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  live.opts = null; live.sent = []; live.fail = null;
});
afterEach(() => { act(() => root.unmount()); container.remove(); });

const show = (podeLimpar = true) => act(async () => {
  root.render(<LineCentral gameDay={GD} live={{ isError: false, isLoading: false, cams: [cam], lances: [], retry: () => {} }} podeLimpar={podeLimpar} />);
});
const botao = (txt) => [...container.querySelectorAll('button')].find((b) => b.textContent.includes(txt));
const clicar = (b) => act(async () => { b.click(); });

describe('LiveView: a câmera ao vivo na central', () => {
  it('⭐ abre a conexão com a câmera certa e mostra os ajustes que o aparelho aceita', async () => {
    await show();
    await clicar(botao('Ver ao vivo'));
    expect(live.opts).toMatchObject({ host: GD.id, camId: 'cam1_fundo_a', uid: 'org' });
    expect(container.textContent).toMatch(/Conectando à câmera/);
    await act(async () => { live.opts.onTrack({ id: 's' }); live.opts.onMessage(ESTADO); });
    expect(container.textContent).toMatch(/Ao vivo/);
    expect(container.querySelector('input[type="range"]')).not.toBeNull();
    expect(botao('1/500')).toBeTruthy();
    // Trocar a lente vai ao aparelho.
    await clicar(botao('Ultra grande-angular'));
    expect(live.sent).toContainEqual({ t: 'cam', id: 'ultra' });
    // O obturador também: a central pede, o aparelho aplica.
    await clicar(botao('1/500'));
    expect(live.sent.some((m) => m.t === 'set' && m.c.advanced[0].exposureTime === 20)).toBe(true);
  });

  it('câmera que não responde: a tela diz o que conferir e deixa tentar de novo', async () => {
    live.fail = 'no-answer';
    await show();
    await clicar(botao('Ver ao vivo'));
    expect(container.textContent).toMatch(/A câmera não respondeu/);
    expect(botao('Tentar')).toBeTruthy();
  });

  it('🔴 quem não organiza não vê o botão', async () => {
    await show(false);
    expect(botao('Ver ao vivo')).toBeUndefined();
  });
});
