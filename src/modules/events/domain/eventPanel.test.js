import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { PANEL_CARDS, panelCards, panelChoices, parseHidden, responseCounts, taskCounts, nextActivity, myEventWork } from './eventPanel';

const require = createRequire(import.meta.url);

describe('painel do evento', () => {
  const abas = ['geral', 'participantes', 'tarefas', 'equipe', 'financeiro'];

  it('os ids são os mesmos do servidor (gravados)', () => {
    expect(PANEL_CARDS).toEqual(require('../../../../functions/eventOps.js').PANEL_CARDS);
  });

  it('sem escolha: todos os que têm aba, na ordem; financeiro só ligado; escondidos à parte', () => {
    expect(panelCards(null, abas).shown).toEqual(['participantes', 'tarefas', 'equipe']);
    expect(panelCards(null, abas, { financeOn: true }).shown).toEqual(['participantes', 'tarefas', 'equipe', 'financeiro']);
    expect(panelCards(['equipe', 'participantes', 'presenca'], abas, { hidden: ['participantes'] })).toEqual({ shown: ['equipe'], hidden: ['participantes'] });
  });

  it('escolha de quem organiza: escolhidos na ordem, depois os desligados', () => {
    expect(panelChoices(['tarefas'], abas)).toEqual([{ id: 'tarefas', on: true }, { id: 'participantes', on: false }, { id: 'equipe', on: false }]);
    expect(panelChoices(null, abas).every((c) => c.on)).toBe(true);
  });

  it('escolha pessoal lida sem confiar', () => {
    expect(parseHidden('["tarefas","x"]')).toEqual(['tarefas']);
    expect(parseHidden('{')).toEqual([]);
    expect(parseHidden(null)).toEqual([]);
  });

  it('contagens', () => {
    expect(responseCounts([{ status: 'going' }, { status: 'going' }, { status: 'maybe' }, { status: 'x' }])).toMatchObject({ going: 2, maybe: 1 });
    const tasks = [
      { col: 'todo', due: '2026-12-10', assignees: [] },
      { col: 'doing', due: '2026-12-20', assignees: ['u_a'] },
      { col: 'done', due: '2026-12-01' },
    ];
    expect(taskCounts(tasks, 'done', '2026-12-17')).toEqual({ open: 2, late: 1, unassigned: 1, done: 1 });
    expect(nextActivity([{ starts_ms: 5, ends_ms: 9 }, { starts_ms: 20 }, { starts_ms: 1, ends_ms: 2 }], 8)).toEqual({ starts_ms: 5, ends_ms: 9 });
    expect(nextActivity([], 8)).toBeNull();
  });

  it('"Precisa de você": atrasadas e de hoje, com o link da mais urgente', () => {
    expect(myEventWork(undefined, '2026-12-17')).toBeUndefined();
    const w = myEventWork({
      tasks: [{ due: '2026-12-10', link: '/a', event: 'Festa' }, { due: '2026-12-17', link: '/b', event: 'Festa' }, { due: '2026-12-30', link: '/c', event: 'Outro' }, { due: null, link: '/d' }],
      invites: [{ event: 'Copa', link: '/e' }],
    }, '2026-12-17');
    expect(w).toEqual({ atrasadas: 1, hoje: 1, link: '/a', evento: 'Festa', convites: [{ event: 'Copa', link: '/e' }] });
  });
});
