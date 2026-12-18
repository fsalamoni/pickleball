import { describe, it, expect } from 'vitest';
import { tournamentTimeline, tournamentDay, tournamentMoney, tournamentNeeds, modalityResults, tournamentAreas } from './painel.js';
import { computeTournamentOps } from './ops.js';

const H = 3600000;
const AGORA = Date.UTC(2026, 11, 16, 15);
const atual = (tl) => tl.steps.find((s) => s.state === 'current').id;

describe('linha do tempo do torneio', () => {
  it('segue o status que vale agora, com as datas gravadas', () => {
    const tl = tournamentTimeline({ status: 'published', registration_opens_ms: AGORA - H, registration_closes_ms: AGORA + 48 * H }, { now: AGORA });
    expect(atual(tl)).toBe('open'); // a abertura venceu entre uma passada do servidor e outra
    expect(tl.steps.find((s) => s.id === 'closed').at).toBe(AGORA + 48 * H);
    expect(tl.steps.slice(0, 2).every((s) => s.state === 'done')).toBe(true);
  });

  it('início e fim só com o dia: meia-noite LOCAL e sem horário inventado', () => {
    const tl = tournamentTimeline({ status: 'published', starts_at: '2027-03-10', ends_at: '2027-03-11' }, { now: AGORA });
    const inicio = tl.steps.find((s) => s.id === 'in_progress');
    expect(inicio.at).toBe(new Date(2027, 2, 10).getTime());
    expect(inicio.dayOnly).toBe(true);
    expect(tl.steps.find((s) => s.id === 'closed').dayOnly).toBe(false);
  });

  it('encerradas com jogos = sorteio feito; sem jogos, ainda encerradas', () => {
    const t = { status: 'registrations_closed' };
    expect(atual(tournamentTimeline(t, { matches: [], now: AGORA }))).toBe('closed');
    expect(atual(tournamentTimeline(t, { matches: [{ status: 'scheduled' }], now: AGORA }))).toBe('drawn');
    expect(atual(tournamentTimeline(t, { matches: [{ status: 'cancelled' }], now: AGORA }))).toBe('closed');
  });

  it('rascunho, cancelado e o prazo de pagamento', () => {
    expect(atual(tournamentTimeline({ status: 'draft' }, { now: AGORA }))).toBe('draft');
    const c = tournamentTimeline({ status: 'cancelled', payment_deadline_ms: AGORA }, { now: AGORA });
    expect(c.cancelled).toBe(true);
    expect(c.paymentDeadline).toBe(AGORA);
  });
});

describe('no dia', () => {
  it('em andamento, próxima hora e atrasados; sem horário não conta', () => {
    const d = tournamentDay([
      { status: 'in_progress' },
      { status: 'scheduled', scheduled_at: new Date(AGORA + 30 * 60000).toISOString() },
      { status: 'scheduled', scheduled_at: new Date(AGORA - 40 * 60000).toISOString() },
      { status: 'scheduled', scheduled_at: new Date(AGORA - 5 * 60000).toISOString() },
      { status: 'scheduled', scheduled_at: new Date(AGORA + 3 * H).toISOString() },
      { status: 'scheduled' },
      { status: 'finished', scheduled_at: new Date(AGORA - 2 * H).toISOString() },
    ], { now: AGORA });
    expect(d).toEqual({ inProgress: 1, soon: 2, late: 1, active: true });
    expect(tournamentDay([{ status: 'scheduled' }], { now: AGORA }).active).toBe(false);
  });
});

describe('dinheiro da sacola', () => {
  it('sem dado é nulo; com dado, faltam inscrições para cobrir as despesas', () => {
    expect(tournamentMoney(null)).toBeNull();
    const m = tournamentMoney({
      settings: { enabled: true },
      summary: { expected_cents: 40000, received_cents: 10000, to_receive_cents: 30000, overdue: 1, by_status: { open: 2, declared: 1, paid: 1, cancelled: 3 } },
      accounts: { expense_cents: 50000, planned_expense_cents: 10000, balance_cents: -40000, expected_balance_cents: -25000 },
    });
    expect(m).toMatchObject({ enabled: true, declared: 1, overdue: 1, expense: 60000, missingToCover: 3 });
  });
});

