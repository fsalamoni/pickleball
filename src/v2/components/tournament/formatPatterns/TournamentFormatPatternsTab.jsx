/**
 * Aba "Padrões" da gestão do torneio (flag `tournament_format_patterns`,
 * docs/26 §21): os padrões DESTE torneio (`tournaments.format_patterns`),
 * com os da plataforma à mão para copiar. Gravar é o `updateTournament` de
 * sempre — a regra do torneio já deixa a organização mudar o documento.
 *
 * Mudar o padrão escolhido como PADRÃO DO TORNEIO (§21.8) leva a mudança às
 * modalidades que o seguem e ainda não foram sorteadas: elas não têm formato
 * próprio. As que seguem um padrão por escolha própria guardam a sua cópia.
 */
import React from 'react';
import { toast } from 'sonner';
import {
  useMatchesByTournament, useModalities, useRegistrationsByTournament, useUpdateModality, useUpdateTournament,
} from '@/modules/tournament/hooks/useTournament';
import { usePlatformFormatPatterns } from '@/modules/tournament/hooks/useFormatPatterns';
import { defaultFollowPatch, defaultPatternOf, followsTournamentDefault, normalizePatterns } from '@/modules/tournament/domain/formatPatterns';
import { isModalityClosed } from '@/modules/tournament/domain/modalityMinimum';
import { isActiveRegistration } from '@/modules/tournament/domain/checkin';
import FormatPatternsManager from './FormatPatternsManager';
import TournamentDefaultFormatCard from './TournamentDefaultFormatCard';
import { t, tn } from '@/core/i18n';

export default function TournamentFormatPatternsTab({ tournament }) {
  const update = useUpdateTournament(tournament.id);
  const updM = useUpdateModality(tournament.id);
  const plataforma = usePlatformFormatPatterns();
  const modQ = useModalities(tournament.id);
  const regQ = useRegistrationsByTournament(tournament.id);
  const jogQ = useMatchesByTournament(tournament.id);
  const patterns = normalizePatterns(tournament.format_patterns);

  // Depois de salvar a lista: as modalidades que seguem o padrão do torneio
  // (quando ele é um padrão DESTE torneio) passam para a versão nova. Sem as
  // leituras, nada é feito aqui: o cartão acima mostra o que falta salvar.
  async function levarAoPadraoDoTorneio(lista) {
    if (tournament.format_default?.origin === 'platform') return;
    if (![modQ, regQ, jogQ].every((q) => q.isSuccess)) return;
    const def = defaultPatternOf({ ...tournament, format_patterns: lista });
    if (!def) return;
    const sorteadas = new Set((jogQ.data || []).map((j) => j.modality_id));
    const alvos = (modQ.data || [])
      .filter((m) => followsTournamentDefault(m) && !isModalityClosed(m) && !sorteadas.has(m.id))
      .map((m) => {
        const n = (regQ.data || []).filter((r) => r.modality_id === m.id && isActiveRegistration(r)).length;
        return { m, patch: defaultFollowPatch(m, def, true, n) };
      })
      .filter((x) => x.patch);
    for (const { m, patch } of alvos) await updM.mutateAsync({ id: m.id, updates: patch });
    if (alvos.length) {
      toast.success(tn(alvos.length, '{n} modalidade que segue o padrão do torneio foi atualizada.', '{n} modalidades que seguem o padrão do torneio foram atualizadas.', { n: alvos.length }));
    }
  }

  return (
    <div className="space-y-6">
      <TournamentDefaultFormatCard
        tournament={tournament}
        platformPatterns={plataforma.data?.patterns || null}
        platformLoading={plataforma.isLoading}
      />
      <FormatPatternsManager
        patterns={patterns}
        saving={update.isPending}
        tournament={tournament}
        onSave={async (lista) => {
          const normal = normalizePatterns(lista);
          await update.mutateAsync({ format_patterns: normal });
          await levarAoPadraoDoTorneio(normal);
        }}
        // Falhando a leitura dos da plataforma, só não há o que copiar.
        copyFrom={plataforma.data?.patterns || null}
        copyLabel={t('Copiar um padrão da plataforma…')}
        intro={(
          <div>
            <h2 className="font-display text-base font-bold text-ink">{t('Padrões das modalidades')}</h2>
            <p className="mt-1 text-xs text-gray-500">
              {t('Monte aqui como as modalidades deste torneio são jogadas conforme o número de inscritos: abaixo do mínimo, cancelar ou juntar com outra; em cada faixa, as fases (grupos, quantos passam, chave…). Mudar um padrão não muda as modalidades que já o usam: cada uma guarda a sua cópia.')}
            </p>
            <p className="mt-1 text-xs text-gray-500">
              {t('A exceção é o padrão do torneio: mudar ele atualiza as modalidades que o seguem e ainda não foram sorteadas.')}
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
