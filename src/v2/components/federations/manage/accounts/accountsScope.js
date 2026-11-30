/**
 * O ESCOPO das contas: a mesma tela serve a federação, o clube-associação e o
 * evento.
 *
 * As abas (orçamento, lançamentos, prestação, extrato) recebem uma "entidade"
 * (`federation`): a federação como ela é, o clube no mesmo formato
 * (`clubAccountsEntity`, com `kind: 'club'`) ou o evento (`eventAccountsEntity`,
 * `kind: 'event'`, docs/59 §7). Só mudam três coisas, todas aqui: qual função
 * do servidor é chamada, quais consultas a ação invalida e em que pasta do
 * Storage o anexo é enviado. Nada de regra de conta — essa é a MESMA
 * (`functions/federationAccountsPolicy.js`, com a cópia em `domain/accounts`).
 */
import { useQueryClient } from '@tanstack/react-query';
import { accountsAction } from '@/modules/federations/services/accountsService';
import { useFederationMutation } from '@/modules/federations/hooks/useFederations';
import { clubAccountsAction } from '@/modules/clubs/services/clubAccountsService';
import { assocKeys } from '@/modules/clubs/hooks/useClubAssociation';
import { financeAction } from '@/modules/events/services/eventFinanceService';

export const isClubScope = (entity) => entity?.kind === 'club';
/** O evento: categorias próprias (`scope: 'event'`), função `eventFinance`, sem ano nem extrato. */
export const isEventScope = (entity) => entity?.kind === 'event';

/** A pasta do Storage de onde o servidor aceita o anexo novo. */
export const accountsFolder = (entity) => (isEventScope(entity) ? 'evento-contas' : isClubScope(entity) ? 'clube-contas' : 'federacao-contas');

const slugDe = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase();

/** O clube no formato que as abas das contas leem (nome, sigla para o nome do arquivo, sem módulos de agenda/acervo). */
export function clubAccountsEntity(club) {
  return { id: club?.id, kind: 'club', name: club?.name || '', acronym: slugDe(club?.name || club?.id || 'clube') || club?.id, modules: { accounts: true } };
}

/** O evento (`alvo` = `{ kind, id }` do financeiro) no formato das abas; `closed` = contas fechadas (nada muda). */
export function eventAccountsEntity(alvo, title, closed = false) {
  return { id: `${alvo?.kind}_${alvo?.id}`, kind: 'event', target: alvo, name: title || '', acronym: slugDe(title) || 'evento', closed: Boolean(closed), modules: { accounts: true } };
}

/** Chama a função do servidor do escopo. */
export function callAccounts(entity, payload) {
  if (isEventScope(entity)) {
    const { action, ...resto } = payload;
    return financeAction(action, { kind: entity.target.kind, id: entity.target.id, ...resto });
  }
  return isClubScope(entity)
    ? clubAccountsAction({ clubId: entity.id, ...payload })
    : accountsAction({ federationId: entity.id, ...payload });
}

/**
 * Mutação das contas. A federação segue com `useFederationMutation` (invalida a
 * árvore da federação); o clube soma a invalidação da árvore da associação, e o
 * evento a do financeiro dele.
 */
export function useAccountsMutation(entity, fn) {
  const qc = useQueryClient();
  return useFederationMutation(async (payload) => {
    try {
      return await fn(payload);
    } finally {
      if (isClubScope(entity)) qc.invalidateQueries({ queryKey: assocKeys.all(entity.id) });
      if (isEventScope(entity)) qc.invalidateQueries({ queryKey: ['eventFinance', entity.target.kind, entity.target.id] });
    }
  });
}
