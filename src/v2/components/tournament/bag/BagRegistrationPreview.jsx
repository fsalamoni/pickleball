/**
 * Ao se INSCREVER com a sacola ligada (docs/63): quanto esta inscrição custa
 * e como a sacola fica. No valor por número de inscrições, a posição dela na
 * contagem ("Esta será sua 3ª inscrição: R$ 50,00"). Passou do limite por
 * atleta, diz antes — o servidor recusa igual.
 */
import React, { useMemo } from 'react';
import { ShoppingBag } from 'lucide-react';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { useModalities, useRegistrationsByTournament } from '@/modules/tournament/hooks/useTournament';
import { previewNewRegistration, tierLabel } from '@/modules/tournament/domain/bag';
import { formatBrlCents } from '@/modules/tournament/domain/payment.js';
import { instanteEmMs } from '@/core/domain/instant';
import { t } from '@/core/i18n';

/** As inscrições do torneio com o instante de criação em ms (a régua ordena por ele). */
export const withCreatedMs = (regs = []) => regs.map((r) => ({ ...r, created_ms: instanteEmMs(r.created_at) || 0 }));

export default function BagRegistrationPreview({ tournament, modality, pricing, isDoubles }) {
  const { user } = useAuth();
  const regs = useRegistrationsByTournament(tournament.id);
  const mods = useModalities(tournament.id);
  const previa = useMemo(() => {
    if (!regs.isSuccess || !mods.isSuccess) return null;
    const mapa = Object.fromEntries((mods.data || []).map((m) => [m.id, m]));
    return previewNewRegistration({ pricing, registrations: withCreatedMs(regs.data), modalities: mapa, uid: user?.uid, modality, isDoubles });
  }, [regs.isSuccess, regs.data, mods.isSuccess, mods.data, pricing, user?.uid, modality, isDoubles]);
  if (!previa) return null;
  if (previa.over_max) {
    return (
      <p className="rounded border border-red-200 bg-red-50 p-2 text-xs text-red-700">
        {t('Este torneio aceita até {n} inscrições por atleta. Cancele outra antes de se inscrever nesta.', { n: pricing.max_per_athlete })}
      </p>
    );
  }
  return (
    <p className="flex gap-2 rounded border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800">
      <ShoppingBag className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>
        {previa.nth
          ? t('Esta será sua {posicao}: {valor}.', { posicao: tierLabel(previa.nth), valor: formatBrlCents(previa.price_cents) })
          : t('Esta inscrição: {valor}.', { valor: previa.price_cents ? formatBrlCents(previa.price_cents) : t('sem custo') })}
        {' '}
        {t('Sua sacola passa de {antes} para {depois}. Você paga tudo junto, na sacola do torneio.', { antes: formatBrlCents(previa.before_cents), depois: formatBrlCents(previa.total_cents) })}
      </span>
    </p>
  );
}
