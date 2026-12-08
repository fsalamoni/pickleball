/**
 * Teste de RUNTIME da entrada de quem NÃO está logado (`MainEntry`).
 *
 * 🐞 2026-12-08: "muita gente não consegue entrar, principalmente pelo link
 * de convite". Duas falhas na mesma porta:
 *  1. o convite do evento era escolhido por `startsWith` sob o `/*`, e a
 *     página lia `useParams().token` — vazio. Sem conta, o convite ficava no
 *     "carregando" para sempre;
 *  2. qualquer outro link (convite de clube `?invite=`, dia de jogo, torneio)
 *     ia ao login guardando o destino num `state` que o login não lia: depois
 *     de entrar a pessoa caía no início e o convite se perdia.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const mockAuth = { user: null, isAuthenticated: false, isLoadingAuth: false, isAuthAvailable: true };
vi.mock('@/core/lib/FirebaseAuthContext', () => ({ useAuth: () => mockAuth, AuthProvider: ({ children }) => children }));
vi.mock('@/core/services/observabilityService', () => ({ recordPageView: () => {} }));
vi.mock('@/core/services/webVitals', () => ({ reportWebVitals: () => {} }));
vi.mock('@/v2/pages/V2Landing', () => ({ default: () => <p>landing</p> }));
vi.mock('@/v2/pages/V2EventInvite', () => {
  function ConviteEvento() { return <p>convite-evento:{useParams().token}</p>; }
  return { default: ConviteEvento };
});
vi.mock('@/v2/pages/V2CareerInvite', () => {
  function ConviteCarreira() { return <p>convite-carreira:{useParams().token}</p>; }
  return { default: ConviteCarreira };
});
vi.mock('@/v2/V2App', () => ({ default: () => <p>app</p> }));

import { MainEntry } from './App.jsx';

function Login() {
  const { search } = useLocation();
  return <p>login{search}</p>;
}

let container; let root;
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });

async function abrir(url) {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[url]}>
        <React.Suspense fallback={<p>…</p>}>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/*" element={<MainEntry />} />
          </Routes>
        </React.Suspense>
      </MemoryRouter>,
    );
  });
  await act(async () => { await new Promise((r) => { setTimeout(r, 0); }); });
  return container.textContent;
}

describe('MainEntry — sem conta', () => {
  it('o convite do evento recebe o token da URL', async () => {
    expect(await abrir('/convite/evento/tok123')).toBe('convite-evento:tok123');
  });

  it('o convite da dupla (Carreira) recebe o token da URL', async () => {
    expect(await abrir('/carreira/convite/abc')).toBe('convite-carreira:abc');
  });

  it('a raiz mostra a apresentação', async () => {
    expect(await abrir('/')).toBe('landing');
  });

  it('o link de convite do clube vai ao login levando o link inteiro', async () => {
    expect(await abrir('/clubes/c1?invite=AB12'))
      .toBe(`login?next=${encodeURIComponent('/clubes/c1?invite=AB12')}`);
  });
});
