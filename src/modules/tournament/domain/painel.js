/**
 * PAINEL DO TORNEIO (docs/65): a primeira aba da gestão, no torneio básico e
 * no "com ferramentas de evento". Puro: recebe o que as abas já leem
 * (torneio, modalidades, inscrições, jogos e, com a sacola, o financeiro) e
 * devolve a linha do tempo, o "Precisa de você", o "No dia" e o dinheiro.
 * Zero banco novo.
 *
 * Cada pendência leva a `secao` da aba que a resolve (`?secao=` da gestão).
 */
import { tk } from '@/core/i18n';
import { MATCH_STATUS, TOURNAMENT_STATUS } from './constants.js';
import { effectiveTournamentStatus, instante } from './registrationWindow.js';
import { toTime } from './tournamentBoard.js';
import { coveredRegs } from './bag.js';

/** As etapas do torneio, na ordem. Os ids são da tela (nada gravado). */
export const TIMELINE_STEPS = Object.freeze([
  { id: 'draft', label: tk('Rascunho') },
  { id: 'published', label: tk('Publicado') },
  { id: 'open', label: tk('Inscrições abertas') },
  { id: 'closed', label: tk('Inscrições encerradas') },
  { id: 'drawn', label: tk('Sorteio feito') },
  { id: 'in_progress', label: tk('Em andamento') },
  { id: 'finished', label: tk('Encerrado') },
]);

const ATIVOS = new Set([MATCH_STATUS.SCHEDULED, MATCH_STATUS.IN_PROGRESS, MATCH_STATUS.FINISHED, MATCH_STATUS.WALKOVER]);

/**
 * Início e fim do torneio: o texto 'AAAA-MM-DD' é o DIA, à meia-noite local —
 * `new Date('2027-03-10')` seria meia-noite de Greenwich, 21h do dia anterior
 * no Brasil. `dayOnly` diz à tela para não inventar um horário.
 */
function diaDoTorneio(v) {
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
    const ms = new Date(`${v}T00:00:00`).getTime();
    return Number.isFinite(ms) ? { ms, dayOnly: true } : null;
  }
  const ms = toTime(v);
  return Number.isFinite(ms) ? { ms, dayOnly: false } : null;
}

function etapaAtual(tournament, temJogos, agora) {
  switch (effectiveTournamentStatus(tournament, agora)) {
    case TOURNAMENT_STATUS.PUBLISHED: return 1;
    case TOURNAMENT_STATUS.REGISTRATIONS_OPEN: return 2;
    case TOURNAMENT_STATUS.REGISTRATIONS_CLOSED: return temJogos ? 4 : 3;
    case TOURNAMENT_STATUS.IN_PROGRESS: return 5;
    case TOURNAMENT_STATUS.FINISHED: return 6;
    default: return 0;
  }
}

/**
 * A linha do tempo: cada etapa `done`, `current` ou `next`, com a data que o
 * torneio já guarda (abertura, encerramento, início e fim). Cancelado fica de
 * fora da sequência e é dito à parte.
 */
export function tournamentTimeline(tournament = {}, { matches = [], now = Date.now() } = {}) {
  const temJogos = matches.some((m) => ATIVOS.has(m.status));
  const atual = etapaAtual(tournament, temJogos, now);
  const datas = {
    open: instante(tournament.registration_opens_ms),
    closed: instante(tournament.registration_closes_ms),
    in_progress: diaDoTorneio(tournament.starts_at),
    finished: diaDoTorneio(tournament.ends_at),
  };
  const quando = (d) => (d && typeof d === 'object' ? d : { ms: d ?? null, dayOnly: false });
  return {
    cancelled: tournament.status === TOURNAMENT_STATUS.CANCELLED,
    paymentDeadline: instante(tournament.payment_deadline_ms),
    steps: TIMELINE_STEPS.map((s, i) => ({
      ...s,
      at: quando(datas[s.id]).ms,
      dayOnly: quando(datas[s.id]).dayOnly,
      state: i < atual ? 'done' : i === atual ? 'current' : 'next',
    })),
  };
}

