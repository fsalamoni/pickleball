/**
 * Etapa 3 dos multi esportes (docs/62 §5B), na tela: o cartão "Esportes que
 * você joga" do perfil, o seletor do esporte ativo e o filtro das listas.
 *
 * A regra de ouro é a primeira de cada bloco: com as flags de esporte
 * desligadas, nada aparece e nada é gravado.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const estado = { flags: {}, perfil: null };
const updateUserProfile = vi.fn(async () => {});

vi.mock('@/core/lib/FeatureFlagsContext', () => ({
  useFeatureFlags: () => ({ flags: estado.flags }),
}));
vi.mock('@/core/lib/FirebaseAuthContext', () => ({
  useAuth: () => ({ user: { uid: 'u1' }, userProfile: estado.perfil, updateUserProfile }),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { default: ProfileSportsCard } = await import('@/v2/components/profile/ProfileSportsCard.jsx');
const { default: ActiveSportSwitcher } = await import('./ActiveSportSwitcher.jsx');
const { useSportFilter } = await import('@/core/lib/useActiveSport');
const { SportPicker, compactSportChoices } = await import('./SportChips.jsx');

let host;
let root;

beforeEach(() => {
  estado.flags = {};
  estado.perfil = { uid: 'u1' };
  updateUserProfile.mockClear();
  window.localStorage.clear();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  React.act(() => root.unmount());
  host.remove();
});

async function render(el) {
  await React.act(async () => { root.render(el); });
}
const texto = () => host.textContent || '';
const botao = (t) => [...host.querySelectorAll('button')].find((b) => (b.textContent || '').includes(t));
async function clicar(el) {
  await React.act(async () => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
}
function escolher(el, value) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
  React.act(() => {
    setter.call(el, value);
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

function Lista() {
  const [sport, setSport] = useSportFilter();
  return (
    <div>
      <span data-testid="filtro">{sport || 'todos'}</span>
      <button type="button" onClick={() => setSport('')}>ver todos</button>
      <button type="button" onClick={() => setSport('tennis')}>ver tênis</button>
    </div>
  );
}
const filtro = () => host.querySelector('[data-testid="filtro"]').textContent;

describe('cartão "Esportes que você joga" do perfil', () => {
  it('⭐ flags de esporte desligadas e a pessoa só no pickleball: o cartão não existe', async () => {
    await render(<ProfileSportsCard />);
    expect(texto()).toBe('');
  });

  it('a flag tira a opção de escolher, nunca esconde o que está gravado', async () => {
    estado.perfil = { uid: 'u1', sports: ['padel'], sport_levels: { padel: 'c5' } };
    await render(<ProfileSportsCard />);
    expect(texto()).toContain('Esportes que você joga');
    expect(host.querySelector('#perfil-esporte-padel').value).toBe('c5');
  });

  it('com um esporte ligado: exige o nível do esporte marcado e grava só o que vale', async () => {
    estado.flags = { sport_padel: true };
    // nível antigo de um esporte que a pessoa já não joga: não volta a ser gravado
    estado.perfil = { uid: 'u1', sport_levels: { tennis: 'c1' } };
    await render(<ProfileSportsCard />);
    await clicar(botao('Padel'));
    await clicar(botao('Salvar esportes'));
    expect(texto()).toContain('Escolha o seu nível neste esporte.');
    expect(updateUserProfile).not.toHaveBeenCalled();

    escolher(host.querySelector('#perfil-esporte-padel'), 'c4');
    await clicar(botao('Salvar esportes'));
    expect(updateUserProfile).toHaveBeenCalledWith({ sports: ['pickleball', 'padel'], sport_levels: { padel: 'c4' } });
  });
});

describe('esporte ativo', () => {
  it('⭐ quem nunca escolheu esportes (ou joga um só) não vê o seletor, e a lista abre em todos', async () => {
    estado.flags = { sport_padel: true };
    await render(<><ActiveSportSwitcher /><Lista /></>);
    expect(host.querySelector('select')).toBeNull();
    expect(filtro()).toBe('todos');
  });

  it('quem joga mais de um escolhe; a escolha fica no navegador, por usuário, e a lista acompanha', async () => {
    estado.flags = { sport_padel: true, sport_tennis: true };
    estado.perfil = { uid: 'u1', sports: ['pickleball', 'tennis', 'padel'] };
    await render(<><ActiveSportSwitcher /><Lista /></>);
    const seletor = host.querySelector('select');
    expect(seletor.value).toBe('pickleball');
    expect(filtro()).toBe('pickleball');

    escolher(seletor, 'padel');
    expect(filtro()).toBe('padel');
    expect(window.localStorage.getItem('v2:view:u1:esporte:ativo')).toContain('padel');

    // "todos" na lista é só da lista; escolher um esporte da pessoa troca o ativo
    await clicar(botao('ver todos'));
    expect(filtro()).toBe('todos');
    expect(host.querySelector('select').value).toBe('padel');
    await clicar(botao('ver tênis'));
    expect(filtro()).toBe('tennis');
    expect(host.querySelector('select').value).toBe('tennis');
  });

  it('com muitos esportes, o filtro da lista mostra os da pessoa e "Mais esportes" abre o resto', async () => {
    estado.flags = { sport_padel: true, sport_tennis: true, sport_beach_tennis: true, sport_squash: true, sport_badminton: true };
    estado.perfil = { uid: 'u1', sports: ['pickleball', 'padel'] };
    function Filtro() {
      const [sport, setSport, mine] = useSportFilter();
      return <SportPicker multiple={false} value={sport} onChange={setSport} allLabel="Todos" label="Esporte" mine={mine} />;
    }
    await render(<Filtro />);
    const rotulos = () => [...host.querySelectorAll('button')].map((b) => b.textContent);
    expect(rotulos()).toEqual(['Todos', 'Pickleball', 'Padel', 'Mais esportes (4)']);
    await clicar(botao('Mais esportes'));
    expect(rotulos()).toHaveLength(7);
    await clicar(botao('Squash'));
    expect(host.querySelector('[aria-pressed="true"]').textContent).toBe('Squash');
  });

  it('o seletor encurtado sempre mostra o escolhido, e não esconde um só', () => {
    const todos = ['pickleball', 'beach_tennis', 'tennis', 'padel', 'squash'];
    expect(compactSportChoices(todos, ['padel'], 'squash')).toEqual(['padel', 'squash']);
    expect(compactSportChoices(todos, [], '')).toEqual(['pickleball']);
    expect(compactSportChoices(todos, ['pickleball', 'tennis', 'padel'], 'squash')).toEqual(todos);
    expect(compactSportChoices(todos, undefined, '')).toEqual(todos);
    expect(compactSportChoices(todos.slice(0, 4), [], '')).toEqual(todos.slice(0, 4));
  });

  it('esporte ativo que a plataforma já não oferece não vira filtro invisível', async () => {
    estado.flags = { sport_tennis: true };
    estado.perfil = { uid: 'u1', sports: ['padel', 'tennis'] };
    await render(<Lista />);
    // catálogo: tênis vem antes do padel, e está ligado
    expect(filtro()).toBe('tennis');
    estado.flags = {};
    await render(<Lista />);
    expect(filtro()).toBe('todos');
  });
});
