/**
 * EQUIPE E TAREFAS do evento (docs/65 §4). Cópia da régua de
 * `functions/eventTeamPolicy.js`, com paridade em
 * `functions/eventTeamPolicy.parity.test.js`: a tela aceita o mesmo que o
 * servidor. Os ids (funções, prioridades, modos, modelos) são GRAVADOS.
 */
import { tk } from '@/core/i18n';

export const TEAM_ROLES = Object.freeze(['director', 'co_director', 'finance', 'control_desk', 'referee', 'courts', 'media', 'attendance', 'health', 'volunteer']);
export const TASK_PRIORITIES = Object.freeze(['low', 'normal', 'high']);
export const BOARD_MODES = Object.freeze(['board', 'list']);
export const TEAM_MEMBER_STATUS = Object.freeze(['invited', 'active']);
export const TEAM_LIMITS = Object.freeze({
  members: 200, customRoles: 30, name: 60, contact: 80, roleName: 30,
  columns: 8, columnName: 24, tasks: 300, title: 120, desc: 1000,
  labels: 5, label: 20, checklist: 20, checkText: 100, assignees: 20, history: 20,
  amount: 100000000, myTemplates: 10, templateTasks: 100, templateName: 40, modalities: 200,
});
/** O que uma função libera além de Equipe e Tarefas (docs/65 §8.4). Gravado: nunca renomeie. */
export const TEAM_GRANTS = Object.freeze([
  'tasks', 'checkin', 'finance',
  // As áreas da gestão do TORNEIO (docs/65 §10.2): cada aba vira uma atribuição.
  'general', 'lists', 'modalities', 'patterns', 'registrations', 'draw', 'results', 'team', 'notices', 'partners', 'venue', 'awards', 'regulation',
]);
/** O que se pode liberar no evento de clube e no de pessoa. */
export const EVENT_GRANTS = Object.freeze(['tasks', 'checkin', 'finance']);
/** No torneio: TODAS as abas da gestão, na ordem delas (a presença do dia não existe no torneio). */
export const TOURNAMENT_GRANTS = Object.freeze([
  'general', 'lists', 'modalities', 'patterns', 'registrations', 'draw', 'results', 'regulation', 'finance',
  'team', 'tasks', 'notices', 'partners', 'venue', 'awards',
]);
/** As atribuições que valem num tipo de alvo. */
export const grantsForKind = (kind) => (kind === 'tournament' ? TOURNAMENT_GRANTS : EVENT_GRANTS);
export const TEAM_GRANT_LABELS = Object.freeze({
  tasks: tk('Criar, editar e apagar tarefas'),
  checkin: tk('Marcar a presença no dia'),
  finance: tk('Registrar pagamentos (como tesoureiro)'),
  general: tk('Geral (dados e status do torneio)'),
  lists: tk('Listas'),
  modalities: tk('Modalidades'),
  patterns: tk('Padrões de formato'),
  registrations: tk('Inscrições'),
  draw: tk('Sorteio, grupos e chaves'),
  results: tk('Resultados e avanço de fase'),
  team: tk('Montar a equipe'),
  notices: tk('Avisos aos inscritos'),
  partners: tk('Patrocínio e fornecedores'),
  venue: tk('Local'),
  awards: tk('Premiação e brindes'),
  regulation: tk('Regulamento'),
});
/** Nos torneios os rótulos falam das abas (o "financeiro" é a sacola, "tarefas" é o quadro). */
export const TOURNAMENT_GRANT_LABELS = Object.freeze({
  ...TEAM_GRANT_LABELS,
  finance: tk('Financeiro (a sacola de inscrições)'),
  tasks: tk('Criar, editar e apagar tarefas'),
});
export const grantLabel = (kind, g) => (kind === 'tournament' ? TOURNAMENT_GRANT_LABELS : TEAM_GRANT_LABELS)[g] || g;
export const DEFAULT_BOARD = Object.freeze({
  mode: 'board',
  columns: Object.freeze([{ id: 'todo', name: 'A fazer' }, { id: 'doing', name: 'Fazendo' }, { id: 'done', name: 'Feito' }]),
  done_col: 'done',
});
/** Os modelos prontos: só os ids e os nomes (as tarefas o servidor escreve). */
export const TASK_TEMPLATES = Object.freeze(['torneio', 'evento']);

