/**
 * TRANSFERIR UMA INSCRIÇÃO PARA OUTRA MODALIDADE DO MESMO TORNEIO (docs/26
 * §23). Só a organização transfere, na aba Inscrições da gestão. Puro: a tela
 * usa para mostrar, modalidade por modalidade, o que impede e o que avisar; o
 * serviço (`transferRegistration`) refaz a MESMA conta com o banco relido
 * antes de gravar.
 *
 * O que a transferência faz: troca `modality_id`, zera o cabeça de chave
 * (`seed`) e, com a modalidade de destino lotada, põe a inscrição na lista de
 * espera. Nada mais muda: os jogadores, o contato, as respostas e o pagamento
 * seguem os mesmos (com a sacola ligada, o servidor recalcula o valor).
 */
import { t, fmtMoeda } from '@/core/i18n';
import { sportOf } from '@/core/domain/sports';
import { MODALITY_FORMAT, MODALITY_FORMAT_LABELS, REGISTRATION_STATUS } from './constants.js';
import { countOccupiedRegistrations, isRegistrationCapacityReached } from './capacity.js';
import { isModalityClosed } from './modalityMinimum.js';
import { isTeamModality } from './tournamentTiebreak.js';
import { genderRegistrationErrors, registrationLevelGaps } from './eligibility.js';
import { ageCategoryOf } from './tournamentLists.js';

const FORA = new Set([REGISTRATION_STATUS.CANCELLED, REGISTRATION_STATUS.WITHDRAWN]);

/** As contas de uma inscrição (jogadores e, na equipe, o elenco). */
export function registrationUids(reg = {}) {
  const uids = [reg.user_id, reg.player_a_user_id, reg.player_b_user_id, ...(reg.member_uids || []),
    ...(reg.members || []).map((m) => m?.user_id)];
  return [...new Set(uids.filter(Boolean))];
}

const ladoDaPartida = (m) => [...(m.side_a_ids || []), ...(m.side_b_ids || [])];
const formatoDe = (m) => (isTeamModality(m) ? 'team' : m?.format === MODALITY_FORMAT.DOUBLES ? 'doubles' : 'singles');
const nomeDoFormato = (m) => (formatoDe(m) === 'team' ? t('Equipes') : MODALITY_FORMAT_LABELS[m?.format] || m?.format || '');
const reais = (c) => fmtMoeda((Number(c) || 0) / 100);

/**
 * O que acontece ao levar `reg` (hoje em `from`) para `to`.
 *
 * @param {object} reg a inscrição
 * @param {object} from a modalidade atual
 * @param {object} to a modalidade de destino
 * @param {{ registrations?: object[], matches?: object[], groups?: object[], bagOn?: boolean }} ctx
 *   `registrations`: as do torneio (ou ao menos as de `to`); `matches`: os jogos
 *   do torneio (ou ao menos os de `from` e `to`); `groups`: os grupos gravados
 *   de `from` (`tournament_groups`); `bagOn`: a sacola cobra este torneio.
 * @returns {{ blocked: string[], warnings: string[], status: string }}
 *   `blocked` vazio = pode transferir; `status` = como a inscrição fica.
 */
