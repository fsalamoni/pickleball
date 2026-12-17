/**
 * PRESENÇA no dia do evento (docs/59 §9; no evento de pessoa, docs/65 §4.3):
 * quem organiza marca quem chegou, entre quem confirmou. A marca mora no
 * servidor (`event_ops`); o pagamento em dinheiro na hora é lançado no
 * Financeiro, a um toque daqui. O evento de clube lê as respostas em
 * `event_invites`; o de pessoa, na lista do evento (`pe_people`).
 */
import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Check, Wallet } from 'lucide-react';
import { UserAvatar } from '@/components/ui/user-avatar';
import { useEventInvites } from '@/modules/clubs/hooks/useClubs';
import { usePersonEventPeople } from '@/modules/events/hooks/usePersonEvents';
import { useEventCheckinPeople, useEventOps, useEventOpsAction } from '@/modules/events/hooks/useEventManage';
import { checkinSummary } from '@/modules/events/domain/ops';
import { V2Button, V2EmptyState, V2ErrorState, V2SearchInput, V2Skeleton } from '@/v2/ui/primitives';
import { t, fmtData } from '@/core/i18n';

/**
 * `staff`: quem marca a presença pela função da equipe (docs/65 §8.4) e não
 * organiza: a lista vem do servidor (`checkin_people`), sem contato.
 */
export default function EventCheckinPanel({ event, financeOn = false, kind = 'club_event', staff = false }) {
  if (staff) return <StaffCheckin event={event} financeOn={financeOn} kind={kind} />;
  return kind === 'person_event'
    ? <PersonCheckin event={event} financeOn={financeOn} />
    : <ClubCheckin event={event} financeOn={financeOn} />;
}

function ClubCheckin({ event, financeOn }) {
  return <Checkin event={event} financeOn={financeOn} convites={useEventInvites(event.id)} ops={useEventOps(event.id)} kind="club_event" />;
}

function StaffCheckin({ event, financeOn, kind }) {
  const q = useEventCheckinPeople(event.id, { kind });
  const convites = useMemo(
    () => ({ ...q, data: q.data ? q.data.people.map((p) => ({ ...p, party: Array.from({ length: p.party_count || 0 }) })) : q.data }),
    [q],
  );
  const ops = useMemo(() => ({ ...q, data: q.data ? { checkins: q.data.checkins } : q.data }), [q]);
  return <Checkin event={event} financeOn={financeOn} convites={convites} ops={ops} kind={kind} />;
}

/** A lista do evento de pessoa no formato das respostas do clube. */
function PersonCheckin({ event, financeOn }) {
  const q = usePersonEventPeople(event.id);
  const data = useMemo(
    () => (q.data ? q.data.map((p) => ({ user_id: p.uid, user_name: p.name, user_photo: p.photo, status: p.status })) : q.data),
    [q.data],
  );
  return <Checkin event={event} financeOn={financeOn} convites={{ ...q, data }} ops={useEventOps(event.id, { kind: 'person_event' })} kind="person_event" />;
}

function Checkin({ event, financeOn, convites, ops, kind }) {
  const acao = useEventOpsAction(event.id, { kind });
  const [busca, setBusca] = useState('');
  const [mexendo, setMexendo] = useState(null);

  const vao = useMemo(
    () => (convites.data || []).filter((i) => i.status === 'going' && i.user_id)
      .sort((a, b) => String(a.user_name || '').localeCompare(String(b.user_name || ''))),
    [convites.data],
  );
  if (convites.isLoading || ops.isLoading) return <V2Skeleton className="h-40 rounded-3xl" />;
  if (convites.isError || ops.isError) {
    return (
      <V2ErrorState
        inline
        title={t('Não foi possível carregar a presença')}
        description={t('A conexão falhou. Ninguém foi desmarcado.')}
        onRetry={() => { convites.refetch(); ops.refetch(); }}
      />
    );
  }
  const checkins = ops.data?.checkins || {};
  const resumo = checkinSummary(vao, checkins);
  const termo = busca.trim().toLowerCase();
  const lista = termo ? vao.filter((i) => String(i.user_name || '').toLowerCase().includes(termo)) : vao;

  const marcar = async (uid, present) => {
    setMexendo(uid);
    try {
      await acao.mutateAsync({ action: 'checkin', uid, present });
    } catch (err) {
      toast.error(err.message || t('Não foi possível concluir. Tente de novo.'));
    } finally {
      setMexendo(null);
    }
  };

  if (!vao.length) {
    return (
      <V2EmptyState
        icon={Check}
        title={t('Ninguém confirmou ainda')}
        description={t('Quem disser "vou" aparece aqui para você marcar a chegada no dia.')}
      />
    );
  }

  return (
    <div className="space-y-4" data-dica="evento-presenca">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-gray-600" aria-live="polite">
          <span className="text-lg font-black text-ink">{resumo.arrived}</span> {t('de {total} chegaram', { total: resumo.people })}
          {resumo.seats > resumo.people && (
            <span className="text-gray-500"> · {t('{n} de {total} lugares, com quem acompanha', { n: resumo.arrivedSeats, total: resumo.seats })}</span>
          )}
        </p>
        {financeOn && (
          <Link to="?aba=financeiro" className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-ink hover:underline">
            <Wallet className="h-4 w-4" aria-hidden="true" /> {t('Receber um pagamento na hora')}
          </Link>
        )}
      </div>
      {vao.length > 8 && (
        <V2SearchInput value={busca} onChange={(e) => setBusca(e.target.value)} placeholder={t('Buscar pelo nome')} aria-label={t('Buscar pelo nome')} />
      )}
      <ul className="divide-y divide-gray-100">
        {lista.map((i) => {
          const chegou = Boolean(checkins[i.user_id]);
          const extra = Array.isArray(i.party) ? i.party.length : 0;
          return (
            <li key={i.user_id} className="flex items-center justify-between gap-3 py-2">
              <span className="flex min-w-0 items-center gap-2">
                <UserAvatar name={i.user_name} photoUrl={i.user_photo} size="sm" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-bold text-ink">{i.user_name || t('Participante')}</span>
                  <span className="block text-xs text-gray-500">
                    {extra > 0 && t('+{n} acompanhante(s)', { n: extra })}
                    {extra > 0 && chegou && ' · '}
                    {chegou && t('chegou às {hora}', { hora: fmtData(new Date(checkins[i.user_id].ms), { hour: '2-digit', minute: '2-digit' }) })}
                  </span>
                </span>
              </span>
              <V2Button
                type="button"
                size="sm"
                variant={chegou ? 'primary' : 'ghost'}
                aria-pressed={chegou}
                disabled={mexendo === i.user_id}
                onClick={() => marcar(i.user_id, !chegou)}
              >
                <Check className="h-4 w-4" aria-hidden="true" /> {chegou ? t('Chegou') : t('Marcar chegada')}
              </V2Button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
