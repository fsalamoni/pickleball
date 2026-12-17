/**
 * Quem se inscreveu na modalidade (docs/26 §23): a inscrição aguardando
 * pagamento aparece para quem organiza e para a própria pessoa; o público
 * vê o que o torneio escolheu; as vagas aparecem sempre.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, afterEach } from 'vitest';
import ModalityRegistrants from './ModalityRegistrants.jsx';

const modality = { id: 'm1', format: 'doubles', max_entries: 8 };
const tournament = { id: 't1' };
const regs = [
  { id: 'r1', status: 'confirmed', player_a_name: 'Ana', player_b_name: 'Bia', created_at_ms: 1 },
  { id: 'r2', status: 'pending_payment', player_a_user_id: 'u2', player_a_name: 'Caio', player_b_name: 'Davi', created_at_ms: 2 },
  { id: 'r3', status: 'waitlist', player_a_name: 'Eva', player_b_name: 'Fabi', created_at_ms: 3 },
];

let root;
let el;
afterEach(() => { act(() => root?.unmount()); el?.remove(); });

function render(props) {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  act(() => root.render(
    <MemoryRouter>
      <ModalityRegistrants tournament={tournament} modality={modality} query={{ data: regs }} {...props} />
    </MemoryRouter>,
  ));
  return el.textContent;
}

describe('ModalityRegistrants', () => {
  it('quem organiza vê todas, com a situação, e as vagas', () => {
    const txt = render({ visibility: 'confirmed', organizer: true, uid: 'x' });
    expect(txt).toContain('2 de 8 vagas ocupadas');
    expect(txt).toContain('Caio / Davi');
    expect(txt).toContain('Aguardando pagamento');
    expect(txt).toContain('Eva / Fabi');
    expect(txt).toContain('Gerir inscrições');
  });

  it('a pessoa vê a própria inscrição pendente; o público não vê a dos outros', () => {
    expect(render({ visibility: 'confirmed', organizer: false, uid: 'u2' })).toContain('Caio / Davi');
    act(() => root.unmount()); el.remove();
    const txt = render({ visibility: 'confirmed', organizer: false, uid: null });
    expect(txt).toContain('Ana / Bia');
    expect(txt).not.toContain('Caio / Davi');
    expect(txt).toContain('2 de 8 vagas ocupadas');
  });

  it('só os números: nenhum nome, vagas à mostra', () => {
    const txt = render({ visibility: 'count', organizer: false, uid: null });
    expect(txt).not.toContain('Ana');
    expect(txt).toContain('2 de 8 vagas ocupadas');
    expect(txt).toContain('1 na lista de espera');
  });
});
