import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { EVENT_REMINDER_KINDS } from './ops';
import { OPTIONAL_TABS, tabsShown, tabChoices, PANEL_CARDS, panelCards, panelChoices, parseHidden, responseCounts, taskCounts, nextActivity, myEventWork, closingReport, eventEnded } from './eventPanel';

describe('fechamento do evento (docs/65 §7.2)', () => {
  const team = { board: { done_col: 'done' }, tasks: [{ col: 'done' }, { col: 'todo' }] };
  const finance = {
    summary: { to_receive_cents: 3000, overdue: 1, to_refund_cents: 0 },
    accounts: { participations_cents: 10000, other_income_cents: 5000, expense_cents: 8000, balance_cents: 7000 },
    closing: null,
  };
  const partners = { summary: { counterparts_open: 0, to_receive_cents: 0, to_pay_cents: 0 } };

  it('diz o que ficou aberto, com os números das abas', () => {
    const r = closingReport({ team, finance, partners, today: '2026-12-20' }, ['tarefas', 'financeiro', 'parceiros']);
    expect(r.itens.map((i) => [i.id, i.ok])).toEqual([['tarefas', false], ['pagamentos', false], ['contas', false], ['contrapartidas', true], ['parcelas', true]]);
    expect(r.pendentes).toBe(3);
    expect(r.saldo).toEqual({ entrou: 15000, saiu: 8000, saldo: 7000 });
    expect(r.faltam).toEqual([]);
  });

  it('o que não carregou fica de fora e é dito; ferramenta desligada nem aparece', () => {
    const r = closingReport({ team: undefined, finance: undefined }, ['tarefas', 'financeiro']);
    expect(r.itens).toEqual([]);
    expect(r.faltam).toEqual(['tarefas', 'financeiro']);
    expect(r.saldo).toBeNull();
    expect(closingReport({ team }, ['tarefas']).itens.map((i) => i.id)).toEqual(['tarefas']);
  });

  it('contas fechadas contam como feitas; devolução pendente aparece', () => {
    const r = closingReport({ finance: { ...finance, summary: { to_refund_cents: 500 }, closing: { closed_ms: 9 } } }, ['financeiro']);
    expect(r.itens.map((i) => [i.id, i.ok])).toEqual([['pagamentos', true], ['devolucoes', false], ['contas', true]]);
  });

  it('o evento de pessoa sabe se já passou', () => {
    expect(eventEnded({ starts_ms: 1000, ends_ms: 2000 }, 3000)).toBe(true);
    expect(eventEnded({ starts_ms: 1000 }, 500)).toBe(false);
    expect(eventEnded({}, 3000)).toBe(false);
  });
});

const require = createRequire(import.meta.url);

describe('painel do evento', () => {
  const abas = ['geral', 'participantes', 'tarefas', 'equipe', 'financeiro'];

  it('os ids são os mesmos do servidor (gravados)', () => {
    expect(PANEL_CARDS).toEqual(require('../../../../functions/eventOps.js').PANEL_CARDS);
    expect(OPTIONAL_TABS).toEqual(require('../../../../functions/eventOps.js').OPTIONAL_TABS);
    expect(EVENT_REMINDER_KINDS).toEqual(require('../../../../functions/eventOps.js').REMINDER_KINDS);
  });

  it('abas desligadas: some da gestão, menos as de keep e as que não são opcionais', () => {
    const abas = ['painel', 'geral', 'equipe', 'tarefas', 'parceiros', 'competicoes'];
    expect(tabsShown(abas, ['parceiros', 'geral', 'competicoes'], { keep: ['competicoes'] })).toEqual(['painel', 'geral', 'equipe', 'tarefas', 'competicoes']);
    expect(tabsShown(abas, undefined)).toEqual(abas);
    expect(tabChoices(abas, ['tarefas'], { keep: ['competicoes'] })).toEqual([
      { id: 'equipe', on: true }, { id: 'tarefas', on: false }, { id: 'parceiros', on: true },
    ]);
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
