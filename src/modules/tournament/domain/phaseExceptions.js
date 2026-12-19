/**
 * EXCEÇÕES À REGRA de uma fase — a fonte única (docs/61).
 *
 * Duas famílias:
 *  1. GRAVADAS por quem organiza em `stages[i].exceptions[]`: o jogo de
 *     complemento do Americano (`americanoExceptions.js`) e a DESISTÊNCIA no
 *     meio de pontos corridos / grupos (este arquivo).
 *  2. DE CONTEXTO: o que a plataforma já fazia sozinha quando o número não
 *     fecha (grupos de tamanhos diferentes, grupo de 3 com ida e volta,
 *     repescagem, folga no suíço e no Mexicano). Nada é gravado: o selo sai
 *     da configuração da fase e do tamanho das tabelas.
 *
 * Desistência (regra da USA Pickleball 12.C.4.a / 12.C.4.a): quem desiste,
 * se retira ou leva W.O. num round robin não conta na classificação — os
 * resultados dele saem da tabela de todos e ele não avança. Os jogos que
 * aconteceram seguem valendo no rating. Quem organiza escolhe:
 *  - `remove_results` (padrão, a regra): os jogos dele não contam para ninguém;
 *  - `keep_played`: os jogos já disputados valem para os adversários.
 * Nos dois modos quem desistiu sai da tabela e não avança, e os jogos que
 * faltavam viram W.O. para o adversário (o jogo entre dois que desistiram é
 * apagado: nunca aconteceu e ninguém vai jogá-lo).
 *
 * PURO. Sem React, sem Firebase.
 */
import { t, tk, fmtLista } from '@/core/i18n';
import {
  EXCEPTION_KIND,
  WITHDRAWAL_MODE,
  WITHDRAWAL_STAGE_TYPES,
  americanoComplementOf,
  complementApplies,
  complementSkip,
  consolationOf,
  describeAmericanoComplement,
  describeConsolation,
  exceptionsForType,
  idsDoLado,
  lateArrivalOf,
  normalizeExceptions,
  substitutesOf,
} from './americanoExceptions.js';
import { CROSS_GROUP_METHOD, CROSS_GROUP_METHOD_LABELS } from './crossGroup.js';
import { isActiveRegistration } from './checkin.js';
import { MATCH_STATUS, REGISTRATION_STATUS, TOURNAMENT_STAGE_TYPE } from './constants.js';

export const WITHDRAWAL_MODE_LABELS = Object.freeze({
  [WITHDRAWAL_MODE.REMOVE_RESULTS]: tk('Tirar os jogos de quem desistiu da classificação (regra da USA Pickleball)'),
  [WITHDRAWAL_MODE.KEEP_PLAYED]: tk('Manter os jogos já disputados'),
  [WITHDRAWAL_MODE.SUBSTITUTE]: tk('Substituto nos jogos que faltam (não pontua)'),
});

const decidido = (m) => m?.status === MATCH_STATUS.FINISHED || m?.status === MATCH_STATUS.WALKOVER;
const idsDoJogo = (m) => [...idsDoLado(m, 'a'), ...idsDoLado(m, 'b')];
const INATIVAS = new Set([REGISTRATION_STATUS.CANCELLED, REGISTRATION_STATUS.WITHDRAWN]);

/** A exceção de desistência da fase (pontos corridos / grupos); senão `null`. */
export function withdrawalOf(phase) {
  if (!phase || !WITHDRAWAL_STAGE_TYPES.includes(phase.type)) return null;
  return exceptionsForType(phase.type, phase.exceptions).find((e) => e.kind === EXCEPTION_KIND.WITHDRAWAL) || null;
}

/**
 * As opções de classificação que as exceções da fase pedem — o que a tabela,
 * a prévia do avanço e o avanço passam a `rankEntrantsInGroup`.
 */
export function phaseExceptionOptions(phase) {
  return {
    complementCount: americanoComplementOf(phase)?.count,
    withdrawal: withdrawalOf(phase),
  };
}

