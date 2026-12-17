/**
 * A SACOLA do atleta na página do torneio (docs/64): as inscrições dele com o
 * valor de cada uma, o total, o que falta e como pagar (Pix ou link). Aparece
 * só com a flag `tournament_bag` e a sacola ligada no torneio (`tournament.bag`,
 * espelho que o servidor grava).
 *
 * É um cartão que ABRE E FECHA (docs/64 §5): recolhido, o cabeçalho diz o
 * essencial (quantas inscrições e o selo "Falta R$ …" / "Paga" / "Comprovante
 * a verificar"), e a escolha de deixar aberto ou fechado é de cada pessoa
 * (`collapsePreference`, zero banco). Recolhido, o financeiro nem baixa.
 * `?sacola=1` abre e rola até ela (avisos e o "Ver sacola" das modalidades).
 */
import React, { Suspense, lazy, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ShoppingBag } from 'lucide-react';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { useEventFinance } from '@/modules/events/hooks/useEventFinance';
import { bagOf, tiersText, PRICING_MODE_LABELS } from '@/modules/tournament/domain/bag';
import { formatBrlCents } from '@/modules/tournament/domain/payment.js';
import { V2Badge, V2Skeleton } from '@/v2/ui/primitives';
import V2CollapsibleCard from '@/v2/ui/V2CollapsibleCard';
import { rolarAte } from '@/v2/ui/rolarAte';
import { t } from '@/core/i18n';

// O financeiro inteiro (caixa, contas) só baixa quando a sacola está aberta.
const EventFinancePanel = lazy(() => import('@/v2/components/events/finance/EventFinancePanel'));

/** O selo do cabeçalho: o que a pessoa precisa saber sem abrir a sacola (ou nada, enquanto não se sabe). */
export function bagBadge(my, janela = 'none') {
  if (!my || my.status === 'cancelled' || my.status === 'waived') return null;
  // O que falta e ainda não tem comprovante: no último dia e depois do prazo, o selo diz (docs/64 §9).
  const semComprovante = (my.balance_cents || 0) - (my.proof_pending_cents || 0);
  if (semComprovante > 0 && janela === 'last_day') return { tone: 'red', text: t('Último dia: falta {valor}', { valor: formatBrlCents(semComprovante) }) };
  if (semComprovante > 0 && janela === 'closed') return { tone: 'red', text: t('Prazo encerrado: falta {valor}', { valor: formatBrlCents(semComprovante) }) };
  if (my.balance_cents > 0 && my.proof_pending_cents > 0) return { tone: 'blue', text: t('Comprovante a verificar') };
  if (my.balance_cents > 0) return { tone: 'amber', text: t('Falta {valor}', { valor: formatBrlCents(my.balance_cents) }) };
  if (my.credit_cents > 0) return { tone: 'amber', text: t('Pago a mais {valor}', { valor: formatBrlCents(my.credit_cents) }) };
  if (my.amount_cents > 0) return { tone: 'green', text: t('Paga') };
  return null;
}

export default function TournamentBagCard({ tournament }) {
  const on = useFeatureFlag(FEATURE_FLAG.TOURNAMENT_BAG);
  const { user } = useAuth();
  const [params] = useSearchParams();
  const ref = useRef(null);
  const regra = on ? bagOf(tournament) : null;
  const pedir = params.get('sacola') === '1';
  const alvo = { kind: 'tournament', id: tournament.id };
  // A mesma consulta do painel (cache compartilhado): o selo do cabeçalho sai dela.
  const fin = useEventFinance(alvo, { enabled: Boolean(regra && user) });
  const my = fin.data?.my || null;
  const selo = bagBadge(my, fin.data?.settings?.pay_window);
  useEffect(() => {
    if (!pedir || !regra || !ref.current) return undefined;
    // Um quadro depois: o layout volta o conteúdo ao topo antes (docs: rolarAte).
    const id = requestAnimationFrame(() => rolarAte(ref.current));
    return () => cancelAnimationFrame(id);
  }, [pedir, regra]);
  if (!regra || !user) return null;
  const tabela = `${t(PRICING_MODE_LABELS[regra.mode])}${regra.mode === 'count' && regra.tiers.length ? ` · ${tiersText(regra.tiers, formatBrlCents)}` : ''}`;
  const inscricoes = my?.lines?.length || 0;
  return (
    <section ref={ref} id="torneio-sacola" className="mb-6 scroll-mt-4" aria-label={t('Sacola de inscrições')}>
      <V2CollapsibleCard
        icon={ShoppingBag}
        iconClassName="text-ink"
        title={t('Sacola de inscrições')}
        count={inscricoes || undefined}
        summary={tabela}
        actions={selo ? <V2Badge tone={selo.tone}>{selo.text}</V2Badge> : null}
        sectionId="torneio:sacola"
        defaultCollapsed
        forceOpen={pedir}
        dica="torneio-sacola"
      >
        <div className="space-y-3">
          <p className="text-sm text-gray-500">{tabela}</p>
          <Suspense fallback={<V2Skeleton className="h-40 w-full rounded-3xl" />}>
            <EventFinancePanel alvo={alvo} title={tournament.name} view="participant" />
          </Suspense>
        </div>
      </V2CollapsibleCard>
    </section>
  );
}
