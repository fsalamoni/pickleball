/**
 * Painel admin → Torneios → Formatos padrão (docs/26 §21): os padrões de
 * formato da PLATAFORMA (`platform_settings/tournament_formats`). Sem lista
 * gravada valem os de fábrica. Não depende da flag de propósito: o admin
 * prepara os padrões antes de ligar `tournament_format_patterns`.
 */
import React from 'react';
import { toast } from 'sonner';
import { usePlatformFormatPatterns, useSavePlatformFormatPatterns } from '@/modules/tournament/hooks/useFormatPatterns';
import FormatPatternsManager from '@/v2/components/tournament/formatPatterns/FormatPatternsManager';
import { V2ErrorState, V2Skeleton } from '@/v2/ui/primitives';
import { t } from '@/core/i18n';

export default function AdminFormatPatternsTab() {
  const { data, isLoading, isError, refetch } = usePlatformFormatPatterns();
  const save = useSavePlatformFormatPatterns();

  if (isLoading) return <V2Skeleton className="h-40 rounded-3xl" />;
  // Sem a lista na mão não se oferece salvar: gravaria por cima a lista inteira.
  if (isError || !data) return <V2ErrorState inline title={t('Os formatos padrão não carregaram')} description="" onRetry={() => refetch()} />;

  async function restaurar() {
    if (!window.confirm(t('Voltar aos padrões de fábrica? A lista atual da plataforma é substituída.'))) return;
    try {
      await save.mutateAsync(null);
      toast.success(t('Voltaram os padrões de fábrica.'));
    } catch (err) {
      toast.error(err?.message || t('Não foi possível salvar os padrões.'));
    }
  }

  return (
    <FormatPatternsManager
      patterns={data.patterns}
      saving={save.isPending}
      onSave={(lista) => save.mutateAsync(lista)}
      onRestore={data.custom ? restaurar : null}
      intro={(
        <div>
          <h2 className="font-display text-base font-bold text-ink">{t('Formatos padrão da plataforma')}</h2>
          <p className="mt-1 text-xs text-gray-500">
            {t('Os padrões que todo organizador pode escolher ao criar uma modalidade ou copiar para o próprio torneio. Cada um diz, por faixa de inscritos, como a modalidade é jogada e o que fazer abaixo do mínimo. Mudar um padrão não muda as modalidades que já o usam.')}
          </p>
          {!data.custom && <p className="mt-2 text-xs text-gray-500">{t('Valendo agora: os padrões de fábrica da PickleRush.')}</p>}
        </div>
      )}
    />
  );
}
