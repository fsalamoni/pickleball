/**
 * EQUIPE E TAREFAS do evento (docs/65 §4): a régua pura, com cópia no cliente
 * (`src/modules/events/domain/eventTeam.js`) e paridade em
 * `eventTeamPolicy.parity.test.js`. Os ids das funções, das prioridades, dos
 * modos e dos modelos são GRAVADOS: nunca renomeie.
 *
 * A função é ORGANIZAÇÃO, não permissão no banco: quem é da equipe e tem
 * conta vê a equipe e as tarefas e move as suas; o resto segue com quem
 * organiza o evento.
 */
const ROLES = Object.freeze(['director', 'co_director', 'finance', 'control_desk', 'referee', 'courts', 'media', 'attendance', 'health', 'volunteer']);
const PRIORITIES = Object.freeze(['low', 'normal', 'high']);
const BOARD_MODES = Object.freeze(['board', 'list']);
const MEMBER_STATUS = Object.freeze(['invited', 'active']);
/** O que uma função libera além de Equipe e Tarefas (docs/65 §8.4). Gravado: nunca renomeie. */
const GRANTS = Object.freeze([
  'tasks', 'checkin', 'finance',
  // As áreas da gestão do TORNEIO (docs/65 §10.2): cada aba vira uma atribuição.
  'general', 'lists', 'modalities', 'patterns', 'registrations', 'draw', 'results', 'team', 'notices', 'partners', 'venue', 'awards', 'regulation',
]);
/** O que se pode liberar no evento de clube e no de pessoa. */
const EVENT_GRANTS = Object.freeze(['tasks', 'checkin', 'finance']);
/** No torneio: TODAS as abas da gestão, na ordem delas (a presença do dia não existe no torneio). */
const TOURNAMENT_GRANTS = Object.freeze([
  'general', 'lists', 'modalities', 'patterns', 'registrations', 'draw', 'results', 'regulation', 'finance',
  'team', 'tasks', 'notices', 'partners', 'venue', 'awards',
]);
/** As atribuições que valem num tipo de alvo. */
const grantsForKind = (kind) => (kind === 'tournament' ? TOURNAMENT_GRANTS : EVENT_GRANTS);
const LIMITS = Object.freeze({
  members: 200, customRoles: 30, name: 60, contact: 80, roleName: 30,
  columns: 8, columnName: 24, tasks: 300, title: 120, desc: 1000,
  labels: 5, label: 20, checklist: 20, checkText: 100, assignees: 20, history: 20,
  amount: 100000000, myTemplates: 10, templateTasks: 100, templateName: 40, modalities: 200,
});
const DEFAULT_BOARD = Object.freeze({
  mode: 'board',
  columns: Object.freeze([{ id: 'todo', name: 'A fazer' }, { id: 'doing', name: 'Fazendo' }, { id: 'done', name: 'Feito' }]),
  done_col: 'done',
});

/** Os modelos prontos (pesquisa: checklists dos diretores de torneio e de eventos, docs/65 §4.3). `d` = dias a partir do 1º dia do evento. */
const TEMPLATES = Object.freeze({
  torneio: Object.freeze([
    [-60, 'Definir local, datas e formato'], [-60, 'Montar o orçamento'],
    [-45, 'Publicar o torneio e abrir as inscrições'], [-45, 'Procurar patrocinadores e apoios'],
    [-30, 'Contratar arbitragem e mesa de controle'], [-30, 'Encomendar bolas, prêmios e medalhas'],
    [-15, 'Confirmar quadras, redes e som'], [-15, 'Divulgar o regulamento e a programação'],
    [-7, 'Encerrar as inscrições e fazer o sorteio'], [-7, 'Montar a escala da equipe'],
    [-1, 'Conferir quadras, material e água'], [-1, 'Imprimir chaves e súmulas'],
    [0, 'Montar a mesa de controle e o check-in'], [0, 'Fazer a premiação'],
    [1, 'Publicar resultados e fotos'], [3, 'Fechar as contas e agradecer patrocinadores e equipe'],
  ]),
  evento: Object.freeze([
    [-60, 'Definir objetivo, data e local'], [-60, 'Montar o orçamento'],
    [-30, 'Abrir convites ou inscrições'], [-30, 'Contratar fornecedores e serviços'],
    [-15, 'Divulgar a programação'], [-7, 'Confirmar fornecedores e equipe'],
    [-1, 'Conferir local, material e som'], [0, 'Receber os participantes'],
    [1, 'Agradecer e enviar as fotos'], [3, 'Fechar as contas'],
  ]),
});

const texto = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
const textoLongo = (v, max) => String(v == null ? '' : v).replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
const ID_COL = /^[a-z0-9_]{1,20}$/;
const ID_ROLE = /^c_[a-z0-9]{1,12}$/;
const ID_ITEM = /^[a-z0-9]{1,12}$/;
const DIA = /^\d{4}-\d{2}-\d{2}$/;
const ID_MOD = /^[A-Za-z0-9_-]{1,60}$/;

