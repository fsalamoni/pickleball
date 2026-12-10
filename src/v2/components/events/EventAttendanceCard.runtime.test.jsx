// @vitest-environment jsdom
/**
 * A resposta ao evento com acompanhantes (docs/59 §5): cada um diz se é
 * adulto ou criança, se joga e quem é (nome + e-mail, ou alguém da
 * plataforma); o e-mail guardado não volta à tela; quem organiza responde
 * por outra pessoa mesmo depois do prazo.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('@/v2/components/people/PersonPicker', () => ({ default: () => <div data-picker /> }));

import EventAttendanceCard from './EventAttendanceCard';

let host; let root;
const seats = (extra = {}) => ({ settings: { companions_max: 2, ...extra }, summary: {} });
const pintar = (props) => act(() => { root.render(<EventAttendanceCard pending={false} {...props} />); });
const botao = (texto) => [...host.querySelectorAll('button')].find((b) => b.textContent.trim() === texto);
const clicar = (el) => act(() => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
function digitar(el, valor) {
  const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, valor);
  act(() => { el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); });
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

describe('EventAttendanceCard — acompanhantes com nome, e-mail e "joga?"', () => {
  it('acrescenta um acompanhante que joga, com nome e e-mail, e manda tudo na resposta', () => {
    const onAnswer = vi.fn();
    pintar({ seats: seats(), myStatus: null, myParty: [], onAnswer });
    clicar(botao('Acompanhante'));
    digitar(host.querySelector('input[aria-label="Nome"]'), 'Léo');
    digitar(host.querySelector('input[type="email"]'), 'leo@ex.com');
    digitar(host.querySelector('select[aria-label="Adulto ou criança"]'), 'child');
    // Criança começa como "não joga"; quem responde diz que joga.
    expect(host.querySelector('select[aria-label="Joga ou só acompanha"]').value).toBe('nao');
    digitar(host.querySelector('select[aria-label="Joga ou só acompanha"]'), 'sim');
    clicar(botao('Vou'));
    expect(onAnswer).toHaveBeenCalledWith('going', [{ kind: 'child', name: 'Léo', email: 'leo@ex.com', plays: true }]);
  });

  it('o e-mail guardado não volta: mostra "E-mail guardado" e deixa tirar', () => {
    const onAnswer = vi.fn();
    pintar({ seats: seats(), myStatus: 'going', myParty: [{ id: 'c1', kind: 'adult', name: 'Zé', has_email: true }], onAnswer });
    expect(host.textContent).toContain('E-mail guardado');
    expect(host.querySelector('input[type="email"]')).toBeNull();
    clicar(botao('Tirar'));
    clicar(botao('Salvar quem vai'));
    expect(onAnswer).toHaveBeenCalledWith('going', [{ id: 'c1', kind: 'adult', name: 'Zé', has_email: false }]);
  });

  it('acompanhante com conta aparece pelo nome do cadastro, com "Trocar"', () => {
    pintar({ seats: seats(), myStatus: 'going', myParty: [{ id: 'c1', kind: 'adult', name: 'Bia Souza', uid: 'bia' }], onAnswer: () => {} });
    expect(host.textContent).toContain('Bia Souza');
    expect(host.textContent).toContain('conta na plataforma');
    expect(host.querySelector('input[aria-label="Nome"]')).toBeNull();
    clicar(botao('Trocar'));
    expect(host.querySelector('input[aria-label="Nome"]')).not.toBeNull();
  });

  it('quem organiza responde por outra pessoa mesmo com o prazo encerrado', () => {
    const vencido = { respond_by_ms: Date.now() - 1000 };
    pintar({ seats: seats(vencido), myStatus: 'invited', myParty: [], onAnswer: () => {} });
    expect(botao('Vou').disabled).toBe(true);
    pintar({ seats: seats(vencido), myStatus: 'invited', myParty: [], onAnswer: () => {}, paraOutro: 'Bia' });
    expect(botao('Vou').disabled).toBe(false);
    expect(host.textContent).toContain('Quem vai com Bia');
    expect(host.textContent).not.toContain('Prazo para responder encerrado');
  });
});
