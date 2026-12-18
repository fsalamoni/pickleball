/**
 * O PÓDIO de uma categoria de torneio — fonte ÚNICA de "quem ficou em 1º, 2º
 * e 3º" (ranking da casa, cartões de campeões, coleção de troféus).
 *
 * Mata-mata: 1º quem venceu a final, 2º quem perdeu; 3º e 4º pela disputa de
 * 3º lugar, ou — sem ela — os dois semifinalistas dividem o 3º. Contar
 * vitórias no lugar da chave daria o título a quem ganhou mais jogos na fase
 * de grupos, e não a quem venceu a final.
 *
 * Dupla eliminação: 1º e 2º pela GRANDE FINAL (o jogo de desempate, quando o
 * lado dos perdedores vence o primeiro), 3º quem perdeu a final da chave dos
 * perdedores, 4º quem perdeu a rodada anterior a ela. 🐞 Antes saía de uma
 * tabela por vitórias, e o campeão podia não ser quem venceu a grande final.
 *
 * Qualquer outra estrutura (pontos corridos, grupos, suíço, americana,
 * mexicano): a MESMA tabela que a tela mostra (`phaseStandings`) — grupos,
 * critérios de equipes, dupla formada como uma linha, ordem de desempate do
 * torneio; com vários grupos, por colocação e pelo método de comparação entre
 * grupos da fase.
 *
 * PURO. Sem React, sem Firebase.
 */
import { normalizePhases } from './phases.js';
import { isMatchDecided, matchLoserIds, matchWinnerIds } from './progression.js';
import { isConsolationMatch } from './luckyLoser.js';
import { MATCH_STATUS, TOURNAMENT_STAGE_TYPE, rotulos } from './constants.js';
import { isModalityComplete } from './tournamentCompletion.js';
import { KNOCKOUT_ROUND } from './stageBuilderConfig.js';
import { stagePlacements } from './stageBuilder.js';
import { phaseFinalOrder, phaseStandings, sideIds as idsDoLado } from './phaseStandings.js';
import { t, tk } from '@/core/i18n';

/** O jogo aconteceu de verdade (dois lados, resultado) — bye e W.O. não. */
function jogouDeVerdade(m) {
  return m?.status === MATCH_STATUS.FINISHED
    && idsDoLado(m, 'a').length > 0 && idsDoLado(m, 'b').length > 0
    && matchWinnerIds(m) != null;
}

const rodada = (m) => Number(m.round) || 1;

/** Mata-mata: as posições pela chave — só com a final decidida. */
function colocacaoMataMata(jogos, coloca, allRounds) {
  // A chave de consolação (docs/61) não entra no pódio.
  const principais = jogos.filter((m) => !m.third_place && !isConsolationMatch(m));
  const ultimaRodada = Math.max(0, ...principais.map(rodada));
  const finais = principais.filter((m) => rodada(m) === ultimaRodada);
  // A final é o jogo único da última rodada, e só vale decidida: uma
  // semifinal decidida com a outra pendente não é final de ninguém.
  if (finais.length !== 1 || !isMatchDecided(finais[0])) return;
  coloca(matchWinnerIds(finais[0]), 1);
  coloca(matchLoserIds(finais[0]), 2);
  const terceiro = jogos.find((m) => m.third_place && isMatchDecided(m));
  const daRodada = (r) => principais.filter((m) => rodada(m) === r && isMatchDecided(m));
  if (terceiro) {
    coloca(matchWinnerIds(terceiro), 3);
    coloca(matchLoserIds(terceiro), 4);
  } else {
    daRodada(ultimaRodada - 1).forEach((m) => coloca(matchLoserIds(m), 3));
  }
  if (allRounds) {
    for (let k = 2; ultimaRodada - k >= 1; k += 1) {
      daRodada(ultimaRodada - k).forEach((m) => coloca(matchLoserIds(m), 2 ** k + 1));
    }
  }
}

