import React, { Suspense, lazy, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Trash2, UserPlus, Users, Globe, Lock, Link2, Ticket, Mail } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { UserAvatar } from '@/components/ui/user-avatar';
import PersonPicker from '@/v2/components/people/PersonPicker';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import {
  useEventInvites,
  useInviteToEvent,
  useSetEventResponse,
  useRemoveEventInvite,
  useUpdateEvent,
  useClubMembers,
} from '@/modules/clubs/hooks/useClubs';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { useAthletes } from '@/modules/athletes/hooks/useAthletes';
import { useAttendEvent, useAttendEventFor, useEventSeats } from '@/modules/events/hooks/useEventInvite';
import {
  attendCategories, attendTotals, categoryOf, companionHosts, ownSeatUids, partyCounts, selfEntry,
} from '@/modules/events/domain/seats';
import {
  INVITE_STATUS,
  INVITE_STATUS_LABELS,
  INVITE_SOURCE,
  EVENT_VISIBILITY,
  isPrivateEvent,
} from '@/modules/clubs/domain/constants';
import { V2Badge, V2Button, V2EmptyState, V2ErrorState, V2Skeleton, V2Surface } from '@/v2/ui/primitives';
import { t } from '@/core/i18n';

const EventInviteLinkPanel = lazy(() => import('@/v2/components/events/EventInviteLinkPanel'));
const EventGuestEmailInvites = lazy(() => import('@/v2/components/events/EventOutsidePeople'));
const EventSeatsSettings = lazy(() => import('@/v2/components/events/EventSeatsSettings'));
const EventAttendanceCard = lazy(() => import('@/v2/components/events/EventAttendanceCard'));
// "Em que turno você joga?" — só quando a organização perguntou (docs/61 §12.5).
const EventTurnQuestion = lazy(() => import('@/v2/components/events/planner/EventTurnQuestion'));

/** A cor da resposta: vou (verde), talvez (âmbar), não vou (vermelho), sem resposta (neutro). */
const TOM_DA_RESPOSTA = { [INVITE_STATUS.GOING]: 'green', [INVITE_STATUS.MAYBE]: 'amber', [INVITE_STATUS.NOT_GOING]: 'red', [INVITE_STATUS.WAITLIST]: 'amber' };

/**
 * Os participantes do evento. Na página pública (`gestao` falso) é a visão de
 * quem participa: a própria resposta, a lista e o convite a amigos. Em "Gerir
 * evento" (`gestao`, docs/59 §8) é a da organização: visibilidade, vagas,
 * convite por link e tirar alguém da lista — e nada da própria resposta.
 */
