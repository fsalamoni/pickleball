/**
 * A aba de quadras da arena.
 *
 * O que protege:
 *  1. ⭐ 🐞 lista de quadras FALHANDO: nada de "Nenhuma quadra cadastrada" nem
 *     "Nova quadra" — criar ali duplicaria uma quadra que já existe, e o
 *     calendário passaria a contar duas;
 *  2. a falha deixa tentar de novo;
 *  3. ⭐ janelas de horário que não carregaram não viram "quadra sem horário"
 *     (o alarme mandaria o dono configurar o que já está configurado);
 *  4. lista vazia confirmada: oferece adicionar.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const estado = { quadras: null, janelas: null, flags: {} };
const recarregar = vi.fn();
const criar = vi.fn(async () => {});
const mut = () => ({ mutateAsync: vi.fn(), mutate: vi.fn(), isPending: false });

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/core/lib/FeatureFlagsContext', () => ({
  useFeatureFlags: () => ({ flags: estado.flags }),
  useFeatureFlag: (k) => Boolean(estado.flags[k]),
}));
vi.mock('@/modules/arenas/hooks/useArenas', () => ({
  useArenaCourts: () => estado.quadras,
  useArenaCourtSchedules: () => estado.janelas,
  useCreateCourt: () => ({ mutateAsync: criar, isPending: false }), useUpdateCourt: mut, useDeleteCourt: mut,
  useReorderCourts: mut, useNormalizeCourtOrder: mut,
}));
vi.mock('@/v2/components/arenas/V2CourtSchedulesModal', () => ({ default: () => null }));

const { default: V2CourtsTab } = await import('./V2CourtsTab.jsx');

const ok = (data) => ({ data, isLoading: false, isError: false, isSuccess: true, refetch: recarregar });
const falha = () => ({ data: undefined, isLoading: false, isError: true, isSuccess: false, refetch: recarregar });

let container, root;
beforeEach(() => {
  estado.quadras = ok([]);
  estado.janelas = ok([]);
  estado.flags = {};
  recarregar.mockClear();
  criar.mockClear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function render() {
  await act(async () => { root.render(<V2CourtsTab arena={{ id: 'a1' }} />); });
}
const botoes = () => [...container.querySelectorAll('button')].map((b) => b.textContent);

describe('aba de quadras', () => {
  it('⭐ 🐞 lista falhando: não afirma vazio nem oferece criar outra quadra', async () => {
    estado.quadras = falha();
    await render();
    expect(container.textContent).toContain('Não foi possível carregar as quadras');
    expect(container.textContent).not.toContain('Nenhuma quadra cadastrada');
    expect(botoes().some((t) => /Nova quadra|Adicionar quadra/.test(t))).toBe(false);
  });

  it('a falha deixa tentar de novo', async () => {
    estado.quadras = falha();
    await render();
    const tentar = [...container.querySelectorAll('button')].find((b) => b.textContent.includes('Tentar de novo'));
    await act(async () => { tentar.click(); });
    expect(recarregar).toHaveBeenCalled();
  });

  it('⭐ janelas que não carregaram não viram "quadra sem horário"', async () => {
    estado.quadras = ok([{ id: 'q1', name: 'Quadra 1', active: true }]);
    estado.janelas = falha();
    await render();
    expect(container.textContent).not.toMatch(/sem horário de funcionamento/);
  });

  it('com as janelas carregadas, a quadra sem horário É avisada', async () => {
    estado.quadras = ok([{ id: 'q1', name: 'Quadra 1', active: true }]);
    await render();
    expect(container.textContent).toMatch(/1 quadra sem horário de funcionamento/);
  });

  it('lista vazia confirmada: oferece adicionar', async () => {
    await render();
    expect(container.textContent).toContain('Nenhuma quadra cadastrada');
    expect(botoes().some((t) => t.includes('Nova quadra'))).toBe(true);
  });
});

/* ------------------------- esportes da quadra (docs/62) ------------------------- */

const botao = (texto) => [...container.querySelectorAll('button')].find((b) => b.textContent.trim() === texto);
const clicar = async (texto) => { await act(async () => { botao(texto).click(); }); };
async function digitarNome(valor) {
  const input = container.querySelector('input[maxlength="60"]');
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  await act(async () => {
    setter.call(input, valor);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
const pisos = () => [...container.querySelectorAll('select')][1];
const opcoes = (select) => [...select.options].map((o) => o.textContent);

describe('esportes da quadra', () => {
  it('⭐ flags de esporte desligadas: o formulário é o de sempre e não grava `sports`', async () => {
    await render();
    await clicar('Nova quadra');
    expect(container.textContent).not.toContain('Esportes desta quadra');
    expect(opcoes(pisos())).toEqual(['Não informado', 'Concreto', 'Sintético', 'Madeira', 'Asfalto']);
    await digitarNome('Quadra 1');
    await clicar('Adicionar quadra');
    expect(criar).toHaveBeenCalledTimes(1);
    expect('sports' in criar.mock.calls[0][0]).toBe(false);
  });

  it('com um esporte ligado: escolhe os esportes, os pisos acompanham e a quadra grava a lista', async () => {
    estado.flags = { sport_padel: true };
    await render();
    await clicar('Nova quadra');
    expect(container.textContent).toContain('Esportes desta quadra');
    expect(botao('Pickleball').getAttribute('aria-pressed')).toBe('true');
    expect(botao('Padel').getAttribute('aria-pressed')).toBe('false');
    expect(botao('Tênis')).toBeUndefined();
    await clicar('Padel');
    expect(opcoes(pisos())).toContain('Grama sintética');
    await digitarNome('Quadra de vidro');
    await clicar('Adicionar quadra');
    expect(criar.mock.calls[0][0].sports).toEqual(['pickleball', 'padel']);
  });

  it('quadra sem nenhum esporte marcado não é salva', async () => {
    estado.flags = { sport_padel: true };
    await render();
    await clicar('Nova quadra');
    await clicar('Pickleball');
    await digitarNome('Quadra 1');
    await clicar('Adicionar quadra');
    expect(criar).not.toHaveBeenCalled();
    expect(container.textContent).toContain('Escolha pelo menos um esporte');
  });

  it('⭐ flag desligada depois: a quadra de outro esporte continua dizendo qual é', async () => {
    estado.quadras = ok([{ id: 'q1', name: 'Areia 1', sports: ['beach_tennis'] }, { id: 'q2', name: 'Quadra 2' }]);
    await render();
    expect(container.textContent).toContain('Beach tennis');
  });

  it('⭐ só pickleball em tudo: nenhum selo de esporte na lista', async () => {
    estado.quadras = ok([{ id: 'q1', name: 'Quadra 1' }]);
    await render();
    expect(container.textContent).not.toContain('Pickleball');
  });
});
