/**
 * Identificadores das seções colapsáveis do dia de jogo.
 *
 * São a CHAVE da preferência de recolhido/aberto de cada pessoa
 * (`core/lib/collapsePreference`), então precisam ser estáveis: mudar um valor
 * daqui faz todo mundo perder o que tinha guardado para aquela seção.
 *
 * De propósito NÃO carregam o id do dia de jogo: a preferência é do TIPO de
 * seção. Quem recolhe "Participantes" quer encontrá-lo recolhido no próximo dia
 * de jogo também, e não recolher de novo a cada dia.
 */
export const GAME_DAY_SECTION = Object.freeze({
  /* Configurações do dia — IGUAIS em toda origem (atleta, arena e clube),
     porque o cartão é montado dentro do `GameDayModule`. */
  SETTINGS: 'gameday:settings',
  /* Controle de linhas por câmera (flag `line_control`), também do `GameDayModule`. */
  LINE_CONTROL: 'gameday:line-control',
  /* Sugerir duplas (flag `format_planner`, docs/61 §13), também do `GameDayModule`. */
  PAIRS: 'gameday:pairs',
  /* Mural do dia de jogo (flag `event_wall`, docs/59 §3), também do `GameDayModule`. */
  WALL: 'gameday:wall',
  /* Convite por link do dia de jogo do atleta (flag `event_invite_links`, docs/59 §4). */
  INVITE_LINK: 'gameday:invite-link',
  /* Financeiro do dia de jogo do atleta (flag `event_finance`, docs/59 §6). */
  FINANCE: 'gameday:finance',

  /* Dia de jogo do atleta — grade (Americano, Mexicano, Rei da Quadra) */
  PARTICIPANTS: 'gameday:participants',
  GAMES: 'gameday:games',
  DAILY_RANKING: 'gameday:daily-ranking',
  PLATFORM_RANKING: 'gameday:platform-ranking',
  /* `ADMINS: 'gameday:admins'` foi APOSENTADO: o cartão "Organização" deixou
     de existir por si e virou uma seção dentro de `SETTINGS`. Manter o id aqui
     sem ninguém usá-lo é convidar alguém a criar um segundo cartão de
     organização — que foi exatamente como "quem organiza as partidas" chegou a
     existir em dois lugares ao mesmo tempo. */

  /* Dia de jogo do atleta — formato Play (open play) */
  PLAY_PARTICIPANTS: 'gameday:play:participants',
  PLAY_COURTS: 'gameday:play:courts',
  PLAY_ORDER: 'gameday:play:order',
  PLAY_ME: 'gameday:play:me',
  PLAY_GROUPS: 'gameday:play:groups',

  /* Dia de jogo do atleta — AMERICANO APRIMORADO (partida a partida, com placar) */
  AL_PARTICIPANTS: 'gameday:al:participants',
  AL_COURTS: 'gameday:al:courts',
  AL_ORDER: 'gameday:al:order',
  AL_COMPLETED: 'gameday:al:completed',
  AL_PROGRESS: 'gameday:al:progress',

  /* Dia de jogo do clube (data de evento) */
  CLUB_PARTICIPANTS: 'club-gameday:participants',
  CLUB_GAMES: 'club-gameday:games',
  CLUB_DAILY_RANKING: 'club-gameday:daily-ranking',
});
