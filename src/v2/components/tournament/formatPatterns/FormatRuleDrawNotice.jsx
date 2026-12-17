/**
 * Antes do sorteio, na aba Sorteio (docs/26 §21): a modalidade que segue um
 * padrão está com as fases de outra faixa — o servidor (`tournamentFormatFollow`)
 * ainda não acompanhou o número de inscrições confirmadas. Mostra a diferença
 * e deixa aplicar na hora, para o sorteio sair no formato do padrão.
 */
import React from 'react';
import { toast } from 'sonner';
import { Layers } from 'lucide-react';
import { useMatches, useRegistrations, useUpdateModality } from '@/modules/tournament/hooks/useTournament';
import { isActiveRegistration } from '@/modules/tournament/domain/checkin';
import { followPatch, normalizePattern, outcomeLine } from '@/modules/tournament/domain/formatPatterns';
import { V2Button } from '@/v2/ui/primitives';
import { t, tn } from '@/core/i18n';

export default function FormatRuleDrawNotice({ tournament, modality }) {
  const { data: registrations, isSuccess: inscricoesOk } = useRegistrations(modality.id);
  const { data: matches, isSuccess: jogosOk } = useMatches(modality.id, 0);
  const update = useUpdateModality(tournament.id);
  // Só com as duas leituras na mão: sobre estado desconhecido não se oferece comando.
  if (!modality.format_rule?.snapshot || !inscricoesOk || !jogosOk || matches.length > 0) return null;
  const n = registrations.filter(isActiveRegistration).length;
  const patch = followPatch(modality, n);
  if (!patch) return null;

  async function aplicar() {
    try {
      await update.mutateAsync({ id: modality.id, updates: patch });
      toast.success(t('Formato atualizado pelo padrão.'));
    } catch (err) {
      toast.error(err.message || t('Não foi possível atualizar o formato.'));
    }
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <p className="flex items-start gap-2">
        <Layers className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>
          <strong>{modality.name}</strong>
          {' · '}
          {tn(n, 'O padrão “{nome}” pede outro formato para {n} inscrição confirmada: {linha}.', 'O padrão “{nome}” pede outro formato para {n} inscrições confirmadas: {linha}.', {
            n, nome: modality.format_rule.name || t('Padrão'), linha: outcomeLine(normalizePattern(modality.format_rule.snapshot), n),
          })}
        </span>
      </p>
      <V2Button type="button" size="sm" onClick={aplicar} disabled={update.isPending}>{t('Aplicar antes de sortear')}</V2Button>
    </div>
  );
}
