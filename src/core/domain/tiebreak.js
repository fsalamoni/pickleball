/**
 * Critérios OFICIAIS de desempate de um grupo / pontos corridos.
 *
 * ## A ordem, e de onde ela vem
 *
 * É a sequência do regulamento da USA Pickleball (12.C.4), a mesma que os
 * circuitos usam:
 *
 *   1. mais **vitórias**;
 *   2. **confronto direto** entre os empatados;
 *   3. **saldo de pontos** em todos os jogos do grupo;
 *   4. **saldo de pontos no confronto direto** entre os empatados;
 *   5. mais **pontos a favor** (desempate final);
 *   6. menos **pontos sofridos**.
 *
 * 🐞 **O que faltava.** A plataforma pulava do 1 direto para o 3: dois
 * empatados em vitórias eram separados pelo saldo GERAL, mesmo quando um tinha
 * ganhado do outro em quadra. É a reclamação nº 1 de quadra — *"mas eu ganhei
 * dele"* — e quem organiza não tinha como explicar, porque a tela mostrava o
 * resultado certo de uma conta errada.
 *
 * ## Empate de TRÊS ou mais: a mini-tabela
 *
 * Com dois empatados, "confronto direto" é o jogo entre eles. Com três ou
 * mais, não existe um jogo só — o regulamento manda olhar os jogos ENTRE OS
 * EMPATADOS como um torneio à parte (a *mini-tabela*). Quem venceu mais
 * DENTRO desse recorte fica à frente.
 *
 * E o recorte é recalculado a cada nível: se a mini-tabela separa o grupo de
 * três em 1 + 2, os dois que continuam empatados são comparados de novo entre
 * SI — não pelo que fizeram contra o terceiro, que já saiu. Sem isso, "A ganhou
 * de B" deixaria de valer só porque C estava na conversa.
 *
 * ## Quem não se enfrentou
 *
 * Grupo com desistência, fase interrompida, rodada que não aconteceu: o
 * confronto direto simplesmente não existe, e o critério é PULADO — os dois
 * seguem empatados e a decisão cai no saldo geral. Nunca inventamos um
 * vencedor a partir de um jogo que não houve.
 *
 * Lógica pura: sem React, sem Firebase.
 */

/**
 * Os critérios disponíveis, com o que cada um significa e quando faz sentido.
 *
 * O organizador MONTA A ORDEM que quiser (`tiebreak_order` na fase). Não há
 * uma ordem certa para todo torneio: circuitos diferentes decidem diferente, e
 * quem conhece o público sabe o que a quadra vai aceitar. O que a plataforma
 * garante é que a ordem escolhida seja aplicada exatamente, e que ela apareça
 * na tela — classificação que ninguém consegue explicar vira discussão.
 */
import { t, tk } from '@/core/i18n';

/**
 * Desde 2026-11-12 este arquivo mora no núcleo: é o MESMO desempate do torneio
 * e da liga (a liga é um módulo à parte e não importa o torneio). O caminho
 * antigo, `modules/tournament/domain/tiebreak.js`, só reexporta.
 */

/** Rótulo traduzido na LEITURA (o catálogo de idioma chega depois do import). */
const rotulos = (mapa) => new Proxy(mapa, {
  get: (alvo, k) => (typeof alvo[k] === 'string' ? t(alvo[k]) : alvo[k]),
  set: () => false,
  deleteProperty: () => false,
  defineProperty: () => false,
});