/**
 * O "No dia": quadras em uso (jogos em andamento), jogos da próxima hora e
 * atrasados (marcados há mais de `lateMinutes` e não começados). Só conta
 * jogo com horário; `active` diz se vale mostrar o bloco.
 */
export function tournamentDay(matches = [], { now = Date.now(), windowMinutes = 60, lateMinutes = 15 } = {}) {
  const inProgress = matches.filter((m) => m.status === MATCH_STATUS.IN_PROGRESS).length;
  const horarios = matches
    .filter((m) => m.status === MATCH_STATUS.SCHEDULED)
    .map((m) => toTime(m.scheduled_at))
    .filter(Number.isFinite);
  const corte = now - lateMinutes * 60000;
  const late = horarios.filter((tm) => tm < corte).length;
  const soon = horarios.filter((tm) => tm >= corte && tm <= now + windowMinutes * 60000).length;
  return { inProgress, soon, late, active: inProgress + soon + late > 0 };
}

/**
 * O dinheiro da sacola (docs/64) como a organização recebe do servidor
 * (`summary` e `accounts` da ação `get` do financeiro). `null` sem dado.
 * `missingToCover`: quantas inscrições, no valor médio, faltam para o saldo
 * previsto não ficar negativo.
 */
export function tournamentMoney(finance) {
  const s = finance?.summary;
  const a = finance?.accounts;
  if (!s || !a) return null;
  const st = s.by_status || {};
  const cobrancas = Object.entries(st).reduce((n, [k, v]) => (k === 'cancelled' || k === 'waived' ? n : n + (v || 0)), 0);
  const media = cobrancas > 0 ? s.expected_cents / cobrancas : 0;
  const falta = a.expected_balance_cents < 0 && media > 0 ? Math.ceil(-a.expected_balance_cents / media) : 0;
  return {
    enabled: finance.settings?.enabled === true,
    expected: s.expected_cents || 0,
    received: s.received_cents || 0,
    toReceive: s.to_receive_cents || 0,
    declared: st.declared || 0,
    overdue: s.overdue || 0,
    expense: (a.expense_cents || 0) + (a.planned_expense_cents || 0),
    balance: a.balance_cents || 0,
    expectedBalance: a.expected_balance_cents || 0,
    missingToCover: falta,
  };
}

/**
 * O RESULTADO DE CADA MODALIDADE (docs/65 §5.4 e §8.6): o que as inscrições
 * dela valem (`expected`) e o que já entrou (`received`, pela mesma conta que
 * confirma as inscrições, `coveredRegs`); as receitas e despesas lançadas com a
 * modalidade (`modality_id`), separadas em REALIZADAS (`income`/`expense`) e
 * PREVISTAS (`planned_income`/`planned_expense`, o orçamento — a previsão não
 * entra no saldo, como nas contas do evento). `realized` = o que já aconteceu
 * (recebido + receitas − despesas); `result` = o resultado previsto
 * (inscrições + todas as receitas − todas as despesas). Sacola cancelada não
 * conta; a dispensada vale zero. `unassigned` = as despesas do torneio todo
 * (previstas incluídas). Sem o financeiro em mãos → `null`.
 */