/**
 * Desistência na regra da USA Pickleball: todo jogo com quem desistiu sai da
 * conta de TODOS os que jogaram nele. `null` quando não há o que tirar.
 */
export function withdrawalSkip(matches, withdrawal) {
  if (!withdrawal || withdrawal.mode !== WITHDRAWAL_MODE.REMOVE_RESULTS) return null;
  const saiu = new Set(withdrawal.entrants.map(String));
  const fora = new Set((matches || []).filter((m) => idsDoJogo(m).some((id) => saiu.has(id))));
  if (fora.size === 0) return null;
  return (m) => fora.has(m);
}

/**
 * O "este jogo não conta para este atleta" de TODAS as exceções da fase, num
 * só. `options` é a saída de `phaseExceptionOptions`.
 */
export function phaseSkip(matches, scoringConfig, options = {}) {
  const regras = [
    complementSkip(matches, scoringConfig, options.complementCount),
    withdrawalSkip(matches, options.withdrawal),
    substituteSkip(matches),
  ].filter(Boolean);
  if (regras.length === 0) return null;
  if (regras.length === 1) return regras[0];
  return (m, id) => regras.some((r) => r(m, id));
}

/**
 * Substituto não pontua: o jogo em que ele entrou no lugar de quem desistiu
 * não conta na classificação DELE (vale para os outros três). Lido do próprio
 * jogo, então vale mesmo depois de a exceção ser retirada da fase.
 */
export function substituteSkip(matches) {
  const pular = new Map();
  (matches || []).forEach((m) => {
    const ins = substitutesOf(m).map((s) => s.in);
    if (ins.length > 0) pular.set(m, new Set(ins));
  });
  if (pular.size === 0) return null;
  return (m, id) => Boolean(pular.get(m)?.has(String(id)));
}

/**
 * Americano: quem entra no lugar de quem saiu (desistiu ou ainda não chegou),
 * jogo a jogo. O substituto é qualquer atleta da fase — ou uma inscrição
 * reserva, que não está em jogo nenhum —, fora deste jogo e fora de quem saiu.
 * Preferência, nesta ordem: quem não joga naquela rodada (em grupo nenhum),
 * quem é do mesmo grupo, quem menos substituiu até ali, quem tem menos jogos
 * na fase, e o id (a escolha é estável). Num grupo de 4 todos jogam toda
 * rodada: o substituto vem de outro grupo ou da reserva.
 *
 * @param {object[]} matches jogos da fase
 * @param {string[]} outIds quem saiu
 * @param {Record<string, string>} [chosen] escolha de quem organiza, por `${matchId}:${saiu}`
 * @param {{ fromRound?: Record<string, number>|null, reserves?: string[] }} [opts]
 *   `fromRound`: chegada atrasada — por id, a rodada em que a pessoa chega;
 *   só os jogos ANTES dela recebem substituto. Sem ele, todos os que faltam.
 * @returns {Array<{ key: string, matchId: string, round: number, group: string|null, out: string, in: string|null, options: string[] }>}
 */
