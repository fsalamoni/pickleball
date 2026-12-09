/**
 * CHAVE DE CONSOLAÇÃO na aba de sorteio (exceção à regra, docs/61).
 *
 * No mata-mata quem perde cedo joga um jogo só. Com a exceção, quem perde o
 * PRIMEIRO jogo na chave principal disputa uma segunda chave, à parte — que
 * nasce sozinha quando todos os primeiros jogos terminam.
 *
 * Montado nos DOIS ramos da aba de sorteio (guarda `torneioRegras.test.js`).
 * O AVISO aparece sempre que a exceção existe; oferecer e mudar, só com a
 * flag `format_exceptions` ligada.
 */
import React, { useMemo } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, GitBranchPlus } from 'lucide-react';

import { V2Badge, V2Button } from '@/v2/ui/primitives';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { normalizePhases } from '@/modules/tournament/domain/phases';
import { consolationOf, describeConsolation } from '@/modules/tournament/domain/americanoExceptions';
import { knockoutNextRound } from '@/modules/tournament/domain/progression';
import { isConsolationMatch } from '@/modules/tournament/domain/luckyLoser';
import { MATCH_STATUS } from '@/modules/tournament/domain/constants';
import { useSetConsolation } from '@/modules/tournament/hooks/useTournament';
import { t } from '@/core/i18n';

export default function ConsolationExceptionPanel({
  modality,
  stageIndex = 0,
  matches = [],
  matchesKnown = true,
  isAdmin = false,
  locked = false,
}) {
  const flagOn = useFeatureFlag(FEATURE_FLAG.FORMAT_EXCEPTIONS);
  const fase = useMemo(() => normalizePhases(modality?.stages)[stageIndex], [modality?.stages, stageIndex]);
  const salvar = useSetConsolation(modality?.id, modality?.tournament_id);
  const principais = useMemo(() => matches.filter((m) => !isConsolationMatch(m)), [matches]);
  const terminou = useMemo(() => knockoutNextRound(principais).complete === true, [principais]);
  const consolacaoJogada = matches.some((m) => isConsolationMatch(m)
    && (m.status === MATCH_STATUS.FINISHED || m.status === MATCH_STATUS.IN_PROGRESS));

  if (!fase || fase.type !== 'knockout') return null;
  const excecao = consolationOf(fase);
  const podeEditar = flagOn && isAdmin && !locked && matchesKnown;

  async function aplicar(on) {
    try {
      await salvar.mutateAsync({ stageIndex, on });
      toast.success(on
        ? t('Chave de consolação ligada: ela nasce quando todos os primeiros jogos terminarem.')
        : t('Chave de consolação desligada.'));
    } catch (err) {
      toast.error(err?.message || t('Não foi possível mudar a chave de consolação.'));
    }
  }

  // 1. OFERTA — com a flag, enquanto a chave principal não terminou.
  if (!excecao) {
    if (!podeEditar || terminou) return null;
    return (
      <div className="mb-3 space-y-2 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-ink">
        <div className="flex items-start gap-2">
          <GitBranchPlus aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <div className="space-y-1">
            <p className="font-semibold">{t('Exceção à regra disponível: chave de consolação')}</p>
            <p className="text-xs text-gray-600">
              {t('No mata-mata quem perde o primeiro jogo vai embora com um jogo só. Com a consolação, quem perde o primeiro jogo disputa uma segunda chave e todo mundo garante ao menos dois jogos. Vale em chaves de 5 inscritos ou mais.')}
            </p>
          </div>
        </div>
        <V2Button type="button" size="sm" disabled={salvar.isPending} onClick={() => aplicar(true)}>
          {t('Ligar a chave de consolação')}
        </V2Button>
      </div>
    );
  }

  // 2. AVISO — sempre que a exceção estiver gravada, para todos.
  const d = describeConsolation(excecao);
  return (
    <div className="mb-3 space-y-3 rounded-2xl border border-amber-300 bg-amber-50 p-3 text-sm text-ink">
      <div className="flex items-start gap-2">
        <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <V2Badge tone="amber">{t('Exceção à regra')}</V2Badge>
            <span className="font-semibold">{d.title}</span>
          </div>
          <ul className="list-disc space-y-0.5 pl-4 text-xs text-gray-700">
            {d.lines.map((linha) => <li key={linha}>{linha}</li>)}
          </ul>
        </div>
      </div>
      {podeEditar && (
        <div className="border-t border-amber-200 pt-2">
          {consolacaoJogada ? (
            <p className="text-xs text-gray-600">{t('A consolação já tem jogo disputado: ela segue até o fim.')}</p>
          ) : (
            <V2Button type="button" size="sm" variant="ghost" disabled={salvar.isPending} onClick={() => aplicar(false)}>
              {t('Voltar à regra normal')}
            </V2Button>
          )}
        </div>
      )}
    </div>
  );
}
