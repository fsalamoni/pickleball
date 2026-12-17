import { describe, it, expect } from 'vitest';
import {
  USER_AREA_SECTION as S, marketPendingCounts, resolveUserAreaSection, userAreaPending, userAreaSections,
} from './userArea';

const ids = (secoes) => secoes.map((s) => s.id);

describe('userAreaSections', () => {
  it('quem não tem papel vê as seções de todos, na ordem do plano', () => {
    expect(ids(userAreaSections({}))).toEqual([S.RESUMO, S.PERFIL, S.TREINO, S.JOGOS, S.TORNEIOS, S.TROFEUS]);
  });

  it('cada papel traz a sua seção — treze no total, nunca mais', () => {
    const tudo = userAreaSections({ professor: true, arenas: true, clubes: true, admin: true, mercado: true, federacoes: true, carreira: true });
    expect(ids(tudo)).toEqual([
      S.RESUMO, S.PERFIL, S.TREINO, S.JOGOS, S.TORNEIOS, S.TROFEUS, S.CARREIRA, S.MERCADO, S.FEDERACOES, S.CLUBES, S.PROFESSOR, S.ARENAS, S.ADMIN,
    ]);
    expect(tudo).toHaveLength(13);
    expect(tudo.find((s) => s.id === S.CARREIRA)).toMatchObject({ grupo: 'voce', dica: 'minha-area-carreira' });
    expect(tudo.find((s) => s.id === S.FEDERACOES)).toMatchObject({ grupo: 'voce', icone: 'Landmark' });
    expect(tudo.find((s) => s.id === S.MERCADO)).toMatchObject({ grupo: 'voce', icone: 'ShoppingBag' });
    expect(tudo.find((s) => s.id === S.ARENAS)).toMatchObject({ grupo: 'gestao', dica: 'minha-area-arenas' });
  });

  it('leitura que falhou mostra a seção (é nela que aparece o erro); carregando, não', () => {
    expect(ids(userAreaSections({ arenas: 'erro' }))).toContain(S.ARENAS);
    expect(ids(userAreaSections({ arenas: undefined }))).not.toContain(S.ARENAS);
    expect(ids(userAreaSections({ arenas: false }))).not.toContain(S.ARENAS);
  });

  it('seção pedida que a pessoa não vê cai no resumo', () => {
    const secoes = userAreaSections({});
    expect(resolveUserAreaSection('arenas', secoes)).toBe(S.RESUMO);
    expect(resolveUserAreaSection('jogos', secoes)).toBe(S.JOGOS);
    expect(resolveUserAreaSection(null, secoes)).toBe(S.RESUMO);
  });

  it('⭐ link antigo (`?secao=conta`, `jogo`, `agenda`) cai na seção que o absorveu', () => {
    const secoes = userAreaSections({});
    expect(resolveUserAreaSection('conta', secoes)).toBe(S.PERFIL);
    expect(resolveUserAreaSection('jogo', secoes)).toBe(S.JOGOS);
    expect(resolveUserAreaSection('agenda', secoes)).toBe(S.JOGOS);
  });
});

