/**
 * O lançamento do placar fala a língua do ESPORTE do dia (docs/62 §5F).
 *
 *  1. ⭐ sem dia (ou pickleball): um set, pontos, "Adicionar set" — o de sempre;
 *  2. ⭐ melhor de 3 com match tie-break: abre com dois sets, a terceira linha é
 *     o "Match tie-break", sai marcada `mtb` e o resumo é em games;
 *  3. placar fora da regra do formato é AVISADO, nunca barrado;
 *  4. badminton chama a parcial de game.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import SetScoreEditor from './SetScoreEditor';
import { DayScoringProvider } from '@/modules/games/hooks/useDayScoring';
import { resultFromSets } from '@/modules/games/domain/gameSets';
import { SPORT } from '@/core/domain/sports';

let container, root, valor;
beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function Controlado({ inicial }) {
  const [sets, setSets] = React.useState(inicial);
  valor = sets;
  return <SetScoreEditor value={sets} onChange={setSets} labelA="Ana" labelB="Bia" />;
}
const montar = (gameDay, inicial = [{ a: '', b: '' }]) => act(() => {
  root.render(<DayScoringProvider gameDay={gameDay}><Controlado inicial={inicial} /></DayScoringProvider>);
});
const click = (el) => act(() => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
const botao = (texto) => [...container.querySelectorAll('button')].find((b) => b.textContent.includes(texto));
const campos = () => [...container.querySelectorAll('input')];
const digitar = (i, v) => act(() => {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  setter.call(campos()[i], v);
  campos()[i].dispatchEvent(new Event('input', { bubbles: true }));
});

describe('SetScoreEditor', () => {
  it('⭐ pickleball: um set, sem legenda de formato, sem aviso', () => {
    montar({});
    expect(campos()).toHaveLength(2);
    expect(campos()[0].getAttribute('aria-label')).toBe('Placar, Ana');
    digitar(0, '3'); digitar(1, '99');
    expect(container.querySelectorAll('[role="status"]')).toHaveLength(0);
    expect(container.textContent).not.toContain('O placar é em');
    expect(botao('Adicionar set')).toBeTruthy();
  });

  it('⭐ melhor de 3 com match tie-break: duas linhas, a decisiva marcada, total em games', () => {
    montar({ sport: SPORT.BEACH_TENNIS, scoring: { format: 'sets3_mtb' } });
    expect(container.textContent).toContain('O placar é em games');
    expect(campos()).toHaveLength(4);
    // Em branco não há o que remover.
    expect(container.querySelector('[aria-label="Remover o set 2"]')).toBeNull();
    digitar(0, '6'); digitar(1, '4'); digitar(2, '3'); digitar(3, '6');
    expect(container.textContent).toContain('acrescente o set de desempate');
    click(botao('Adicionar set'));
    expect(campos()[4].getAttribute('aria-label')).toBe('Match tie-break, Ana');
    digitar(4, '10'); digitar(5, '8');
    expect(valor).toEqual([{ a: '6', b: '4' }, { a: '3', b: '6' }, { a: '10', b: '8', mtb: true }]);
    expect(container.textContent).toContain('Por sets: 2 × 1 (10 × 10 em games)');
    expect(resultFromSets(valor).fields).toMatchObject({ score_a: 2, score_b: 1, points_a: 10, points_b: 10 });
    // Remover o primeiro set: quem subiu de linha deixa de ser match tie-break.
    click(container.querySelector('[aria-label="Remover o set 1"]'));
    expect(valor).toEqual([{ a: '3', b: '6' }, { a: '10', b: '8' }]);
  });

  it('placar fora da regra do formato é avisado, e a lista segue válida para salvar', () => {
    montar({ sport: SPORT.TENNIS });
    expect(campos()).toHaveLength(2);
    digitar(0, '6'); digitar(1, '5');
    expect(container.textContent).toContain('Um set até 6 games termina em 6');
    expect(container.textContent).toContain('Se foi combinado diferente, pode salvar assim.');
    expect(resultFromSets(valor).ok).toBe(true);
    digitar(0, '7');
    expect(container.querySelectorAll('[role="status"]')).toHaveLength(0);
  });

  it('badminton: a parcial é game', () => {
    montar({ sport: SPORT.BADMINTON, scoring: { format: '3x21' } });
    expect(campos()[0].getAttribute('aria-label')).toBe('Game 1, Ana');
    expect(botao('Adicionar game')).toBeTruthy();
  });
});
