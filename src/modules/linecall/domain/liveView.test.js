/**
 * O vídeo ao vivo na central e os ajustes de imagem feitos de lá (docs/53 §5e):
 * qual oferta a câmera atende, o que a central pode pedir e a "trilha remota"
 * que o `WebcamTuning` usa como se a câmera estivesse no PC.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  validRtc, newOfferId, offerToAnswer, answerFor, safeConstraints, stateMessage, createRemoteTrack, SDP_MAX,
} from './liveView.js';

const oferta = (id = 'v12345678') => ({ id, sdp: 'v=0\r\n' });

describe('liveView: o aperto de mão', () => {
  it('confere a cara da oferta/resposta', () => {
    expect(validRtc(oferta())).toBe(true);
    expect(validRtc({ id: 'x', sdp: 'v=0' })).toBe(false);
    expect(validRtc({ id: 'v12345678', sdp: 'a'.repeat(SDP_MAX + 1) })).toBe(false);
    expect(validRtc(null)).toBe(false);
    expect(validRtc(oferta(newOfferId()))).toBe(true);
  });

  it('⭐ a câmera não atende a oferta que já estava no documento quando ela abriu', () => {
    let seen = { first: true, answered: null };
    let r = offerToAnswer(oferta('vantiga000'), seen);
    expect(r.answer).toBe(false);
    seen = r.seen;
    // A mesma oferta de novo (a convidada pergunta de 4 em 4 s): nada.
    r = offerToAnswer(oferta('vantiga000'), seen);
    expect(r.answer).toBe(false);
    // Uma nova: atende uma vez só.
    r = offerToAnswer(oferta('vnova00000'), r.seen);
    expect(r.answer).toBe(true);
    r = offerToAnswer(oferta('vnova00000'), r.seen);
    expect(r.answer).toBe(false);
  });

  it('a central só aceita a resposta da SUA oferta', () => {
    expect(answerFor({ rtc_a: oferta('vminha0000') }, 'vminha0000')).toBe('v=0\r\n');
    expect(answerFor({ rtc_a: oferta('voutra0000') }, 'vminha0000')).toBeNull();
    expect(answerFor(null, 'vminha0000')).toBeNull();
  });
});

describe('liveView: o que a central pode pedir', () => {
  it('⭐ só ajustes de imagem passam; trocar o aparelho por aqui, não', () => {
    expect(safeConstraints({ advanced: [{ exposureMode: 'manual', exposureTime: 20 }] }))
      .toEqual({ advanced: [{ exposureMode: 'manual', exposureTime: 20 }] });
    expect(safeConstraints({ deviceId: { exact: 'x' }, advanced: [{ zoom: 2, facingMode: 'user' }] }))
      .toEqual({ advanced: [{ zoom: 2 }] });
    expect(safeConstraints({ frameRate: { ideal: 60, min: 50 } })).toEqual({ frameRate: { ideal: 60, min: 50 } });
    expect(safeConstraints({ deviceId: 'x' })).toBeNull();
    expect(safeConstraints('zoom')).toBeNull();
  });

  it('a notícia da câmera leva capacidades, lentes e quadros entregues', () => {
    const track = {
      getCapabilities: () => ({ zoom: { min: 0.5, max: 10 } }),
      getSettings: () => ({ deviceId: 'traseira', zoom: 1, frameRate: 60 }),
      stats: { deliveredFrames: 600 },
    };
    const m = stateMessage({ track, cameras: [{ id: 'traseira', label: 'Traseira' }], fps: 58, now: 1000 });
    expect(m).toMatchObject({ t: 'state', cam: 'traseira', frames: 600, fps: 58, at: 1000 });
    expect(m.caps.zoom.min).toBe(0.5);
    expect(m.cams).toEqual([{ id: 'traseira', label: 'Traseira' }]);
  });
});

describe('liveView: a trilha remota', () => {
  const estado = (o = {}) => ({ t: 'state', caps: { zoom: { min: 1, max: 5 } }, settings: { zoom: 1 }, frames: 0, at: 0, ...o });

  it('⭐ o ajuste vai à câmera e só resolve quando ela responde', async () => {
    const send = vi.fn();
    const tr = createRemoteTrack(send, estado());
    expect(tr.getCapabilities().zoom.max).toBe(5);
    const p = tr.applyConstraints({ advanced: [{ zoom: 2 }] });
    expect(send).toHaveBeenCalledWith({ t: 'set', id: 1, c: { advanced: [{ zoom: 2 }] } });
    tr.ack({ id: 1, ok: true, settings: { zoom: 2 } });
    await expect(p).resolves.toBeUndefined();
    expect(tr.getSettings().zoom).toBe(2);
  });

  it('recusa da câmera e falta de resposta viram erro (a tela diz que não aceitou)', async () => {
    vi.useFakeTimers();
    const tr = createRemoteTrack(() => {}, estado(), { timeoutMs: 100 });
    const recusa = tr.applyConstraints({ advanced: [{ zoom: 9 }] });
    tr.ack({ id: 1, ok: false, error: 'OverconstrainedError' });
    await expect(recusa).rejects.toThrow('OverconstrainedError');
    const mudo = tr.applyConstraints({ advanced: [{ zoom: 3 }] });
    vi.advanceTimersByTime(150);
    await expect(mudo).rejects.toThrow('timeout');
    await expect(tr.applyConstraints({ deviceId: 'x' })).rejects.toThrow();
    vi.useRealTimers();
  });

  it('estima os quadros entregues entre uma notícia e outra (o "quadros/s" não pula)', () => {
    let agora = 0;
    const tr = createRemoteTrack(() => {}, estado({ frames: 0, at: 0 }), { now: () => agora });
    expect(tr.stats).toBeNull();
    agora = 1000;
    tr.update({ frames: 60, at: 1000 });
    agora = 1500;
    expect(tr.stats.deliveredFrames).toBe(90);
  });
});
