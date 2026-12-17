/**
 * As ferramentas de organização servem ao evento E ao torneio (docs/65 §10).
 * No torneio elas dizem "torneio" onde o evento diz "evento": quem monta a
 * gestão do torneio envolve as abas em `<ToolKindContext.Provider value="tournament">`
 * e cada texto passa por `tt` (de `useToolText`). Os dois textos estão nos
 * catálogos (guarda em `toolKind.test.js`).
 */
import { createContext, useContext } from 'react';
import { t } from '@/core/i18n';
import { TEAM_GRANTS } from '@/modules/events/domain/eventTeam';

export const ToolKindContext = createContext('event');

/** "evento" vira "torneio" (masculinos em português, nos dois); a variável `{evento}` fica. */
export const textoDoTorneio = (s) => String(s)
  .replace(/(?<!\{)\bEvento/g, 'Torneio')
  .replace(/(?<!\{)\bevento/g, 'torneio')
  .replace('página do torneio e do torneio', 'página do torneio');

/** `tt(chave, vars)`: o `t` de sempre, com o texto do torneio quando a gestão é de um torneio. */
export function useToolText() {
  const torneio = useContext(ToolKindContext) === 'tournament';
  return (chave, vars) => t(torneio && chave ? textoDoTorneio(chave) : chave, vars);
}

export const useToolKind = () => useContext(ToolKindContext);

/**
 * O que uma função da equipe pode liberar. No torneio só "tarefas": a presença
 * é o check-in das inscrições e o tesoureiro se nomeia no Financeiro.
 */
export const grantsFor = (kind) => (kind === 'tournament' ? TEAM_GRANTS.filter((g) => g === 'tasks') : TEAM_GRANTS);
