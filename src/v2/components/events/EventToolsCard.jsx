/**
 * EventToolsCard — "O que este evento usa" (docs/59 §8.1), na aba Geral de
 * "Gerir evento". Cada evento escolhe as ferramentas extras: um dia de jogo
 * simples não ganha mural, financeiro nem vagas sem quem organiza pedir.
 *
 * Só lê o que já está no documento do evento (`wall_on`, `finance_on`, os
 * sinais gravados pelo servidor). O mural liga e desliga aqui mesmo; o
 * financeiro, as vagas e o convite são configurados na aba deles.
 */
import React from 'react';
import { toast } from 'sonner';
import { Images, Loader2, Users, Wallet } from 'lucide-react';
import { useWallAction } from '@/modules/events/hooks/useEventWall';
import { V2Badge, V2Button, V2Surface } from '@/v2/ui/primitives';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { t } from '@/core/i18n';

function Linha({ icon: Icon, titulo, descricao, ligado, children }) {
  return (
    <li className="flex flex-wrap items-center gap-3 py-3">
      <Icon className="h-5 w-5 shrink-0 text-gray-500" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
          {titulo}
          {ligado != null && <V2Badge tone={ligado ? 'acid' : 'neutral'}>{ligado ? t('Ligado') : t('Desligado')}</V2Badge>}
        </p>
        <p className="text-xs text-gray-500">{descricao}</p>
      </div>
      {children}
    </li>
  );
}

/**
 * `kind`: `club_event` (padrão) ou `person_event` — no evento de pessoa as
 * vagas ficam nos dados do evento, então a linha fala só do link.
 */
export default function EventToolsCard({ event, abas = [], onGo, kind = 'club_event' }) {
  const muralOn = useFeatureFlag(FEATURE_FLAG.EVENT_WALL);
  const financeOn = useFeatureFlag(FEATURE_FLAG.EVENT_FINANCE);
  const vagasOn = useFeatureFlag(FEATURE_FLAG.EVENT_INVITE_LINKS);
  const mural = useWallAction({ kind, id: event.id });
  const pessoa = kind === 'person_event';
  if (!muralOn && !financeOn && !vagasOn) return null;

  const muralLigado = event.wall_on === true;
  const trocarMural = async () => {
    try {
      await mural.mutateAsync({ action: 'settings', settings: { enabled: !muralLigado } });
      toast.success(muralLigado ? t('Mural desligado. As publicações ficam guardadas.') : t('Mural ligado: quem participa já pode publicar.'));
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <V2Surface className="space-y-1" data-dica="evento-ferramentas">
      <h2 className="text-base font-bold text-ink">{t('O que este evento usa')}</h2>
      <p className="text-sm text-gray-500">{t('Tudo começa desligado. Ligue só o que este evento precisa: um dia de jogo simples não precisa de nada disto.')}</p>
      <ul className="divide-y divide-gray-100">
        {muralOn && (
          <Linha icon={Images} titulo={t('Mural')} ligado={muralLigado} descricao={t('Fotos, recados, curtidas e comentários de quem participa.')}>
            <V2Button type="button" size="sm" variant={muralLigado ? 'ghost' : 'primary'} onClick={trocarMural} disabled={mural.isPending}>
              {mural.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {muralLigado ? t('Desligar') : t('Ligar')}
            </V2Button>
          </Linha>
        )}
        {financeOn && abas.includes('financeiro') && (
          <Linha icon={Wallet} titulo={t('Financeiro')} ligado={event.finance_on === true} descricao={t('Valores por categoria, Pix, quem pagou, custos e receitas.')}>
            <V2Button type="button" size="sm" variant="ghost" onClick={() => onGo?.('financeiro')}>
              {event.finance_on === true ? t('Abrir') : t('Configurar e ligar')}
            </V2Button>
          </Linha>
        )}
        {vagasOn && abas.includes('participantes') && (
          <Linha
            icon={Users}
            titulo={pessoa ? t('Convite por link') : t('Vagas, acompanhantes e convite por link')}
            descricao={pessoa
              ? t('Um link para mandar a quem você quiser: abre até o evento só para convidados.')
              : t('Sem nada escolhido: sem limite de vagas, sem acompanhantes, sem prazo e sem link.')}
          >
            <V2Button type="button" size="sm" variant="ghost" onClick={() => onGo?.('participantes')}>
              {t('Escolher')}
            </V2Button>
          </Linha>
        )}
      </ul>
    </V2Surface>
  );
}