export function modalityResults(finance, modalities = []) {
  if (!finance || !Array.isArray(finance.dues)) return null;
  const nova = (id, name = '') => ({ id, name, expected: 0, received: 0, income: 0, expense: 0, planned_income: 0, planned_expense: 0 });
  const linhas = new Map(modalities.map((m) => [m.id, nova(m.id, m.name || '')]));
  const da = (id) => {
    if (!linhas.has(id)) linhas.set(id, nova(id));
    return linhas.get(id);
  };
  for (const d of finance.dues) {
    if (d.cancelled || d.waived) continue;
    const cobertas = coveredRegs(d, d.paid_cents || 0);
    for (const l of d.lines || []) {
      if (!l.modality_id || l.outside) continue;
      const v = (Number(l.qty) || 0) * (Number(l.price_cents) || 0);
      const r = da(l.modality_id);
      r.expected += v;
      if (cobertas.has(l.cat)) r.received += v;
    }
  }
  let unassigned = 0;
  for (const e of finance.ledger || []) {
    // Automáticos ficam fora, menos a premiação prevista (docs/65 §11), que tem modalidade.
    if (e.status === 'void' || (e.auto && e.auto !== 'award_planned')) continue;
    const v = Number(e.amount_cents) || 0;
    if (!e.modality_id) { if (e.kind === 'expense') unassigned += v; continue; }
    const r = da(e.modality_id);
    const desp = e.kind === 'expense';
    if (e.planned) r[desp ? 'planned_expense' : 'planned_income'] += v;
    else r[desp ? 'expense' : 'income'] += v;
  }
  const rows = [...linhas.values()]
    .filter((r) => r.expected || r.income || r.expense || r.planned_income || r.planned_expense)
    .map((r) => ({
      ...r,
      realized: r.received + r.income - r.expense,
      result: r.expected + r.income + r.planned_income - r.expense - r.planned_expense,
    }));
  return { rows, unassigned };
}

/**
 * "Precisa de você": as pendências de cima (rascunho, chancela, atrasados,
 * pagamentos da sacola) mais os alertas do resumo operacional (`ops.alerts`,
 * que já trazem a `secao`). Fonte que não chegou (`ops`/`day`/`money` nulos)
 * não vira item.
 */
export function tournamentNeeds({ tournament = {}, ops = null, day = null, money = null, belowMinimum = 0, regulationChanged = 0, regulationMissing = false } = {}) {
  const out = [];
  if (belowMinimum > 0) {
    // O quadro da decisão fica logo acima do "Precisa de você" (docs/26 §21): sem botão de aba.
    out.push({ id: 'minimum', severity: 'amber', text: tk('{n} modalidades abaixo do mínimo de inscrições: decida no quadro acima'), one: tk('{n} modalidade abaixo do mínimo de inscrições: decida no quadro acima'), vars: { n: belowMinimum }, secao: null });
  }
  if (tournament.status === TOURNAMENT_STATUS.DRAFT) {
    out.push({ id: 'draft', severity: 'blue', text: tk('O torneio está em rascunho: só a equipe vê. Publique quando estiver pronto.'), secao: 'geral' });
  }
  if (tournament.federation_sanction?.status === 'pending') {
    out.push({ id: 'sanction', severity: 'blue', text: tk('A chancela da federação está aguardando a resposta.'), secao: 'geral' });
  }
  // A configuração mudou depois do regulamento publicado (docs/26 §28.2):
  // o regulamento em vigor já não diz o que o torneio faz.
  // Sem regulamento publicado só avisa (decisão D3, docs/26 §28.2): não trava nada.
  if (regulationMissing) {
    out.push({ id: 'regulation_missing', severity: 'blue', text: tk('Ainda não há regulamento publicado: monte e publique na aba Regulamento.'), secao: 'regulamento' });
  }
  if (regulationChanged > 0) {
    out.push({ id: 'regulation', severity: 'amber', text: tk('A configuração mudou em {n} seções desde o regulamento publicado: confira e publique uma nova versão'), one: tk('A configuração mudou em {n} seção desde o regulamento publicado: confira e publique uma nova versão'), vars: { n: regulationChanged }, secao: 'regulamento' });
  }
  if (day?.late > 0) {
    out.push({ id: 'late', severity: 'red', text: tk('{n} jogos atrasados sem começar'), one: tk('{n} jogo atrasado sem começar'), vars: { n: day.late }, secao: 'resultados' });
  }
  if (money?.declared > 0) {
    out.push({ id: 'declared', severity: 'amber', text: tk('{n} pessoas disseram que pagaram: confira e confirme'), one: tk('{n} pessoa disse que pagou: confira e confirme'), vars: { n: money.declared }, secao: 'financeiro' });
  }
  if (money?.overdue > 0) {
    out.push({ id: 'overdue', severity: 'amber', text: tk('{n} pagamentos com o prazo vencido'), one: tk('{n} pagamento com o prazo vencido'), vars: { n: money.overdue }, secao: 'financeiro' });
  }
  // Com a sacola ligada (docs/64), a inscrição se confirma quando a sacola é
  // paga: quem resolve o pagamento pendente é a aba Financeiro, não a lista.
  const alerts = (ops?.alerts || []).map((a) => (a.id === 'pending_payment' && money?.enabled
    ? { ...a, secao: 'financeiro', foco: null }
    : a));
  return [...out, ...alerts];
}

