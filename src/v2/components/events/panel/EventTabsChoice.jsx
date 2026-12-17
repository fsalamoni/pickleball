/**
 * "Abas desta gestão" (docs/65 §7.4) — na aba Geral de "Gerir evento", quem
 * organiza liga e desliga as ferramentas que ESTE evento usa: equipe,
 * tarefas, parceiros, local, programação, presença, avisos, financeiro e
 * competições. Desligar só tira a aba e o cartão do Painel; nada é apagado e
 * religar traz tudo de volta. Gravado pelo servidor (`tabs_set` →
 * `event_ops.tabs_off`); `keep` são as abas que não saem (o torneio do evento).
 */
import React from 'react';
import { toast } from 'sonner';
import { useEventOpsAction } from '@/modules/events/hooks/useEventManage';
import { tabChoices } from '@/modules/events/domain/eventPanel';
import { V2Surface, V2Toggle } from '@/v2/ui/primitives';
import { t } from '@/core/i18n';

export default function EventTabsChoice({ alvo, abas = [], off = [], keep = [], rotuloDe }) {
  const acao = useEventOpsAction(alvo.id, { kind: alvo.kind });
  const escolhas = tabChoices(abas, off, { keep });
  if (escolhas.length === 0) return null;

  const trocar = (id, ligar) => {
    const novo = ligar ? off.filter((a) => a !== id) : [...off, id];
    acao.mutate({ action: 'tabs_set', off: novo }, {
      onSuccess: () => toast.success(ligar ? t('Aba ligada.') : t('Aba desligada. Nada foi apagado: ligue de novo quando quiser.')),
      onError: (e) => toast.error(e?.message || t('Não foi possível salvar. Tente de novo.')),
    });
  };

  return (
    <V2Surface className="space-y-3" data-dica="evento-abas">
      <div>
        <h2 className="text-base font-bold text-ink">{t('Abas desta gestão')}</h2>
        <p className="text-sm text-gray-500">{t('Desligue o que este evento não usa: a aba e o cartão do Painel somem para toda a organização. Nada é apagado.')}</p>
      </div>
      <ul className="divide-y divide-gray-100">
        {escolhas.map(({ id, on }) => (
          <li key={id} className="py-2">
            <V2Toggle id={`aba-${id}`} checked={on} disabled={acao.isPending} onChange={(v) => trocar(id, v)} label={rotuloDe(id)} />
          </li>
        ))}
      </ul>
    </V2Surface>
  );
}
