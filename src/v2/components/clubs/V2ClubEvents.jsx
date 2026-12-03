import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { CalendarClock, CalendarDays, CheckCircle2, Clock, MapPin, Pencil, Plus, Repeat, Trash2, Users, ArrowRight, Globe, Lock } from 'lucide-react';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { useClubEvents, useDeleteClubEvent, useEventDatesMany, useEventInvites } from '@/modules/clubs/hooks/useClubs';
import { needsEventDates, splitClubEvents } from '@/modules/clubs/domain/eventTimeline';
import V2CollapsibleCard from '@/v2/ui/V2CollapsibleCard';
import {
  CLUB_EVENT_TYPE,
  INVITE_STATUS,
  eventTypeLabel,
  isGameDayEvent,
  isPrivateEvent,
} from '@/modules/clubs/domain/constants';
import { EventFormDialog } from '@/modules/clubs/components/EventFormDialog';
import { V2Badge, V2Button, V2EmptyState, V2ErrorState, V2Skeleton, V2Surface } from '@/v2/ui/primitives';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { plainTextExcerpt } from '@/core/domain/richText';
import { t, tk, tn, fmtData } from '@/core/i18n';

function formatDateTime(value) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return fmtData(d, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

const TYPE_TONE = {
  [CLUB_EVENT_TYPE.GAME_DAY]: 'green',
  [CLUB_EVENT_TYPE.SOCIAL]: 'green',
  [CLUB_EVENT_TYPE.TOURNAMENT]: 'amber',
  [CLUB_EVENT_TYPE.MEETING]: 'neutral',
  [CLUB_EVENT_TYPE.OTHER]: 'neutral',
  training: 'green',
};

/**
 * A situação de cada evento na lista (`clubEventState`). `desconhecido` não
 * leva selo: as datas não carregaram e a tela não afirma nada (docs/27).
 */
const STATE_BADGE = {
  hoje: { tone: 'acid', label: tk('Hoje'), icon: Clock },
  proximo: { tone: 'blue', label: tk('Agendado'), icon: CalendarClock },
  recorrente: { tone: 'amber', label: tk('Próxima data a marcar'), icon: CalendarClock },
  sem_data: { tone: 'amber', label: tk('Data a definir'), icon: CalendarClock },
  encerrado: { tone: 'neutral', label: tk('Encerrado'), icon: CheckCircle2 },
};

export default function V2ClubEvents({ clubId, isAdmin }) {
  const { data: events = [], isLoading: eventsLoading, isError, refetch } = useClubEvents(clubId);
  const [createOpen, setCreateOpen] = useState(false);

  // Em aberto × encerrados (docs/59 §11): as datas da subcoleção só são lidas
  // para os eventos cuja data do cadastro já passou.
  const now = Date.now();
  const idsToRead = events.filter((e) => needsEventDates(e, now)).map((e) => e.id);
  const { datesOf, isLoading: datesLoading } = useEventDatesMany(idsToRead);
  const isLoading = eventsLoading || datesLoading;
  const { open, closed } = isLoading || isError ? { open: [], closed: [] } : splitClubEvents(events, datesOf, now);

  // Sem eventos em aberto, o botão de criar mora no próprio aviso de vazio —
  // dois botões iguais na mesma tela só fazem a pessoa procurar a diferença.
  const vazio = !isLoading && !isError && open.length === 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-gray-500">{t('Dias de jogo, confraternizações, torneios internos e reuniões do clube.')}</p>
        {!vazio && (
          <V2Button size="sm" className="self-start whitespace-nowrap sm:self-auto" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" /> {t('Novo evento')}
          </V2Button>
        )}
      </div>

      {isLoading ? (
        <div className="space-y-3">{[1, 2].map((i) => <V2Skeleton key={i} className="h-28 rounded-4xl" />)}</div>
      ) : isError ? (
        // Falha não é "nenhum evento — crie o primeiro": isso convidaria a
        // duplicar um evento que existe (docs/27-FALHA-NAO-E-VAZIO.md).
        <V2ErrorState
          title={t('Não foi possível carregar os eventos')}
          description={t('Os eventos continuam lá — só não conseguimos buscá-los agora.')}
          onRetry={() => refetch()}
        />
      ) : (
        <>
          {open.length === 0 ? (
            <V2EmptyState
              icon={CalendarDays}
              title={closed.length ? t('Nenhum evento em aberto') : t('Nenhum evento planejado')}
              description={closed.length
                ? t('Os eventos que já aconteceram estão em “Eventos encerrados”, logo abaixo.')
                : t('Crie o primeiro evento do clube e convide os membros.')}
              action={<V2Button size="sm" onClick={() => setCreateOpen(true)}><Plus className="h-4 w-4" /> {t('Criar evento')}</V2Button>}
            />
          ) : (
            <section className="space-y-3" aria-labelledby="clube-eventos-abertos">
              <h3 id="clube-eventos-abertos" className="text-sm font-semibold text-ink">
                {t('Próximos e em aberto')} <span className="font-normal text-gray-500">({open.length})</span>
              </h3>
              {open.map((item) => <EventCard key={item.event.id} item={item} clubId={clubId} isAdmin={isAdmin} />)}
            </section>
          )}

          {closed.length > 0 && (
            // Recolhido por padrão (a escolha fica por pessoa); recolhido, o
            // corpo é desmontado e os cartões não consultam nada.
            <V2CollapsibleCard
              sectionId="clube-eventos-encerrados"
              defaultCollapsed
              icon={CheckCircle2}
              iconClassName="text-gray-500"
              title={t('Eventos encerrados')}
              count={closed.length}
              summary={t('Os que já aconteceram, do mais recente ao mais antigo.')}
              bodyClassName="space-y-3"
            >
              {closed.map((item) => <EventCard key={item.event.id} item={item} clubId={clubId} isAdmin={isAdmin} />)}
            </V2CollapsibleCard>
          )}
        </>
      )}

      <EventFormDialog clubId={clubId} open={createOpen} onClose={() => setCreateOpen(false)} />
    </div>
  );
}