export function planSubstitutes(matches, outIds, chosen = {}, { fromRound = null, reserves = [] } = {}) {
  const saiu = new Set((outIds || []).map(String));
  const lista = matches || [];
  const grupoDe = new Map();
  const jogosDe = new Map();
  const ocupados = new Map();
  lista.forEach((m) => {
    const round = Number(m?.round) || 0;
    if (!ocupados.has(round)) ocupados.set(round, new Set());
    idsDoJogo(m).forEach((id) => {
      if (!grupoDe.has(id)) grupoDe.set(id, m?.group || '');
      jogosDe.set(id, (jogosDe.get(id) || 0) + 1);
      ocupados.get(round).add(id);
    });
  });
  (reserves || []).map(String).forEach((id) => { if (!grupoDe.has(id)) grupoDe.set(id, null); });
  const antesDaChegada = (m, id) => !fromRound || (Number(m?.round) || 0) < (Number(fromRound[id]) || 0);
  const substituicoes = new Map();

  const out = [];
  lista
    .filter((m) => m?.id && !decidido(m) && idsDoJogo(m).some((id) => saiu.has(id) && antesDaChegada(m, id)))
    .sort((a, b) => (Number(a.round) || 0) - (Number(b.round) || 0) || String(a.id).localeCompare(String(b.id)))
    .forEach((m) => {
      const g = m.group || '';
      const naRodada = ocupados.get(Number(m.round) || 0) || new Set();
      const usados = new Set(idsDoJogo(m));
      idsDoJogo(m).filter((id) => saiu.has(id) && antesDaChegada(m, id)).forEach((quem) => {
        const options = [...grupoDe.keys()]
          .filter((id) => !saiu.has(id) && !usados.has(id))
          .sort((x, y) => (
            Number(naRodada.has(x)) - Number(naRodada.has(y))
            || Number(grupoDe.get(x) !== g) - Number(grupoDe.get(y) !== g)
            || (substituicoes.get(x) || 0) - (substituicoes.get(y) || 0)
            || (jogosDe.get(x) || 0) - (jogosDe.get(y) || 0)
            || x.localeCompare(y)
          ));
        const key = `${m.id}:${quem}`;
        const pedido = chosen?.[key] ? String(chosen[key]) : null;
        const entra = pedido && options.includes(pedido) ? pedido : (options[0] || null);
        if (entra) {
          usados.add(entra);
          naRodada.add(entra);
          substituicoes.set(entra, (substituicoes.get(entra) || 0) + 1);
        }
        out.push({ key, matchId: m.id, round: Number(m.round) || 0, group: m.group || null, out: quem, in: entra, options });
      });
    });
  return out;
}

/** Os lados do jogo com os substitutos no lugar de quem saiu. */
export function sidesWithSubstitutes(m, subs) {
  const troca = new Map((subs || []).filter((s) => s.in).map((s) => [s.out, s.in]));
  const lado = (l) => idsDoLado(m, l).map((id) => troca.get(id) || id);
  return {
    side_a_ids: lado('a'),
    side_b_ids: lado('b'),
    substitutes: [...substitutesOf(m), ...(subs || []).filter((s) => s.in)
      .map((s) => ({ out: s.out, in: s.in, ...(s.late ? { late: true } : {}) }))],
  };
}

/** Tira da tabela quem desistiu (pelo id ou por qualquer membro). */
export function withoutWithdrawn(entrants, withdrawal) {
  if (!withdrawal) return entrants || [];
  const saiu = new Set(withdrawal.entrants.map(String));
  return (entrants || []).filter((e) => (
    !saiu.has(String(e?.id)) && !(e?.members || []).some((id) => saiu.has(String(id)))
  ));
}

/**
 * Quem está nos jogos da fase com a inscrição cancelada ou em desistência —
 * os candidatos à exceção, com quantos jogos ainda faltavam a cada um.
 *
 * @returns {Array<{ id: string, pending: number, played: number }>}
 */
export function withdrawalCandidates(matches, registrations) {
  const inativas = new Set((registrations || [])
    .filter((r) => INATIVAS.has(r?.status)).map((r) => String(r.id)));
  const porId = new Map();
  (matches || []).forEach((m) => {
    idsDoJogo(m).forEach((id) => {
      if (!inativas.has(id)) return;
      const c = porId.get(id) || { id, pending: 0, played: 0 };
      if (decidido(m)) c.played += 1; else c.pending += 1;
      porId.set(id, c);
    });
  });
  return [...porId.values()];
}

/**
 * O que acontece com os jogos que faltavam: W.O. para o lado que ficou; o
 * jogo entre dois que desistiram é apagado.
 *
 * @returns {{ walkovers: Array<{ id: string, side: 'a'|'b' }>, drop: string[] }}
 */
export function planWithdrawal(matches, entrantIds) {
  const saiu = new Set((entrantIds || []).map(String));
  const walkovers = [];
  const drop = [];
  (matches || []).forEach((m) => {
    if (decidido(m) || !m?.id) return;
    const aSaiu = idsDoLado(m, 'a').some((id) => saiu.has(id));
    const bSaiu = idsDoLado(m, 'b').some((id) => saiu.has(id));
    if (aSaiu && bSaiu) drop.push(m.id);
    else if (aSaiu) walkovers.push({ id: m.id, side: 'b' });
    else if (bSaiu) walkovers.push({ id: m.id, side: 'a' });
  });
  return { walkovers, drop };
}

