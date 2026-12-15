/**
 * "Jogos abertos nas arenas" — em Procura-se jogo.
 *
 * Procura-se jogo reunia os convites que os ATLETAS publicam. Os jogos com
 * vaga que as ARENAS publicam — exatamente o que quem procura jogo quer —
 * existiam e não apareciam ali: só dentro da página de cada arena, para quem
 * já soubesse em que arena procurar. (O hook que lista as vagas de todas as
 * arenas, `useGlobalOpenSlots`, existia e não era usado por tela nenhuma.)
 *
 * Só entram vagas futuras, com lugar, de arenas que mantêm o módulo ligado —
 * uma arena que desligou o jogo aberto não pode ter jogo oferecido aqui, porque
 * o botão levaria a uma página que já não existe. Falha de leitura vira aviso;
 * nenhuma vaga, a seção não aparece.
 */

import React, { useMemo } from 'react';
import { useQueries } from '@tanstack/react-query';
import { Building2 } from 'lucide-react';
import { arenaQueries } from '@/modules/arenas/hooks/arenaQueries';

import { useRegionalList } from '@/core/lib/useMyRegion';
import { RegionForaNote } from '@/v2/components/region/RegionBar';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { useGlobalOpenSlots, useUserWaitlist } from '@/modules/arenas/hooks/useArenaV3';
import { useModuleOnInArenas } from '@/modules/arenas/hooks/useArenaModules';
import { ARENA_MODULE_ID } from '@/modules/arenas/domain/modules';
import { openSlotsForDiscovery } from '@/modules/arenas/domain/openMatchView';
import { useMyLevelFor } from '@/modules/rating/hooks/useMyLevelFor';
import { OpenSlotCard } from './OpenSlotCard';
import { useOpenSlotActions } from './useOpenSlotActions';
import { V2ErrorState } from '@/v2/ui/primitives';
import { sportOf } from '@/core/domain/sports';
import { t } from '@/core/i18n';

const LIMITE = 6;

/** `sport`: o filtro de esporte da lista (`''` = todos) — docs/62 §5E. */
export default function OpenSlotsDiscovery({ sport = '' }) {
  const { user, isAuthenticated } = useAuth();
  const vagasQ = useGlobalOpenSlots({ limit: 100 });
  const { data: fila = [] } = useUserWaitlist();
  const { levelFor } = useMyLevelFor();
  const acoes = useOpenSlotActions();

  const arenaIds = useMemo(() => (vagasQ.data || []).map((s) => s.arena_id), [vagasQ.data]);
  const { isOnIn, isLoading: modulosCarregando } = useModuleOnInArenas(arenaIds, ARENA_MODULE_ID.MATCHMAKING_OPEN_MATCH);
  // Conta barata (no máximo 100 vagas): refeita a cada render, nunca fica
  // atrás de uma arena que ligou ou desligou o módulo.
  // O jogo LOTADO em que a pessoa está continua — é onde fica o "Sair".
  const vagas = openSlotsForDiscovery(vagasQ.data || [], isOnIn, Date.now(), { uid: user?.uid })
    .filter((s) => !sport || sportOf(s) === sport);
  const naFila = useMemo(() => new Set(fila.map((f) => f.slot_id)), [fila]);
  // A vaga não guarda a cidade: ela vem da arena (mesma chave de cache da
  // página da arena). Só com a Minha região ligada — senão não há o que medir.
  const idsUnicos = useMemo(() => [...new Set(arenaIds.filter(Boolean))].sort(), [arenaIds]);
  const regiaoOn = true;
  const arenasQ = useQueries({
    queries: (regiaoOn ? idsUnicos : []).map((id) => ({ ...arenaQueries.arena(id), staleTime: 5 * 60_000 })),
  });
  const arenaPorId = new Map(idsUnicos.map((id, i) => [id, arenasQ[i]?.data]));
  const regional = useRegionalList(vagas, (s) => ({ city: arenaPorId.get(s.arena_id)?.city, state: arenaPorId.get(s.arena_id)?.state }));

  if (vagasQ.isError) {
    return (
      <div className="mb-8">
        <V2ErrorState inline title={t('Não foi possível carregar os jogos das arenas')}
          description={t('Tente de novo em instantes.')} onRetry={() => vagasQ.refetch()} />
      </div>
    );
  }
  if (vagasQ.isLoading || modulosCarregando || vagas.length === 0) return null;
  const visiveis = regional.itens;

  return (
    <section className="mb-8" data-dica="procura-arenas">
      <p className="flex items-center gap-1.5 text-2xs font-bold uppercase tracking-widest text-gray-500">
        <Building2 className="h-3.5 w-3.5" /> {t('Jogos abertos nas arenas')}
      </p>
      <p className="mt-1 text-sm text-gray-500">
        {t('Horários com vaga que as arenas publicaram. Entre direto — não precisa de convite nem de dupla.')}
      </p>
      <RegionForaNote regional={regional} nomeItens={[t('jogo'), t('jogos')]} className="mt-1 block text-sm" />
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {visiveis.slice(0, LIMITE).map((s) => (
          <OpenSlotCard
            key={s.id} slot={s} meuNivel={levelFor} mostrarArena
            jaEstou={Boolean(user?.uid) && (s.participants || []).includes(user.uid)}
            naFila={naFila.has(s.id)} semConta={!isAuthenticated} ocupado={acoes.ocupado}
            onEntrar={acoes.onEntrar} onSair={acoes.onSair} onFila={acoes.onFila}
          />
        ))}
      </div>
    </section>
  );
}
