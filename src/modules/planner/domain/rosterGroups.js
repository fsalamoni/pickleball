/**
 * "Sugerir organização" num dia de jogo com muita gente (docs/61 §14): divide
 * quem está no dia em grupos do Play pelo nível DA TURMA DE HOJE — os cortes
 * saem dos níveis de quem veio, não de faixas fixas — e reparte as quadras do
 * dia entre os grupos pelo tamanho de cada um.
 *
 * Grava pelos caminhos de sempre dos grupos do Play (docs/39): a lista de
 * grupos (`setPlayGroups`) e o grupo de cada pessoa (`assignPlayGroups`). A
 * distribuição é a MESMA conta do "Distribuir por nível"
 * (`suggestPlayGroupAssignments`, dupla vinculada vai junta); quem não tem
 * nível conhecido entra no grupo do meio, dito na tela.
 *
 * Puro — sem React, sem Firebase.
 */
import {
  newGroupId, normalizePlayGroup, suggestPlayGroupAssignments, PLAY_GROUP_COLORS,
} from '@/modules/games/domain/playGroups';
import { playLevelOrNull } from '@/modules/games/domain/gamePlay';

/** Pessoas mínimas por grupo: uma quadra cheia e uma partida na fila. */
export const ROSTER_GROUP_MIN = 8;
export const ROSTER_GROUP_MAX_GROUPS = 3;

const nivelPt = (n) => n.toFixed(2).replace('.', ',');
const arred = (n) => Math.round(n * 100) / 100;

/** "Nível até 3,25", "Nível 3,25 a 3,80", "Nível 3,80 ou mais" (vai ao banco: português). */
function nomeDoGrupo(min, max) {
  if (min == null) return `Nível até ${nivelPt(max)}`;
  if (max == null) return `Nível ${nivelPt(min)} ou mais`;
  return `Nível ${nivelPt(min)} a ${nivelPt(max)}`;
}

/** Reparte `total` em partes proporcionais a `pesos`, cada uma com ao menos 1 (maior resto). */
function repartir(total, pesos) {
  const soma = pesos.reduce((s, p) => s + p, 0);
  const livre = total - pesos.length;
  const bruto = pesos.map((p) => (livre * p) / soma);
  const partes = bruto.map((b) => 1 + Math.floor(b));
  let falta = total - partes.reduce((s, p) => s + p, 0);
  const ordem = bruto.map((b, i) => [b - Math.floor(b), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0; falta > 0; k = (k + 1) % ordem.length, falta -= 1) partes[ordem[k][1]] += 1;
  return partes;
}

/**
 * A sugestão de grupos.
 *
 * @param {{ participants: object[], courts: number, maxGroups?: number, rng?: () => number }} input
 *   `participants` já com o nível resolvido (`withLevels`).
 * @returns {null | {
 *   groups: object[],                 // prontos para `setPlayGroups`
 *   sizes: number[],                  // quantos de nível conhecido em cada um
 *   unknown: number,                  // sem nível: entram no grupo do meio
 * }} `null` quando não dá para dividir (poucas pessoas ou uma quadra só)
 */
export function suggestRosterGroups({
  participants = [], courts = 1, maxGroups = ROSTER_GROUP_MAX_GROUPS, rng = Math.random,
} = {}) {
  const niveis = participants.map(playLevelOrNull).filter((n) => n != null).sort((a, b) => a - b);
  const quadras = Math.max(0, Math.floor(Number(courts) || 0));
  const k = Math.min(maxGroups, quadras, Math.floor(niveis.length / ROSTER_GROUP_MIN));
  if (k < 2) return null;

  // Fatias do mesmo tamanho (a sobra vai para os primeiros); o corte é o meio
  // entre o último de uma fatia e o primeiro da seguinte. Grupos vizinhos
  // dividem o limite e no limite vale o de cima da lista — então a faixa cobre
  // a régua inteira e ninguém com nível fica sem grupo.
  const base = Math.floor(niveis.length / k);
  const sobra = niveis.length % k;
  const fatias = [];
  let i = 0;
  for (let g = 0; g < k; g += 1) {
    const tam = base + (g < sobra ? 1 : 0);
    fatias.push(niveis.slice(i, i + tam));
    i += tam;
  }
  const cortes = fatias.slice(0, -1).map((f, g) => arred((f[f.length - 1] + fatias[g + 1][0]) / 2));
  const porGrupo = repartir(quadras, fatias.map((f) => f.length));
  let proxima = 1;
  const groups = fatias.map((_, g) => {
    const min = g === 0 ? null : cortes[g - 1];
    const max = g === k - 1 ? null : cortes[g];
    const lista = Array.from({ length: porGrupo[g] }, (__, j) => proxima + j);
    proxima += porGrupo[g];
    return normalizePlayGroup({
      // Id novo: um id antigo que ainda esteja gravado em alguém faria a
      // distribuição achar que a pessoa já está no grupo certo.
      id: `${newGroupId(rng)}${g}`,
      name: nomeDoGrupo(min, max),
      color: PLAY_GROUP_COLORS[g % PLAY_GROUP_COLORS.length],
      level_min: min,
      level_max: max,
      courts: lista,
    }, g);
  });
  return { groups, sizes: fatias.map((f) => f.length), unknown: participants.length - niveis.length };
}

/**
 * Quem vai para cada grupo: a conta do "Distribuir por nível" sobre todos e,
 * para quem ficou sem grupo por falta de nível, o grupo do meio.
 *
 * @returns {Array<{ pid: string, groupId: string }>}
 */
export function rosterGroupAssignments(participants = [], groups = []) {
  if (!groups.length) return [];
  const config = { groups };
  const { assignments, unmatched } = suggestPlayGroupAssignments({ participants, config, scope: 'all' });
  const meio = groups[Math.floor((groups.length - 1) / 2)].id;
  return [
    ...assignments.map((a) => ({ pid: a.pid, groupId: a.groupId })),
    ...unmatched.map((u) => ({ pid: u.pid, groupId: meio })),
  ];
}