/** As fases com a desistência gravada (ou tirada, com `null`). */
export function stagesWithWithdrawal(stages, stageIndex, exception) {
  return (Array.isArray(stages) ? stages : []).map((s, i) => {
    if (i !== stageIndex) return s;
    const outras = normalizeExceptions(s?.exceptions).filter((e) => e.kind !== EXCEPTION_KIND.WITHDRAWAL);
    const nova = exception
      ? normalizeExceptions([{ ...exception, kind: EXCEPTION_KIND.WITHDRAWAL }])[0]
      : null;
    const lista = nova ? [...outras, nova] : outras;
    const { exceptions: _antigo, ...resto } = s || {};
    return lista.length > 0 ? { ...resto, exceptions: lista } : resto;
  });
}

/**
 * Inscrições ativas da modalidade que não estão em jogo nenhum da fase — a
 * reserva, que pode entrar como substituto.
 */
export function reserveIds(matches, registrations) {
  const emJogo = new Set((matches || []).flatMap(idsDoJogo));
  return (registrations || [])
    .filter((r) => r?.id && isActiveRegistration(r) && !emJogo.has(String(r.id)))
    .map((r) => String(r.id));
}

/**
 * O jogo como era antes das substituições de chegada atrasada — só nos jogos
 * por jogar (o que já aconteceu é resultado e não volta).
 */
function semAtraso(m) {
  const tardias = substitutesOf(m).filter((s) => s.late);
  if (decidido(m) || tardias.length === 0) return m;
  const volta = new Map(tardias.map((s) => [s.in, s.out]));
  const lado = (l) => idsDoLado(m, l).map((id) => volta.get(id) || id);
  return {
    ...m,
    side_a_ids: lado('a'),
    side_b_ids: lado('b'),
    substitutes: substitutesOf(m).filter((s) => !s.late),
  };
}

/**
 * CHEGADA ATRASADA no Americano (docs/61 §7.2): os jogos a regravar para que
 * quem chega na rodada X tenha substituto em todo jogo por jogar ANTES dela.
 * Refaz do zero: as substituições de atraso que ainda não foram jogadas
 * voltam ao dono e são planejadas de novo (mudar a rodada ou tirar alguém
 * da lista devolve os jogos a ele). Sem `entrants`, só devolve.
 *
 * @param {object[]} matches jogos da fase
 * @param {Array<{ id: string, from_round: number }>} entrants
 * @param {Record<string, string>} [chosen] escolha de quem organiza (ver `planSubstitutes`)
 * @param {string[]} [reserves] inscrições que podem substituir sem estar na fase
 * @returns {{ trocas: Array<object>, updates: Array<{ matchId: string, side_a_ids: string[], side_b_ids: string[], substitutes: object[] }> }}
 */
export function planLateArrival(matches, entrants = [], chosen = {}, reserves = []) {
  const base = (matches || []).map(semAtraso);
  const fromRound = Object.fromEntries((entrants || []).map((e) => [String(e.id), Number(e.from_round) || 0]));
  const trocas = Object.keys(fromRound).length
    ? planSubstitutes(base, Object.keys(fromRound), chosen, { fromRound, reserves })
    : [];
  const porJogo = new Map();
  trocas.filter((s) => s.in).forEach((s) => porJogo.set(s.matchId, [...(porJogo.get(s.matchId) || []), { ...s, late: true }]));
  const updates = [];
  base.forEach((m, i) => {
    const novo = porJogo.has(m.id) ? { ...m, ...sidesWithSubstitutes(m, porJogo.get(m.id)) } : m;
    const antes = matches[i];
    const mesmo = JSON.stringify([idsDoLado(antes, 'a'), idsDoLado(antes, 'b'), substitutesOf(antes)])
      === JSON.stringify([idsDoLado(novo, 'a'), idsDoLado(novo, 'b'), substitutesOf(novo)]);
    if (!mesmo && m.id) {
      updates.push({
        matchId: m.id,
        side_a_ids: idsDoLado(novo, 'a'),
        side_b_ids: idsDoLado(novo, 'b'),
        substitutes: substitutesOf(novo),
      });
    }
  });
  return { trocas, updates };
}