export const TIEBREAK_CRITERIA = Object.freeze([
  {
    key: 'wins',
    label: tk('Mais vitórias'),
    help: tk('O critério básico: quem ganhou mais jogos. Quase sempre o primeiro.'),
  },
  {
    key: 'head_to_head',
    label: tk('Confronto direto'),
    help: tk('Entre os empatados, quem venceu mais jogos CONTRA os outros empatados. Com três ou mais, vale a mini-tabela só entre eles. Só vale quando todos os empatados já jogaram entre si. É o critério que a quadra cobra ("eu ganhei dele").'),
  },
  {
    key: 'balance',
    label: tk('Saldo de pontos'),
    help: tk('Pontos a favor menos pontos contra, em todos os jogos do grupo. Premia quem vence com folga — e pune quem perde feio.'),
  },
  {
    key: 'head_to_head_balance',
    label: tk('Saldo no confronto direto'),
    help: tk('O mesmo saldo, mas contando só os jogos entre os empatados.'),
  },
  {
    key: 'points_for',
    label: tk('Mais pontos a favor'),
    help: tk('Total de pontos marcados. Premia quem ataca; num formato de tempo, premia quem joga rápido.'),
  },
  {
    key: 'points_against',
    label: tk('Menos pontos sofridos'),
    help: tk('Total de pontos cedidos. O espelho do anterior: premia quem defende.'),
  },
  {
    key: 'win_rate',
    label: tk('Aproveitamento (%)'),
    help: tk('Vitórias divididas por jogos DISPUTADOS. Use quando alguém do grupo jogou menos (desistência, W.O., grupo interrompido) — aí o número absoluto de vitórias mente.'),
  },
  {
    key: 'balance_rate',
    label: tk('Saldo por partida'),
    help: tk('Saldo dividido por jogos disputados. Mesma ideia do aproveitamento, aplicada ao saldo.'),
  },
  {
    key: 'sets',
    label: tk('Saldo de games/sets'),
    help: tk('Games (ou sets) ganhos menos perdidos. Só muda alguma coisa em formato de mais de um game por jogo.'),
  },
].map(rotulos));

/** A ordem OFICIAL (USA Pickleball 12.C.4) — o padrão de quem não configurar. */
export const DEFAULT_TIEBREAK_ORDER = Object.freeze([
  'wins', 'head_to_head', 'balance', 'head_to_head_balance', 'points_for', 'points_against',
]);

/** Ordens prontas, para o organizador não ter que montar do zero. */
export const TIEBREAK_PRESETS = Object.freeze([
  {
    id: 'oficial',
    label: tk('Oficial (USA Pickleball)'),
    order: [...DEFAULT_TIEBREAK_ORDER],
    help: tk('A sequência do regulamento: vitórias, confronto direto, saldo geral, saldo no confronto direto e pontos. É o que um torneio sancionado usa.'),
  },
  {
    id: 'confronto_primeiro',
    label: tk('Confronto direto acima de tudo'),
    order: ['head_to_head', 'wins', 'balance', 'points_for', 'points_against'],
    help: tk('Quem ganhou do outro fica à frente, mesmo com uma vitória a menos no grupo. Costuma agradar em torneio pequeno, onde todo mundo assistiu a todos os jogos.'),
  },
  {
    id: 'aproveitamento',
    label: tk('Aproveitamento (grupos desiguais ou com desistência)'),
    order: ['win_rate', 'head_to_head', 'balance_rate', 'points_for'],
    help: tk('Compara por percentual em vez de número absoluto. É o certo quando os grupos têm tamanhos diferentes ou quando alguém abandonou no meio.'),
  },
  {
    id: 'saldo',
    label: tk('Saldo acima do confronto direto'),
    order: ['wins', 'balance', 'points_for', 'head_to_head', 'points_against'],
    help: tk('Premia quem venceu com folga. Era o comportamento da plataforma antes de o confronto direto existir; fica aqui para quem prefere assim.'),
  },
].map(rotulos));

/**
 * A ordem pronta (`TIEBREAK_PRESETS`) que é exatamente esta ordem, ou `null`
 * quando a organização montou a própria. Serve para a página DIZER qual regra
 * a organização escolheu ("Oficial (USA Pickleball)") em vez de um texto fixo.
 * Ordem vazia é a oficial (como em `normalizeTiebreakOrder`).
 */
export function tiebreakPresetOf(ordem) {
  const chave = normalizeTiebreakOrder(ordem).join('|');
  return TIEBREAK_PRESETS.find((p) => p.order.join('|') === chave) || null;
}

const num0 = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const perGame = (valor, jogos) => (jogos > 0 ? valor / jogos : 0);

/** Valor de um critério SIMPLES (os que não dependem do confronto direto). */
function valorSimples(chave, linha) {
  const jogos = num0(linha?.played);
  switch (chave) {
    case 'wins': return num0(linha?.wins);
    case 'balance': return balanceOf(linha);
    case 'points_for': return num0(linha?.points_for);
    case 'points_against': return -num0(linha?.points_against); // menos é melhor
    case 'win_rate': return perGame(num0(linha?.wins), jogos);
    case 'balance_rate': return perGame(balanceOf(linha), jogos);
    case 'sets': return num0(linha?.sets_won) - num0(linha?.sets_lost);
    default: return null; // critério de confronto direto, tratado à parte
  }
}

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** Saldo de pontos de uma linha de classificação. */
export function balanceOf(row) {
  return num(row?.points_for) - num(row?.points_against);
}