describe('userAreaPending', () => {
  it('fonte desconhecida não vira zero nem item', () => {
    expect(userAreaPending({})).toEqual([]);
    expect(userAreaPending({ federacoes: { pagar: undefined, vencendo: undefined, vencida: undefined } })).toEqual([]);
  });

  it('⭐ Federações: a cobrança e a filiação vencendo/vencida levam à seção Federações', () => {
    const itens = userAreaPending({ federacoes: { pagar: 1, vencendo: 2, vencida: 0 } });
    expect(itens.map((i) => [i.id, i.count, i.secao])).toEqual([
      ['federacoes:pagar', 1, S.FEDERACOES],
      ['federacoes:vencendo', 2, S.FEDERACOES],
    ]);
    expect(userAreaPending({ arenas: [{ id: 'a1', name: 'Arena', pendentes: undefined }] })).toEqual([]);
  });

  it('⭐ Clubes-associação: cobrança, votação, convocação e filiação levam à seção Clubes; fonte desconhecida não vira zero', () => {
    const itens = userAreaPending({ clubesAssociados: { pagar: 2, vencendo: 0, vencida: 1, convocacoes: 1, eleicoes: 1, sancoes: undefined } });
    expect(itens.map((i) => [i.id, i.count, i.secao])).toEqual([
      ['clubes:pagar', 2, S.CLUBES],
      ['clubes:vencida', 1, S.CLUBES],
      ['clubes:convocacoes', 1, S.CLUBES],
      ['clubes:eleicoes', 1, S.CLUBES],
    ]);
    expect(userAreaPending({ clubesAssociados: { pagar: undefined, vencendo: undefined } })).toEqual([]);
  });

  it('cada pendência leva ao lugar que resolve, com a conta certa', () => {
    const itens = userAreaPending({
      arenas: [{ id: 'a1', name: 'Arena Sol', pendentes: 2 }, { id: 'a2', pendentes: 0 }],
      aulasAResponder: 1,
      convitesClube: [{ id: 'c' }],
      convitesEvento: [{ status: 'invited' }, { status: 'going' }],
      duvidasEsperando: 0,
      treinosNaoLidos: 3,
      balancosPendentes: 2,
    });
    expect(itens.map((i) => [i.id, i.count])).toEqual([
      ['arena:a1', 2], ['aulas', 1], ['convites-clube', 1], ['convites-evento', 1], ['treinos', 3], ['balancos', 2],
    ]);
    expect(itens[5]).toMatchObject({ to: '/treino?aba=balanco', label: '2 jogos esperando o seu balanço' });
    expect(itens[0]).toMatchObject({ to: '/arenas/a1/gerir?aba=reservas', detalhe: 'Arena Sol', label: '2 pedidos de reserva esperando resposta' });
    expect(itens[2]).toMatchObject({ secao: S.CLUBES, label: '1 convite para entrar num clube' });
  });

  it('pagamento de evento: lista desconhecida some; um evento leva ao financeiro dele', () => {
    expect(userAreaPending({ eventosAPagar: undefined })).toEqual([]);
    expect(userAreaPending({ eventosAPagar: [] })).toEqual([]);
    const um = userAreaPending({ eventosAPagar: [{ title: 'Churrasco', link: '/clubes/c1/eventos/ev1?aba=financeiro' }] });
    expect(um).toEqual([expect.objectContaining({ id: 'eventos:pagar', count: 1, to: '/clubes/c1/eventos/ev1?aba=financeiro', detalhe: 'Churrasco', label: '1 evento esperando o seu pagamento' })]);
    const dois = userAreaPending({ eventosAPagar: [{ title: 'A', link: '/dia-de-jogo/d1' }, { title: 'B' }] });
    expect(dois[0]).toMatchObject({ count: 2, to: '/dia-de-jogo/d1', label: '2 eventos esperando o seu pagamento' });
    expect(dois[0].detalhe).toBeUndefined();
  });

  it('sacola do torneio: fica até a organização confirmar e diz em que pé está (docs/64 §9)', () => {
    const sac = (x) => ({ kind: 'tournament', title: 'Aberto', link: '/torneios/t1?sacola=1', balance_cents: 10000, checking_cents: 0, pay_window: 'open', ...x });
    const [hoje] = userAreaPending({ eventosAPagar: [sac({ pay_window: 'last_day' })] });
    expect(hoje).toMatchObject({ id: 'torneios:pagar', to: '/torneios/t1?sacola=1', label: '1 torneio com pagamento a confirmar', detalhe: 'Aberto · hoje é o último dia para pagar' });
    expect(userAreaPending({ eventosAPagar: [sac({ checking_cents: 10000, pay_window: 'last_day' })] })[0].detalhe).toBe('Aberto · comprovante em conferência');
    expect(userAreaPending({ eventosAPagar: [sac({ pay_window: 'closed' })] })[0].detalhe).toBe('Aberto · prazo encerrado: fale com a organização');
    // Vários: o do último dia vai à frente.
    const varios = userAreaPending({ eventosAPagar: [sac({ link: '/torneios/a?sacola=1' }), sac({ link: '/torneios/b?sacola=1', pay_window: 'last_day' })] });
    expect(varios[0]).toMatchObject({ count: 2, to: '/torneios/b?sacola=1', detalhe: 'Hoje é o último dia em 1 deles' });
  });

  it('equipes de evento: tarefas atrasadas/de hoje e convites; desconhecido some', () => {
    expect(userAreaPending({ eventosEquipe: undefined })).toEqual([]);
    expect(userAreaPending({ eventosEquipe: { atrasadas: 0, hoje: 0, link: null, evento: null, convites: [] } })).toEqual([]);
    const itens = userAreaPending({ eventosEquipe: { atrasadas: 1, hoje: 1, link: '/eventos/e1/gerir?aba=tarefas', evento: 'Festa', convites: [{ event: 'Copa', link: '/eventos/e2/gerir?aba=equipe' }] } });
    expect(itens[0]).toMatchObject({ id: 'eventos:tarefas', count: 2, to: '/eventos/e1/gerir?aba=tarefas', detalhe: 'Festa', label: '2 tarefas de evento atrasadas ou para hoje' });
    expect(itens[1]).toMatchObject({ id: 'eventos:equipe', count: 1, to: '/eventos/e2/gerir?aba=equipe', detalhe: 'Copa', label: '1 convite para a equipe de um evento' });
    const hoje = userAreaPending({ eventosEquipe: { atrasadas: 0, hoje: 1, link: '/x', evento: null, convites: [] } });
    expect(hoje[0].label).toBe('1 tarefa de evento para hoje');
  });

  it('⭐ Mercado: lista desconhecida não vira zero; cada pendência leva à aba que resolve', () => {
    const now = 1_000_000;
    const contas = marketPendingCounts({
      sellerOrders: [{ status: 'placed' }, { status: 'payment_review' }, { status: 'paid' }, { status: 'ready' }, { status: 'shipped' }, { status: 'completed' }],
      sellerOffers: [{ status: 'pending', expires_at_ms: now + 1 }, { status: 'pending', expires_at_ms: now - 1 }, { status: 'countered' }],
      sellerQuestions: undefined,
      myOrders: [{ status: 'accepted' }, { status: 'shipped' }, { status: 'delivered', fulfillment: 'digital' }, { status: 'delivered', fulfillment: 'pickup' }, { status: 'placed' }],
      myOffers: [{ status: 'countered', expires_at_ms: now + 1 }, { status: 'pending' }],
    }, now);
    expect(contas).toEqual({ vendas: 4, ofertas: 1, perguntas: undefined, pagar: 1, receber: 2, contrapropostas: 1 });
    expect(marketPendingCounts({})).toEqual({ vendas: undefined, ofertas: undefined, perguntas: undefined, pagar: undefined, receber: undefined, contrapropostas: undefined });

    const itens = userAreaPending({ mercado: contas });
    expect(itens.map((i) => [i.id, i.count, i.to])).toEqual([
      ['mercado:vendas', 4, '/mercado/vender?aba=vendas'],
      ['mercado:ofertas', 1, '/mercado/vender?aba=ofertas'],
      ['mercado:pagar', 1, '/mercado/pedidos'],
      ['mercado:receber', 2, '/mercado/pedidos'],
      ['mercado:contrapropostas', 1, '/mercado/pedidos?aba=ofertas'],
    ]);
    expect(itens[0].label).toBe('4 vendas no Mercado esperando você');
    expect(userAreaPending({ mercado: marketPendingCounts({}) })).toEqual([]);
  });
});

