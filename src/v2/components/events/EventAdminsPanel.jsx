/**
 * ADMINISTRADORES do evento de clube (flag `event_admins`, docs/59 §8). Quem
 * criou o evento, quem administra o clube e o admin da plataforma escolhem até
 * 10 pessoas para organizar junto: membros do clube, atletas da plataforma ou
 * pessoas de FORA dela, por nome e e-mail (assumem quando criam a conta com o
 * e-mail confirmado). Os outros administradores veem a lista. Tudo pelo
 * servidor (`eventManage`): a lista não mora no evento, que quem participa
 * consegue editar.
 */
import React, { useMemo } from 'react';
import { toast } from 'sonner';
import { ShieldCheck, Trash2 } from 'lucide-react';
import PersonPicker from '@/v2/components/people/PersonPicker';
import { UserAvatar } from '@/components/ui/user-avatar';
import { useClubMembers } from '@/modules/clubs/hooks/useClubs';
import { useAthletes } from '@/modules/athletes/hooks/useAthletes';
import { useEventAdminEmail, useSetEventAdmins } from '@/modules/events/hooks/useEventManage';
import { EVENT_ADMINS_MAX } from '@/modules/events/domain/manage';
import { OutsidePersonForm, PendingOutsidePeople, eventSignupLink } from '@/v2/components/events/EventOutsidePeople';
import { V2Button } from '@/v2/ui/primitives';
import { t } from '@/core/i18n';

export default function EventAdminsPanel({ event, role }) {
  const admins = useMemo(() => role?.admins || [], [role]);
  const pendentes = useMemo(() => role?.pending_admins || [], [role]);
  const podeMudar = role?.owner === true;
  const salvar = useSetEventAdmins(event.id);
  const porEmail = useEventAdminEmail(event.id);
  const membros = useClubMembers(podeMudar ? event.club_id : null);
  const atletas = useAthletes(podeMudar);

  // Uma lista só: os membros do clube (marcados) e os atletas da plataforma.
  const pessoas = useMemo(() => {
    const m = new Map();
    (membros.data || []).forEach((x) => {
      if (x.user_id && !m.has(x.user_id)) m.set(x.user_id, { ...x, origem: t('Do clube') });
    });
    (atletas.data || []).forEach((a) => {
      if (a.id && !m.has(a.id)) m.set(a.id, { ...a, user_id: a.id, origem: t('Da plataforma') });
    });
    return [...m.values()];
  }, [membros.data, atletas.data]);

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
  const chamarPorEmail = async ({ name, email }) => {
    try {
      const r = await porEmail.mutateAsync({ action: 'admin_email_add', name, email });
      toast.success(r?.status === 'admin'
        ? t('{nome} já tem conta e agora administra o evento.', { nome: name })
        : t('Pronto. Mande o convite para {nome}: assume quando criar a conta com esse e-mail.', { nome: name }));
      return true;
    } catch (err) {
      toast.error(err.message || t('Não foi possível concluir. Tente de novo.'));
      return false;
    }
  };
  const tirarPendente = async (p) => {
    try {
      await porEmail.mutateAsync({ action: 'admin_email_remove', pendingId: p.id });
      toast.success(t('{nome} não vai mais administrar o evento.', { nome: p.name }));
    } catch (err) {
      toast.error(err.message || t('Não foi possível concluir. Tente de novo.'));
    }
  };
  const lista = admins.map((a) => a.uid);
  const cheio = admins.length + pendentes.length >= EVENT_ADMINS_MAX;
  const mensagem = (p) => t('Oi, {nome}! Você foi chamado para administrar o evento "{evento}" no PickleRush. Crie a sua conta com o e-mail {email} (e confirme o e-mail) para assumir: {link}', {
    nome: p.name, evento: event.title || t('Evento'), email: p.email, link: eventSignupLink(event),
  });

  return (
    <div className="space-y-4" data-dica="evento-administradores">
      <p className="text-sm text-gray-600">
        {t('Quem criou o evento e quem administra o clube já organizam. Os administradores que você escolher aqui (do clube, da plataforma ou de fora dela) organizam junto: participantes, datas, vagas, convite, mural, financeiro e os dias de jogo do evento.')}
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
      ) : pendentes.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-gray-500">
          <ShieldCheck className="h-4 w-4" aria-hidden="true" /> {t('Só quem criou o evento e quem administra o clube organizam por enquanto.')}
        </p>
      ) : null}

      {pendentes.length > 0 && (
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wide text-gray-500">{t('Esperando o cadastro')}</h4>
          <PendingOutsidePeople
            pessoas={pendentes}
            assunto={t('Convite para administrar o evento "{evento}"', { evento: event.title || t('Evento') })}
            mensagem={mensagem}
            onRemove={podeMudar ? tirarPendente : null}
            removing={porEmail.isPending}
          />
        </div>
      )}

      {podeMudar ? (
        cheio ? (
          <p className="text-sm text-gray-500">{t('O evento já tem 10 administradores, o máximo.')}</p>
        ) : (
          <>
            <PersonPicker
              pessoas={pessoas}
              carregando={membros.isLoading || atletas.isLoading}
              falhou={membros.isError || atletas.isError}
              onRetry={() => { membros.refetch(); atletas.refetch(); }}
              excluir={excluir}
              detalhe={(p) => p.origem}
              rotulo={t('Membros do clube e atletas da plataforma')}
              rotuloAcao={t('Tornar administrador')}
              onEscolher={(p) => gravar([...lista, p.user_id], t('{nome} agora administra o evento.', { nome: p.user_name || p.platform_name || t('Atleta') }))}
            />
            <div className="space-y-2 rounded-2xl border border-gray-100 p-3">
              <h4 className="text-sm font-bold text-ink">{t('Pessoa de fora da plataforma')}</h4>
              <p className="text-xs text-gray-500">
                {t('Escreva o nome e o e-mail. Depois mande o convite pelo seu e-mail ou WhatsApp: a pessoa assume quando criar a conta com esse e-mail e confirmá-lo. O pedido vale 90 dias.')}
              </p>
              <OutsidePersonForm idPrefix="evento-admin-fora" onAdd={chamarPorEmail} pending={porEmail.isPending} rotuloAcao={t('Chamar')} />
            </div>
          </>
        )
      ) : (
        <p className="text-xs text-gray-500">{t('Quem escolhe os administradores é quem criou o evento ou administra o clube.')}</p>
      )}
    </div>
  );
}
