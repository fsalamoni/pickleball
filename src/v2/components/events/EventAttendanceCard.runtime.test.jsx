// @vitest-environment jsdom
/**
 * A resposta ao evento com acompanhantes (docs/59 §5): quem confirma escolhe
 * a CATEGORIA (a dele e a de cada acompanhante) entre as do evento — as do
 * financeiro, com o valor, ou as três de sempre — e diz quem é cada um (nome
 * + e-mail, ou alguém da plataforma); o e-mail guardado não volta à tela;
 * quem organiza responde por outra pessoa mesmo depois do prazo.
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

const opcoes = (sel) => [...sel.querySelectorAll('option')].map((o) => o.textContent.replace(/\s/g, ' '));
const FIN = [
  { id: 'a', name: 'Adulto que joga', kind: 'adult', plays: true, price_cents: 5000 },
  { id: 'b', name: 'Só churrasco', kind: 'adult', plays: false, price_cents: 3000 },
  { id: 'k', name: 'Criança que joga', kind: 'child', plays: true, price_cents: 0 },
];

describe('EventAttendanceCard — categoria do evento, nome e e-mail', () => {
  it('sem categorias do evento: as três de sempre, para si e para o acompanhante', () => {
    const onAnswer = vi.fn();
    pintar({ seats: seats(), myStatus: null, myParty: [], onAnswer });
    const eu = host.querySelector('select:not([aria-label])');
    expect(opcoes(eu)).toEqual(['Adulto que joga', 'Adulto que não joga', 'Criança']);
    expect(eu.value).toBe('adult_play');
    digitar(eu, 'adult_watch');
    clicar(botao('Acompanhante'));
    digitar(host.querySelector('input[aria-label="Nome"]'), 'Léo');
    digitar(host.querySelector('input[type="email"]'), 'leo@ex.com');
    digitar(host.querySelector('select[aria-label="Categoria do acompanhante"]'), 'child');
    clicar(botao('Vou'));
    expect(onAnswer).toHaveBeenCalledWith('going', [{ cat: 'child', kind: 'child', plays: false, name: 'Léo', email: 'leo@ex.com' }], 'adult_watch');
  });

  it('com o financeiro: as categorias dele, com o valor; a escolhida antes volta marcada', () => {
    const onAnswer = vi.fn();
    pintar({ seats: { ...seats(), categories: FIN }, myStatus: 'going', mySelfCat: 'b', myParty: [{ id: 'c1', cat: 'k', kind: 'child', plays: true, name: 'Lia' }], onAnswer });
    const eu = host.querySelector('select:not([aria-label])');
    expect(opcoes(eu)).toEqual(['Adulto que joga · R$ 50,00', 'Só churrasco · R$ 30,00', 'Criança que joga · Gratuito']);
    expect(eu.value).toBe('b');
    expect(host.querySelector('select[aria-label="Categoria do acompanhante"]').value).toBe('k');
    digitar(eu, 'a');
    clicar(botao('Salvar quem vai'));
    expect(onAnswer).toHaveBeenCalledWith('going', [{ id: 'c1', cat: 'k', kind: 'child', plays: true, name: 'Lia' }], 'a');
  });

  it('a categoria que saiu do evento avisa e cai na equivalente', () => {
    pintar({ seats: { ...seats(), categories: FIN }, myStatus: 'going', mySelfCat: 'sumiu', myParty: [{ id: 'c1', cat: 'velha', kind: 'adult', plays: false, name: 'Zé' }], onAnswer: () => {} });
    expect(host.textContent).toContain('A categoria escolhida antes saiu do evento');
    expect(host.querySelector('select[aria-label="Categoria do acompanhante"]').value).toBe('b');
  });

  it('o e-mail guardado não volta: mostra "E-mail guardado" e deixa tirar', () => {
    const onAnswer = vi.fn();
    pintar({ seats: seats(), myStatus: 'going', myParty: [{ id: 'c1', kind: 'adult', name: 'Zé', has_email: true }], onAnswer });
    expect(host.textContent).toContain('E-mail guardado');
    expect(host.querySelector('input[type="email"]')).toBeNull();
    clicar(botao('Tirar'));
    clicar(botao('Salvar quem vai'));
    expect(onAnswer).toHaveBeenCalledWith('going', [{ id: 'c1', kind: 'adult', name: 'Zé', has_email: false }], 'adult_play');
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
    expect(host.textContent).toContain('Bia vai como');
    expect(host.textContent).not.toContain('Prazo para responder encerrado');
  });
});
