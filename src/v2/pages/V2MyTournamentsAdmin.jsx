/**
 * "Meus torneios" (aba de Perfil) — atalho de GESTÃO dos torneios criados pelo
 * usuário (flag tournament_admin_console). Lista apenas os torneios do próprio
 * criador e leva direto ao console de gestão de cada um. Somente leitura da
 * lista; nenhuma escrita aqui.
 */

import React from 'react';
import { Link, Navigate } from 'react-router-dom';
import { Trophy, Settings2, Eye, Plus } from 'lucide-react';
import { useMyManagedTournaments } from '@/modules/tournament/hooks/useTournament';
import { TOURNAMENT_STATUS_LABELS } from '@/modules/tournament/domain/constants';

import { V2Badge, V2Button, V2EmptyState, V2ErrorState, V2Skeleton, V2Surface, V2Page, PAGE_TITLE } from '@/v2/ui/primitives';
import { t, fmtData } from '@/core/i18n';
import { instanteDoDiaEmMs } from '@/core/domain/instant';

function whenText(tt) {
  const raw = tt?.starts_at || tt?.start_date || tt?.created_at;
  // 'AAAA-MM-DD' é o dia LOCAL: new Date() o leria em Greenwich (véspera no Brasil).
  const ms = raw ? instanteDoDiaEmMs(raw) : NaN;
  const d = Number.isFinite(ms) ? new Date(ms) : null;
  if (!d) return null;
  return fmtData(d, { day: '2-digit', month: 'short', year: 'numeric' });
}

export default function V2MyTournamentsAdmin() {
  const consoleOn = true;
  // Minha área (flag `user_hub`): os torneios em que JOGO estão lá; aqui fica
  // o que eu organizo, e o título diz isso.
  const userHubOn = true;
  const { data: tournaments = [], isLoading, isError, isSuccess, refetch } = useMyManagedTournaments({ includeArchived: true });

  if (!consoleOn) return <Navigate to="/perfil" replace />;

  return (
    <V2Page className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className={PAGE_TITLE}>{userHubOn ? t('Torneios que organizo') : t('Meus torneios')}</h1>
          <p className="mt-1 text-sm text-gray-500">{t('Gerencie os torneios que você criou.')}</p>
        </div>
        <V2Button asChild size="sm">
          <Link to="/torneios/criar"><Plus className="h-4 w-4" /> {t('Criar torneio')}</Link>
        </V2Button>
      </div>

      {isLoading ? (
        <V2Skeleton className="h-40 rounded-2xl" />
      ) : isError ? (
        <V2Surface>
          <V2ErrorState
            title={t('Não foi possível carregar os seus torneios')}
            description={t('Os torneios que você organiza continuam lá — tente de novo.')}
            onRetry={() => refetch()}
          />
        </V2Surface>
      ) : isSuccess && tournaments.length === 0 ? (
        <V2Surface>
          <V2EmptyState
            icon={Trophy}
            title={t('Você ainda não criou torneios')}
            description={t('Crie um torneio para gerenciá-lo aqui.')}
            action={<V2Button asChild><Link to="/torneios/criar">{t('Criar torneio')}</Link></V2Button>}
          />
        </V2Surface>
      ) : (
        <div className="space-y-3">
          {tournaments.map((tt) => {
            const when = whenText(tt);
            return (
              <V2Surface key={tt.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Trophy className="h-4 w-4 text-gray-400" />
                    <span className="truncate font-semibold text-ink">{tt.name}</span>
                    {tt.archived && <V2Badge tone="neutral">{t('Arquivado')}</V2Badge>}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-gray-500">
                    <V2Badge tone="neutral">{TOURNAMENT_STATUS_LABELS[tt.status] || tt.status || '—'}</V2Badge>
                    {when && <span>· {when}</span>}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <V2Button asChild size="sm" variant="ghost">
                    <Link to={`/torneios/${tt.id}`}><Eye className="h-4 w-4" /> {t('Público')}</Link>
                  </V2Button>
                  <V2Button asChild size="sm">
                    <Link to={`/torneios/${tt.id}/gerenciar`}><Settings2 className="h-4 w-4" /> {t('Gerenciar')}</Link>
                  </V2Button>
                </div>
              </V2Surface>
            );
          })}
        </div>
      )}
    </V2Page>
  );
}