export const TEAM_ROLE_LABELS = Object.freeze({
  director: tk('Diretor(a)'),
  co_director: tk('Co-diretor(a)'),
  finance: tk('Financeiro e tesouraria'),
  control_desk: tk('Mesa de controle'),
  referee: tk('Arbitragem'),
  courts: tk('Quadras e logística'),
  media: tk('Comunicação e mídia'),
  attendance: tk('Atendimento ao participante'),
  health: tk('Saúde e primeiros socorros'),
  volunteer: tk('Voluntário(a)'),
});
export const TASK_PRIORITY_LABELS = Object.freeze({ low: tk('Baixa'), normal: tk('Normal'), high: tk('Alta') });
export const TASK_TEMPLATE_LABELS = Object.freeze({
  torneio: tk('Checklist do diretor de torneio'),
  evento: tk('Checklist de evento'),
});
// Os nomes das colunas padrão, para o catálogo de idiomas (a coluna guarda o texto).
export const DEFAULT_COLUMN_LABELS = Object.freeze([tk('A fazer'), tk('Fazendo'), tk('Feito')]);

const texto = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
const textoLongo = (v, max) => String(v == null ? '' : v).replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
const ID_COL = /^[a-z0-9_]{1,20}$/;
const ID_ROLE = /^c_[a-z0-9]{1,12}$/;
const ID_ITEM = /^[a-z0-9]{1,12}$/;
const DIA = /^\d{4}-\d{2}-\d{2}$/;
const ID_MOD = /^[A-Za-z0-9_-]{1,60}$/;