/** Soma dias a uma data `AAAA-MM-DD` (conta em UTC: não depende do fuso de quem roda). */
function addDays(iso, n) {
  if (!DIA.test(String(iso || ''))) return null;
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** As funções próprias do evento: `{ value }` ou `{ error }`. */
function normalizeRoles(raw) {
  const lista = Array.isArray(raw) ? raw : [];
  if (lista.length > LIMITS.customRoles) return { error: `Até ${LIMITS.customRoles} funções próprias.` };
  const out = [];
  for (const r of lista) {
    const id = String(r && r.id || '');
    const name = texto(r && r.name, LIMITS.roleName);
    if (!ID_ROLE.test(id) || !name) return { error: 'Dê um nome a cada função.' };
    if (out.some((x) => x.id === id || x.name.toLowerCase() === name.toLowerCase())) return { error: 'Há funções repetidas.' };
    out.push({ id, name });
  }
  return { value: out };
}

/** O quadro: modo, colunas (2 a 8) e qual delas é "feito". */
function normalizeBoard(raw) {
  const b = raw && typeof raw === 'object' ? raw : {};
  const mode = BOARD_MODES.includes(b.mode) ? b.mode : 'board';
  const cols = Array.isArray(b.columns) ? b.columns : [];
  if (cols.length < 2 || cols.length > LIMITS.columns) return { error: `O quadro tem de 2 a ${LIMITS.columns} colunas.` };
  const columns = [];
  for (const c of cols) {
    const id = String(c && c.id || '');
    const name = texto(c && c.name, LIMITS.columnName);
    if (!ID_COL.test(id) || !name) return { error: 'Dê um nome a cada coluna.' };
    if (columns.some((x) => x.id === id)) return { error: 'Há colunas repetidas.' };
    columns.push({ id, name });
  }
  const doneCol = columns.some((c) => c.id === b.done_col) ? b.done_col : columns[columns.length - 1].id;
  return { value: { mode, columns, done_col: doneCol } };
}

/** Uma pessoa da equipe (sem o id e a situação, que são do servidor). */
function normalizeMember(raw, { customRoleIds = [], kind = null } = {}) {
  const m = raw && typeof raw === 'object' ? raw : {};
  const name = texto(m.name, LIMITS.name);
  if (name.length < 2) return { error: 'Diga o nome da pessoa.' };
  const validas = new Set([...ROLES, ...customRoleIds]);
  const roles = [...new Set((Array.isArray(m.roles) ? m.roles : []).map(String))].filter((r) => validas.has(r));
  if (!roles.length) return { error: 'Escolha ao menos uma função.' };
  // As modalidades que a pessoa coordena (docs/65 §8.4): o servidor confere que são do torneio do evento.
  const modalities = [...new Set((Array.isArray(m.modalities) ? m.modalities : []).map(String))].filter((x) => ID_MOD.test(x));
  if (modalities.length > LIMITS.modalities) return { error: `Até ${LIMITS.modalities} modalidades por pessoa.` };
  // O que SÓ esta pessoa tem, além das funções (docs/65 §10.2): as atribuições do tipo de alvo.
  const lista = Array.isArray(m.grants) ? m.grants.map(String) : [];
  const grants = grantsForKind(kind).filter((g) => lista.includes(g));
  return { value: { name, roles, contact: texto(m.contact, LIMITS.contact), modalities, grants } };
}

/**
 * O que cada função libera (docs/65 §8.4): `{ função: [concessões] }`, só
 * funções que existem e concessões conhecidas; função sem nada sai do mapa.
 */
function normalizeRoleGrants(raw, roleIds = [], kind = null) {
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const out = {};
  roleIds.forEach((r) => {
    const lista = Object.hasOwn(obj, r) && Array.isArray(obj[r]) ? obj[r] : [];
    const g = grantsForKind(kind).filter((x) => lista.includes(x));
    if (g.length) out[r] = g;
  });
  return out;
}

/** As concessões de uma pessoa da equipe: a soma das suas funções. Convidada não tem nenhuma. */
function grantsOf(member, roleGrants) {
  if (!member || member.status !== 'active') return [];
  const mapa = roleGrants && typeof roleGrants === 'object' ? roleGrants : {};
  const tem = new Set((member.roles || []).flatMap((r) => (Object.hasOwn(mapa, r) && Array.isArray(mapa[r]) ? mapa[r] : [])));
  (Array.isArray(member.grants) ? member.grants : []).forEach((g) => tem.add(g));
  return GRANTS.filter((g) => tem.has(g));
}

/** Uma tarefa: `{ value }` ou `{ error }`. Responsáveis só da equipe; coluna só do quadro. */
function normalizeTask(raw, { memberIds = [], colIds = [] } = {}) {
  const x = raw && typeof raw === 'object' ? raw : {};
  const title = texto(x.title, LIMITS.title);
  if (title.length < 2) return { error: 'Escreva a tarefa.' };
  const assignees = [...new Set((Array.isArray(x.assignees) ? x.assignees : []).map(String))].filter((a) => memberIds.includes(a));
  if (assignees.length > LIMITS.assignees) return { error: `Até ${LIMITS.assignees} responsáveis por tarefa.` };
  const due = x.due ? String(x.due) : null;
  if (due && !DIA.test(due)) return { error: 'Prazo inválido.' };
  const labels = [...new Set((Array.isArray(x.labels) ? x.labels : []).map((l) => texto(l, LIMITS.label)).filter(Boolean))];
  if (labels.length > LIMITS.labels) return { error: `Até ${LIMITS.labels} etiquetas.` };
  const itens = Array.isArray(x.checklist) ? x.checklist : [];
  if (itens.length > LIMITS.checklist) return { error: `Até ${LIMITS.checklist} itens.` };
  const checklist = [];
  for (const i of itens) {
    const text = texto(i && i.text, LIMITS.checkText);
    if (!text) continue;
    const id = ID_ITEM.test(String(i && i.id || '')) ? String(i.id) : `i${checklist.length + 1}`;
    if (!checklist.some((c) => c.id === id)) checklist.push({ id, text, done: Boolean(i && i.done === true) });
  }
  // O valor previsto (centavos) e a modalidade do torneio do evento (docs/65 §8.2): opcionais.
  const amount = x.amount_cents == null || x.amount_cents === '' ? null : Number(x.amount_cents);
  if (amount !== null && !(Number.isInteger(amount) && amount >= 0 && amount <= LIMITS.amount)) return { error: 'Valor inválido.' };
  return {
    value: {
      title,
      desc: textoLongo(x.desc, LIMITS.desc),
      assignees,
      due,
      priority: PRIORITIES.includes(x.priority) ? x.priority : 'normal',
      labels,
      checklist,
      col: colIds.includes(x.col) ? x.col : (colIds[0] || 'todo'),
      amount_cents: amount,
      modality_id: ID_MOD.test(String(x.modality_id || '')) ? String(x.modality_id) : '',
    },
  };
}

/** As tarefas de um modelo, com o prazo contado do 1º dia do evento (sem data: sem prazo). */
function templateTasks(id, eventDay) {
  const itens = Object.hasOwn(TEMPLATES, id) ? TEMPLATES[id] : null;
  if (!itens) return null;
  return itens.map(([d, title]) => ({ title, due: eventDay ? addDays(eventDay, d) : null }));
}

const diasEntre = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);

