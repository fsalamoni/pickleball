import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { wallAction } from '@/modules/events/services/eventWallService';
import { personEventKeys } from '@/modules/events/hooks/usePersonEvents';

const chave = (alvo) => ['eventWall', alvo?.kind, alvo?.id];

/** As páginas do mural (fixados primeiro). */
export function useEventWall(alvo, { enabled = true } = {}) {
  return useInfiniteQuery({
    queryKey: chave(alvo),
    queryFn: ({ pageParam }) => wallAction('list', { kind: alvo.kind, id: alvo.id, cursor: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (ultima) => (ultima?.next_cursor ?? undefined),
    enabled: enabled && Boolean(alvo?.kind && alvo?.id),
    staleTime: 30_000,
  });
}

/** Os comentários de uma publicação (só quando a pessoa abre). */
export function useWallComments(alvo, postId, { enabled = true } = {}) {
  return useQuery({
    queryKey: [...chave(alvo), 'comments', postId],
    queryFn: () => wallAction('comments', { kind: alvo.kind, id: alvo.id, postId }).then((r) => r.comments || []),
    enabled: enabled && Boolean(postId),
  });
}

/** Qualquer ação do mural; ao terminar, o mural (e o evento, pelo sinal `wall_on`) recarregam. */
export function useWallAction(alvo) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ action, ...payload }) => wallAction(action, { kind: alvo.kind, id: alvo.id, ...payload }),
    onSuccess: (_r, vars) => {
      qc.invalidateQueries({ queryKey: chave(alvo) });
      if (vars?.action === 'settings') {
        qc.invalidateQueries({ queryKey: ['club-event'] });
        qc.invalidateQueries({ queryKey: ['game-days', 'detail'] });
        qc.invalidateQueries({ queryKey: personEventKeys.all });
      }
    },
  });
}