/**
 * "Tudo do torneio" (docs/65 §1.1): uma linha de situação para cada aba da
 * gestão, para o Painel dar acesso rápido a todas. `ops` é o de
 * `computeTournamentOps`; `loaded` diz quais leituras chegaram — leitura que
 * não chegou não vira número (a aba fica sem a linha). As ferramentas de
 * organização têm o resumo delas à parte (`EventToolSummary`).
 *
 * @returns {Record<string, { text: string, vars?: object, tone?: 'amber' }>}
 */
export function tournamentAreas({ tournament = {}, ops = null, loaded = {}, bag = null } = {}) {
  const out = {
    geral: tournament.status === TOURNAMENT_STATUS.DRAFT
      ? { text: tk('Rascunho: só a equipe vê'), tone: 'amber' }
      : { text: tk('Nome, datas, prazos, visibilidade e equipe') },
    listas: { text: tk('Faixas etárias, listas e perguntas da inscrição') },
    padroes: { text: tk('Formato de cada modalidade pelo número de inscritos') },
    financeiro: bag?.mode === 'count'
      ? { text: tk('Sacola pelo número de inscrições, contas e prestação') }
      : { text: tk('Sacola por modalidade, contas e prestação') },
    // Ferramentas de organização (docs/65 §10): o que cada aba guarda.
    equipe: { text: tk('Pessoas da organização e as funções de cada uma') },
    tarefas: { text: tk('Quadro de tarefas: a fazer, fazendo e feito') },
    avisos: { text: tk('Avisos e lembretes aos inscritos') },
    parceiros: { text: tk('Patrocinadores, fornecedores e locações') },
    local: { text: tk('Onde é, como chegar e as quadras') },
    premiacao: { text: tk('Troféus, medalhas, prêmios e brindes') },
  };
  if (!ops || !loaded.modalities) return out;
  const n = ops.perModality.length;
  out.modalidades = n === 0 ? { text: tk('Nenhuma modalidade ainda'), tone: 'amber' } : { text: tk('{n} modalidade(s)'), vars: { n } };
  if (loaded.registrations) {
    const r = ops.registrations;
    out.inscricoes = r.pendingPayment > 0
      ? { text: tk('{confirmed} confirmada(s) · {pending} aguardando pgto.'), vars: { confirmed: r.confirmed, pending: r.pendingPayment }, tone: 'amber' }
      : { text: tk('{confirmed} confirmada(s)'), vars: { confirmed: r.confirmed } };
  }
  if (loaded.matches) {
    const sorteadas = ops.perModality.filter((m) => m.matches.total > 0).length;
    out.sorteio = { text: tk('{sorteadas} de {n} modalidade(s) sorteada(s)'), vars: { sorteadas, n } };
    out.resultados = ops.matches.total === 0
      ? { text: tk('Nenhum jogo sorteado ainda') }
      : { text: tk('{done}/{total} jogos lançados'), vars: { done: ops.matches.done, total: ops.matches.total } };
  }
  return out;
}
