/**
 * "Gerir evento" (docs/59 §8): quais abas quem chama vê. A organização vê
 * todas as que estão ligadas; o tesoureiro, o financeiro; quem é da EQUIPE
 * (docs/65 §4), a Equipe e as Tarefas (convidado, só a Equipe, onde responde
 * ao convite); quem só participa, nenhuma (a página pública é a dele).
 */

/** Os valores são contrato de link (o aviso ao administrador leva a `?aba=`). */
export const EVENT_MANAGE_TABS = Object.freeze(['painel', 'geral', 'datas', 'participantes', 'equipe', 'presenca', 'avisos', 'tarefas', 'administradores', 'financeiro', 'parceiros', 'local']);

/** As abas da operação do dia (flag `event_operations`, docs/59 §9; equipe, docs/65 §4; painel, §4.4). */
const OPS_TABS = ['painel', 'equipe', 'presenca', 'avisos', 'tarefas'];

/** Até quantos administradores extras um evento tem (cópia em `functions/eventManage.js`). */
export const EVENT_ADMINS_MAX = 10;

export function eventManageTabs(role, { adminsOn = false, financeOn = false, opsOn = false, partnersOn = false, venueOn = false } = {}) {
  if (role?.organizer === true) {
    return EVENT_MANAGE_TABS.filter((a) => (a !== 'administradores' || adminsOn) && (a !== 'financeiro' || financeOn) && (a !== 'parceiros' || partnersOn) && (a !== 'local' || venueOn) && (!OPS_TABS.includes(a) || opsOn));
  }
  const abas = [];
  if (opsOn && role?.staff === 'active') abas.push('equipe', 'tarefas');
  else if (opsOn && role?.staff === 'invited') abas.push('equipe');
  // A função que libera a presença (docs/65 §8.4); o financeiro vem como tesoureiro.
  if (opsOn && role?.staff === 'active' && (role?.grants || []).includes('checkin')) abas.push('presenca');
  if (role?.treasurer === true && financeOn) abas.push('financeiro');
  return abas;
}

/**
 * Com a flag `event_games` (docs/59 §12) a aba "Datas" vira "Jogos": o mesmo
 * lugar, agora com os dias de jogo e as modalidades do torneio do evento.
 */
export function eventManageTabsWithGames(role, opcoes = {}) {
  const abas = eventManageTabs(role, opcoes);
  return opcoes.gamesOn ? abas.map((a) => (a === 'datas' ? 'jogos' : a)) : abas;
}

/**
 * A aba pedida na URL. `?aba=datas` e `?aba=jogos` são o MESMO lugar: os
 * links antigos (duplicar, avisos) seguem chegando com a flag ligada ou não.
 */
export function resolveManageTab(pedida, abas) {
  const alias = { datas: 'jogos', jogos: 'datas' };
  if (abas.includes(pedida)) return pedida;
  if (alias[pedida] && abas.includes(alias[pedida])) return alias[pedida];
  return abas[0];
}
