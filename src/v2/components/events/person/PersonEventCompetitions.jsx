/**
 * A aba COMPETIÇÕES de "Gerir evento" no evento de pessoa (docs/65 §3): o
 * torneio do evento, gerido aqui com o MESMO painel do torneio (`embedded`),
 * e as pessoas do evento como fonte da inscrição. Um torneio de evento não
 * tem gestão própria: `/torneios/:id/gerenciar` traz para cá.
 *
 * Criar, ligar e desfazer o elo é do servidor (`pe_tournament`,
 * `pe_detach_tournament`); "Voltar a torneio básico" não apaga nada.
 */
import React, { Suspense, lazy, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { ExternalLink, Plus, Trophy, Undo2 } from 'lucide-react';
import { t } from '@/core/i18n';
import { V2Badge, V2Button, V2EmptyState, V2ErrorState, V2Skeleton, V2Surface } from '@/v2/ui/primitives';
import { usePersonEventPeople, usePersonEventTournament, usePersonEventTournamentAction } from '@/modules/events/hooks/usePersonEvents';
import { eventPlayerPool } from '@/modules/events/domain/eventGames';
import { useTournament } from '@/modules/tournament/hooks/useTournament';
import { useAthletes } from '@/modules/athletes/hooks/useAthletes';
import { RegistrationPeopleContext } from '@/modules/tournament/components/registrationPeople';
import { TOURNAMENT_STATUS_LABELS } from '@/modules/tournament/domain/constants';

const V2TournamentAdminPanel = lazy(() => import('@/v2/components/tournament/V2TournamentAdminPanel'));

/** As pessoas do evento no formato da inscrição (quem vai primeiro; quem disse que não vai fica de fora). */
export function personEventPool(people, athletes) {
  return eventPlayerPool({
    invites: (people || []).map((p) => ({ user_id: p.uid, user_name: p.name, user_photo: p.photo, status: p.status })),
    athletes: athletes || [],
  });
}

export default function PersonEventCompetitions({ ev }) {
  const q = usePersonEventTournament(ev.id);
  const acao = usePersonEventTournamentAction();
  const tid = q.data?.tournament_id || null;

  if (q.isLoading) return <V2Skeleton className="h-40 rounded-4xl" />;
  if (q.isError) {
    return (
      <V2Surface>
        <V2ErrorState title={t('Não foi possível conferir as competições do evento')} description={t('A conexão falhou. Nada foi alterado.')} onRetry={() => q.refetch()} />
      </V2Surface>
    );
  }
  if (!tid) {
    const criar = () => acao.mutate({ action: 'pe_tournament', id: ev.id, create: true }, {
      onSuccess: () => toast.success(t('Torneio criado como rascunho. Monte as modalidades e publique quando estiver pronto.')),
      onError: (e) => toast.error(e?.message || t('Não foi possível criar o torneio.')),
    });
    return (
      <V2Surface data-dica="evento-competicoes">
        <V2EmptyState
          icon={Trophy}
          title={t('Nenhum torneio neste evento')}
          description={t('Crie o torneio do evento: modalidades de simples, duplas ou equipes, inscrições, sorteio, chaves, resultados e ranking — gerido aqui, junto com o resto do evento.')}
          action={(
            <V2Button type="button" onClick={criar} disabled={acao.isPending || ev.status === 'cancelled'}>
              <Plus className="h-4 w-4" aria-hidden="true" /> {acao.isPending ? t('Criando…') : t('Criar o torneio do evento')}
            </V2Button>
          )}
        />
        <p className="mt-4 text-center text-xs text-gray-500">{t('Já tem um torneio? Na gestão dele, aba Geral, use "Gerir como evento".')}</p>
      </V2Surface>
    );
  }
  return <TournamentOfEvent ev={ev} tournamentId={tid} />;
}

function TournamentOfEvent({ ev, tournamentId }) {
  const vivo = useTournament(tournamentId);
  const people = usePersonEventPeople(ev.id);
  const athletes = useAthletes(true);
  const acao = usePersonEventTournamentAction();
  const [soltando, setSoltando] = useState(false);
  const pessoas = useMemo(() => ({
    label: t('Pessoas do evento'),
    people: personEventPool(people.data, athletes.data),
    isLoading: people.isLoading,
    isError: people.isError,
  }), [people.data, people.isLoading, people.isError, athletes.data]);

  if (vivo.isLoading) return <V2Skeleton className="h-64 rounded-4xl" />;
  if (vivo.isError || !vivo.data) {
    return (
      <V2Surface>
        <V2ErrorState
          title={t('Não foi possível abrir o torneio do evento')}
          description={vivo.isError ? t('A conexão falhou. As modalidades continuam lá.') : t('O torneio ligado a este evento não abriu. Confira se você ainda está na equipe dele.')}
          onRetry={() => vivo.refetch()}
        />
      </V2Surface>
    );
  }
  const torneio = vivo.data;
  const soltar = () => acao.mutate({ action: 'pe_detach_tournament', id: ev.id }, {
    onSuccess: () => { toast.success(t('O torneio voltou a ser básico. Nada foi apagado.')); setSoltando(false); },
    onError: (e) => toast.error(e?.message || t('Não foi possível concluir.')),
  });

  return (
    <div className="space-y-6">
      <V2Surface className="space-y-3" data-dica="evento-competicoes">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold text-ink">
              <Trophy className="h-5 w-5 text-gray-500" aria-hidden="true" /> {torneio.name}
            </h2>
            <p className="mt-1 text-sm text-gray-500">{t('O painel completo do torneio: modalidades, inscrições, sorteio, chaves e resultados. As pessoas do evento aparecem primeiro na inscrição.')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <V2Badge tone={torneio.status === 'draft' ? 'neutral' : 'green'}>{TOURNAMENT_STATUS_LABELS[torneio.status] || torneio.status}</V2Badge>
            <V2Button asChild size="sm" variant="ghost">
              <Link to={`/torneios/${torneio.id}`}><ExternalLink className="h-4 w-4" aria-hidden="true" /> {t('Página do torneio')}</Link>
            </V2Button>
            {!soltando && (
              <V2Button type="button" size="sm" variant="ghost" onClick={() => setSoltando(true)} data-dica="evento-torneio-basico">
                <Undo2 className="h-4 w-4" aria-hidden="true" /> {t('Voltar a torneio básico')}
              </V2Button>
            )}
          </div>
        </div>
        {soltando && (
          <div className="space-y-3 rounded-2xl border border-gray-100 p-4">
            <p className="text-sm text-gray-600">{t('O torneio sai deste evento e volta a ser gerido na própria página. Nada é apagado: modalidades, inscrições, jogos, resultados e a equipe continuam. A página do torneio deixa de mostrar "Parte do evento".')}</p>
            <div className="flex justify-end gap-2">
              <V2Button type="button" variant="ghost" onClick={() => setSoltando(false)}>{t('Voltar')}</V2Button>
              <V2Button type="button" disabled={acao.isPending} onClick={soltar}>{t('Voltar a torneio básico')}</V2Button>
            </div>
          </div>
        )}
      </V2Surface>
      <RegistrationPeopleContext.Provider value={pessoas}>
        <Suspense fallback={<V2Skeleton className="h-64 rounded-4xl" />}>
          <V2TournamentAdminPanel tournament={torneio} embedded initialTab="resumo" />
        </Suspense>
      </RegistrationPeopleContext.Provider>
    </div>
  );
}
