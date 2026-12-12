import { useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { readViewPreference, writeViewPreference } from '@/core/lib/viewPreference';
import { resolveRotation, rotationParams } from '@/core/domain/telaoRotation';

const PARAMS = ['rodar', 'tempo', 'telas', 'janela', 'distantes'];

function lerGuardado(uid, prefId) {
  try {
    const bruto = readViewPreference(uid, prefId);
    return bruto ? JSON.parse(bruto) : null;
  } catch {
    return null;
  }
}

/**
 * As escolhas do telão que roda as telas: a URL vence o que este navegador
 * guardou (`viewPreference`, por pessoa), que vence o padrão. Mudar grava nos
 * dois — a URL fica pronta para copiar e levar à TV. Zero banco.
 *
 * @param {string} prefId id ESTÁVEL da preferência (ex.: `telao:evento:<id>`)
 */
export function useTelaoRotation(prefId) {
  const { user } = useAuth() || {};
  const uid = user?.uid || null;
  const [params, setParams] = useSearchParams();
  const [guardado, setGuardado] = useState(() => lerGuardado(uid, prefId));

  const settings = useMemo(() => resolveRotation({
    rodar: params.get('rodar'), tempo: params.get('tempo'), telas: params.get('telas'),
    janela: params.get('janela'), distantes: params.get('distantes'),
  }, guardado), [params, guardado]);

  const setSettings = useCallback((next) => {
    const s = { ...settings, ...next };
    writeViewPreference(uid, prefId, JSON.stringify(s));
    setGuardado(s);
    setParams((atual) => {
      const p = new URLSearchParams(atual);
      PARAMS.forEach((k) => p.delete(k));
      Object.entries(rotationParams(s)).forEach(([k, v]) => p.set(k, v));
      return p;
    }, { replace: true });
  }, [settings, uid, prefId, setParams]);

  const link = useMemo(() => {
    if (typeof window === 'undefined') return '';
    const p = new URLSearchParams(params);
    PARAMS.forEach((k) => p.delete(k));
    Object.entries(rotationParams({ ...settings, on: true })).forEach(([k, v]) => p.set(k, v));
    return `${window.location.origin}${window.location.pathname}?${p.toString()}`;
  }, [params, settings]);

  return { settings, setSettings, link };
}