/** Dupla eliminação: as posições pela grande final e pela chave dos perdedores. */
function colocacaoDuplaEliminacao(jogos, coloca, allRounds) {
  const gf = (r) => jogos.find((m) => m.bracket === 'gf' && rodada(m) === r);
  const gf1 = gf(1);
  if (!gf1 || !isMatchDecided(gf1)) return;
  // O lado dos perdedores venceu a primeira: vale o jogo de desempate.
  const final = gf1.winner_side === 'b' ? gf(2) : gf1;
  if (!final || !isMatchDecided(final)) return;
  coloca(matchWinnerIds(final), 1);
  coloca(matchLoserIds(final), 2);
  // Chave dos perdedores, da última rodada para trás: quem cai mais tarde
  // fica mais acima; quem cai na mesma rodada divide a posição.
  const rodadasLb = [...new Set(jogos.filter((m) => m.bracket === 'lb').map(rodada))].sort((a, b) => b - a);
  let posicao = 3;
  for (const r of rodadasLb) {
    if (!allRounds && posicao > 4) break;
    const lados = jogos
      .filter((m) => m.bracket === 'lb' && rodada(m) === r && isMatchDecided(m))
      .map((m) => matchLoserIds(m) || [])
      .filter((l) => l.length > 0);
    lados.forEach((l) => coloca(l, posicao));
    posicao += lados.length;
  }
}

/**
 * A colocação final de UMA categoria de torneio.
 *
 * Por padrão o mata-mata só dá 1º a 4º (o pódio). Com `allRounds`, quem caiu
 * antes ganha a posição da rodada em que caiu, como nos circuitos: quartas
 * = 5º, oitavas = 9º, 16 avos = 17º (2^k + 1). É o que o ranking oficial da
 * federação usa para pontuar cada rodada alcançada.
 *
 * Vale a ÚLTIMA fase com jogo decidido. Numa fase de chave a colocação só
 * existe com a final decidida — antes caía numa "tabela" da chave por
 * vitórias, que não é a colocação de ninguém.
 *
 * @returns {Map<string, { position: number|null, played: number, won: number }>}
 *   chave = id da inscrição
 */
export function modalityPlacement({ modality = null, tournament = null, matches = [], allRounds = false } = {}) {
  const saida = new Map();
  const garante = (id) => {
    if (!saida.has(id)) saida.set(id, { position: null, played: 0, won: 0 });
    return saida.get(id);
  };

  const daCategoria = (matches || []).filter((m) => !modality?.id || !m.modality_id || m.modality_id === modality.id);
  daCategoria.filter(jogouDeVerdade).forEach((m) => {
    const vencedores = new Set((matchWinnerIds(m) || []).map(String));
    [...idsDoLado(m, 'a'), ...idsDoLado(m, 'b')].forEach((id) => {
      const s = garante(id);
      s.played += 1;
      if (vencedores.has(id)) s.won += 1;
    });
  });

  const decididos = daCategoria.filter((m) => isMatchDecided(m));
  if (decididos.length === 0) return saida;

  const ultimaFase = Math.max(...decididos.map((m) => Number(m.stage_index ?? 0) || 0));
  const naUltima = daCategoria.filter((m) => (Number(m.stage_index ?? 0) || 0) === ultimaFase);
  const fases = normalizePhases(modality?.stages);
  const tipo = fases[ultimaFase]?.type || naUltima[0]?.stage_type;

  const coloca = (ids, posicao) => (ids || []).forEach((id) => {
    const s = garante(String(id));
    if (s.position == null || posicao < s.position) s.position = posicao;
  });

  // Montada por etapas (docs/26 §32): a final é a do jogo MARCADO como final,
  // e as rodadas se medem pela distância até ela.
  if (tipo === KNOCKOUT_ROUND) {
    const porEtapa = {};
    daCategoria.forEach((m) => { (porEtapa[Number(m.stage_index ?? 0) || 0] ||= []).push(m); });
    stagePlacements(fases, porEtapa, { allRounds }).forEach(({ ids, place }) => coloca(ids, place));
    return saida;
  }
  if (tipo === TOURNAMENT_STAGE_TYPE.KNOCKOUT) {
    colocacaoMataMata(naUltima, coloca, allRounds);
    return saida;
  }
  if (tipo === TOURNAMENT_STAGE_TYPE.DOUBLE_KNOCKOUT) {
    colocacaoDuplaEliminacao(naUltima, coloca, allRounds);
    return saida;
  }

  // A MESMA tabela da tela (a dupla formada é UMA linha: as duas inscrições
  // dividem a colocação).
  const tabelas = phaseStandings({ modality, tournament, stageIndex: ultimaFase, matches: daCategoria });
  phaseFinalOrder(tabelas).forEach((e, idx) => coloca(e.members || [e.id], idx + 1));
  return saida;
}

