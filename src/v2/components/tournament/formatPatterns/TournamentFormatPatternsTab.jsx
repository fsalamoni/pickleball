/**
 * Aba "Padrões" da gestão do torneio (flag `tournament_format_patterns`,
 * docs/26 §21): os padrões DESTE torneio (`tournaments.format_patterns`),
 * com os da plataforma à mão para copiar. Gravar é o `updateTournament` de
 * sempre — a regra do torneio já deixa a organização mudar o documento.
 */
import React from 'react';
import { useUpdateTournament } from '@/modules/tournament/hooks/useTournament';
import { usePlatformFormatPatterns } from '@/modules/tournament/hooks/useFormatPatterns';
import { normalizePatterns } from '@/modules/tournament/domain/formatPatterns';
import FormatPatternsManager from './FormatPatternsManager';
import TournamentDefaultFormatCard from './TournamentDefaultFormatCard';
import { t } from '@/core/i18n';

export default function TournamentFormatPatternsTab({ tournament }) {
  const update = useUpdateTournament(tournament.id);
  const plataforma = usePlatformFormatPatterns();
  const patterns = normalizePatterns(tournament.format_patterns);

  return (
    <div className="space-y-6">
      <TournamentDefaultFormatCard tournament={tournament} platformPatterns={plataforma.data?.patterns || null} />
      <FormatPatternsManager
      patterns={patterns}
      saving={update.isPending}
      tournament={tournament}
      onSave={(lista) => update.mutateAsync({ format_patterns: normalizePatterns(lista) })}
      // Falhando a leitura dos da plataforma, só não há o que copiar.
      copyFrom={plataforma.data?.patterns || null}
      copyLabel={t('Copiar um padrão da plataforma…')}
      intro={(
        <div>
          <h2 className="font-display text-base font-bold text-ink">{t('Padrões das modalidades')}</h2>
          <p className="mt-1 text-xs text-gray-500">
            {t('Monte aqui como as modalidades deste torneio são jogadas conforme o número de inscritos: abaixo do mínimo, cancelar ou juntar com outra; em cada faixa, as fases (grupos, quantos passam, chave…). Mudar um padrão não muda as modalidades que já o usam: cada uma guarda a sua cópia.')}
          </p>
          {plataforma.isError && (
            <p className="mt-2 text-xs text-amber-700">{t('Os padrões da plataforma não carregaram; os seus seguem aqui.')}</p>
          )}
        </div>
      )}
      />
    </div>
  );
}