describe('userAreaPending — Carreira (a dupla)', () => {
  it('pedidos para confirmar e visões para decidir levam à carreira; desconhecido não vira item', () => {
    const itens = userAreaPending({ carreira: { convites: 2, visoes: 1 } });
    expect(itens.map((i) => [i.id, i.count, i.to])).toEqual([['carreira:convites', 2, '/carreira'], ['carreira:visoes', 1, '/carreira']]);
    expect(userAreaPending({ carreira: undefined })).toEqual([]);
    expect(userAreaPending({ carreira: { convites: 0, visoes: 0 } })).toEqual([]);
  });
  it('o plano: "como foi?" e inscrição fechando levam ao torneio', () => {
    const itens = userAreaPending({ carreira: { comoFoi: 1, comoFoiEvento: 'u_a', prazos: 2, prazoEvento: null } });
    expect(itens.map((i) => [i.id, i.count, i.to])).toEqual([
      ['carreira:como-foi', 1, '/carreira?evento=u_a'], ['carreira:prazos', 2, '/carreira?aba=proximos'],
    ]);
  });
});

describe('userAreaPending — Ligas', () => {
  it('placares a confirmar levam à liga (ou à lista, quando são várias); desconhecido não vira item', () => {
    expect(userAreaPending({ ligas: { count: 2, leagueId: 'l1' } }).map((i) => [i.id, i.count, i.to])).toEqual([['ligas:confirmar', 2, '/ligas/l1/rodadas']]);
    expect(userAreaPending({ ligas: { count: 3, leagueId: null } })[0].to).toBe('/ligas');
    expect(userAreaPending({ ligas: undefined })).toEqual([]);
    expect(userAreaPending({ ligas: { count: 0, leagueId: null } })).toEqual([]);
  });
});