export function checkTransfer(reg, from, to, { registrations = [], matches = [], groups = [], bagOn = false } = {}) {
  const blocked = [];
  const warnings = [];
  let status = reg?.status || REGISTRATION_STATUS.CONFIRMED;
  if (!reg || !from || !to) return { blocked: [t('Inscrição ou modalidade não encontrada.')], warnings, status };
  if (to.id === from.id) blocked.push(t('A inscrição já está nesta modalidade.'));
  if (to.tournament_id && reg.tournament_id && to.tournament_id !== reg.tournament_id) blocked.push(t('A modalidade é de outro torneio.'));
  if (FORA.has(reg.status)) blocked.push(t('Inscrição cancelada não é transferida: faça uma inscrição nova na outra modalidade.'));
  if (isModalityClosed(to)) blocked.push(t('{nome} foi cancelada ou juntada com outra e não recebe inscrições.', { nome: to.name || '' }));
  if (formatoDe(to) !== formatoDe(from)) {
    blocked.push(t('Formato diferente ({de} para {para}): a inscrição não cabe na outra modalidade.', { de: nomeDoFormato(from), para: nomeDoFormato(to) }));
  }
  if (sportOf(to) !== sportOf(from)) blocked.push(t('A outra modalidade é de outro esporte.'));

  // Já está nos jogos ou num grupo sorteado da modalidade de origem: sair
  // dali deixaria a chave com um buraco. Refaz-se o sorteio primeiro.
  const nosJogos = matches.some((m) => m.modality_id === from.id && ladoDaPartida(m).includes(reg.id));
  const noGrupo = groups.some((g) => (g.modality_id ?? from.id) === from.id && (g.participants || []).includes(reg.id));
  if (nosJogos || noGrupo) {
    blocked.push(t('Ela já está nos jogos sorteados de {nome}. Refaça o sorteio dessa modalidade sem ela antes de transferir.', { nome: from.name || '' }));
  }

  const destino = registrations.filter((r) => r.modality_id === to.id && r.id !== reg.id);
  const ativasNoDestino = destino.filter((r) => !FORA.has(r.status));
  const repetidos = registrationUids(reg).filter((uid) => ativasNoDestino.some((r) => registrationUids(r).includes(uid)));
  if (repetidos.length > 0) blocked.push(t('Um dos jogadores já tem inscrição em {nome}.', { nome: to.name || '' }));

  if (formatoDe(to) !== 'team') {
    const genero = genderRegistrationErrors(to, {
      aGender: reg.player_a_competition_gender || null,
      bGender: reg.player_b_competition_gender || null,
      isDoubles: to.format === MODALITY_FORMAT.DOUBLES,
    });
    blocked.push(...genero);
  }

  // Avisos: o que muda, para a organização decidir de olhos abertos.
  const lotada = isRegistrationCapacityReached(countOccupiedRegistrations(destino), to.max_entries);
  if (status === REGISTRATION_STATUS.WAITLIST) {
    warnings.push(t('Ela segue na lista de espera de {nome}: promova lá quando houver vaga.', { nome: to.name || '' }));
  } else if (lotada) {
    status = REGISTRATION_STATUS.WAITLIST;
    warnings.push(t('{nome} está lotada: a inscrição entra na lista de espera.', { nome: to.name || '' }));
  }
  if (matches.some((m) => m.modality_id === to.id)) {
    warnings.push(t('{nome} já tem jogos sorteados: a inscrição fica fora dos jogos até você refazer o sorteio.', { nome: to.name || '' }));
  }
  if (bagOn) {
    warnings.push(t('A sacola recalcula sozinha o valor de quem joga; o que já foi pago continua valendo.'));
  } else if ((Number(to.entry_fee_cents) || 0) !== (Number(from.entry_fee_cents) || 0)) {
    warnings.push(t('O valor da inscrição muda de {de} para {para}: confira o pagamento.', { de: reais(from.entry_fee_cents), para: reais(to.entry_fee_cents) }));
  }
  const idade = ageCategoryOf(to);
  if ((idade.min != null || idade.max != null) && idade.label !== ageCategoryOf(from).label) {
    warnings.push(t('{nome} é da faixa {faixa}: confira a idade dos jogadores.', { nome: to.name || '', faixa: idade.label }));
  }
  for (const g of registrationLevelGaps(to, reg)) {
    const nome = g.name || t('Jogador {lado}', { lado: g.slot.toUpperCase() });
    warnings.push(g.side === 'up'
      ? t('{nome} joga acima do nível registrado ({nivel}) — é permitido.', { nome, nivel: g.player })
      : t('Exceção à regra: {nome} joga abaixo do nível registrado ({nivel}).', { nome, nivel: g.player }));
  }
  return { blocked, warnings, status };
}
