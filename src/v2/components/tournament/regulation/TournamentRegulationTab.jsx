import React, { useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Copy, Check, Printer, Info } from 'lucide-react';
import { t } from '@/core/i18n';
import { useClipboard } from '@/core/lib/useClipboard';
import { useModalities } from '@/modules/tournament/hooks/useTournament';
import { buildRegulation, regulationText } from '@/modules/tournament/domain/regulation';
import { tournamentPeriodLabel } from '@/modules/tournament/domain/tournamentPeriod';
import { V2Button, V2ErrorState, V2Skeleton, V2Surface } from '@/v2/ui/primitives';
import RegulationDocument from './RegulationDocument';

/**
 * A aba Regulamento da gestão do torneio (flag `tournament_regulation`,
 * docs/26 §28). O texto sai da configuração do torneio pela régua pura
 * `buildRegulation`: mudou a configuração, o regulamento muda junto. Nada é
 * gravado: copiar e imprimir levam o texto para fora.
 */
export default function TournamentRegulationTab({ tournament }) {
  const mods = useModalities(tournament.id);
  const { copy, copied } = useClipboard();
  const doc = useMemo(
    () => (mods.isSuccess ? buildRegulation({ tournament, modalities: mods.data || [] }) : null),
    [tournament, mods.isSuccess, mods.data],
  );

  // Sem as modalidades na mão, o regulamento sairia sem elas e PARECERIA
  // completo (docs/27): a aba não mostra nada até saber.
  if (mods.isError) return <V2ErrorState onRetry={mods.refetch} />;
  if (!doc) return <V2Skeleton className="h-64 w-full rounded-3xl" />;

  const title = tournament.name || t('Torneio');
  const subtitle = tournamentPeriodLabel(tournament);

  function imprimir() {
    document.body.classList.add('imprimindo-cartao');
    const fim = () => { document.body.classList.remove('imprimindo-cartao'); window.removeEventListener('afterprint', fim); };
    window.addEventListener('afterprint', fim);
    requestAnimationFrame(() => { window.print(); setTimeout(fim, 2000); });
  }

  return (
    <div className="space-y-4">
      <div className="flex gap-3 rounded-2xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <p>
          {t('Este é o modelo montado da configuração do torneio: modalidades, valores, formatos, desempate, premiação e o resto. Ele muda sozinho quando a configuração muda. As regras do dia (W.O., aquecimento, arbitragem, protestos) usam o padrão da plataforma. Confira tudo antes de divulgar.')}
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <V2Button variant="ghost" size="sm" onClick={() => copy(regulationText({ title: `${t('Regulamento')} · ${title}`, sections: doc.sections }), t('Regulamento copiado.'))}>
          {copied ? <Check className="mr-1.5 h-4 w-4" /> : <Copy className="mr-1.5 h-4 w-4" />} {t('Copiar o texto')}
        </V2Button>
        <V2Button variant="ghost" size="sm" onClick={imprimir}>
          <Printer className="mr-1.5 h-4 w-4" /> {t('Imprimir ou salvar em PDF')}
        </V2Button>
      </div>

      <V2Surface className="p-5 sm:p-8">
        <RegulationDocument title={title} subtitle={subtitle} sections={doc.sections} />
      </V2Surface>

      {/* A cópia que vai para a folha: fora da tela (o resto some na
          impressão), visível SÓ no `@media print`, sempre no claro. */}
      {typeof document !== 'undefined' && createPortal(
        <div className="cartao-folha-raiz recibo-folha tema-claro hidden" aria-hidden="true">
          <RegulationDocument title={title} subtitle={subtitle} sections={doc.sections} idPrefix="reg-folha" semIndice />
        </div>,
        document.body,
      )}
    </div>
  );
}