/**
 * Índice de confrontos diretos: para cada par de participantes, quantas
 * vitórias e quantos pontos cada um fez CONTRA o outro.
 *
 * @param {Array<object>} matches jogos já decididos do recorte
 * @param {{
 *   sideIds: (match: object, side: 'a'|'b') => string[],
 *   result: (match: object) => ({ winner: 'a'|'b'|null, pointsA: number, pointsB: number }|null),
 * }} adapters como ler um jogo (o formato varia entre torneio e dia de jogo)
 * @returns {Map<string, { wins: number, points_for: number, points_against: number, games: number }>}
 *   chave `"<id>|<oponente>"`; `games` = jogos decididos entre os dois.
 */
export function buildHeadToHead(matches, adapters) {
  const mapa = new Map();
  const somar = (id, oponente, venceu, pf, pa) => {
    const chave = `${id}|${oponente}`;
    const atual = mapa.get(chave) || { wins: 0, points_for: 0, points_against: 0, games: 0 };
    atual.games += 1;
    atual.wins += venceu ? 1 : 0;
    atual.points_for += pf;
    atual.points_against += pa;
    mapa.set(chave, atual);
  };

  (matches || []).forEach((m) => {
    const r = adapters.result(m);
    if (!r || !r.winner) return;
    const idsA = adapters.sideIds(m, 'a');
    const idsB = adapters.sideIds(m, 'b');
    if (idsA.length === 0 || idsB.length === 0) return;
    const pa = num(r.pointsA);
    const pb = num(r.pointsB);
    idsA.forEach((a) => idsB.forEach((b) => {
      somar(a, b, r.winner === 'a', pa, pb);
      somar(b, a, r.winner === 'b', pb, pa);
    }));
  });
  return mapa;
}

/**
 * Mini-tabela: soma, para cada id do recorte, só o que ele fez CONTRA os
 * outros ids do MESMO recorte.
 *
 * @returns {Map<string, { wins: number, balance: number, played: number }>}
 */
export function miniTable(ids, headToHead) {
  const saida = new Map();
  ids.forEach((id) => {
    let wins = 0;
    let balance = 0;
    let played = 0;
    ids.forEach((outro) => {
      if (outro === id) return;
      const h = headToHead.get(`${id}|${outro}`);
      if (!h) return;
      wins += h.wins;
      balance += h.points_for - h.points_against;
      played += 1;
    });
    saida.set(id, { wins, balance, played });
  });
  return saida;
}

/**
 * O confronto direto só vale quando o recorte está COMPLETO: cada par de
 * empatados já se enfrentou, e todos os pares o MESMO número de vezes.
 *
 * 🐞 (2026-12-13) Antes bastava UM jogo entre os empatados. Com o grupo em
 * andamento — ou no Americano, em que nem todo mundo fica do outro lado da
 * rede — quem ainda não tinha jogado contra os outros empatados entrava na
 * mini-tabela com zero vitórias e caía para baixo de quem tinha jogado,
 * mesmo com saldo muito melhor. Exemplo real do fuzz: A, B e C com 2
 * vitórias; A venceu B; C não enfrentou nenhum dos dois. Saía A (−5), C
 * (+15), B — C atrás de A por um jogo que não existiu. A USA Pickleball (Rule
 * 12.C.4.b) fala em "jogos vencidos ENTRE os empatados": com o recorte
 * incompleto, essa conta não compara iguais. O critério é PULADO e a decisão
 * cai no saldo geral; quando o recorte completar (todos jogarem entre si),
 * o confronto direto volta a valer sozinho.
 */
export function headToHeadComplete(ids, headToHead) {
  if (!headToHead || !Array.isArray(ids) || ids.length < 2) return false;
  let jogos = null;
  for (let i = 0; i < ids.length; i += 1) {
    for (let j = i + 1; j < ids.length; j += 1) {
      const n = Number(headToHead.get(`${ids[i]}|${ids[j]}`)?.games) || 0;
      if (n === 0) return false;
      if (jogos === null) jogos = n;
      else if (n !== jogos) return false;
    }
  }
  return true;
}

