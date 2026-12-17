/**
 * "O que este evento usa" (docs/59 §8.1): tudo nasce desligado; o mural liga
 * e desliga ali mesmo, o financeiro e as vagas levam à aba deles, e só aparece
 * o que a plataforma ligou.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const estado = { flags: {}, chamadas: [], alvos: [] };
vi.mock('@/core/lib/FeatureFlagsContext', () => ({ useFeatureFlag: (k) => estado.flags[k] === true }));
vi.mock('@/modules/events/hooks/useEventWall', () => ({
  useWallAction: (alvo) => (estado.alvos.push(alvo), { isPending: false, mutateAsync: async (v) => { estado.chamadas.push(v); return { ok: true }; } }),
}));
vi.mock('sonner', () => ({ toast: { success() {}, error() {} } }));

const { default: EventToolsCard } = await import('./EventToolsCard');

let container, root;
beforeEach(() => {
  estado.flags = {}; estado.chamadas = []; estado.alvos = [];
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });

const montar = async (props) => { await act(async () => { root.render(<EventToolsCard abas={['geral', 'participantes', 'financeiro']} {...props} />); }); };
const botao = (texto) => [...container.querySelectorAll('button')].find((b) => b.textContent.trim() === texto);

describe('EventToolsCard', () => {
  it('sem nenhuma ferramenta ligada na plataforma, não aparece', async () => {
    await montar({ event: { id: 'ev1' } });
    expect(container.textContent).toBe('');
  });

  it('o mural nasce desligado e liga com um toque; financeiro e vagas levam à aba', async () => {
    estado.flags = { event_wall: true, event_finance: true, event_invite_links: true };
    const abas = [];
    await montar({ event: { id: 'ev1' }, onGo: (a) => abas.push(a) });
    expect(container.textContent).toContain('Desligado');
    await act(async () => { botao('Ligar').click(); });
    expect(estado.chamadas).toEqual([{ action: 'settings', settings: { enabled: true } }]);
    await act(async () => { botao('Configurar e ligar').click(); });
    await act(async () => { botao('Escolher').click(); });
    expect(abas).toEqual(['financeiro', 'participantes']);
  });

  it('mural ligado: o botão desliga', async () => {
    estado.flags = { event_wall: true };
    await montar({ event: { id: 'ev1', wall_on: true } });
    await act(async () => { botao('Desligar').click(); });
    expect(estado.chamadas).toEqual([{ action: 'settings', settings: { enabled: false } }]);
  });

  it('no evento de pessoa (docs/65 §2.4), o mural fala com o alvo person_event e o convite é só o link', async () => {
    estado.flags = { event_wall: true, event_invite_links: true };
    await montar({ event: { id: 'pe1' }, kind: 'person_event' });
    expect(estado.alvos.at(-1)).toEqual({ kind: 'person_event', id: 'pe1' });
    expect(container.textContent).toContain('Convite por link');
    expect(container.textContent).not.toContain('acompanhantes');
  });
});
