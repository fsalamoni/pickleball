/**
 * ADMINISTRADORES do evento de clube (flag `event_admins`, docs/59 §8). Quem
 * criou o evento, quem administra o clube e o admin da plataforma escolhem até
 * 10 membros do clube para organizar junto; os outros administradores veem a
 * lista. Tudo pelo servidor (`eventManage`): a lista não mora no evento, que
 * quem participa consegue editar.
 */
import React, { useMemo } from 'react';
import { toast } from 'sonner';
import { ShieldCheck, Trash2 } from 'lucide-react';
import PersonPicker from '@/v2/components/people/PersonPicker';
import { UserAvatar } from '@/components/ui/user-avatar';
import { useClubMembers } from '@/modules/clubs/hooks/useClubs';
import { useSetEventAdmins } from '@/modules/events/hooks/useEventManage';
import { EVENT_ADMINS_MAX } from '@/modules/events/domain/manage';
import { V2Button } from '@/v2/ui/primitives';
import { t } from '@/core/i18n';

export default function EventAdminsPanel({ event, role }) {
  const admins = useMemo(() => role?.admins || [], [role]);
  const podeMudar = role?.owner === true;
  const salvar = useSetEventAdmins(event.id);
  const membros = useClubMembers(podeMudar ? event.club_id : null);

  const excluir = useMemo(() => {
    const m = new Map();
    admins.forEach((a) => m.set(a.uid, t('Já é administrador')));
    if (event.created_by) m.set(event.created_by, t('Criou o evento'));
    (membros.data || []).forEach((x) => { if (x.role === 'admin' && !m.has(x.user_id)) m.set(x.user_id, t('Administra o clube')); });
    return m;
  }, [admins, event.created_by, membros.data]);

  const gravar = async (uids, ok) => {
    try {
      await salvar.mutateAsync(uids);
      toast.success(ok);
    } catch (err) {
      toast.error(err.message || t('Não foi possível concluir. Tente de novo.'));
    }
  };
  const lista = admins.map((a) => a.uid);

  return (
    <div className="space-y-4" data-dica="evento-administradores">
      <p className="text-sm text-gray-600">
        {t('Quem criou o evento e quem administra o clube já organizam. Os administradores que você escolher aqui organizam junto: participantes, datas, vagas, convite, mural, financeiro e os dias de jogo do evento.')}
      </p>

      {admins.length > 0 ? (
        <ul className="divide-y divide-gray-100">
          {admins.map((a) => (
            <li key={a.uid} className="flex items-center justify-between gap-3 py-2">
              <span className="flex min-w-0 items-center gap-2">
                <UserAvatar name={a.name} photoUrl={a.photo} size="sm" />
                <span className="truncate text-sm font-bold text-ink">{a.name}</span>
              </span>
              {podeMudar && (
                <V2Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={salvar.isPending}
                  onClick={() => gravar(lista.filter((u) => u !== a.uid), t('{nome} deixou de administrar o evento.', { nome: a.name }))}
                  aria-label={t('Tirar {nome} da administração', { nome: a.name })}
                >
                  <Trash2 className="h-4 w-4" /> {t('Tirar')}
                </V2Button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="flex items-center gap-2 text-sm text-gray-500">
          <ShieldCheck className="h-4 w-4" aria-hidden="true" /> {t('Só quem criou o evento e quem administra o clube organizam por enquanto.')}
        </p>
      )}

      {podeMudar ? (
        admins.length >= EVENT_ADMINS_MAX ? (
          <p className="text-sm text-gray-500">{t('O evento já tem 10 administradores, o máximo.')}</p>
        ) : (
          <PersonPicker
            pessoas={membros.data || []}
            carregando={membros.isLoading}
            falhou={membros.isError}
            onRetry={() => membros.refetch()}
            excluir={excluir}
            rotulo={t('Membros do clube')}
            rotuloAcao={t('Tornar administrador')}
            onEscolher={(p) => gravar([...lista, p.user_id], t('{nome} agora administra o evento.', { nome: p.user_name || t('Atleta') }))}
          />
        )
      ) : (
        <p className="text-xs text-gray-500">{t('Quem escolhe os administradores é quem criou o evento ou administra o clube.')}</p>
      )}
    </div>
  );
}