/** As fases com a chegada atrasada gravada (ou tirada, com `null`). */
export function stagesWithLateArrival(stages, stageIndex, exception) {
  return (Array.isArray(stages) ? stages : []).map((s, i) => {
    if (i !== stageIndex) return s;
    const outras = normalizeExceptions(s?.exceptions).filter((e) => e.kind !== EXCEPTION_KIND.LATE_ARRIVAL);
    const nova = exception
      ? normalizeExceptions([{ ...exception, kind: EXCEPTION_KIND.LATE_ARRIVAL }])[0]
      : null;
    const lista = nova ? [...outras, nova] : outras;
    const { exceptions: _antigo, ...resto } = s || {};
    return lista.length > 0 ? { ...resto, exceptions: lista } : resto;
  });
}

/** O texto da chegada atrasada — o mesmo na aba de sorteio, na tabela e no papel. */
export function describeLateArrival(exception, nameOf = (id) => id) {
  if (!exception) return null;
  const quem = fmtLista(exception.entrants.map((e) => t('{nome} (a partir da rodada {r})', {
    nome: nameOf(e.id) || e.id, r: e.from_round,
  })));
  return {
    title: t('Chegada atrasada'),
    lines: [
      t('Chegou depois: {quem}.', { quem }),
      t('Nas rodadas antes da chegada entrou um substituto: o jogo vale para os outros três, e o substituto não pontua com ele na classificação.'),
      t('Como nem todos jogam o mesmo número de jogos, esta fase classifica por média por jogo: aproveitamento (vitórias ÷ jogos) no lugar das vitórias e saldo por partida no lugar do saldo.'),
      t('No rating os jogos que aconteceram valem normalmente.'),
    ],
  };
}

/** O texto da desistência — o mesmo na aba de sorteio, na tabela e no papel. */
export function describeWithdrawal(exception, nameOf = (id) => id) {
  if (!exception) return null;
  const nomes = fmtLista(exception.entrants.map((id) => nameOf(id) || id));
  return {
    title: t('Desistência no meio da fase'),
    lines: exception.mode === WITHDRAWAL_MODE.SUBSTITUTE
      ? [
        t('Desistiu: {nomes}. Sai da classificação e não avança para a próxima fase.', { nomes }),
        t('Os jogos que ele já disputou continuam valendo para os parceiros e adversários.'),
        t('Nos jogos que faltavam entrou um substituto (outro atleta da fase ou uma inscrição reserva): o jogo vale para os outros três, e o substituto não pontua com ele na classificação.'),
        t('No rating os jogos que aconteceram valem normalmente.'),
      ]
      : [
        t('Desistiu: {nomes}. Sai da classificação e não avança para a próxima fase.', { nomes }),
        exception.mode === WITHDRAWAL_MODE.KEEP_PLAYED
          ? t('Os jogos já disputados com quem desistiu continuam valendo na classificação dos adversários; os que faltavam viraram W.O.')
          : t('Pela regra da USA Pickleball, os jogos com quem desistiu não contam na classificação de ninguém; os que faltavam viraram W.O.'),
        t('No rating os jogos que aconteceram valem normalmente.'),
      ],
  };
}

/**
 * Todos os avisos "Exceção à regra" de uma fase, na ordem em que a tela os
 * mostra. As GRAVADAS aparecem sempre; as de CONTEXTO só com `ctx.contextual`
 * (a flag `format_exceptions` ligada).
 *
 * @param {object} phase fase normalizada
 * @param {{ contextual?: boolean, isLast?: boolean, groupSizes?: number[], nameOf?: Function }} [ctx]
 *   `groupSizes`: quantos há em cada tabela da fase (vazio = não se sabe)
 * @returns {Array<{ kind: string, title: string, lines: string[] }>}
 */
