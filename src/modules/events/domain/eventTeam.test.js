import { describe, it, expect } from 'vitest';
import { DEFAULT_BOARD, filterTasks, isTaskOverdue, normalizeBoard, normalizeTask, sortTasks, taskCostSummary, taskPowers, teamRoleLabel } from './eventTeam.js';

const t = (id, x = {}) => ({ id, title: id, assignees: [], labels: [], checklist: [], col: 'todo', due: null, priority: 'normal', created_ms: 0, ...x });

describe('quadro de tarefas do evento (docs/65 §4)', () => {
  const hoje = '2026-12-17';
  const tarefas = [
    t('a', { assignees: ['u_1'], due: '2026-12-10' }),
    t('b', { due: '2026-12-10', col: 'done' }),
    t('c', { labels: ['compras'], due: '2026-12-20', priority: 'high' }),
    t('d', { assignees: ['x1'], priority: 'low' }),
  ];

  it('atrasada é prazo vencido fora da coluna de feito', () => {
    expect(isTaskOverdue(tarefas[0], hoje, 'done')).toBe(true);
    expect(isTaskOverdue(tarefas[1], hoje, 'done')).toBe(false);
    expect(isTaskOverdue(tarefas[3], hoje, 'done')).toBe(false);
  });

  it('filtros: minhas, atrasadas, sem responsável, pessoa e etiqueta somam', () => {
    const f = (o) => filterTasks(tarefas, { today: hoje, doneCol: 'done', ...o }).map((x) => x.id);
    expect(f({ filter: 'mine', me: 'u_1' })).toEqual(['a']);
    expect(f({ filter: 'mine', me: null })).toEqual([]);
    expect(f({ filter: 'late' })).toEqual(['a']);
    expect(f({ filter: 'unassigned' })).toEqual(['b', 'c']);
    expect(f({ person: 'x1' })).toEqual(['d']);
    expect(f({ filter: 'unassigned', label: 'compras' })).toEqual(['c']);
  });

  it('valor previsto e modalidade (docs/65 §8.2): filtro e soma, sem valor não conta', () => {
    const lista = [t('a', { amount_cents: 1000, modality_id: 'm1' }), t('b', { amount_cents: 500, col: 'done' }), t('c', { amount_cents: null })];
    expect(filterTasks(lista, { modality: 'm1', today: hoje, doneCol: 'done' }).map((x) => x.id)).toEqual(['a']);
    expect(taskCostSummary(lista, 'done')).toEqual({ total: 1500, open: 1000, count: 2 });
    expect(normalizeTask({ title: 'Bolas', amount_cents: 0 }).value.amount_cents).toBe(0);
    expect(normalizeTask({ title: 'Bolas', amount_cents: 2.5 }).error).toBe('Valor inválido.');
  });

  it('ordem: prazo mais perto, depois prioridade; sem prazo no fim', () => {
    expect(sortTasks(tarefas).map((x) => x.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(sortTasks([t('x', { priority: 'low' }), t('y', { priority: 'high' })]).map((x) => x.id)).toEqual(['y', 'x']);
  });

  it('a tarefa só aceita responsáveis da equipe e coluna que existe', () => {
    const n = normalizeTask({ title: 'Comprar bolas', assignees: ['u_1', 'intruso'], col: 'nada', checklist: [{ text: 'a' }, { id: 'i1', text: 'b' }] }, { memberIds: ['u_1'], colIds: ['todo', 'done'] });
    expect(n.value.assignees).toEqual(['u_1']);
    expect(n.value.col).toBe('todo');
    expect(n.value.checklist.map((c) => c.id)).toEqual(['i1']);
    expect(normalizeTask({ title: 'x' }).error).toBeTruthy();
    expect(normalizeTask({ title: 'Tarefa', due: '17/12' }).error).toBeTruthy();
  });

  it('o quadro tem de 2 a 8 colunas e o "feito" é uma delas', () => {
    expect(normalizeBoard(DEFAULT_BOARD).value.done_col).toBe('done');
    expect(normalizeBoard({ columns: [{ id: 'a', name: 'A' }] }).error).toBeTruthy();
    const b = normalizeBoard({ columns: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], done_col: 'zz' }).value;
    expect(b.columns.map((c) => c.id)).toContain(b.done_col);
  });

  it('o que cada um pode no quadro: organiza/tarefas liberado mexe em tudo; quem coordena, só na modalidade dele (docs/65 §8.4)', () => {
    const t1 = { modality_id: 'm1', assignees: [] };
    const t2 = { modality_id: 'm2', assignees: ['u_bia'] };
    const t3 = { modality_id: '', assignees: [] };
    const org = taskPowers({ org: true });
    expect([org.cria, org.edita(t3), org.minhas]).toEqual([true, true, null]);
    expect(taskPowers({ org: false, my_grants: ['tasks'], me: 'u_bia', team: [] }).edita(t3)).toBe(true);
    const bia = taskPowers({ org: false, my_grants: [], me: 'u_bia', team: [{ id: 'u_bia', modalities: ['m1'] }] });
    expect([bia.cria, bia.edita(t1), bia.edita(t2), bia.edita(t3)]).toEqual([true, true, false, false]);
    expect([bia.move(t1), bia.move(t2), bia.move(t3)]).toEqual([true, true, false]);
    const nada = taskPowers({ org: false, my_grants: [], me: 'u_ze', team: [{ id: 'u_ze' }] });
    expect([nada.cria, nada.edita(t1)]).toEqual([false, false]);
  });

  it('função própria mostra o nome dado pelo evento', () => {
    expect(teamRoleLabel('c_dj', [{ id: 'c_dj', name: 'DJ' }])).toBe('DJ');
    expect(teamRoleLabel('referee')).toBeTruthy();
  });
});
