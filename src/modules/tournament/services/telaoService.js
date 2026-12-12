/**
 * Leitura do TELÃO do torneio (`/torneios/:id/telao` e o telão do evento de
 * clube, docs/59 §12): o torneio, as modalidades, os jogos de cada uma com os
 * nomes dos lados e — no modo que roda as telas (docs/14 §6) — a classificação
 * de cada fase. Só leitura; nada é gravado.
 */
import { getTournament } from './tournamentService.js';
import { listModalities } from './modalityService.js';
import { listAllMatchesForModality } from './matchService.js';
import { listRegistrations } from './registrationService.js';
import { computeModalityRankingStructured } from './rankingService.js';
import { t } from '@/core/i18n';

function regLabel(reg) {
  if (!reg) return '';
  return reg.label || `${reg.player_a_name || ''}${reg.player_b_name ? ' / ' + reg.player_b_name : ''}`.trim();
}

function sideLabel(ids, labelById) {
  return (ids || []).map((id) => labelById.get(id) || '—').join(' / ') || t('A definir');
}

/**
 * @param {string} tournamentId
 * @param {{ standings?: boolean }} [opts] `standings`: calcula também a
 *   classificação de cada modalidade (com os jogos já lidos — sem nova leitura
 *   de jogos e inscrições). A classificação que falhar vem marcada
 *   (`standingsFailed`), sem derrubar o resto do telão.
 * @returns {Promise<{ tournament: object|null, modalities: Array, matches: Array }>}
 */
export async function loadTournamentTelao(tournamentId, { standings = false } = {}) {
  const [tournament, modalities] = await Promise.all([
    getTournament(tournamentId),
    listModalities(tournamentId),
  ]);
  const porModalidade = await Promise.all(
    (modalities || []).map(async (modality) => {
      const [matches, regs] = await Promise.all([
        listAllMatchesForModality(modality.id),
        listRegistrations(modality.id),
      ]);
      const labelById = new Map((regs || []).map((r) => [r.id, regLabel(r)]));
      const rotulados = (matches || []).map((mt) => ({
        ...mt,
        modality_id: mt.modality_id || modality.id,
        modality_name: modality.name,
        side_a_label: sideLabel(mt.side_a_ids, labelById),
        side_b_label: sideLabel(mt.side_b_ids, labelById),
      }));
      let phases = null;
      let standingsFailed = false;
      if (standings) {
        try {
          ({ phases } = await computeModalityRankingStructured(modality.id, {
            modality, tournament, registrations: regs || [], matches: matches || [],
          }));
        } catch {
          standingsFailed = true;
        }
      }
      return { modality, matches: rotulados, labelById, phases, standingsFailed };
    }),
  );
  return { tournament, modalities: porModalidade, matches: porModalidade.flatMap((m) => m.matches) };
}