/** As pessoas (com conta) de uma inscrição: A e B numa dupla, o elenco numa equipe. */
export function registrationPeople(reg) {
  if (!reg) return [];
  if (reg.kind === 'team') {
    return (reg.members || [])
      .filter((m) => m?.user_id)
      .map((m) => ({ user_id: m.user_id, name: m.name || t('Atleta'), photo_url: m.photo_url || null }));
  }
  return [
    reg.player_a_user_id || reg.user_id
      ? { user_id: reg.player_a_user_id || reg.user_id, name: reg.player_a_name || t('Atleta'), photo_url: reg.player_a_photo || null }
      : null,
    reg.player_b_user_id
      ? { user_id: reg.player_b_user_id, name: reg.player_b_name || t('Atleta'), photo_url: reg.player_b_photo || null }
      : null,
  ].filter(Boolean);
}

/**
 * TODAS as pessoas de uma inscrição, com ou sem conta — o cartão impresso
 * precisa do nome de quem jogou, tenha conta ou não.
 */
export function registrationAllPeople(reg) {
  if (!reg) return [];
  if (reg.kind === 'team') {
    return (reg.members || []).map((m) => ({ user_id: m?.user_id || null, name: m?.name || t('Atleta'), photo_url: m?.photo_url || null }));
  }
  const a = { user_id: reg.player_a_user_id || reg.user_id || null, name: reg.player_a_name || t('Atleta'), photo_url: reg.player_a_photo || null };
  const b = reg.player_b_name || reg.player_b_user_id
    ? { user_id: reg.player_b_user_id || null, name: reg.player_b_name || t('Atleta'), photo_url: reg.player_b_photo || null }
    : null;
  return [a, b].filter(Boolean);
}

/** O nome de cada degrau — singular e plural, sem gênero marcado onde dá. */
export const PODIUM_PLACE = Object.freeze({
  1: rotulos({ um: tk('Campeão'), varios: tk('Campeões'), fem: tk('Campeã'), femVarias: tk('Campeãs'), curto: tk('Ouro') }),
  2: rotulos({ um: tk('Vice-campeão'), varios: tk('Vice-campeões'), fem: tk('Vice-campeã'), femVarias: tk('Vice-campeãs'), curto: tk('Prata') }),
  3: rotulos({ um: tk('3º lugar'), varios: tk('3º lugar'), fem: tk('3º lugar'), femVarias: tk('3º lugar'), curto: tk('Bronze') }),
});

/**
 * O pódio de uma categoria: os três degraus, cada um com as inscrições que o
 * ocupam (o 3º pode ter DUAS, sem disputa de terceiro) e as pessoas de cada
 * inscrição. `complete` diz se há um campeão decidido.
 *
 * @returns {{ complete: boolean, places: Array<{ position: 1|2|3, label: string,
 *   entries: Array<{ registrationId: string, label: string, people: Array<{ user_id, name, photo_url }> }> }> }}
 */
export function modalityPodium({ modality = null, tournament = null, matches = [], registrations = [] } = {}) {
  // O título só existe com a categoria ENCERRADA (a final decidida, a última
  // rodada lançada): a colocação provisória serve ao ranking da casa, não ao
  // cartão de campeão.
  const complete = Boolean(modality) && isModalityComplete(modality, matches || []);
  if (!complete) return { complete: false, places: [] };
  const colocacao = modalityPlacement({ modality, tournament, matches });
  const regPorId = new Map((registrations || []).filter((r) => r?.id).map((r) => [String(r.id), r]));
  const places = [1, 2, 3].map((position) => {
    const entries = [];
    colocacao.forEach((c, regId) => {
      if (c.position !== position) return;
      const reg = regPorId.get(regId);
      const people = registrationAllPeople(reg);
      entries.push({
        registrationId: regId,
        label: reg?.label || people.map((p) => p.name).join(' / ') || t('Inscrição'),
        people,
      });
    });
    entries.sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
    const pessoas = entries.reduce((n, e) => n + e.people.length, 0);
    return { position, label: pessoas > 1 ? PODIUM_PLACE[position].varios : PODIUM_PLACE[position].um, entries };
  }).filter((p) => p.entries.length > 0);
  return { complete: places.some((p) => p.position === 1), places };
}