describe('precisa de você', () => {
  it('junta as pendências de cima com os alertas do resumo, cada uma com a sua aba', () => {
    const ops = computeTournamentOps({
      tournament: { status: 'registrations_closed' },
      modalities: [{ id: 'm1', name: 'Duplas' }],
      registrations: [{ modality_id: 'm1', status: 'confirmed' }, { modality_id: 'm1', status: 'pending_payment' }],
      matches: [],
    });
    const itens = tournamentNeeds({
      tournament: { status: 'draft', federation_sanction: { status: 'pending' } },
      ops,
      day: { late: 2 },
      money: { declared: 1, overdue: 0 },
    });
    expect(itens.map((i) => i.id)).toEqual(['draft', 'sanction', 'late', 'declared', 'pending_payment', 'undrawn_m1']);
    expect(itens.every((i) => i.secao)).toBe(true);
    expect(itens.find((i) => i.id === 'undrawn_m1').severity).toBe('amber');
  });

  it('pagamento pendente leva às inscrições já filtradas; com a sacola, ao Financeiro', () => {
    const ops = computeTournamentOps({
      modalities: [{ id: 'm1' }],
      registrations: [{ modality_id: 'm1', status: 'pending_payment' }, { modality_id: 'm1', status: 'waitlist' }],
    });
    const sem = tournamentNeeds({ tournament: { status: 'published' }, ops });
    expect(sem.find((i) => i.id === 'pending_payment')).toMatchObject({ secao: 'inscricoes', foco: 'pagamento' });
    expect(sem.find((i) => i.id === 'waitlist')).toMatchObject({ secao: 'inscricoes', foco: 'espera' });
    const com = tournamentNeeds({ tournament: { status: 'published' }, ops, money: { enabled: true } });
    expect(com.find((i) => i.id === 'pending_payment')).toMatchObject({ secao: 'financeiro', foco: null });
  });

  it('configuração mudada depois do regulamento publicado leva à aba Regulamento', () => {
    const itens = tournamentNeeds({ tournament: { status: 'published' }, regulationChanged: 1 });
    expect(itens).toEqual([expect.objectContaining({ id: 'regulation', severity: 'amber', secao: 'regulamento', vars: { n: 1 } })]);
    expect(tournamentNeeds({ tournament: { status: 'published' } })).toEqual([]);
  });

  it('modalidade abaixo do mínimo vem primeiro, sem botão de aba', () => {
    const [item] = tournamentNeeds({ tournament: { status: 'published' }, belowMinimum: 2 });
    expect(item).toMatchObject({ id: 'minimum', vars: { n: 2 }, secao: null });
  });

  it('fonte que não chegou não vira item', () => {
    expect(tournamentNeeds({ tournament: { status: 'published' } })).toEqual([]);
  });
});

