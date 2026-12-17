/**
 * MINHA ÁREA (flag `user_hub`): o `/perfil` como a central da pessoa.
 *
 * Duas respostas puras, para a tela não decidir nada sozinha:
 *  - `userAreaSections(papeis, flags)`: as seções que ESTA pessoa vê, na
 *    ordem do plano aprovado. Seção que não é do papel não existe — e, como a
 *    tela só monta a seção aberta, também não consulta nada.
 *  - `userAreaPending(fontes)`: a faixa "Precisa de você". Fonte `undefined`
 *    (não carregou OU falhou) não entra e NUNCA vira zero — a faixa não afirma
 *    "tudo em dia" sem saber. As contas são as MESMAS das telas que resolvem.
 *
 * Papel: `true` (é), `false` (não é), `'erro'` (a leitura falhou) ou
 * `undefined` (carregando). Seção de papel aparece com `true` e com `'erro'` —
 * no segundo caso é ela que mostra a falha e o "Tentar de novo", em vez de a
 * pessoa achar que perdeu a arena.
 */

import { t, tn, tk } from '@/core/i18n';

export const USER_AREA_SECTION = Object.freeze({
  RESUMO: 'resumo',
  /** Perfil e conta (eram duas seções até a Fase 3 do plano de UX, 2026-10-11). */
  PERFIL: 'perfil',
  TREINO: 'treino',
  /** Meus jogos: o que vem e o que foi (eram "Jogo" e "Agenda"). */
  JOGOS: 'jogos',
  TORNEIOS: 'torneios',
  TROFEUS: 'trofeus',
  /** Carreira (flag `athlete_career`): resumo e atalho para /carreira. */
  CARREIRA: 'carreira',
  /** Mercado (flag `marketplace`): comprando e vendendo. */
  MERCADO: 'mercado',
  FEDERACOES: 'federacoes',
  CLUBES: 'clubes',
  /** Organizar (flag `events_for_all`): os eventos que a pessoa organiza e o que espera dela (docs/65 §3.6). */
  ORGANIZAR: 'organizar',
  PROFESSOR: 'professor',
  ARENAS: 'arenas',
  ADMIN: 'admin',
});

/** Ids antigos nos links guardados (`?secao=`): caem na seção que os absorveu. */
const SECAO_ANTIGA = Object.freeze({ jogo: 'jogos', agenda: 'jogos', conta: 'perfil' });

/** As duas linhas da barra: o que é da pessoa e o que ela gere. */
export const USER_AREA_GROUPS = Object.freeze([
  { id: 'voce', label: tk('Você') },
  { id: 'gestao', label: tk('Gerencio') },
]);

const S = USER_AREA_SECTION;

/**
 * Ordem = a do plano. `quem`: 'todos' ou um papel (`professor`, `arenas`,
 * `clubes`, `admin`).
 */
const META = Object.freeze([
  { id: S.RESUMO, label: tk('Resumo'), icone: 'LayoutGrid', grupo: 'voce', quem: 'todos' },
  { id: S.PERFIL, label: tk('Perfil e conta'), icone: 'User', grupo: 'voce', quem: 'todos' },
  { id: S.TREINO, label: tk('Treino'), icone: 'Dumbbell', grupo: 'voce', quem: 'todos' },
  { id: S.JOGOS, label: tk('Meus jogos'), icone: 'Swords', grupo: 'voce', quem: 'todos' },
  { id: S.TORNEIOS, label: tk('Torneios'), icone: 'Trophy', grupo: 'voce', quem: 'todos' },
  { id: S.TROFEUS, label: tk('Troféus'), icone: 'Medal', grupo: 'voce', quem: 'todos' },
  { id: S.CARREIRA, label: tk('Carreira'), icone: 'Route', grupo: 'voce', quem: 'carreira' },
  { id: S.MERCADO, label: tk('Mercado'), icone: 'ShoppingBag', grupo: 'voce', quem: 'mercado' },
  { id: S.FEDERACOES, label: tk('Federações'), icone: 'Landmark', grupo: 'voce', quem: 'federacoes' },
  { id: S.CLUBES, label: tk('Clubes'), icone: 'Users', grupo: 'voce', quem: 'clubes' },
  { id: S.ORGANIZAR, label: tk('Organizar'), icone: 'ClipboardList', grupo: 'gestao', quem: 'organizar' },
  { id: S.PROFESSOR, label: tk('Professor'), icone: 'GraduationCap', grupo: 'gestao', quem: 'professor' },
  { id: S.ARENAS, label: tk('Arenas'), icone: 'Building2', grupo: 'gestao', quem: 'arenas' },
  { id: S.ADMIN, label: tk('Admin'), icone: 'LayoutDashboard', grupo: 'gestao', quem: 'admin' },
]);

