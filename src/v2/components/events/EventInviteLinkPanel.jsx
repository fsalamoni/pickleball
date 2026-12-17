/**
 * EventInviteLinkPanel — o LINK DE CONVITE do evento (flag `event_invite_links`,
 * docs/59 §4), para quem organiza. Gera, copia, manda pelo WhatsApp ou pelo
 * compartilhar do aparelho, troca e desliga. Usado na aba Participantes do
 * evento de clube e no cartão do dia de jogo do atleta.
 *
 * O link é do servidor (`eventInvite`): a tela só mostra o que ele devolve.
 */
import React, { useState } from 'react';
import { toast } from 'sonner';
import { Copy, Link2, MessageCircle, Share2 } from 'lucide-react';
import { useEventInviteLink, useEventInviteLinkAction } from '@/modules/events/hooks/useEventInvite';
import { INVITE_LINK_DAYS, inviteLinkState, inviteLinkUrl, inviteWhatsappUrl } from '@/modules/events/domain/invite';
import { useClipboard } from '@/core/lib/useClipboard';
import { V2Button, V2ErrorState, V2Skeleton } from '@/v2/ui/primitives';
import { fmtData, t } from '@/core/i18n';

export default function EventInviteLinkPanel({ alvo, title }) {
  const consulta = useEventInviteLink(alvo);
  const acao = useEventInviteLinkAction(alvo);
  const { copy } = useClipboard();
  const [dias, setDias] = useState(INVITE_LINK_DAYS[0]);
  const [trocar, setTrocar] = useState(false);

  if (consulta.isLoading) return <V2Skeleton className="h-20 rounded-3xl" />;
  if (consulta.isError) {
    return <V2ErrorState inline title={t('Não foi possível abrir o link de convite')} description={consulta.error?.message} onRetry={() => consulta.refetch()} />;
  }
  const link = consulta.data?.link;
  const estado = inviteLinkState(link);
  const url = estado.active ? inviteLinkUrl(link.token) : '';
  const mensagem = t('Você está convidado para "{evento}" no PickleRush. Abra o link para responder se vai: {link}', { evento: title || t('evento'), link: url });

  async function gerar() {
    try {
      await acao.mutateAsync({ action: 'link_create', days: dias });
      setTrocar(false);
      toast.success(estado.active ? t('Link novo pronto. O anterior parou de valer.') : t('Link de convite pronto.'));
    } catch (err) {
      toast.error(err?.message || t('Não foi possível concluir. Tente de novo.'));
    }
  }
  async function desligar() {
    try {
      await acao.mutateAsync({ action: 'link_revoke' });
      toast.success(t('Link desligado. Quem já respondeu continua no evento.'));
    } catch (err) {
      toast.error(err?.message || t('Não foi possível concluir. Tente de novo.'));
    }
  }
  async function compartilhar() {
    if (navigator.share) {
      try { await navigator.share({ title: title || '', text: mensagem }); return; } catch (e) { if (e?.name === 'AbortError') return; }
    }
    copy(mensagem, t('Convite copiado.'));
  }

  const escolhaDeDias = (
    <fieldset className="space-y-2">
      <legend className="text-xs font-semibold text-gray-600">{t('O link vale por')}</legend>
      <div className="flex flex-wrap gap-1.5">
        {INVITE_LINK_DAYS.slice().sort((a, b) => a - b).map((d) => (
          <V2Button key={d} type="button" size="sm" variant={dias === d ? 'primary' : 'ghost'} aria-pressed={dias === d} onClick={() => setDias(d)}>
            {t('{n} dias', { n: d })}
          </V2Button>
        ))}
      </div>
    </fieldset>
  );

  if (!estado.active || trocar) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-gray-600">
          {alvo.kind === 'game_day'
            ? t('Mande pelo WhatsApp ou onde quiser. Quem abrir entra (ou cria a conta) e entra no dia de jogo com um toque.')
            : alvo.kind === 'person_event'
              ? t('Mande pelo WhatsApp ou onde quiser. Quem abrir entra (ou cria a conta) e responde se vai, mesmo no evento só para convidados.')
              : t('Mande pelo WhatsApp ou onde quiser. Quem abrir entra (ou cria a conta) e responde se vai — mesmo sem ser do clube. Nas datas com dia de jogo, diz também se vai jogar.')}
        </p>
        {escolhaDeDias}
        <div className="flex flex-wrap gap-2">
          <V2Button type="button" size="sm" onClick={gerar} disabled={acao.isPending}>
            <Link2 className="h-4 w-4" aria-hidden="true" /> {acao.isPending ? t('Gerando…') : trocar ? t('Gerar link novo') : t('Gerar link de convite')}
          </V2Button>
          {trocar && <V2Button type="button" size="sm" variant="ghost" onClick={() => setTrocar(false)}>{t('Cancelar')}</V2Button>}
        </div>
        {trocar && <p className="text-xs text-gray-500">{t('O link atual para de valer assim que o novo for gerado.')}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="break-all rounded-2xl border border-gray-100 bg-paper px-3 py-2 font-mono text-xs text-ink" data-testid="link-convite">{url}</div>
      <p className="text-xs text-gray-500">
        {t('Vale até {data}.', { data: fmtData(estado.expires, { dateStyle: 'short' }) })}{' '}
        {estado.uses === 1 ? t('1 pessoa respondeu por ele.') : t('{n} pessoas responderam por ele.', { n: estado.uses })}
      </p>
      <div className="flex flex-wrap gap-2">
        <V2Button type="button" size="sm" onClick={() => copy(url, t('Link copiado.'))}>
          <Copy className="h-4 w-4" aria-hidden="true" /> {t('Copiar link')}
        </V2Button>
        <V2Button asChild size="sm" variant="secondary">
          <a href={inviteWhatsappUrl(mensagem)} target="_blank" rel="noopener noreferrer">
            <MessageCircle className="h-4 w-4" aria-hidden="true" /> {t('Mandar no WhatsApp')}
          </a>
        </V2Button>
        <V2Button type="button" size="sm" variant="secondary" onClick={compartilhar}>
          <Share2 className="h-4 w-4" aria-hidden="true" /> {t('Compartilhar')}
        </V2Button>
      </div>
      <div className="flex flex-wrap gap-2 border-t border-gray-100 pt-3">
        <V2Button type="button" size="sm" variant="ghost" onClick={() => setTrocar(true)} disabled={acao.isPending}>{t('Trocar o link')}</V2Button>
        <V2Button type="button" size="sm" variant="ghost" onClick={desligar} disabled={acao.isPending}>{t('Desligar o link')}</V2Button>
      </div>
      <p className="text-xs text-gray-500">{t('Quem tiver o link vê o nome do evento e as datas, mesmo sem conta. Trocar ou desligar faz o link atual parar de valer.')}</p>
    </div>
  );
}