export function describePhaseExceptions(phase, ctx = {}) {
  if (!phase) return [];
  const out = [];
  // O complemento é "se precisar": com o número que fecha não é exceção e
  // não se anuncia; sem o número (regulamento, padrão), diz "se não fechar".
  const vale = complementApplies(phase, ctx.groupSizes);
  const complemento = vale === false ? null : describeAmericanoComplement(americanoComplementOf(phase), {
    etapas: phase.type === TOURNAMENT_STAGE_TYPE.AMERICANO_ETAPAS,
    conditional: vale === null,
  });
  if (complemento) out.push({ kind: EXCEPTION_KIND.AMERICANO_COMPLEMENT, ...complemento });
  const desistencia = describeWithdrawal(withdrawalOf(phase), ctx.nameOf);
  if (desistencia) out.push({ kind: EXCEPTION_KIND.WITHDRAWAL, ...desistencia });
  const atraso = describeLateArrival(lateArrivalOf(phase), ctx.nameOf);
  if (atraso) out.push({ kind: EXCEPTION_KIND.LATE_ARRIVAL, ...atraso });
  const consolacao = describeConsolation(consolationOf(phase));
  if (consolacao) out.push({ kind: EXCEPTION_KIND.CONSOLATION, ...consolacao });
  if (!ctx.contextual) return out;

  const tamanhos = (ctx.groupSizes || []).map(Number).filter((n) => Number.isFinite(n) && n > 0);
  const total = tamanhos.reduce((s, n) => s + n, 0);
  const tipo = phase.type;

  if (tamanhos.length > 1 && new Set(tamanhos).size > 1 && !ctx.isLast) {
    const metodo = phase.cross_group_method || CROSS_GROUP_METHOD.RATE;
    out.push({
      kind: 'unequal_groups',
      title: t('Grupos de tamanhos diferentes'),
      lines: [
        t('Os grupos têm {tamanhos} participantes.', { tamanhos: fmtLista(tamanhos.map(String)) }),
        t('Para comparar colocados de grupos diferentes vale: {metodo}.', { metodo: t(CROSS_GROUP_METHOD_LABELS[metodo] || CROSS_GROUP_METHOD_LABELS[CROSS_GROUP_METHOD.RATE]) }),
      ],
    });
  }
  if (tamanhos.includes(3) && Number(phase.round_robin_legs) === 2) {
    out.push({
      kind: 'group_of_three',
      title: t('Grupo de 3 com ida e volta'),
      lines: [t('Num grupo de 3 cada um jogaria só 2 jogos: com ida e volta, todos se enfrentam duas vezes.')],
    });
  }
  if (Number(phase.wildcard_slots) > 0 && !ctx.isLast) {
    out.push({
      kind: 'wildcard',
      title: t('Repescagem'),
      lines: [t('{n} vaga(s) na próxima fase vão para os melhores {pos}º colocados, comparados entre os grupos.', {
        n: phase.wildcard_slots,
        // 0 ⇒ a colocação seguinte ao corte (`phases.js`).
        pos: phase.wildcard_from_position || (Number(phase.qualifiers_per_group) || 0) + 1,
      })],
    });
  }
  if (tipo === TOURNAMENT_STAGE_TYPE.SWISS && total % 2 === 1) {
    out.push({
      kind: 'swiss_bye',
      title: t('Número ímpar no sistema suíço'),
      lines: [t('A cada rodada um participante folga e ganha a vitória da rodada: recebe a folga quem tem menos pontos e ainda não folgou.')],
    });
  }
  if (tipo === TOURNAMENT_STAGE_TYPE.MEXICANO && total >= 4 && total % 4 !== 0) {
    out.push({
      kind: 'mexicano_bye',
      title: t('Mexicano com folga'),
      lines: [t('Com {n} atletas, {k} folga(m) a cada rodada, em rodízio: folga quem menos folgou. Quem folga não soma pontos naquela rodada.', { n: total, k: total % 4 })],
    });
  }
  return out;
}
