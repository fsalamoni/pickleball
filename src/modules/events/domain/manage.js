/**
 * "Gerir evento" (docs/59 §8): quais abas quem chama vê. A organização vê
 * todas as que estão ligadas; o tesoureiro, só o financeiro; quem só
 * participa, nenhuma (a página pública é a dele).
 */

/** Os valores são contrato de link (o aviso ao administrador leva a `?aba=`). */
export const EVENT_MANAGE_TABS = Object.freeze(['geral', 'datas', 'participantes', 'administradores', 'financeiro']);

/** Até quantos administradores extras um evento tem (cópia em `functions/eventManage.js`). */
export const EVENT_ADMINS_MAX = 10;

export function eventManageTabs(role, { adminsOn = false, financeOn = false } = {}) {
  if (role?.organizer === true) {
    return EVENT_MANAGE_TABS.filter((a) => (a !== 'administradores' || adminsOn) && (a !== 'financeiro' || financeOn));
  }
  return role?.treasurer === true && financeOn ? ['financeiro'] : [];
}