describe('resultado por modalidade', () => {
  it('inscrições pela sacola, o que entrou pela mesma conta que confirma, despesas da modalidade e as do torneio todo', () => {
    const linha = (cat, modality_id, price_cents) => ({ cat, modality_id, qty: 1, price_cents });
    const finance = {
      dues: [
        { lines: [linha('r1', 'm1', 10000), linha('r2', 'm2', 7500)], paid_cents: 10000 },
        { lines: [linha('r3', 'm1', 10000)], paid_cents: 0, waived: true },
        { lines: [linha('r4', 'm1', 10000)], paid_cents: 10000, cancelled: true },
        { lines: [{ ...linha('r5', 'm2', 5000), outside: true }], paid_cents: 0 },
      ],
      ledger: [
        { kind: 'expense', amount_cents: 3000, modality_id: 'm1', status: 'posted' },
        { kind: 'expense', amount_cents: 2000, modality_id: 'm1', status: 'posted', planned: true },
        { kind: 'expense', amount_cents: 9999, modality_id: 'm1', status: 'void' },
        { kind: 'income', amount_cents: 1500, modality_id: 'm2', status: 'posted' },
        { kind: 'expense', amount_cents: 4000, status: 'posted' },
      ],
    };
    const r = modalityResults(finance, [{ id: 'm1', name: 'Mista' }, { id: 'm2', name: 'Dupla' }, { id: 'm3', name: 'Vazia' }]);
    expect(r.unassigned).toBe(4000);
    expect(r.rows).toEqual([
      { id: 'm1', name: 'Mista', expected: 10000, received: 10000, income: 0, expense: 3000, planned_income: 0, planned_expense: 2000, realized: 7000, result: 5000 },
      { id: 'm2', name: 'Dupla', expected: 7500, received: 0, income: 1500, expense: 0, planned_income: 0, planned_expense: 0, realized: 1500, result: 9000 },
    ]);
    expect(modalityResults(null, [])).toBeNull();
  });
  it('a premiação prevista (docs/65 §11) entra na modalidade; os outros automáticos, não', () => {
    const r = modalityResults({ dues: [], ledger: [
      { kind: 'expense', amount_cents: 3000, modality_id: 'm1', planned: true, auto: 'award_planned' },
      { kind: 'income', amount_cents: 9000, modality_id: 'm1', auto: 'partner' },
    ] }, [{ id: 'm1', name: 'Mista' }]);
    expect(r.rows).toEqual([expect.objectContaining({ id: 'm1', planned_expense: 3000, income: 0 })]);
  });
  it('o orçamento: só previsões também abrem a linha, e a receita prevista entra só no resultado previsto', () => {
    const r = modalityResults({ dues: [], ledger: [
      { kind: 'income', amount_cents: 20000, modality_id: 'm1', status: 'posted', planned: true },
      { kind: 'expense', amount_cents: 8000, modality_id: 'm1', status: 'posted', planned: true },
    ] }, [{ id: 'm1', name: 'Mista' }]);
    expect(r.rows).toEqual([
      { id: 'm1', name: 'Mista', expected: 0, received: 0, income: 0, expense: 0, planned_income: 20000, planned_expense: 8000, realized: 0, result: 12000 },
    ]);
  });
});

describe('tudo do torneio (acesso rápido a cada aba)', () => {
  const modalities = [{ id: 'm1', name: 'Mista' }, { id: 'm2', name: 'Masculina' }];
  const registrations = [
    { id: 'r1', modality_id: 'm1', status: 'confirmed' },
    { id: 'r2', modality_id: 'm1', status: 'pending_payment' },
  ];
  const matches = [{ id: 'j1', modality_id: 'm1', status: 'finished', winner_side: 'a' }, { id: 'j2', modality_id: 'm1', status: 'scheduled' }];
  const ops = computeTournamentOps({ tournament: {}, modalities, registrations, matches });

  it('dá a situação de cada aba com o que já foi lido', () => {
    const a = tournamentAreas({ tournament: { status: 'published' }, ops, loaded: { modalities: true, registrations: true, matches: true } });
    expect(a.modalidades.vars).toEqual({ n: 2 });
    expect(a.inscricoes.tone).toBe('amber');
    expect(a.inscricoes.vars).toEqual({ confirmed: 1, pending: 1 });
    expect(a.sorteio.vars).toEqual({ sorteadas: 1, n: 2 });
    expect(a.resultados.vars.total).toBe(2);
  });

  it('leitura que não chegou não vira número', () => {
    const a = tournamentAreas({ tournament: { status: 'draft' }, ops, loaded: { modalities: true, registrations: false, matches: false } });
    expect(a.geral.tone).toBe('amber');
    expect(a.inscricoes).toBeUndefined();
    expect(a.sorteio).toBeUndefined();
    expect(tournamentAreas({ ops: null }).modalidades).toBeUndefined();
  });

  it('a sacola diz como cobra', () => {
    expect(tournamentAreas({ bag: { mode: 'count' } }).financeiro.text).toMatch(/número de inscrições/);
  });
});

describe('regulamento ainda não publicado', () => {
  it('só avisa, em azul, levando à aba Regulamento', () => {
    const n = tournamentNeeds({ tournament: { status: 'published' }, regulationMissing: true }).find((x) => x.id === 'regulation_missing');
    expect(n).toMatchObject({ severity: 'blue', secao: 'regulamento' });
    expect(tournamentNeeds({ tournament: { status: 'published' } }).some((x) => x.id === 'regulation_missing')).toBe(false);
  });
});
