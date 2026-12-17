/**
 * O FOCO da aba Inscrições (`?foco=`): a lista abre filtrada no que pede ação.
 * É para onde o "Resolver" do Painel leva (docs/65 §1) — antes ele abria a aba
 * com todas as modalidades recolhidas e nada apontava a inscrição pendente.
 * Os ids são contrato de link: nunca renomeie.
 */
import { REGISTRATION_STATUS } from './constants';
import { tk } from '@/core/i18n';
import { isActiveRegistration } from './checkin';

export const REG_FOCUS = {
  pagamento: { status: REGISTRATION_STATUS.PENDING_PAYMENT, label: tk('Aguardando pagamento'), empty: tk('Nenhuma inscrição aguardando pagamento agora.') },
  espera: { status: REGISTRATION_STATUS.WAITLIST, label: tk('Lista de espera'), empty: tk('Ninguém na lista de espera agora.') },
  // Confirmada pelo comprovante que a organização ainda não conferiu (sacola, docs/64 §8).
  comprovante: { match: (r) => r.bag_provisional === true && isActiveRegistration(r), label: tk('Comprovante a verificar'), empty: tk('Nenhum comprovante a verificar agora.') },
};

/** O foco válido, ou `null` (valor desconhecido no endereço vale "todas"). */
export const regFocusOf = (foco) => (Object.hasOwn(REG_FOCUS, foco || '') ? foco : null);

/** As inscrições do foco (todas sem foco). */
export function focusRegistrations(registrations = [], foco) {
  const f = regFocusOf(foco);
  if (!f) return registrations;
  const { match, status } = REG_FOCUS[f];
  return registrations.filter((r) => (match ? match(r) : r.status === status));
}

/** Quantas inscrições há em cada foco: `{ pagamento, espera, comprovante }`. */
export function focusCounts(registrations = []) {
  return Object.fromEntries(Object.keys(REG_FOCUS).map((f) => [f, focusRegistrations(registrations, f).length]));
}