/**
 * Aplica a ORDEM escolhida, critério a critério.
 *
 * Toda vez que um critério parte o bloco, os sub-blocos recomeçam do PRIMEIRO
 * critério — comparados agora só entre quem sobrou. É o que faz "eu ganhei
 * dele" continuar valendo quando um terceiro sai da conversa, e termina sempre
 * porque cada sub-bloco é estritamente menor.
 *
 * Devolve também o MOTIVO de cada fronteira: `motivos[i]` é o critério que
 * pôs `linhas[i]` à frente de `linhas[i + 1]` (`'tie'` = empate absoluto,
 * mantido pela ordem de entrada). É o que a tela usa para explicar a posição.
 */
function desempatar(bloco, contexto, nivel) {
  if (bloco.length <= 1) return { linhas: bloco, motivos: [] };
  const { ordem } = contexto;

  for (let n = Math.max(0, nivel); n < ordem.length; n += 1) {
    const chave = ordem[n];
    const blocos = dividirPorCriterio(bloco, chave, contexto);
    if (blocos && blocos.length > 1) {
      const linhas = [];
      const motivos = [];
      blocos.forEach((sub, i) => {
        const r = desempatar(sub, contexto, 0);
        if (i > 0) motivos.push(chave);
        linhas.push(...r.linhas);
        motivos.push(...r.motivos);
      });
      return { linhas, motivos };
    }
  }
  return { linhas: bloco, motivos: bloco.slice(1).map(() => 'tie') };
}

/**
 * Divide o bloco por UM critério. `null` quando o critério não se aplica —
 * confronto direto entre quem não se enfrentou, por exemplo. Critério que não
 * se aplica é PULADO, nunca inventado.
 */
function dividirPorCriterio(bloco, chave, contexto) {
  const { headToHead, idOf } = contexto;

  if (chave === 'head_to_head' || chave === 'head_to_head_balance') {
    if (!headToHead) return null;
    const ids = bloco.map(idOf);
    if (!headToHeadComplete(ids, headToHead)) return null;
    const mini = miniTable(ids, headToHead);
    const campo = chave === 'head_to_head' ? 'wins' : 'balance';
    return agrupar(bloco, (r) => mini.get(idOf(r))?.[campo] || 0);
  }

  const amostra = valorSimples(chave, bloco[0]);
  if (amostra === null) return null; // critério desconhecido: ignorado
  return agrupar(bloco, (r) => valorSimples(chave, r));
}

/**
 * Normaliza a ordem pedida: só critérios conhecidos, sem repetição, e nunca
 * vazia (vazia ⇒ a oficial). Assim uma configuração antiga, um campo em
 * branco ou um critério removido no futuro nunca deixam a classificação sem
 * regra.
 */
export function normalizeTiebreakOrder(ordem) {
  const validas = new Set(TIEBREAK_CRITERIA.map((c) => c.key));
  const limpa = (Array.isArray(ordem) ? ordem : [])
    .map((k) => String(k || '').trim())
    .filter((k) => validas.has(k));
  const semRepetir = [...new Set(limpa)];
  return semRepetir.length > 0 ? semRepetir : [...DEFAULT_TIEBREAK_ORDER];
}

/**
 * Descreve a ordem em texto, para a tela mostrar como a classificação saiu.
 * `label` e `help` já saem TRADUZIDOS (no idioma de quem vê) — as constantes
 * guardam só a chave (`tk`), e quem desenhava `c.label` cru mostrava o
 * português em inglês e espanhol.
 */
export function describeTiebreakOrder(ordem) {
  const porChave = new Map(TIEBREAK_CRITERIA.map((c) => [c.key, c]));
  return normalizeTiebreakOrder(ordem).map((k, i) => {
    const c = porChave.get(k);
    return {
      position: i + 1,
      key: k,
      label: c ? t(c.label) : k,
      help: c?.help ? t(c.help) : '',
    };
  });
}

