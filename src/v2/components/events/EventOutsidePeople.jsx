/**
 * PESSOAS DE FORA DA PLATAFORMA no evento de clube (docs/59 §4.1 e §8.1):
 * o formulário de nome + e-mail e a lista de quem ainda não tem conta, com o
 * convite para mandar pelo e-mail ou pelo WhatsApp de quem organiza. A
 * plataforma não manda e-mail sozinha: o servidor guarda o pedido e reconhece a
 * pessoa quando ela cria a conta com aquele e-mail.
 */
import React, { useState } from 'react';
import { toast } from 'sonner';
import { Mail, MessageCircle, Trash2 } from 'lucide-react';
import { useEventGuestEmailAction, useEventGuestEmails } from '@/modules/events/hooks/useEventManage';
import { V2Button, V2ErrorState, V2Field, V2Input, V2Skeleton } from '@/v2/ui/primitives';
import { t } from '@/core/i18n';

const EMAIL = /^[^\s@/]+@[^\s@/]+\.[^\s@/]{2,}$/;

/** O link que a pessoa abre: entrar (ou criar a conta) e cair no evento. */
export function eventSignupLink(event, origin = typeof window !== 'undefined' ? window.location.origin : '') {
  return `${origin}/login?next=${encodeURIComponent(`/clubes/${event.club_id}/eventos/${event.id}`)}`;
}

/** Nome + e-mail. `onAdd` resolve quando o servidor guardou; o formulário limpa. */
export function OutsidePersonForm({ idPrefix, onAdd, pending, rotuloAcao }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const emailOk = EMAIL.test(email.trim());
  const enviar = async (e) => {
    e.preventDefault();
    if (!name.trim() || !emailOk) return;
    if (await onAdd({ name: name.trim(), email: email.trim().toLowerCase() })) {
      setName('');
      setEmail('');
    }
  };
  return (
    <form onSubmit={enviar} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
      <V2Field label={t('Nome')} htmlFor={`${idPrefix}-nome`}>
        <V2Input id={`${idPrefix}-nome`} value={name} maxLength={80} autoComplete="off" onChange={(e) => setName(e.target.value)} />
      </V2Field>
      <V2Field label={t('E-mail')} htmlFor={`${idPrefix}-email`}>
        <V2Input id={`${idPrefix}-email`} type="email" inputMode="email" value={email} maxLength={200} autoComplete="off" onChange={(e) => setEmail(e.target.value)} />
      </V2Field>
      <V2Button type="submit" disabled={pending || !name.trim() || !emailOk}>{rotuloAcao}</V2Button>
    </form>
  );
}

/**
 * Quem espera o cadastro: nome, e-mail, mandar o convite (e-mail ou WhatsApp)
 * e tirar. `mensagem(pessoa)` é o texto do convite.
 */
export function PendingOutsidePeople({ pessoas, mensagem, assunto, onRemove, removing }) {
  if (!pessoas.length) return null;
  return (
    <ul className="divide-y divide-gray-100">
      {pessoas.map((p) => {
        const texto = mensagem(p);
        return (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span className="min-w-0">
              <span className="block truncate text-sm font-bold text-ink">{p.name}</span>
              <span className="block truncate text-xs text-gray-500">
                {p.email} · {t('aguardando cadastro')}
              </span>
            </span>
            <span className="flex flex-wrap items-center gap-1">
              <a
                href={`mailto:${encodeURIComponent(p.email).replace('%40', '@')}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(texto)}`}
                className="inline-flex min-h-9 items-center gap-1 rounded-full px-3 text-xs font-bold text-ink hover:bg-gray-100 coarse:min-h-11"
                aria-label={t('Mandar o convite por e-mail para {nome}', { nome: p.name })}
              >
                <Mail className="h-4 w-4" aria-hidden="true" /> {t('E-mail')}
              </a>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(texto)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-9 items-center gap-1 rounded-full px-3 text-xs font-bold text-ink hover:bg-gray-100 coarse:min-h-11"
                aria-label={t('Mandar o convite pelo WhatsApp para {nome}', { nome: p.name })}
              >
                <MessageCircle className="h-4 w-4" aria-hidden="true" /> {t('WhatsApp')}
              </a>
              {onRemove && (
                <V2Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={removing}
                  onClick={() => onRemove(p)}
                  aria-label={t('Tirar {nome}', { nome: p.name })}
                >
                  <Trash2 className="h-4 w-4" /> {t('Tirar')}
                </V2Button>
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Convidar quem NÃO está na plataforma (Gerir evento → Participantes, com a
 * flag `event_invite_links`): nome + e-mail. Quem já tem conta com o e-mail é
 * convidado na hora; quem não tem fica esperando o cadastro.
 */
export default function EventGuestEmailInvites({ event }) {
  const lista = useEventGuestEmails(event.id);
  const acao = useEventGuestEmailAction(event.id);
  const adicionar = async ({ name, email }) => {
    try {
      const r = await acao.mutateAsync({ action: 'guest_email_add', name, email });
      toast.success(r?.status === 'pending'
        ? t('Pronto. Mande o convite para {nome}: ele aparece quando a pessoa criar a conta com esse e-mail.', { nome: name })
        : r?.status === 'already' ? t('{nome} já estava convidado.', { nome: name }) : t('{nome} já tem conta e foi convidado.', { nome: name }));
      return true;
    } catch (err) {
      toast.error(err.message || t('Não foi possível convidar.'));
      return false;
    }
  };
  const tirar = async (p) => {
    try {
      await acao.mutateAsync({ action: 'guest_email_remove', pendingId: p.id });
      toast.success(t('Convite de {nome} retirado.', { nome: p.name }));
    } catch (err) {
      toast.error(err.message || t('Não foi possível concluir. Tente de novo.'));
    }
  };
  const mensagem = (p) => t('Oi, {nome}! Você foi convidado para o evento "{evento}" no PickleRush. Crie a sua conta com o e-mail {email} para ver o convite e responder: {link}', {
    nome: p.name, evento: event.title || t('Evento'), email: p.email, link: eventSignupLink(event),
  });
  return (
    <div className="space-y-3">
      <p className="text-xs text-gray-500">
        {t('Para quem ainda não está na plataforma: escreva o nome e o e-mail e mande o convite pelo seu e-mail ou WhatsApp. Quando a pessoa criar a conta com esse e-mail, o convite aparece para ela. O pedido vale 90 dias.')}
      </p>
      <OutsidePersonForm idPrefix="evento-convidado-fora" onAdd={adicionar} pending={acao.isPending} rotuloAcao={t('Convidar')} />
      {lista.isLoading ? (
        <V2Skeleton className="h-12 rounded-2xl" />
      ) : lista.isError ? (
        <V2ErrorState inline title={t('Não foi possível carregar os convites por e-mail')} onRetry={() => lista.refetch()} />
      ) : (
        <PendingOutsidePeople
          pessoas={lista.data?.people || []}
          assunto={t('Convite para o evento "{evento}"', { evento: event.title || t('Evento') })}
          mensagem={mensagem}
          onRemove={tirar}
          removing={acao.isPending}
        />
      )}
    </div>
  );
}