export default function V2EventParticipantsPanel({ event, clubId, gestao = false }) {
  const { user } = useAuth();
  const linkLigado = useFeatureFlag(FEATURE_FLAG.EVENT_INVITE_LINKS);
  const { data: invites = [], isLoading, isError, refetch } = useEventInvites(event.id);
  // Sem a lista de convites não se sabe quem já participa: "Participar" e
  // "Convidar" poderiam repetir o que já foi feito, e "sem participantes"
  // seria uma afirmação sobre o que não se viu (docs/27-FALHA-NAO-E-VAZIO.md).
  const convitesFalharam = isError;
  // Enquanto carrega também não se sabe: o botão só aparece com a lista na mão.
  const semSaberQuemParticipa = convitesFalharam || isLoading;
  const setResponse = useSetEventResponse(event);
  // Com o convite por link ligado, a resposta passa pelo servidor: vagas,
  // lista de espera, acompanhantes e prazo (docs/59 §5).
  const seats = useEventSeats(event.id, { enabled: linkLigado });
  const attend = useAttendEvent(event.id);
  const removeInvite = useRemoveEventInvite(event.id);
  const updateEvent = useUpdateEvent(event.id);
  const [inviteOpen, setInviteOpen] = useState(false);
  // "Responder por": quem organiza registra a resposta que a pessoa deu por fora.
  const [respondendoPor, setRespondendoPor] = useState(null);
  const hosts = useMemo(() => companionHosts(invites), [invites]);

  const isPrivate = isPrivateEvent(event);
  const isManager = user?.uid === event.created_by;
  const myInvite = invites.find((i) => i.user_id === user?.uid);
  const myStatus = myInvite?.status;

  const amParticipant = !!myInvite && myStatus !== INVITE_STATUS.INVITED;
  const amInvited = myStatus === INVITE_STATUS.INVITED;
  const vou = linkLigado ? [INVITE_STATUS.GOING, INVITE_STATUS.MAYBE].includes(myStatus) : amParticipant;
  const perguntaTurno = vou && !semSaberQuemParticipa ? (
    <Suspense fallback={null}><div className="mt-3"><EventTurnQuestion eventId={event.id} /></div></Suspense>
  ) : null;

  const handleJoin = async () => {
    try {
      await setResponse.mutateAsync(INVITE_STATUS.GOING);
      toast.success(t('Você agora participa deste evento.'));
    } catch (err) {
      toast.error(err.message || t('Não foi possível participar.'));
    }
  };

  const handleAnswer = async (answer, party, selfCat) => {
    try {
      const r = await attend.mutateAsync({ answer, party, selfCat });
      toast.success(r?.status === INVITE_STATUS.WAITLIST ? t('Evento lotado: você entrou na lista de espera.') : t('Resposta registrada.'));
    } catch (err) {
      toast.error(t(err?.message || 'Não foi possível concluir. Tente de novo.'));
    }
  };

  const handleLeave = async () => {
    try {
      await removeInvite.mutateAsync(user.uid);
      toast.success(t('Você saiu do evento.'));
    } catch (err) {
      toast.error(err.message || t('Não foi possível sair.'));
    }
  };

  const handleRemove = async (userId) => {
    try {
      await removeInvite.mutateAsync(userId);
    } catch (err) {
      toast.error(err.message || t('Não foi possível remover.'));
    }
  };

  const handleVisibility = async (visibility) => {
    try {
      await updateEvent.mutateAsync({ visibility });
      toast.success(visibility === EVENT_VISIBILITY.PRIVATE ? t('Evento agora é privado.') : t('Evento agora é público.'));
    } catch (err) {
      toast.error(err.message || t('Não foi possível alterar a visibilidade.'));
    }
  };

  const contar = (st) => invites.filter((i) => i.status === st).length;
  // As categorias em que se confirma (docs/59 §5.3) e quantos confirmados em cada.
  const cats = attendCategories(seats.data?.categories);
  const porCategoria = linkLigado ? attendTotals(invites, cats) : [];
  const nomeDaCategoria = (quem) => t(categoryOf(quem, cats)?.name || '');
  // Acompanhante que respondeu por conta própria já conta como participante.
  const proprios = ownSeatUids(invites.map((i) => ({ uid: i.user_id, status: i.status })));
  const counts = {
    going: contar(INVITE_STATUS.GOING),
    maybe: contar(INVITE_STATUS.MAYBE),
    notGoing: contar(INVITE_STATUS.NOT_GOING),
    invited: contar(INVITE_STATUS.INVITED) - invites.filter((i) => i.status === INVITE_STATUS.INVITED && hosts.get(i.user_id)?.status === INVITE_STATUS.GOING).length,
    waitlist: contar(INVITE_STATUS.WAITLIST),
    companions: invites.filter((i) => i.status === INVITE_STATUS.GOING)
      .reduce((n, i) => n + (i.party || []).filter((p) => !(p?.uid && proprios.has(p.uid))).length, 0),
  };

  return (
    <div className="space-y-4">
      {/* Visibilidade: só em "Gerir evento". */}
      {gestao && <V2Surface className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {isPrivate ? <Lock className="h-5 w-5 text-amber-600" /> : <Globe className="h-5 w-5 text-ink" />}
            <div>
              <h3 className="font-display text-sm font-bold text-ink">{isPrivate ? t('Evento privado') : t('Evento público')}</h3>
              <p className="text-xs text-gray-500">
                {isPrivate ? t('Visível apenas para participantes e convidados.') : t('Visível para todos os atletas do clube.')}
              </p>
            </div>
          </div>
          <div className="flex gap-1.5">
            <V2Button size="sm" variant={!isPrivate ? 'primary' : 'ghost'} onClick={() => handleVisibility(EVENT_VISIBILITY.PUBLIC)} disabled={updateEvent.isPending || !isPrivate}>
              <Globe className="h-4 w-4" /> {t('Público')}
            </V2Button>
            <V2Button size="sm" variant={isPrivate ? 'primary' : 'ghost'} onClick={() => handleVisibility(EVENT_VISIBILITY.PRIVATE)} disabled={updateEvent.isPending || isPrivate}>
              <Lock className="h-4 w-4" /> {t('Privado')}
            </V2Button>
          </div>
        </div>
      </V2Surface>}

      {/* Minha participação: só na página pública. */}
      {gestao ? null : linkLigado ? (
        <V2Surface className="p-4 sm:p-5">
          <h3 className="mb-3 font-display text-sm font-bold text-ink">{t('Sua participação')}</h3>
          {seats.isLoading || isLoading ? (
            <V2Skeleton className="h-20 rounded-3xl" />
          ) : seats.isError || convitesFalharam ? (
            <V2ErrorState inline title={t('Não foi possível carregar a sua resposta')} onRetry={() => { seats.refetch(); refetch(); }} />
          ) : (
            <Suspense fallback={<V2Skeleton className="h-20 rounded-3xl" />}>
              <EventAttendanceCard seats={seats.data} myStatus={myStatus} myParty={myInvite?.party} mySelfCat={myInvite?.self_cat} pending={attend.isPending} onAnswer={handleAnswer}
                convidados={invites} ocultar={user?.uid ? [user.uid] : []} />
            </Suspense>
          )}
          {perguntaTurno}
          <p className="mt-3 text-xs text-gray-500">{t('Confirme sua presença em cada dia de jogo na aba “Detalhes e dias de jogo”.')}</p>
        </V2Surface>
      ) : (
      <V2Surface className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-bold text-ink">
              {semSaberQuemParticipa ? t('Sua participação') : amParticipant ? t('Você participa deste evento') : amInvited ? t('Você foi convidado') : t('Participe deste evento')}
            </h3>
            <p className="text-xs text-gray-500">{t('Confirme sua presença em cada dia de jogo na aba “Detalhes e dias de jogo”.')}</p>
          </div>
          {semSaberQuemParticipa ? null : amParticipant ? (
            <V2Button size="sm" variant="ghost" onClick={handleLeave} disabled={removeInvite.isPending || isManager}>{t('Sair do evento')}</V2Button>
          ) : (
            <V2Button size="sm" onClick={handleJoin} disabled={setResponse.isPending}>{amInvited ? t('Aceitar convite') : t('Participar')}</V2Button>
          )}
        </div>
        {perguntaTurno}
      </V2Surface>
      )}

      {/* Vagas, acompanhantes e prazo: só em "Gerir evento". */}
      {linkLigado && gestao && (
        <V2Surface className="p-4 sm:p-5" data-dica="evento-vagas">
          <div className="mb-3 flex items-center gap-2">
            <Ticket className="h-5 w-5 text-ink" aria-hidden="true" />
            <h3 className="font-display text-base font-bold text-ink">{t('Vagas, acompanhantes e prazo')}</h3>
          </div>
          <Suspense fallback={<V2Skeleton className="h-24 rounded-3xl" />}>
            <EventSeatsSettings eventId={event.id} />
          </Suspense>
        </V2Surface>
      )}

      {/* Convite por link (flag `event_invite_links`): só em "Gerir evento". */}
      {linkLigado && gestao && (
        <V2Surface className="p-4 sm:p-5" data-dica="evento-convite-link">
          <div className="mb-3 flex items-center gap-2">
            <Link2 className="h-5 w-5 text-ink" aria-hidden="true" />
            <h3 className="font-display text-base font-bold text-ink">{t('Convite por link')}</h3>
          </div>
          <Suspense fallback={<V2Skeleton className="h-20 rounded-3xl" />}>
            <EventInviteLinkPanel alvo={{ kind: 'club_event', id: event.id }} title={event.title} />
          </Suspense>
        </V2Surface>
      )}

      {/* Convidar quem não está na plataforma, por nome e e-mail (docs/59 §4.1): só em "Gerir evento". */}
      {linkLigado && gestao && (
        <V2Surface className="p-4 sm:p-5" data-dica="evento-convite-email">
          <div className="mb-3 flex items-center gap-2">
            <Mail className="h-5 w-5 text-ink" aria-hidden="true" />
            <h3 className="font-display text-base font-bold text-ink">{t('Convidar quem não está na plataforma')}</h3>
          </div>
          <Suspense fallback={<V2Skeleton className="h-20 rounded-3xl" />}>
            <EventGuestEmailInvites event={event} />
          </Suspense>
        </V2Surface>
      )}

      {/* Participantes */}
      <V2Surface className="p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-ink" />
            <h3 className="font-display text-base font-bold text-ink">{t('Participantes do evento')}</h3>
          </div>
          {!convitesFalharam && (
            <V2Button size="sm" variant="ghost" onClick={() => setInviteOpen(true)}><UserPlus className="h-4 w-4" /> {t('Convidar atletas')}</V2Button>
          )}
        </div>

        {!convitesFalharam && (
          <div className="mt-3 flex flex-wrap gap-2">
            <V2Badge tone="green">{t('{n} vão', { n: counts.going })}</V2Badge>
            {counts.companions > 0 && <V2Badge tone="green">{t('+{n} acompanhantes', { n: counts.companions })}</V2Badge>}
            {porCategoria.map((c) => <V2Badge key={c.id} tone="neutral">{`${t(c.name)}: ${c.count}`}</V2Badge>)}
            {counts.waitlist > 0 && <V2Badge tone="amber">{t('{n} na lista de espera', { n: counts.waitlist })}</V2Badge>}
            {counts.maybe > 0 && <V2Badge tone="amber">{t('{n} talvez', { n: counts.maybe })}</V2Badge>}
            {counts.notGoing > 0 && <V2Badge tone="red">{t('{n} não vão', { n: counts.notGoing })}</V2Badge>}
            <V2Badge tone="neutral">{t('{n} sem resposta', { n: counts.invited })}</V2Badge>
          </div>
        )}

        <div className="mt-4">
          {isLoading ? (
            <V2Skeleton className="h-20 rounded-3xl" />
          ) : convitesFalharam ? (
            <V2ErrorState
              inline
              title={t('Não foi possível carregar os participantes')}
              description={t('Eles continuam no evento — só não conseguimos buscá-los agora.')}
              onRetry={() => refetch()}
            />
          ) : invites.length === 0 ? (
            <V2EmptyState icon={Users} title={t('Sem participantes ainda')} description={t('Convide os atletas do clube para integrarem o evento.')} />
          ) : (
            <div className="divide-y divide-gray-100">
              {invites.map((inv) => {
                const canRemove = gestao;
                return (
                  <div key={inv.id} className="flex items-center justify-between gap-3 py-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <UserAvatar name={inv.user_name} photoUrl={inv.user_photo} size="sm" />
                      <div className="min-w-0">
                        <div className="truncate text-sm font-bold text-ink">
                          {inv.user_name}
                          {inv.user_id === event.created_by && <span className="ml-1 text-xs text-ink">{t('(organizador)')}</span>}
                        </div>
                        {inv.source === INVITE_SOURCE.PLATFORM && <div className="text-2xs text-gray-500">{t('Convidado da plataforma')}</div>}
                        {inv.source === INVITE_SOURCE.LINK && <div className="text-2xs text-gray-500">{t('Chegou pelo link de convite')}</div>}
                        {inv.source === INVITE_SOURCE.EMAIL && <div className="text-2xs text-gray-500">{t('Convidado pelo e-mail')}</div>}
                        {inv.status === INVITE_STATUS.INVITED && hosts.get(inv.user_id) && (
                          <div className="text-2xs text-gray-500">{t('Vai com {nome}', { nome: hosts.get(inv.user_id).host.user_name || t('Atleta') })}</div>
                        )}
                        {inv.answered_by && inv.status !== INVITE_STATUS.INVITED && (
                          <div className="text-2xs text-gray-500">{t('Resposta registrada por {nome}', { nome: inv.answered_by_name || t('a organização') })}</div>
                        )}
                        {linkLigado && (inv.status === INVITE_STATUS.GOING || inv.status === INVITE_STATUS.MAYBE || inv.status === INVITE_STATUS.WAITLIST) && (
                          <div className="text-2xs text-gray-500">{nomeDaCategoria(selfEntry(inv))}</div>
                        )}
                        {partyCounts(inv.party).total > 0 && (
                          <div className="text-2xs text-gray-500">
                            {t('Com: {nomes}', {
                              nomes: inv.party.map((p) => `${p.name || t('sem nome')}${linkLigado ? ` (${nomeDaCategoria(p)})` : ''}`).join(', '),
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <V2Badge tone={TOM_DA_RESPOSTA[inv.status] || 'neutral'}>
                        {t(INVITE_STATUS_LABELS[inv.status] || INVITE_STATUS_LABELS[INVITE_STATUS.INVITED])}
                      </V2Badge>
                      {gestao && linkLigado && (
                        <V2Button type="button" size="sm" variant="ghost" onClick={() => setRespondendoPor(inv)}
                          aria-label={t('Responder por {nome}', { nome: inv.user_name || t('Atleta') })}>
                          {t('Responder')}
                        </V2Button>
                      )}
                      {canRemove && inv.user_id !== event.created_by && (
                        <button type="button" onClick={() => handleRemove(inv.user_id)} className="text-gray-500 transition-colors hover:text-red-600" title={t('Remover')} aria-label={t('Remover {nome} do evento', { nome: inv.user_name || t('Atleta') })}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </V2Surface>

      <InviteDialog open={inviteOpen} onClose={() => setInviteOpen(false)} event={event} clubId={clubId} invites={invites} />
      {respondendoPor && (
        <AnswerForDialog event={event} invite={respondendoPor} invites={invites} seats={seats.data}
          onClose={() => setRespondendoPor(null)} />
      )}
    </div>
  );
}

/**
 * Quem organiza responde por um convidado que avisou por fora (docs/59 §5.2):
 * a mesma resposta e o mesmo grupo da pessoa, marcados como registrados pela
 * organização. Ela é avisada, e a resposta dela depois vale por cima.
 */
function AnswerForDialog({ event, invite, invites, seats, onClose }) {
  const attendFor = useAttendEventFor(event.id);
  const nome = invite.user_name || t('Atleta');
  const responder = async (answer, party, selfCat) => {
    try {
      const r = await attendFor.mutateAsync({ uid: invite.user_id, answer, party, selfCat });
      toast.success(r?.status === INVITE_STATUS.WAITLIST
        ? t('Evento lotado: {nome} entrou na lista de espera.', { nome })
        : t('Resposta de {nome} registrada. Avisamos a pessoa.', { nome }));
      onClose();
    } catch (err) {
      toast.error(t(err?.message || 'Não foi possível concluir. Tente de novo.'));
    }
  };
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('Responder por {nome}', { nome })}</DialogTitle>
          <DialogDescription>
            {t('Use quando a pessoa avisou por fora (mensagem, ligação). A resposta aparece como registrada pela organização, a pessoa recebe um aviso e, se ela mesma responder depois, vale a dela.')}
          </DialogDescription>
        </DialogHeader>
        <Suspense fallback={<V2Skeleton className="h-24 rounded-3xl" />}>
          <EventAttendanceCard seats={seats} myStatus={invite.status} myParty={invite.party} mySelfCat={invite.self_cat} pending={attendFor.isPending}
            onAnswer={responder} paraOutro={nome} convidados={invites} ocultar={[invite.user_id]} />
        </Suspense>
        <DialogFooter>
          <V2Button type="button" variant="ghost" onClick={onClose}>{t('Fechar')}</V2Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function InviteDialog({ open, onClose, event, clubId, invites }) {
  const invite = useInviteToEvent(event);
  const { data: members = [] } = useClubMembers(clubId);
  const { data: athletes = [] } = useAthletes();

  const invitedIds = useMemo(() => new Set(invites.map((i) => i.user_id)), [invites]);

  const clubPool = useMemo(() => {
    const map = new Map();
    members.forEach((m) => {
      if (!m.user_id || invitedIds.has(m.user_id) || map.has(m.user_id)) return;
      map.set(m.user_id, { user_id: m.user_id, user_name: m.user_name || t('Atleta'), user_photo: m.photo_url || '', source: INVITE_SOURCE.CLUB });
    });
    return Array.from(map.values()).sort((a, b) => a.user_name.localeCompare(b.user_name));
  }, [members, invitedIds]);

  const platformPool = useMemo(() => {
    const memberIds = new Set(members.map((m) => m.user_id));
    const map = new Map();
    athletes.forEach((a) => {
      if (!a.id || invitedIds.has(a.id) || memberIds.has(a.id) || map.has(a.id)) return;
      map.set(a.id, { user_id: a.id, user_name: a.platform_name || t('Atleta'), user_photo: a.photo_url || '', source: INVITE_SOURCE.PLATFORM });
    });
    return Array.from(map.values()).sort((a, b) => a.user_name.localeCompare(b.user_name));
  }, [athletes, members, invitedIds]);

  // Uma lista só, no seletor padrão: quem é do clube vem marcado.
  const pessoas = useMemo(() => [...clubPool, ...platformPool].map((p) => ({
    ...p, name: p.user_name, photo_url: p.user_photo, origem: p.source === INVITE_SOURCE.CLUB ? t('Do clube') : t('Da plataforma'),
  })), [clubPool, platformPool]);

  const handleInvite = async (target) => {
    try {
      await invite.mutateAsync(target);
      toast.success(t('Convite enviado para {nome}.', { nome: target.user_name }));
    } catch (err) {
      toast.error(err.message || t('Não foi possível convidar.'));
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('Convidar atletas')}</DialogTitle>
          <DialogDescription>
            {t('Convide atletas do clube ou de toda a plataforma — eles recebem uma notificação para responder. Quem ainda não está na plataforma é convidado pelo e-mail, em Gerir evento → Participantes.')}
          </DialogDescription>
        </DialogHeader>
        <PersonPicker
          pessoas={pessoas}
          onEscolher={({ name: _n, photo_url: _f, origem: _o, ...alvo }) => handleInvite(alvo)}
          rotuloAcao={t('Convidar')}
          detalhe={(p) => p.origem}
          vazio={t('Nenhum atleta disponível.')}
        />
        <DialogFooter>
          <V2Button variant="ghost" onClick={onClose}>{t('Fechar')}</V2Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

