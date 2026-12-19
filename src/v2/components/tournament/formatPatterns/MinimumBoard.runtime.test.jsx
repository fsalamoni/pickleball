import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const mutateAsync = vi.fn(() => Promise.resolve({}));
vi.mock('@/modules/tournament/hooks/useModalityMinimum', () => ({
  useModalityMinimumAction: () => ({ mutateAsync, isPending: false }),
}));

import MinimumBoard from './MinimumBoard';

let container;
let root;
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  mutateAsync.mockClear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const botao = (texto) => [...container.querySelectorAll('button')].find((b) => b.textContent.trim() === texto);
const torneio = { id: 't1', status: 'registrations_closed' };
const reg = (id, modality_id) => ({ id, modality_id, status: 'confirmed' });

describe('MinimumBoard', () => {
  it('abaixo do mínimo: mostra o plano e junta só depois de confirmar', async () => {
    const modalities = [
      { id: 'a', name: 'Masculina 4.0', gender_category: 'male', minimum_plan: { count: 4, action: 'merge', targets: ['b'] } },
      { id: 'b', name: 'Aberta 4.0', gender_category: 'open' },
    ];
    const registrations = [reg('r1', 'a'), reg('r2', 'b'), reg('r3', 'b')];
    act(() => root.render(<MinimumBoard tournament={torneio} modalities={modalities} registrations={registrations} matches={[]} />));
    expect(container.textContent).toContain('Modalidades abaixo do mínimo');
    expect(container.textContent).toContain('1 de 4 inscrições no mínimo');
    expect(container.textContent).toContain('O plano manda juntar com “Aberta 4.0” (fica com 3).');
    act(() => botao('Juntar agora').click());
    expect(mutateAsync).not.toHaveBeenCalled();
    await act(async () => botao('Confirmar a junção').click());
    expect(mutateAsync).toHaveBeenCalledWith({ action: 'merge', from: 'a', to: 'b' });
  });

  it('com as inscrições abertas (ou antes de abrir) não oferece juntar nem cancelar', () => {
    const modalities = [
      { id: 'a', name: 'Masculina 4.0', gender_category: 'male', minimum_plan: { count: 4, action: 'merge', targets: ['b'] } },
      { id: 'b', name: 'Aberta 4.0', gender_category: 'open' },
    ];
    for (const status of ['draft', 'published', 'registrations_open']) {
      act(() => root.render(<MinimumBoard tournament={{ ...torneio, status }} modalities={modalities} registrations={[reg('r1', 'a')]} matches={[]} />));
      expect(container.textContent).not.toContain('Modalidades abaixo do mínimo');
      expect(botao('Juntar agora')).toBeUndefined();
    }
  });

  it('junção feita: "Desfazer" some quando o destino já tem jogo', async () => {
    const modalities = [
      { id: 'a', name: 'Masculina 4.0', closed: { kind: 'merged', into: 'b', at_ms: 1 } },
      { id: 'b', name: 'Aberta 4.0', merge_log: [{ id: 'm1', from: 'a', from_name: 'Masculina 4.0', count: 2, at_ms: 1 }] },
    ];
    act(() => root.render(<MinimumBoard tournament={torneio} modalities={modalities} registrations={[]} matches={[]} />));
    await act(async () => botao('Desfazer').click());
    expect(mutateAsync).toHaveBeenCalledWith({ action: 'unmerge', to: 'b', logId: 'm1' });

    act(() => root.render(<MinimumBoard tournament={torneio} modalities={modalities} registrations={[]} matches={[{ id: 'j', modality_id: 'b' }]} />));
    expect(botao('Desfazer')).toBeUndefined();
    expect(container.textContent).toContain('O destino já tem jogos');
  });

  it('cancelada pode ser reaberta até o torneio começar', () => {
    const modalities = [{ id: 'a', name: 'Feminina 5.0', closed: { kind: 'cancelled', at_ms: 1, reason: 'Poucas inscrições' } }];
    act(() => root.render(<MinimumBoard tournament={torneio} modalities={modalities} registrations={[]} matches={[]} />));
    expect(botao('Reabrir')).toBeDefined();
    act(() => root.render(<MinimumBoard tournament={{ ...torneio, status: 'in_progress' }} modalities={modalities} registrations={[]} matches={[]} />));
    expect(botao('Reabrir')).toBeUndefined();
  });

  it('sem nada abaixo do mínimo nem feito, não mostra nada', () => {
    act(() => root.render(<MinimumBoard tournament={torneio} modalities={[{ id: 'a', name: 'X' }]} registrations={[]} matches={[]} />));
    expect(container.textContent).toBe('');
  });
});
