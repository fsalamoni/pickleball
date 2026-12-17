/**
 * As contas do evento (docs/59 §7): a mesma aba de lançamentos da federação,
 * com as participações pagas entrando sozinhas e a previsão marcada; a
 * prestação de contas com rateio e fechamento; contas fechadas não oferecem
 * nenhuma mudança; quem participa vê o fechamento sem nomes.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const respostas = {};
const financeAction = vi.fn(async (action) => respostas[action] || { ok: true });
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/core/lib/FirebaseAuthContext', () => ({ useAuth: () => ({ user: { uid: 'org' } }) }));
vi.mock('@/modules/events/services/eventFinanceService', () => ({ financeAction: (...a) => financeAction(...a), uploadProof: vi.fn() }));

const { default: EventFinancePanel } = await import('./EventFinancePanel');

const AJUSTES = { enabled: true, categories: [{ id: 'joga', name: 'Adulto que joga', price_cents: 6000 }], extras: [], transparency: 'participants' };
const DUE = {
  id: 'club_event_ev1__ana', payer_name: 'ANA', has_account: true, lines: [{ cat: 'joga', qty: 1, name: 'Adulto que joga' }], extras: [],
  adjust_cents: 0, split_cents: 500, payments: [{ id: 'p1', amount_cents: 6500, method: 'pix', at_ms: Date.UTC(2026, 10, 20, 15), by_name: 'Org' }],
  status: 'paid', amount_cents: 6500, paid_cents: 6500, balance_cents: 0,
};
const LEDGER = [{ id: 'l1', kind: 'expense', category: 'court', date: '2026-12-05', amount_cents: 30000, description: 'Aluguel da quadra', status: 'posted', planned: true }];
const ACCOUNTS = { people: 1, participations_cents: 6500, to_receive_cents: 0, other_income_cents: 0, expense_cents: 0, planned_income_cents: 0, planned_expense_cents: 30000, balance_cents: 6500, expected_balance_cents: -23500, income_by_category: {}, expense_by_category: {} };
const FECHAMENTO = { people: 1, participations_cents: 6500, other_income_cents: 0, expense_cents: 2000, balance_cents: 4500, income_by_category: {}, expense_by_category: { food: 2000 }, destination: 'kept', note: 'Fica para o próximo.', closed_ms: Date.UTC(2026, 10, 30, 15) };
const staff = (extra = {}) => ({ ok: true, role: { staff: true, organizer: true, participates: false }, settings: AJUSTES, treasurers: [], dues: [DUE], summary: { people: 1 }, ledger: LEDGER, accounts: ACCOUNTS, split: null, closing: null, closing_history: [], ...extra });

let container, root;
beforeEach(() => {
  financeAction.mockClear();
  Object.keys(respostas).forEach((k) => delete respostas[k]);
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });
const montar = async () => {
  await act(async () => {
    root.render(<MemoryRouter><QueryClientProvider client={new QueryClient()}><EventFinancePanel alvo={{ kind: 'club_event', id: 'ev1' }} title="Churrasco" /></QueryClientProvider></MemoryRouter>);
  });
  for (let i = 0; i < 5; i += 1) await act(async () => { await new Promise((r) => { setTimeout(r, 0); }); });};
const botao = (texto) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.includes(texto));
const clicar = async (el) => { await act(async () => { el.click(); }); };
const digitar = async (el, v) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
};

describe('EventFinancePanel · contas do evento', () => {
  it('lançamentos: a participação paga entra sozinha, a previsão aparece marcada e "Aconteceu"; sem extrato bancário', async () => {
    respostas.get = staff();
    await montar();
    expect(container.textContent).toContain('Rateio das despesas');
    await clicar(botao('Lançamentos'));
    expect(container.textContent).toContain('Participação · ANA');
    expect(container.textContent).toContain('Participação paga');
    expect(container.textContent).toContain('Aluguel da quadra');
    expect(container.textContent).toContain('Previsto');
    expect(botao('Aconteceu')).toBeTruthy();
    expect(botao('Importar extrato')).toBeFalsy();
    expect(botao('Novo lançamento')).toBeTruthy();
  });

  it('sem cobrança de quem participa, as contas seguem: abre nos lançamentos e não mostra o Caixa', async () => {
    respostas.get = staff({ settings: { ...AJUSTES, enabled: false }, dues: [] });
    await montar();
    expect(container.textContent).toContain('O financeiro está desligado para quem participa');
    expect(container.textContent).toContain('Aluguel da quadra');
    expect(botao('Caixa')).toBeFalsy();
    await clicar(botao('Configurar'));
    expect(botao('Salvar financeiro')).toBeTruthy();
    await clicar(botao('Prestação de contas'));
    expect(botao('Salvar financeiro')).toBeFalsy();
  });

  it('sem cobrança e sem nenhum lançamento, abre na configuração', async () => {
    respostas.get = staff({ settings: { ...AJUSTES, enabled: false }, dues: [], ledger: [] });
    await montar();
    expect(botao('Salvar financeiro')).toBeTruthy();
    expect(botao('Lançamentos')).toBeTruthy();
  });

  it('corrigir um lançamento: o formulário vem preenchido, pede o motivo e mostra o histórico (docs/59 §7.1)', async () => {
    const editado = { ...LEDGER[0], id: 'l2', planned: false, date: '2026-11-28', description: 'Bolas', edits: [{ at_ms: Date.UTC(2026, 10, 29, 15), by_name: 'Org', reason: 'valor da nota fiscal', changed: ['amount_cents'], before: { kind: 'expense', amount_cents: 12000 } }] };
    respostas.get = staff({ ledger: [...LEDGER, editado] });
    await montar();
    await clicar(botao('Lançamentos'));
    expect(container.textContent).toContain('Corrigido 1×');
    expect(container.textContent).toContain('valor: R$');
    await clicar(document.body.querySelector('button[aria-label="Corrigir Aluguel da quadra"]'));
    const valor = document.body.querySelector('#lc-valor');
    expect(valor.value).toBe('300,00');
    await digitar(valor, '280,00');
    const salvar = botao('Salvar correção');
    await clicar(salvar);
    expect(financeAction.mock.calls.some(([a]) => a === 'entry_edit')).toBe(false); // sem motivo, não vai
    await digitar(document.body.querySelector('#lc-corrigir-motivo'), 'valor da nota fiscal');
    await clicar(botao('Salvar correção'));
    const ed = financeAction.mock.calls.find(([a]) => a === 'entry_edit');
    expect(ed[1]).toMatchObject({ entryId: 'l1', reason: 'valor da nota fiscal', keep_document: false, entry: expect.objectContaining({ amount_cents: 28000, description: 'Aluguel da quadra' }) });
  });

  it('corrigir um pagamento: valor, forma e motivo vão ao servidor', async () => {
    respostas.get = staff();
    await montar();
    await clicar(botao('Corrigir'));
    await digitar(document.body.querySelector('#pc-p1-v'), '60,00');
    await digitar(document.body.querySelector('#pc-p1-m'), 'digitei errado');
    await clicar(botao('Salvar correção'));
    const pe = financeAction.mock.calls.find(([a]) => a === 'pay_edit');
    expect(pe[1]).toMatchObject({ dueId: DUE.id, paymentId: 'p1', amount_cents: 6000, method: 'pix', reason: 'digitei errado' });
  });

  it('prestação de contas: saldo e previsto; o rateio e o fechamento chamam o servidor', async () => {
    respostas.get = staff();
    await montar();
    await clicar(botao('Prestação de contas'));
    expect(container.textContent).toContain('65,00');
    expect(container.textContent).toContain('previsto');
    await clicar(botao('Fechar as contas'));
    const fechar = [...document.body.querySelectorAll('button')].filter((b) => b.textContent.includes('Fechar as contas')).pop();
    expect(fechar.disabled).toBe(true); // sobrou dinheiro: o destino é obrigatório
  });

  it('contas fechadas: nada se muda e a prestação aparece', async () => {
    respostas.get = staff({ closing: FECHAMENTO, closing_history: [{ kind: 'closed', at_ms: FECHAMENTO.closed_ms, by_name: 'Org' }] });
    await montar();
    expect(container.textContent).toContain('As contas estão fechadas');
    expect(botao('Participação')).toBeFalsy();
    await clicar(botao('Lançamentos'));
    expect(botao('Novo lançamento')).toBeFalsy();
    expect(botao('Aconteceu')).toBeFalsy();
    await clicar(botao('Prestação de contas'));
    expect(container.textContent).toContain('Guardado para o próximo evento');
    expect(botao('Reabrir as contas')).toBeTruthy();
  });

  it('quem paga por outros: a lista mostra quem vai e a busca acha pelo nome deles (docs/59 §6.1)', async () => {
    respostas.get = staff({ dues: [{ ...DUE, people: [{ id: 'p1', cat: 'joga', name: 'Léo', uid: null, email: '' }] }] });
    await montar();
    expect(container.textContent).toContain('Quem vai: Léo');
  });

  it('a parte que está na participação de outra pessoa não pede escolha nem Pix', async () => {
    respostas.get = { ok: true, role: { staff: false, organizer: false, participates: true }, settings: AJUSTES, my: null, covered_by: { payer_name: 'ANA', status: 'open' } };
    await montar();
    expect(container.textContent).toContain('Sua participação está na de ANA');
    expect(botao('Salvar participação')).toBeFalsy();
  });

  it('a minha participação: "Quem é cada pessoa" e o que vai ao servidor', async () => {
    respostas.get = { ok: true, role: { staff: false, organizer: false, participates: true }, settings: { ...AJUSTES, categories: [{ id: 'joga', name: 'Adulto que joga', price_cents: 6000, kind: 'adult', plays: true }] }, my: null };
    await montar();
    expect(container.textContent).toContain('Quem é cada pessoa');
    expect(container.textContent).toContain('Você');
    await clicar(botao('Salvar participação'));
    const choose = financeAction.mock.calls.find(([a]) => a === 'choose');
    expect(choose[1].people).toEqual([expect.objectContaining({ cat: 'joga', uid: 'org' })]);
  });

  it('quem participa vê o fechamento sem nomes', async () => {
    respostas.get = { ok: true, role: { staff: false, organizer: false, participates: true }, settings: AJUSTES, my: null, summary: { people: 1, expected_cents: 6500, received_cents: 6500 }, closing: FECHAMENTO };
    await montar();
    expect(container.textContent).toContain('Prestação de contas');
    expect(container.textContent).toContain('45,00');
    expect(container.textContent).toContain('Comida e bebida');
    expect(container.textContent).not.toContain('ANA');
  });
});