const temPapel = (v) => v === true || v === 'erro';

/**
 * @param {{ professor?: boolean|'erro', arenas?: boolean|'erro', clubes?: boolean|'erro', admin?: boolean, mercado?: boolean, federacoes?: boolean|'erro', organizar?: boolean }} papeis
 *   `carreira` = a flag `athlete_career` ligada; `mercado` = a flag `marketplace` ligada; `federacoes` = a flag `federations` ligada E a pessoa tem filiação ou papel; `organizar` = a flag `events_for_all` ligada
 * @returns {Array<{ id: string, label: string, icone: string, grupo: string, dica: string }>}
 */
export function userAreaSections(papeis = {}) {
  return META
    .filter((s) => s.quem === 'todos' || temPapel(papeis[s.quem]))
    .map(({ id, label, icone, grupo }) => ({ id, label, icone, grupo, dica: `minha-area-${id}` }));
}

/** A seção pedida na URL (ou a que absorveu um id antigo), se esta pessoa a vê; senão o resumo. */
export function resolveUserAreaSection(pedida, secoes = []) {
  const id = SECAO_ANTIGA[pedida] || pedida;
  return secoes.some((s) => s.id === id) ? id : S.RESUMO;
}

const lista = (x) => (Array.isArray(x) ? x : undefined);

/** Mercado: os estados em que a VENDA espera o vendedor (a mesma conta do Resumo de `/mercado/vender`). */
const VENDA_ESPERA_VENDEDOR = ['placed', 'payment_review', 'paid', 'ready'];
const ofertaViva = (o, now) => !(Number(o?.expires_at_ms) && now > Number(o.expires_at_ms));

/**
 * As contas do Mercado para a faixa. Cada lista `undefined` (não carregou,
 * falhou ou a pessoa não vende) devolve `undefined` na conta — nunca zero.
 *
 * @param {{ sellerOrders?: object[], sellerOffers?: object[], sellerQuestions?: object[], myOrders?: object[], myOffers?: object[] }} l
 */
export function marketPendingCounts(l = {}, now = Date.now()) {
  const conta = (x, fn) => lista(x)?.filter(fn).length;
  return {
    vendas: conta(l.sellerOrders, (o) => VENDA_ESPERA_VENDEDOR.includes(o?.status)),
    ofertas: conta(l.sellerOffers, (o) => o?.status === 'pending' && ofertaViva(o, now)),
    perguntas: conta(l.sellerQuestions, (q) => q?.status === 'open'),
    pagar: conta(l.myOrders, (o) => o?.status === 'accepted'),
    // Vale-presente entregue já está na conta: não há o que confirmar.
    receber: conta(l.myOrders, (o) => ['shipped', 'ready'].includes(o?.status) || (o?.status === 'delivered' && o?.fulfillment !== 'digital')),
    contrapropostas: conta(l.myOffers, (o) => o?.status === 'countered' && ofertaViva(o, now)),
  };
}

const MERCADO_PENDENCIAS = [
  ['vendas', '/mercado/vender?aba=vendas'],
  ['ofertas', '/mercado/vender?aba=ofertas'],
  ['perguntas', '/mercado/vender?aba=perguntas'],
  ['pagar', '/mercado/pedidos'],
  ['receber', '/mercado/pedidos'],
  ['contrapropostas', '/mercado/pedidos?aba=ofertas'],
];
const numero = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : undefined);

/**
 * "Precisa de você". Cada item leva ao lugar que resolve: `to` (outra tela)
 * ou `secao` (uma seção da Minha área).
 *
 * @param {{
 *   arenas?: Array<{ id: string, name?: string, pendentes?: number }>,
 *   convitesClube?: object[],
 *   convitesEvento?: object[],
 *   aulasAResponder?: number,
 *   treinosNaoLidos?: number,
 *   duvidasEsperando?: number,
 *   mercado?: ReturnType<typeof marketPendingCounts>,
 *   clubesAssociados?: { pagar?: number, vencendo?: number, vencida?: number, convocacoes?: number, eleicoes?: number, sancoes?: number },
 *   federacoes?: { pagar?: number, vencendo?: number, vencida?: number, convites?: number, escalas?: number, finais?: number, diretor?: number, convocacoes?: number, licenca?: number },
 *   carreira?: { convites?: number, visoes?: number, comoFoi?: number, comoFoiEvento?: string|null, prazos?: number, prazoEvento?: string|null },
 *   eventosEquipe?: { atrasadas: number, hoje: number, link: string|null, evento: string|null, convites: Array<{ event: string, link: string }> },
 * }} fontes cada uma `undefined` quando não carregou ou falhou
 * @returns {Array<{ id: string, count: number, label: string, detalhe?: string, to?: string, secao?: string }>}
 */