/** Agrupa em blocos por valor DECRESCENTE da chave (maior primeiro). */
function agrupar(linhas, chave) {
  const porValor = new Map();
  linhas.forEach((r) => {
    const v = chave(r);
    if (!porValor.has(v)) porValor.set(v, []);
    porValor.get(v).push(r);
  });
  return Array.from(porValor.keys())
    .sort((a, b) => b - a)
    .map((v) => porValor.get(v));
}

/**
 * Classifica aplicando os critérios oficiais na ordem.
 *
 * **Sem `headToHead`, o resultado é bit a bit o de antes** (vitórias → saldo →
 * pontos a favor → pontos sofridos): o confronto direto é um critério que se
 * ACRESCENTA, e quem não tem os jogos em mãos continua com a conta antiga.
 *
 * A ordem de entrada é preservada nos empates absolutos (classificação
 * estável), então dois participantes idênticos em tudo nunca trocam de lugar
 * entre duas leituras da mesma tela.
 *
 * @param {Array<object>} rows linhas com `{ wins, played, points_for, points_against }`
 * @param {{
 *   headToHead?: Map|null,
 *   idOf?: (row: object) => string,
 *   order?: string[]|null,
 * }} [options] `order` é a ORDEM DOS CRITÉRIOS escolhida pelo organizador;
 *   vazia ou ausente ⇒ a oficial.
 * @returns {Array<object>} as mesmas linhas, em ordem de classificação
 */
export function rankByOfficialCriteria(rows, options = {}) {
  return rankWithTiebreakReasons(rows, options).ranked;
}

/**
 * O mesmo `rankByOfficialCriteria`, com o MOTIVO de cada posição:
 * `reasons[i]` é o critério (chave de `TIEBREAK_CRITERIA`) que pôs
 * `ranked[i]` à frente de `ranked[i + 1]`, ou `'tie'` no empate absoluto.
 *
 * @returns {{ ranked: Array<object>, reasons: string[] }}
 */
export function rankWithTiebreakReasons(rows, options = {}) {
  const lista = Array.isArray(rows) ? rows.slice() : [];
  if (lista.length <= 1) return { ranked: lista, reasons: [] };
  const idOf = options.idOf || ((r) => String(r?.participant_id ?? r?.id ?? ''));
  const contexto = {
    headToHead: options.headToHead || null,
    idOf,
    ordem: normalizeTiebreakOrder(options.order),
  };

  // Estabilidade: a ordem de entrada decide os empates absolutos, então a
  // mesma tela aberta duas vezes mostra a mesma classificação.
  const ordemOriginal = new Map(lista.map((r, i) => [r, i]));
  const estabilizar = (bloco) => bloco
    .slice()
    .sort((a, b) => (ordemOriginal.get(a) ?? 0) - (ordemOriginal.get(b) ?? 0));

  const { linhas, motivos } = desempatar(estabilizar(lista), contexto, 0);
  return { ranked: linhas, reasons: motivos };
}

/**
 * As frases "por que fulano ficou à frente" de uma tabela já classificada.
 * Só as fronteiras entre quem EMPATOU no critério principal (mesmas
 * vitórias): é aí que a quadra pergunta "mas o meu saldo é melhor". Fronteira
 * decidida pelo primeiro critério da ordem não precisa de explicação.
 *
 * @param {Array<{ label?: string, tiebreak_next?: string|null }>} rows linhas na ordem da tabela
 * @param {{ order?: string[]|null, primary?: string|null }} [options] a ordem que
 *   valeu — o 1º critério não é explicado; `primary` troca esse critério (a
 *   liga ordena por pontos antes do desempate)
 * @returns {Array<{ above: object, below: object, key: string, label: string }>}
 */
export function explainTiebreaks(rows, options = {}) {
  const lista = Array.isArray(rows) ? rows : [];
  const primeiro = options.primary || normalizeTiebreakOrder(options.order)[0];
  const porChave = new Map(TIEBREAK_CRITERIA.map((c) => [c.key, c]));
  const saida = [];
  for (let i = 0; i < lista.length - 1; i += 1) {
    const key = lista[i]?.tiebreak_next;
    if (!key || key === primeiro) continue;
    const c = porChave.get(key);
    saida.push({
      above: lista[i],
      below: lista[i + 1],
      key,
      label: key === 'tie' ? t('empate em todos os critérios') : (c ? t(c.label) : key),
    });
  }
  return saida;
}
