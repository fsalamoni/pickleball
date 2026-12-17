/**
 * O PAINEL do evento (docs/65 §4.4) e o "Precisa de você" das equipes.
 *
 * O painel é a primeira aba de "Gerir evento" para quem organiza: um cartão
 * por ferramenta ligada, cada um com os números dela e o atalho para a aba.
 * Quem organiza escolhe quais cartões e a ordem, para o evento
 * (`event_ops.panel`, só o servidor grava); cada pessoa ainda esconde um
 * cartão só para si, no navegador. Zero conta aqui que não esteja na aba.
 */
import { tk } from '@/core/i18n';

/** Os cartões, na ordem padrão. Gravados: nunca renomeie (cópia em `functions/eventOps.js`). */
export const PANEL_CARDS = Object.freeze(['participantes', 'presenca', 'tarefas', 'equipe', 'financeiro', 'parceiros', 'programacao', 'competicoes']);

/** Cada cartão vale só se a aba dele existe para quem vê. */
export const PANEL_CARD_META = Object.freeze({
  participantes: { label: tk('Participantes'), aba: 'participantes' },
  presenca: { label: tk('Presença'), aba: 'presenca' },
  tarefas: { label: tk('Tarefas'), aba: 'tarefas' },
  equipe: { label: tk('Equipe'), aba: 'equipe' },
  financeiro: { label: tk('Financeiro'), aba: 'financeiro' },
  parceiros: { label: tk('Parceiros'), aba: 'parceiros' },
  programacao: { label: tk('Programação'), aba: 'programacao' },
  competicoes: { label: tk('Competições'), aba: 'competicoes' },
});

/**
 * Os cartões que este evento mostra, na ordem: a escolha gravada (ou todos,
 * sem escolha), só os que têm aba, e o financeiro só ligado. `escondidos`
 * (os da pessoa) saem por último, à parte.
 */
export function panelCards(saved, abas = [], { financeOn = false, hidden = [] } = {}) {
  const base = Array.isArray(saved) ? saved.filter((c) => PANEL_CARDS.includes(c)) : PANEL_CARDS;
  const valem = [...new Set(base)].filter((c) => abas.includes(PANEL_CARD_META[c].aba) && (c !== 'financeiro' || financeOn));
  return { shown: valem.filter((c) => !hidden.includes(c)), hidden: valem.filter((c) => hidden.includes(c)) };
}

/** Os cartões que quem organiza pode escolher (os que existem neste evento), na ordem da escolha. */
export function panelChoices(saved, abas = [], { financeOn = false } = {}) {
  const existem = PANEL_CARDS.filter((c) => abas.includes(PANEL_CARD_META[c].aba) && (c !== 'financeiro' || financeOn));
  const escolhidos = Array.isArray(saved) ? saved.filter((c) => existem.includes(c)) : existem;
  return [...escolhidos.map((id) => ({ id, on: true })), ...existem.filter((c) => !escolhidos.includes(c)).map((id) => ({ id, on: false }))];
}

/**
 * As abas que quem organiza pode desligar neste evento (docs/65 §7.4). Cópia
 * de `functions/eventOps.js`, com paridade: ids gravados em `event_ops.tabs_off`.
 */
export const OPTIONAL_TABS = Object.freeze(['programacao', 'presenca', 'avisos', 'equipe', 'tarefas', 'financeiro', 'parceiros', 'local', 'competicoes']);

/**
 * As abas que ficam na gestão: as que existem menos as desligadas — menos
 * as de `keep` (a aba que guarda algo que só ela gere, como o torneio do
 * evento, nunca some) e menos a aba de quem não organiza (a equipe vê o que
 * vê, sem a escolha). `off` desconhecido vale "nada desligado".
 */
export function tabsShown(abas = [], off = [], { keep = [] } = {}) {
  const fora = new Set((Array.isArray(off) ? off : []).filter((a) => OPTIONAL_TABS.includes(a) && !keep.includes(a)));
  return abas.filter((a) => !fora.has(a));
}

/** As abas que a tela oferece para ligar/desligar: as opcionais que existem neste evento. */
export function tabChoices(abas = [], off = [], { keep = [] } = {}) {
  const fora = new Set(Array.isArray(off) ? off : []);
  return OPTIONAL_TABS.filter((a) => abas.includes(a) && !keep.includes(a)).map((id) => ({ id, on: !fora.has(id) }));
}

/** Lê a escolha pessoal de cartões escondidos (texto do navegador) sem confiar nela. */
export function parseHidden(raw) {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((c) => PANEL_CARDS.includes(c)) : [];
  } catch {
    return [];
  }
}

