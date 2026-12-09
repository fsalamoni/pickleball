import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const flag = { value: true };
vi.mock('@/core/lib/FeatureFlagsContext', () => ({ useFeatureFlag: () => flag.value }));
vi.mock('@/modules/tournament/hooks/useTournament', () => ({
  useSetLateArrivalException: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useSetWithdrawalException: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

import LateArrivalExceptionPanel from './LateArrivalExceptionPanel';

const jogo = (id, round, a, b) => ({ id, round, side_a_ids: a, side_b_ids: b, status: 'scheduled', games: [] });
const JOGOS = [
  jogo('r1', 1, ['A', 'B'], ['C', 'D']),
  jogo('r2', 2, ['A', 'C'], ['B', 'E']),
  jogo('r3', 3, ['A', 'D'], ['C', 'E']),
];

let container;
let root;
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const render = (modality, extra = {}) => act(() => root.render(
  <LateArrivalExceptionPanel modality={modality} matches={JOGOS} isAdmin {...extra} />,
));

describe('LateArrivalExceptionPanel', () => {
  it('no Americano, com a flag, oferece a exceção; fora dele, nada', () => {
    render({ id: 'm', tournament_id: 't', stages: [{ type: 'americano' }] });
    expect(container.textContent).toContain('chegada atrasada');
    render({ id: 'm', tournament_id: 't', stages: [{ type: 'round_robin' }] });
    expect(container.textContent).toBe('');
  });

  it('sem a flag não oferece, mas o aviso gravado aparece para todos', () => {
    flag.value = false;
    render({ id: 'm', tournament_id: 't', stages: [{ type: 'americano' }] });
    expect(container.textContent).toBe('');
    render({
      id: 'm',
      tournament_id: 't',
      stages: [{ type: 'americano', exceptions: [{ kind: 'late_arrival', entrants: [{ id: 'E', from_round: 3 }] }] }],
    }, { isAdmin: false });
    expect(container.textContent).toContain('Exceção à regra');
    expect(container.textContent).toContain('média por jogo');
    flag.value = true;
  });
});