export function userAreaPending(fontes = {}) {
  const itens = [];

  for (const a of lista(fontes.arenas) || []) {
    const n = numero(a?.pendentes);
    if (!a?.id || !n) continue;
    itens.push({
      id: `arena:${a.id}`, count: n, detalhe: a.name || t('Arena'),
      label: tn(n, '{n} pedido de reserva esperando resposta', '{n} pedidos de reserva esperando resposta'),
      to: `/arenas/${a.id}/gerir?aba=reservas`,
    });
  }

  const aulas = numero(fontes.aulasAResponder);
  if (aulas) {
    itens.push({
      id: 'aulas', count: aulas, to: '/aulas?aba=agenda',
      label: tn(aulas, '{n} pedido de aula esperando resposta', '{n} pedidos de aula esperando resposta'),
    });
  }

  const convites = lista(fontes.convitesClube);
  if (convites?.length) {
    itens.push({
      id: 'convites-clube', count: convites.length, secao: S.CLUBES,
      label: tn(convites.length, '{n} convite para entrar num clube', '{n} convites para entrar em clubes'),
    });
  }

  // Convite de evento só "precisa de você" enquanto não foi respondido.
  const eventos = lista(fontes.convitesEvento)?.filter((i) => i?.status === 'invited');
  if (eventos?.length) {
    itens.push({
      id: 'convites-evento', count: eventos.length, secao: S.CLUBES,
      label: tn(eventos.length, '{n} convite para evento de clube', '{n} convites para eventos de clube'),
    });
  }

  // Financeiro do evento (flag `event_finance`): o que falta pagar e ainda não teve "Já paguei".
  // `eventosAPagar`: os itens de `useMyEventDues` (o mais urgente primeiro), undefined = não carregou.
  // A sacola do torneio (flag `tournament_bag`, docs/64) vem na mesma lista, com `kind: 'tournament'`.
  const todos = lista(fontes.eventosAPagar);
  const aPagar = todos && todos.filter((x) => x?.kind !== 'tournament');
  const sacolas = todos && todos.filter((x) => x?.kind === 'tournament');
  if (aPagar?.length) {
    const primeiro = aPagar[0];
    itens.push({
      id: 'eventos:pagar', count: aPagar.length,
      ...(primeiro?.link ? { to: primeiro.link } : { secao: S.CLUBES }),
      detalhe: aPagar.length === 1 ? primeiro?.title || undefined : undefined,
      label: tn(aPagar.length, '{n} evento esperando o seu pagamento', '{n} eventos esperando o seu pagamento'),
    });
  }
  // Na sacola (docs/64 §9) o aviso fica até a organização CONFIRMAR, dizendo em que pé está:
  // último dia, prazo encerrado (só a organização registra) ou comprovante em conferência.
  if (sacolas?.length) {
    const semComprovante = (x) => (x?.balance_cents || 0) > (x?.checking_cents || 0);
    const ultimoDia = sacolas.filter((x) => x?.pay_window === 'last_day' && semComprovante(x));
    const primeiro = ultimoDia[0] || sacolas[0];
    const estado = (x) => {
      if (!semComprovante(x)) return t('comprovante em conferência');
      if (x?.pay_window === 'last_day') return t('hoje é o último dia para pagar');
      if (x?.pay_window === 'closed') return t('prazo encerrado: fale com a organização');
      if (x?.declared) return t('pagamento informado, falta a organização confirmar');
      return null;
    };
    const detalhe = sacolas.length === 1
      ? [primeiro?.title, estado(primeiro)].filter(Boolean).join(' · ') || undefined
      : ultimoDia.length ? tn(ultimoDia.length, 'Hoje é o último dia em {n} deles', 'Hoje é o último dia em {n} deles') : undefined;
    itens.push({
      id: 'torneios:pagar', count: sacolas.length,
      ...(primeiro?.link ? { to: primeiro.link } : { secao: S.TORNEIOS }),
      detalhe,
      label: tn(sacolas.length, '{n} torneio com pagamento a confirmar', '{n} torneios com pagamento a confirmar'),
    });
  }

  // Equipes de evento (docs/65 §4.4, `myEventWork`): tarefas minhas atrasadas ou de hoje e convites sem resposta.
  const eq = fontes.eventosEquipe;
  const urgentes = (numero(eq?.atrasadas) || 0) + (numero(eq?.hoje) || 0);
  if (urgentes) {
    itens.push({
      id: 'eventos:tarefas', count: urgentes,
      ...(eq.link ? { to: eq.link } : { secao: S.ORGANIZAR }),
      detalhe: eq.evento || undefined,
      label: numero(eq.atrasadas)
        ? tn(urgentes, '{n} tarefa de evento atrasada ou para hoje', '{n} tarefas de evento atrasadas ou para hoje')
        : tn(urgentes, '{n} tarefa de evento para hoje', '{n} tarefas de evento para hoje'),
    });
  }
  const convEq = lista(eq?.convites);
  if (convEq?.length) {
    itens.push({
      id: 'eventos:equipe', count: convEq.length, to: convEq[0].link,
      detalhe: convEq.length === 1 ? convEq[0].event || undefined : undefined,
      label: tn(convEq.length, '{n} convite para a equipe de um evento', '{n} convites para equipes de eventos'),
    });
  }

  const duvidas = numero(fontes.duvidasEsperando);
  if (duvidas) {
    itens.push({
      id: 'duvidas', count: duvidas, to: '/treino?aba=duvidas',
      label: tn(duvidas, '{n} dúvida de treino esperando você', '{n} dúvidas de treino esperando você'),
    });
  }

  const treinos = numero(fontes.treinosNaoLidos);
  if (treinos) {
    itens.push({
      id: 'treinos', count: treinos, to: '/treino?aba=recebidos',
      label: tn(treinos, '{n} treino recebido para ver', '{n} treinos recebidos para ver'),
    });
  }

  // Só chega aqui quem ligou o balanço do jogo para si (flag `game_debrief`).
  const balancos = numero(fontes.balancosPendentes);
  if (balancos) {
    itens.push({
      id: 'balancos', count: balancos, to: '/treino?aba=balanco',
      label: tn(balancos, '{n} jogo esperando o seu balanço', '{n} jogos esperando o seu balanço'),
    });
  }

  // Carreira (flag `athlete_career`): pedidos de confirmação que chegaram
  // e visões da dupla esperando a decisão. `careerPartnerPending` (undefined = não carregou).
  const pedidosDupla = numero(fontes.carreira?.convites);
  if (pedidosDupla) {
    itens.push({
      id: 'carreira:convites', count: pedidosDupla,
      to: fontes.carreira?.convite ? `/carreira?dupla=${encodeURIComponent(fontes.carreira.convite)}` : '/carreira',
      label: tn(pedidosDupla, '{n} torneio para confirmar como dupla', '{n} torneios para confirmar como dupla'),
    });
  }
  const visoesDupla = numero(fontes.carreira?.visoes);
  if (visoesDupla) {
    itens.push({
      id: 'carreira:visoes', count: visoesDupla,
      to: fontes.carreira?.visaoEvento ? `/carreira?evento=${encodeURIComponent(fontes.carreira.visaoEvento)}` : '/carreira',
      label: tn(visoesDupla, '{n} visão da dupla para decidir', '{n} visões da dupla para decidir'),
    });
  }

  // O plano da carreira: planejado que passou sem resultado e inscrição que fecha em até 3 dias.
  const comoFoi = numero(fontes.carreira?.comoFoi);
  if (comoFoi) {
    itens.push({
      id: 'carreira:como-foi', count: comoFoi,
      to: fontes.carreira?.comoFoiEvento ? `/carreira?evento=${encodeURIComponent(fontes.carreira.comoFoiEvento)}` : '/carreira',
      label: tn(comoFoi, '{n} torneio planejado esperando o "como foi?"', '{n} torneios planejados esperando o "como foi?"'),
    });
  }
  const prazos = numero(fontes.carreira?.prazos);
  if (prazos) {
    itens.push({
      id: 'carreira:prazos', count: prazos,
      to: fontes.carreira?.prazoEvento ? `/carreira?aba=proximos&evento=${encodeURIComponent(fontes.carreira.prazoEvento)}` : '/carreira?aba=proximos',
      label: tn(prazos, '{n} inscrição de torneio fechando em breve', '{n} inscrições de torneio fechando em breve'),
    });
  }

  // Ligas (flags `leagues_*`): placares da liga flexível que o outro lado lançou
  // e esperam a minha confirmação. `myLeaguePending` (undefined = não carregou).
  const ligas = numero(fontes.ligas?.count);
  if (ligas) {
    itens.push({
      id: 'ligas:confirmar', count: ligas,
      to: fontes.ligas.leagueId ? `/ligas/${encodeURIComponent(fontes.ligas.leagueId)}/rodadas` : '/ligas',
      label: tn(ligas, '{n} placar de liga para confirmar', '{n} placares de liga para confirmar'),
    });
  }

  // tn com literais (o guarda de idiomas lê as chaves daqui).
  const rotulo = {
    vendas: (n) => tn(n, '{n} venda no Mercado esperando você', '{n} vendas no Mercado esperando você'),
    ofertas: (n) => tn(n, '{n} oferta no Mercado para responder', '{n} ofertas no Mercado para responder'),
    perguntas: (n) => tn(n, '{n} pergunta de comprador sem resposta', '{n} perguntas de comprador sem resposta'),
    pagar: (n) => tn(n, '{n} compra esperando o seu Pix', '{n} compras esperando o seu Pix'),
    receber: (n) => tn(n, '{n} compra para confirmar o recebimento', '{n} compras para confirmar o recebimento'),
    contrapropostas: (n) => tn(n, '{n} contraproposta do vendedor para responder', '{n} contrapropostas do vendedor para responder'),
  };
  for (const [id, to] of MERCADO_PENDENCIAS) {
    const n = numero(fontes.mercado?.[id]);
    if (n) itens.push({ id: `mercado:${id}`, count: n, to, label: rotulo[id](n) });
  }

  // Federações: a cobrança espera o Pix; a filiação vencendo ou vencida espera a renovação.
  const fedRotulo = {
    pagar: (n) => tn(n, '{n} cobrança da federação esperando o seu Pix', '{n} cobranças de federação esperando o seu Pix'),
    vencendo: (n) => tn(n, '{n} filiação vencendo em 30 dias', '{n} filiações vencendo em 30 dias'),
    vencida: (n) => tn(n, '{n} filiação vencida para renovar', '{n} filiações vencidas para renovar'),
    convites: (n) => tn(n, '{n} convite de federação para responder', '{n} convites de federação para responder'),
    escalas: (n) => tn(n, '{n} convocação de arbitragem para responder', '{n} convocações de arbitragem para responder'),
    finais: (n) => tn(n, '{n} convite para final de circuito para responder', '{n} convites para finais de circuito para responder'),
    diretor: (n) => tn(n, '{n} torneio que você dirige esperando checklist ou relatório', '{n} torneios que você dirige esperando checklist ou relatório'),
    convocacoes: (n) => tn(n, '{n} convocação da seleção para responder', '{n} convocações da seleção para responder'),
    licenca: (n) => tn(n, '{n} licença de professor para renovar', '{n} licenças de professor para renovar'),
  };
  for (const id of ['pagar', 'vencendo', 'vencida', 'convites', 'escalas', 'finais', 'diretor', 'convocacoes', 'licenca']) {
    const n = numero(fontes.federacoes?.[id]);
    if (n) itens.push({ id: `federacoes:${id}`, count: n, secao: S.FEDERACOES, label: fedRotulo[id](n) });
  }

  // Clubes-associação: a mensalidade espera o Pix; a filiação vencendo ou vencida espera a renovação; a convocação,
  // a votação e o recurso de uma sanção têm prazo. `clubesAssociados`: `myClubPending` (cada fonte `undefined` = não carregou).
  const clubeRotulo = {
    pagar: (n) => tn(n, '{n} cobrança de clube esperando o seu Pix', '{n} cobranças de clube esperando o seu Pix'),
    vencendo: (n) => tn(n, '{n} filiação de clube vencendo em 30 dias', '{n} filiações de clube vencendo em 30 dias'),
    vencida: (n) => tn(n, '{n} filiação de clube vencida para renovar', '{n} filiações de clube vencidas para renovar'),
    convocacoes: (n) => tn(n, '{n} convocação do clube para responder', '{n} convocações do clube para responder'),
    eleicoes: (n) => tn(n, '{n} eleição de clube esperando o seu voto', '{n} eleições de clube esperando o seu voto'),
    sancoes: (n) => tn(n, '{n} sanção de clube em vigor (cabe recurso)', '{n} sanções de clube em vigor (cabe recurso)'),
  };
  for (const id of ['pagar', 'vencendo', 'vencida', 'convocacoes', 'eleicoes', 'sancoes']) {
    const n = numero(fontes.clubesAssociados?.[id]);
    if (n) itens.push({ id: `clubes:${id}`, count: n, secao: S.CLUBES, label: clubeRotulo[id](n) });
  }

  return itens;
}

/** O ano em que a conta foi criada (o "Membro desde"), ou `null`. */
export function memberSince(profile) {
  const ts = profile?.created_at;
  const date = ts?.toDate ? ts.toDate() : ts ? new Date(ts) : null;
  if (!date || Number.isNaN(date.getTime())) return null;
  return date.getFullYear();
}
