/**
 * O FINANCEIRO do evento (docs/59 §6), o mesmo no evento de clube (aba
 * Financeiro) e no dia de jogo do atleta (cartão): a minha participação para
 * quem participa, o resumo para todos quando a organização escolhe, e para a
 * organização e os tesoureiros o caixa e (só quem organiza) a configuração.
 * Tudo vem do servidor numa chamada; nada daqui é gravado pelo navegador.
 */
import React, { useMemo, useState } from 'react';
import { useEventFinance } from '@/modules/events/hooks/useEventFinance';
import { duesIncomeItems, financeSubTab } from '@/modules/events/domain/finance';
import { dateBR } from '@/modules/federations/domain/accounts';
import { formatBrlCents } from '@/modules/tournament/domain/payment.js';
import { useModalities } from '@/modules/tournament/hooks/useTournament';
import { V2ErrorState, V2Skeleton } from '@/v2/ui/primitives';
import { V2SubTabs } from '@/v2/ui/V2SectionNav';
import { t } from '@/core/i18n';
import FedLedgerTab from '@/v2/components/federations/manage/accounts/FedLedgerTab';
import { eventAccountsEntity } from '@/v2/components/federations/manage/accounts/accountsScope';
import MyEventDue from './MyEventDue';
import EventDuesBoard from './EventDuesBoard';
import EventFinanceSettings from './EventFinanceSettings';
import EventAccountsPanel, { EventClosingSummary } from './EventAccountsPanel';

/** Quem é da organização ou tesouraria prepara as contas (a mesma chave que a aba da federação pergunta). */
const PERMS_DA_EQUIPE = ['finance'];

/**
 * `view`: `participant` (a página pública do evento de clube: a minha
 * participação e o resumo, mesmo para quem organiza), `staff` ("Gerir evento",
 * docs/59 §8: caixa, contas e configuração, sem a minha participação) ou, sem
 * ele, a decisão pelo papel (o cartão do dia de jogo do atleta).
 */
export default function EventFinancePanel({ alvo, title, party, self, view }) {
  const q = useEventFinance(alvo);
  // Sem escolha da pessoa, a sub-aba sai do estado (`financeSubTab`).
  const [aba, setAba] = useState(null);
  const { role = {}, settings = {}, my, summary, dues, treasurers, ledger, closing } = q.data || {};
  // No torneio, cada lançamento pode dizer de que modalidade é (docs/65 §5.4).
  const staff = Boolean(q.data?.role?.staff);
  const modQ = useModalities(alvo.kind === 'tournament' && staff ? alvo.id : null);
  const entidade = useMemo(() => {
    const base = eventAccountsEntity(alvo, title, Boolean(closing));
    return alvo.kind === 'tournament' ? { ...base, modalities: (modQ.data || []).map((m) => ({ id: m.id, name: m.name || t('Modalidade') })) } : base;
  }, [alvo, title, closing, modQ.data]);
  const automaticos = useMemo(() => duesIncomeItems(dues || []), [dues]);
  if (q.isLoading) return <V2Skeleton className="h-40 w-full rounded-3xl" />;
  if (q.isError) return <V2ErrorState inline title={t('Não deu para abrir o financeiro.')} onRetry={q.refetch} />;
  const ligado = settings.enabled === true;
  const torneio = alvo.kind === 'tournament';

  const minha = ligado && role.participates && view !== 'staff'
    ? <MyEventDue alvo={alvo} settings={settings} my={my} party={party} self={self} title={title} coveredBy={q.data?.covered_by} contasFechadas={Boolean(closing)} />
    : null;

  if (!role.staff || view === 'participant') {
    if (!ligado) return <p className="text-sm text-gray-500">{torneio ? t('Este torneio não usa a sacola.') : t('Este evento não usa o financeiro.')}</p>;
    return (
      <div className="space-y-4">
        {minha}
        {summary && (
          <p className="text-sm text-gray-600">
            {t(torneio ? '{n} sacolas · esperado {esperado} · recebido {recebido}' : '{n} participações · esperado {esperado} · recebido {recebido}', { n: summary.people, esperado: formatBrlCents(summary.expected_cents), recebido: formatBrlCents(summary.received_cents) })}
          </p>
        )}
        <EventClosingSummary closing={closing} torneio={torneio} />
      </div>
    );
  }

  // As CONTAS (lançamentos e prestação) valem mesmo sem cobrar de quem participa:
  // evento gratuito também tem patrocínio, despesas e parcelas de parceiros.
  // Sem cobrança, só o Caixa (as participações) some.
  const abas = [
    ...(!ligado && role.organizer ? [] : [{ value: 'caixa', label: t('Caixa') }]),
    { value: 'lancamentos', label: t('Lançamentos') },
    { value: 'contas', label: t('Prestação de contas') },
    ...(role.organizer ? [{ value: 'configurar', label: t('Configurar') }] : []),
  ];
  const atual = abas.some((x) => x.value === aba) ? aba : financeSubTab({ enabled: ligado, organizer: role.organizer, ledger });
  if (atual === 'lancamentos' || atual === 'contas') {
    return (
      <div className="space-y-4">
        <V2SubTabs tabs={abas} activeValue={atual} onSelect={(x) => setAba(x.value)} ariaLabel={t('Financeiro do evento')} />
        {!ligado && role.organizer && <p className="text-sm text-gray-600">{torneio ? t('A sacola está desligada: as contas do torneio valem assim mesmo. Para cobrar dos atletas, use Configurar.') : t('O financeiro está desligado para quem participa: as contas do evento valem assim mesmo. Para cobrar a participação, use Configurar.')}</p>}
        {closing && <p className="text-sm text-gray-600">{t('As contas estão fechadas: nada muda até alguém da organização reabrir.')}</p>}
        {atual === 'lancamentos'
          ? <FedLedgerTab federation={entidade} perms={PERMS_DA_EQUIPE} items={automaticos} ledger={ledger || []} budgets={[]} reports={[]} hoje={dateBR(Date.now())} />
          : <EventAccountsPanel alvo={alvo} data={q.data} />}
      </div>
    );
  }
  return (
    <div className="space-y-4">
      {!ligado && role.organizer && <p className="text-sm text-gray-600">{torneio ? t('A sacola está desligada. Escolha como cobrar, configure o Pix ou o link e ligue quando quiser: os atletas só veem depois disso.') : t('O financeiro está desligado. Configure as categorias e o Pix e ligue quando quiser: quem participa só vê depois disso.')}</p>}
      <V2SubTabs tabs={abas} activeValue={atual} onSelect={(x) => setAba(x.value)} ariaLabel={t('Financeiro do evento')} />
      {atual === 'configurar'
        ? <EventFinanceSettings alvo={alvo} settings={settings} treasurers={treasurers || []} />
        : (
          <>
            {minha}
            <EventDuesBoard alvo={alvo} settings={settings} dues={dues || []} summary={summary} title={title} contasFechadas={Boolean(closing)} />
          </>
        )}
    </div>
  );
}