export function addDays(iso, n) {
  if (!DIA.test(String(iso || ''))) return null;
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function normalizeTeamRoles(raw) {
  const lista = Array.isArray(raw) ? raw : [];
  if (lista.length > TEAM_LIMITS.customRoles) return { error: `Até ${TEAM_LIMITS.customRoles} funções próprias.` };
  const out = [];
  for (const r of lista) {
    const id = String(r && r.id || '');
    const name = texto(r && r.name, TEAM_LIMITS.roleName);
    if (!ID_ROLE.test(id) || !name) return { error: 'Dê um nome a cada função.' };
    if (out.some((x) => x.id === id || x.name.toLowerCase() === name.toLowerCase())) return { error: 'Há funções repetidas.' };
    out.push({ id, name });
  }
  return { value: out };
}

export function normalizeBoard(raw) {
  const b = raw && typeof raw === 'object' ? raw : {};
  const mode = BOARD_MODES.includes(b.mode) ? b.mode : 'board';
  const cols = Array.isArray(b.columns) ? b.columns : [];
  if (cols.length < 2 || cols.length > TEAM_LIMITS.columns) return { error: `O quadro tem de 2 a ${TEAM_LIMITS.columns} colunas.` };
  const columns = [];
  for (const c of cols) {
    const id = String(c && c.id || '');
    const name = texto(c && c.name, TEAM_LIMITS.columnName);
    if (!ID_COL.test(id) || !name) return { error: 'Dê um nome a cada coluna.' };
    if (columns.some((x) => x.id === id)) return { error: 'Há colunas repetidas.' };
    columns.push({ id, name });
  }
  const doneCol = columns.some((c) => c.id === b.done_col) ? b.done_col : columns[columns.length - 1].id;
  return { value: { mode, columns, done_col: doneCol } };
}

export function normalizeTeamMember(raw, { customRoleIds = [], kind = null } = {}) {
  const m = raw && typeof raw === 'object' ? raw : {};
  const name = texto(m.name, TEAM_LIMITS.name);
  if (name.length < 2) return { error: 'Diga o nome da pessoa.' };
  const validas = new Set([...TEAM_ROLES, ...customRoleIds]);
  const roles = [...new Set((Array.isArray(m.roles) ? m.roles : []).map(String))].filter((r) => validas.has(r));
  if (!roles.length) return { error: 'Escolha ao menos uma função.' };
  const modalities = [...new Set((Array.isArray(m.modalities) ? m.modalities : []).map(String))].filter((x) => ID_MOD.test(x));
  if (modalities.length > TEAM_LIMITS.modalities) return { error: `Até ${TEAM_LIMITS.modalities} modalidades por pessoa.` };
  // O que SÓ esta pessoa tem, além das funções (docs/65 §10.2): as atribuições do tipo de alvo.
  const lista = Array.isArray(m.grants) ? m.grants.map(String) : [];
  const grants = grantsForKind(kind).filter((g) => lista.includes(g));
  return { value: { name, roles, contact: texto(m.contact, TEAM_LIMITS.contact), modalities, grants } };
}

/** O que cada função libera (paridade com `normalizeRoleGrants` do servidor). */
export function normalizeRoleGrants(raw, roleIds = [], kind = null) {
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const out = {};
  roleIds.forEach((r) => {
    const lista = Object.hasOwn(obj, r) && Array.isArray(obj[r]) ? obj[r] : [];
    const g = grantsForKind(kind).filter((x) => lista.includes(x));
    if (g.length) out[r] = g;
  });
  return out;
}

/**
 * O que quem abre o quadro pode fazer (docs/65 §8.4), espelho da conferência
 * do servidor (`podeMexerNasTarefas`): quem organiza ou tem "tarefas" liberado
 * mexe em tudo (`minhas: null`); quem coordena modalidades, só nas tarefas
 * delas; o responsável move e marca a sua.
 */
export function taskPowers(d) {
  const livre = Boolean(d?.org) || (d?.my_grants || []).includes('tasks');
  const eu = (d?.team || []).find((m) => m.id === d?.me);
  const minhas = livre ? null : (eu?.modalities || []);
  const daMinha = (x) => Boolean(x?.modality_id && minhas && minhas.includes(x.modality_id));
  return {
    minhas,
    cria: livre || minhas.length > 0,
    edita: (x) => livre || daMinha(x),
    move: (x) => livre || daMinha(x) || Boolean(d?.me && (x?.assignees || []).includes(d.me)),
  };
}

/** As concessões de uma pessoa da equipe: a soma das suas funções. Convidada não tem nenhuma. */
export function grantsOf(member, roleGrants) {
  if (!member || member.status !== 'active') return [];
  const mapa = roleGrants && typeof roleGrants === 'object' ? roleGrants : {};
  const tem = new Set((member.roles || []).flatMap((r) => (Object.hasOwn(mapa, r) && Array.isArray(mapa[r]) ? mapa[r] : [])));
  (Array.isArray(member.grants) ? member.grants : []).forEach((g) => tem.add(g));
  return TEAM_GRANTS.filter((g) => tem.has(g));
}

export function normalizeTask(raw, { memberIds = [], colIds = [] } = {}) {
  const x = raw && typeof raw === 'object' ? raw : {};
  const title = texto(x.title, TEAM_LIMITS.title);
  if (title.length < 2) return { error: 'Escreva a tarefa.' };
  const assignees = [...new Set((Array.isArray(x.assignees) ? x.assignees : []).map(String))].filter((a) => memberIds.includes(a));
  if (assignees.length > TEAM_LIMITS.assignees) return { error: `Até ${TEAM_LIMITS.assignees} responsáveis por tarefa.` };
  const due = x.due ? String(x.due) : null;
  if (due && !DIA.test(due)) return { error: 'Prazo inválido.' };
  const labels = [...new Set((Array.isArray(x.labels) ? x.labels : []).map((l) => texto(l, TEAM_LIMITS.label)).filter(Boolean))];
  if (labels.length > TEAM_LIMITS.labels) return { error: `Até ${TEAM_LIMITS.labels} etiquetas.` };
  const itens = Array.isArray(x.checklist) ? x.checklist : [];
  if (itens.length > TEAM_LIMITS.checklist) return { error: `Até ${TEAM_LIMITS.checklist} itens.` };
  const checklist = [];
  for (const i of itens) {
    const text = texto(i && i.text, TEAM_LIMITS.checkText);
    if (!text) continue;
    const id = ID_ITEM.test(String(i && i.id || '')) ? String(i.id) : `i${checklist.length + 1}`;
    if (!checklist.some((c) => c.id === id)) checklist.push({ id, text, done: Boolean(i && i.done === true) });
  }
  // O valor previsto (centavos) e a modalidade do torneio do evento (docs/65 §8.2): opcionais.
  const amount = x.amount_cents == null || x.amount_cents === '' ? null : Number(x.amount_cents);
  if (amount !== null && !(Number.isInteger(amount) && amount >= 0 && amount <= TEAM_LIMITS.amount)) return { error: 'Valor inválido.' };
  return {
    value: {
      title,
      desc: textoLongo(x.desc, TEAM_LIMITS.desc),
      assignees,
      due,
      priority: TASK_PRIORITIES.includes(x.priority) ? x.priority : 'normal',
      labels,
      checklist,
      col: colIds.includes(x.col) ? x.col : (colIds[0] || 'todo'),
      amount_cents: amount,
      modality_id: ID_MOD.test(String(x.modality_id || '')) ? String(x.modality_id) : '',
    },
  };
}

/** O nome de uma função (as próprias do evento vêm de `customRoles`). */
export function teamRoleLabel(id, customRoles = []) {
  if (TEAM_ROLE_LABELS[id]) return TEAM_ROLE_LABELS[id];
  return (customRoles.find((r) => r.id === id) || {}).name || id;
}

/** Atrasada: tem prazo, o prazo passou e não está na coluna de "feito". */
export const isTaskOverdue = (task, today, doneCol) => Boolean(task.due && task.due < today && task.col !== doneCol);

/** Os filtros do quadro: `mine`, `late`, `unassigned` e, opcionalmente, uma pessoa e uma etiqueta. */
export function filterTasks(tasks, { filter = 'all', me = null, person = '', label = '', modality = '', today, doneCol }) {
  return tasks.filter((x) => {
    if (modality && x.modality_id !== modality) return false;
    if (filter === 'mine' && !(me && x.assignees.includes(me))) return false;
    if (filter === 'late' && !isTaskOverdue(x, today, doneCol)) return false;
    if (filter === 'unassigned' && x.assignees.length > 0) return false;
    if (person && !x.assignees.includes(person)) return false;
    if (label && !x.labels.includes(label)) return false;
    return true;
  });
}

/**
 * O custo previsto nas tarefas (docs/65 §8.2): soma de `amount_cents` — tudo
 * e só o que ainda não está na coluna de feito. É estimativa de quem organiza:
 * não entra nas contas do evento (o lançamento é feito lá).
 */
export function taskCostSummary(tasks = [], doneCol) {
  let total = 0;
  let open = 0;
  let count = 0;
  tasks.forEach((x) => {
    if (!Number.isInteger(x.amount_cents)) return;
    total += x.amount_cents;
    count += 1;
    if (x.col !== doneCol) open += x.amount_cents;
  });
  return { total, open, count };
}

const PESO = { high: 0, normal: 1, low: 2 };
/** Ordem dentro da coluna: prazo mais perto primeiro (sem prazo no fim), depois prioridade, depois a mais antiga. */
export function sortTasks(tasks) {
  return [...tasks].sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999')
    || (PESO[a.priority] ?? 1) - (PESO[b.priority] ?? 1)
    || (a.created_ms || 0) - (b.created_ms || 0));
}

/** Um id novo de coluna ou de função própria (o servidor confere o formato). */
export const newBoardId = (prefix = '') => `${prefix}${Math.random().toString(36).slice(2, 10)}`;