/** Respostas por situação (`going`, `maybe`, `invited`, `waitlist`, `not_going`). */
export function responseCounts(lista = []) {
  const out = { going: 0, maybe: 0, invited: 0, waitlist: 0, not_going: 0 };
  lista.forEach((r) => { if (r && out[r.status] != null) out[r.status] += 1; });
  return out;
}

/** O quadro em números: abertas, atrasadas, sem responsável, feitas. */
export function taskCounts(tasks = [], doneCol, today) {
  const out = { open: 0, late: 0, unassigned: 0, done: 0 };
  tasks.forEach((x) => {
    if (x.col === doneCol) { out.done += 1; return; }
    out.open += 1;
    if (x.due && x.due < today) out.late += 1;
    if (!(x.assignees || []).length) out.unassigned += 1;
  });
  return out;
}

/** A próxima atividade da programação (ou a que está acontecendo). */
export function nextActivity(schedule = [], nowMs = Date.now()) {
  const futuras = (Array.isArray(schedule) ? schedule : [])
    .filter((a) => Number(a?.ends_ms || a?.starts_ms) >= nowMs)
    .sort((a, b) => Number(a.starts_ms) - Number(b.starts_ms));
  return futuras[0] || null;
}

/**
 * O FECHAMENTO do evento (docs/65 §7.2): o que ficou em aberto, a partir do
 * que as abas já leem — tarefas (`team_get`), dinheiro das participações e as
 * contas (`finance_get`), parceiros (`partners_list`). Fonte ausente
 * (ferramenta desligada) ou `undefined` (não carregou) fica FORA e é dita em
 * `faltam`: nunca vira "tudo certo". Zero conta nova: cada número é o da aba.
 */
export function closingReport({ team, finance, partners, today } = {}, fontes = []) {
  const itens = [];
  const faltam = [];
  if (fontes.includes('tarefas')) {
    if (!team) faltam.push('tarefas');
    else {
      const c = taskCounts(team.tasks || [], team.board?.done_col, today);
      itens.push({ id: 'tarefas', aba: 'tarefas', ok: c.open === 0, n: c.open, total: c.open + c.done });
    }
  }
  if (fontes.includes('financeiro')) {
    if (!finance) faltam.push('financeiro');
    else {
      const s = finance.summary || {};
      itens.push({ id: 'pagamentos', aba: 'financeiro', ok: !(s.to_receive_cents > 0), cents: s.to_receive_cents || 0, n: s.overdue || 0 });
      if (s.to_refund_cents > 0) itens.push({ id: 'devolucoes', aba: 'financeiro', ok: false, cents: s.to_refund_cents });
      itens.push({ id: 'contas', aba: 'financeiro', ok: Boolean(finance.closing), ms: finance.closing?.closed_ms || null });
    }
  }
  if (fontes.includes('parceiros')) {
    if (!partners) faltam.push('parceiros');
    else {
      const s = partners.summary || {};
      itens.push({ id: 'contrapartidas', aba: 'parceiros', ok: !(s.counterparts_open > 0), n: s.counterparts_open || 0 });
      const parcelas = (s.to_receive_cents || 0) + (s.to_pay_cents || 0);
      itens.push({ id: 'parcelas', aba: 'parceiros', ok: parcelas === 0, receber: s.to_receive_cents || 0, pagar: s.to_pay_cents || 0 });
    }
  }
  const a = finance?.accounts || null;
  return {
    itens,
    faltam,
    pendentes: itens.filter((i) => !i.ok).length,
    saldo: a ? { entrou: (a.participations_cents || 0) + (a.other_income_cents || 0), saiu: a.expense_cents || 0, saldo: a.balance_cents || 0 } : null,
  };
}

/** O evento já passou? Só o de pessoa sabe sozinho (fim, ou o início); o de clube tem as datas à parte. */
export function eventEnded(event, nowMs = Date.now()) {
  const fim = Number(event?.ends_ms || event?.starts_ms);
  return Number.isFinite(fim) && fim > 0 && fim < nowMs;
}

/**
 * "Precisa de você" das equipes de evento: a resposta de `team_mine`
 * (`undefined` = não carregou) em contagens. Atrasada = prazo antes de hoje;
 * "hoje" = vence hoje. Os convites sem resposta contam à parte.
 */
export function myEventWork(data, today) {
  if (!data) return undefined;
  const tasks = Array.isArray(data.tasks) ? data.tasks : [];
  const atrasadas = tasks.filter((x) => x.due && x.due < today);
  const hoje = tasks.filter((x) => x.due === today);
  const urgentes = [...atrasadas, ...hoje];
  return {
    atrasadas: atrasadas.length,
    hoje: hoje.length,
    link: urgentes[0]?.link || null,
    evento: urgentes.length && urgentes.every((x) => x.event === urgentes[0].event) ? urgentes[0].event : null,
    convites: Array.isArray(data.invites) ? data.invites : [],
  };
}
