import { useQuery } from '@tanstack/react-query';
import { loadTournamentTelao } from '../services/telaoService.js';

/**
 * Os dados do telão do torneio, atualizando a cada 20 s. `standings` acrescenta
 * a classificação de cada fase (o telão que roda as telas, docs/14 §6).
 */
export function useTournamentTelao(tournamentId, { standings = false, enabled = true } = {}) {
  return useQuery({
    queryKey: ['telao', tournamentId, standings ? 'completo' : 'painel'],
    queryFn: () => loadTournamentTelao(tournamentId, { standings }),
    enabled: Boolean(tournamentId) && enabled,
    refetchInterval: 20_000,
  });
}
