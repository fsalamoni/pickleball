/**
 * O FINANCEIRO do evento (docs/59 §6), o mesmo no evento de clube (aba
 * Financeiro) e no dia de jogo do atleta (cartão): a minha participação para
 * quem participa, o resumo para todos quando a organização escolhe, e para a
 * organização e os tesoureiros o caixa e (só quem organiza) a configuração.
 * Tudo vem do servidor numa chamada; nada daqui é gravado pelo navegador.
 */
import React, { useState } from 'react';
import { useEventFinance } from '@/modules/events/hooks/useEventFinance';
import { formatBrlCents } from '@/modules/tournament/domain/payment.js';
import { V2ErrorState, V2Skeleton } from '@/v2/ui/primitives';
import { V2SubTabs } from '@/v2/ui/V2SectionNav';
import { t } from '@/core/i18n';
import MyEventDue from './MyEventDue';
import EventDuesBoard from './EventDuesBoard';
import EventFinanceSettings from './EventFinanceSettings';

export default function EventFinancePanel({ alvo, title, party }) {
  const q = useEventFinance(alvo);
  const [aba, setAba] = useState('caixa');
  if (q.isLoading) return <V2Skeleton className="h-40 w-full rounded-3xl" />;
  if (q.isError) return <V2ErrorState inline title={t('Não deu para abrir o financeiro.')} onRetry={q.refetch} />;
  const { role = {}, settings = {}, my, summary, dues, treasurers } = q.data || {};
  const ligado = settings.enabled === true;

  const minha = ligado && role.participates
    ? <MyEventDue alvo={alvo} settings={settings} my={my} party={party} title={title} />
    : null;

  if (!role.staff) {
    if (!ligado) return <p className="text-sm text-gray-500">{t('Este evento não usa o financeiro.')}</p>;
    return (
      <div className="space-y-4">
        {minha}
        {summary && (
          <p className="text-sm text-gray-600">
            {t('{n} participações · esperado {esperado} · recebido {recebido}', { n: summary.people, esperado: formatBrlCents(summary.expected_cents), recebido: formatBrlCents(summary.received_cents) })}
          </p>
        )}
      </div>
    );
  }

  const abas = [
    { value: 'caixa', label: t('Caixa') },
    ...(role.organizer ? [{ value: 'configurar', label: t('Configurar') }] : []),
  ];
  const atual = !ligado && role.organizer ? 'configurar' : aba;
  return (
    <div className="space-y-4">
      {!ligado && role.organizer && <p className="text-sm text-gray-600">{t('O financeiro está desligado. Configure as categorias e o Pix e ligue quando quiser: quem participa só vê depois disso.')}</p>}
      {ligado && <V2SubTabs tabs={abas} activeValue={atual} onSelect={(x) => setAba(x.value)} ariaLabel={t('Financeiro do evento')} />}
      {atual === 'configurar'
        ? <EventFinanceSettings alvo={alvo} settings={settings} treasurers={treasurers || []} />
        : (
          <>
            {minha}
            <EventDuesBoard alvo={alvo} settings={settings} dues={dues || []} summary={summary} title={title} />
          </>
        )}
    </div>
  );
}