function EventCard({ item, clubId, isAdmin }) {
  const { event, state, next, last } = item;
  const { user } = useAuth();
  const { data: invites = [] } = useEventInvites(event.id);
  const deleteEvent = useDeleteClubEvent(clubId);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  // Descrição formatada (docs/59): na lista vai o resumo sem a marcação.
  const richText = useFeatureFlag(FEATURE_FLAG.EVENT_RICH_TEXT);

  const canManage = isAdmin || event.created_by === user?.uid;
  const participantCount = invites.filter((r) => r.status !== INVITE_STATUS.INVITED).length;
  // A data que importa: a PRÓXIMA no evento em aberto, a ÚLTIMA no encerrado
  // (o evento de várias datas mostrava sempre a primeira, já passada).
  const closedEvent = state === 'encerrado';
  const when = next != null
    ? formatDateTime(next)
    : (closedEvent || state === 'recorrente') && last != null
      ? t('Última data: {data}', { data: formatDateTime(last) })
      : formatDateTime(event.starts_at);
  const badge = STATE_BADGE[state];
  const BadgeIcon = badge?.icon;
  const gameDay = isGameDayEvent(event.type);
  const isPrivate = isPrivateEvent(event);

  const handleDelete = async () => {
    try {
      await deleteEvent.mutateAsync(event.id);
      toast.success(t('Evento removido.'));
      setConfirmDelete(false);
    } catch (err) {
      toast.error(err.message || t('Não foi possível remover o evento.'));
    }
  };

  return (
    <V2Surface className="p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {/* O título vem primeiro, numa linha própria: no meio dos selos ele
              quebrava em lugares diferentes a cada evento. */}
          <h4 className="break-words font-display text-base font-bold text-ink">{event.title}</h4>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {badge && <V2Badge tone={badge.tone}><BadgeIcon className="h-3 w-3" /> {t(badge.label)}</V2Badge>}
            <V2Badge tone={TYPE_TONE[event.type] || 'neutral'}>{eventTypeLabel(event.type)}</V2Badge>
            <V2Badge tone="neutral">
              {isPrivate ? <Lock className="h-3 w-3" /> : <Globe className="h-3 w-3" />}
              {isPrivate ? t('Privado') : t('Público')}
            </V2Badge>
            {event.recurring && <V2Badge tone="neutral"><Repeat className="h-3 w-3" /> {t('Recorrente')}</V2Badge>}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-500">
            {when && <span className="inline-flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5" /> {when}</span>}
            {event.location && <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" /> {event.location}</span>}
            <span className="inline-flex items-center gap-1"><Users className="h-3.5 w-3.5" /> {tn(participantCount, '{n} participante', '{n} participantes')}</span>
          </div>
        </div>
        {canManage && (
          <button
            type="button"
            aria-label={t('Remover evento')}
            title={t('Remover evento')}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-gray-500 transition-colors hover:bg-red-50 hover:text-red-600 coarse:h-11 coarse:w-11"
            onClick={() => setConfirmDelete(true)}
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>

      {event.description && (richText
        ? <p className="mt-3 line-clamp-3 text-sm leading-6 text-gray-600">{plainTextExcerpt(event.description, 280)}</p>
        : <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-gray-600">{event.description}</p>)}

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-gray-100 pt-3">
        <V2Button size="sm" variant="ghost" onClick={() => setEditOpen(true)}><Pencil className="h-3.5 w-3.5" /> {t('Editar')}</V2Button>
        <V2Button asChild size="sm" variant="secondary" className="ml-auto">
          <Link to={`/clubes/${clubId}/eventos/${event.id}`}>
            {closedEvent ? t('Ver evento') : gameDay ? t('Organizar / ingressar') : t('Ingressar no evento')} <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </V2Button>
      </div>

      <EventFormDialog clubId={clubId} event={event} open={editOpen} onClose={() => setEditOpen(false)} />
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={t('Remover evento')}
        description={t('Tem certeza que deseja remover “{titulo}”?', { titulo: event.title })}
        confirmLabel={t('Remover')}
        destructive
        loading={deleteEvent.isPending}
        onConfirm={handleDelete}
      />
    </V2Surface>
  );
}