/**
 * "Guardar como modelo" (docs/65 §8.3): as tarefas do quadro viram um modelo
 * da PESSOA — título, prioridade, etiquetas, itens (desmarcados) e valor; o
 * prazo vira "N dias antes/depois do 1º dia do evento" (`d`). Nunca leva
 * responsável, descrição, modalidade nem histórico.
 */
function templateFromTasks(tasks, eventDay, name) {
  const nome = texto(name, LIMITS.templateName);
  if (nome.length < 2) return { error: 'Dê um nome ao modelo.' };
  const dia = DIA.test(String(eventDay || '')) ? eventDay : null;
  const lista = (Array.isArray(tasks) ? tasks : []).slice(0, LIMITS.templateTasks).map((x) => ({
    title: texto(x && x.title, LIMITS.title),
    d: dia && DIA.test(String(x && x.due || '')) ? diasEntre(dia, x.due) : null,
    priority: PRIORITIES.includes(x && x.priority) ? x.priority : 'normal',
    labels: (Array.isArray(x && x.labels) ? x.labels : []).slice(0, LIMITS.labels).map((l) => texto(l, LIMITS.label)).filter(Boolean),
    checklist: (Array.isArray(x && x.checklist) ? x.checklist : []).slice(0, LIMITS.checklist).map((c) => texto(c && c.text, LIMITS.checkText)).filter(Boolean),
    amount_cents: Number.isInteger(x && x.amount_cents) && x.amount_cents >= 0 && x.amount_cents <= LIMITS.amount ? x.amount_cents : null,
  })).filter((x) => x.title.length >= 2);
  if (!lista.length) return { error: 'O quadro não tem tarefas para guardar.' };
  return { value: { name: nome, tasks: lista } };
}

/** As tarefas de um modelo da pessoa, prontas para gravar (prazo contado do 1º dia do evento). */
function myTemplateTasks(tpl, eventDay) {
  return (tpl && Array.isArray(tpl.tasks) ? tpl.tasks : []).map((x) => ({
    title: x.title, due: eventDay && Number.isInteger(x.d) ? addDays(eventDay, x.d) : null,
    priority: PRIORITIES.includes(x.priority) ? x.priority : 'normal', labels: x.labels || [],
    checklist: (x.checklist || []).map((text, k) => ({ id: `i${k + 1}`, text, done: false })),
    amount_cents: Number.isInteger(x.amount_cents) ? x.amount_cents : null,
  }));
}

module.exports = {
  ROLES, PRIORITIES, BOARD_MODES, MEMBER_STATUS, GRANTS, EVENT_GRANTS, TOURNAMENT_GRANTS, grantsForKind, LIMITS, DEFAULT_BOARD, TEMPLATES,
  addDays, normalizeRoles, normalizeRoleGrants, grantsOf, normalizeBoard, normalizeMember, normalizeTask, templateTasks,
  templateFromTasks, myTemplateTasks,
};
