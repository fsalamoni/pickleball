/**
 * EXCEÇÃO DE DESISTÊNCIA na aba de sorteio (docs/61).
 *
 * Alguém desistiu no meio de pontos corridos ou de uma fase de grupos (a
 * inscrição foi marcada como cancelada ou "Desistência"). Sem a exceção, os
 * jogos que faltavam a ele ficam pendentes e a fase não avança, e os que ele
 * jogou seguem na tabela. Com ela, quem organiza escolhe:
 *  - a regra da USA Pickleball: os jogos dele saem da classificação de todos;
 *  - ou manter os jogos já disputados.
 * Nos dois casos quem desistiu sai da tabela e não avança, e os jogos que
 * faltavam viram W.O. para quem ficou.
 *
 * Montado nos DOIS ramos da aba de sorteio (guarda `torneioRegras.test.js`).
 * O AVISO aparece sempre que a exceção existe; oferecer e mudar, só com a
 * flag `format_exceptions` ligada.
 */
import React, { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, UserX } from 'lucide-react';

import { V2Badge, V2Button, V2Select } from '@/v2/ui/primitives';
import { Label } from '@/components/ui/label';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { normalizePhases } from '@/modules/tournament/domain/phases';
import { WITHDRAWAL_MODE, WITHDRAWAL_STAGE_TYPES } from '@/modules/tournament/domain/americanoExceptions';
import {
  WITHDRAWAL_MODE_LABELS,
  describeWithdrawal,
  withdrawalCandidates,
  withdrawalOf,
} from '@/modules/tournament/domain/phaseExceptions';
import { useSetWithdrawalException } from '@/modules/tournament/hooks/useTournament';
import { t } from '@/core/i18n';

export default function WithdrawalExceptionPanel({
  modality,
  stageIndex = 0,
  matches = [],
  matchesKnown = true,
  registrations = [],
  isAdmin = false,
  locked = false,
  labelOf = (id) => id,
}) {
  const flagOn = useFeatureFlag(FEATURE_FLAG.FORMAT_EXCEPTIONS);
  const fase = useMemo(() => normalizePhases(modality?.stages)[stageIndex], [modality?.stages, stageIndex]);
  const excecao = withdrawalOf(fase);
  const candidatos = useMemo(
    () => (matchesKnown ? withdrawalCandidates(matches, registrations) : []),
    [matches, matchesKnown, registrations],
  );
  const [modo, setModo] = useState(WITHDRAWAL_MODE.REMOVE_RESULTS);
  const [fora, setFora] = useState(() => new Set());
  const salvar = useSetWithdrawalException(modality?.id, modality?.tournament_id);

  if (!fase || !WITHDRAWAL_STAGE_TYPES.includes(fase.type)) return null;
  const podeEditar = flagOn && isAdmin && !locked && matchesKnown;
  const novos = candidatos.filter((c) => !excecao?.entrants.includes(c.id));

  async function aplicar(entrantIds, mode) {
    try {
      const res = await salvar.mutateAsync({ stageIndex, entrantIds, mode });
      toast.success(mode
        ? t('Desistência registrada: {n} jogo(s) viraram W.O.', { n: res.walkovers })
        : t('Exceção retirada. Os W.O. já lançados continuam valendo.'));
    } catch (err) {
      toast.error(err?.message || t('Não foi possível registrar a desistência.'));
    }
  }

  // 1. OFERTA — com a flag, quando há quem desistiu e a exceção não existe.
  if (!excecao) {
    if (!podeEditar || candidatos.length === 0) return null;
    const escolhidos = candidatos.filter((c) => !fora.has(c.id));
    const pendentes = escolhidos.reduce((s, c) => s + c.pending, 0);
    return (
      <div className="mb-3 space-y-3 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-ink">
        <div className="flex items-start gap-2">
          <UserX aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <div className="space-y-1">
            <p className="font-semibold">{t('Exceção à regra disponível: desistência no meio da fase')}</p>
            <p className="text-xs text-gray-600">
              {t('Estas inscrições foram canceladas ou marcadas como desistência depois do sorteio. Sem a exceção, os jogos que faltavam a elas ficam pendentes e a fase não avança.')}
            </p>
          </div>
        </div>
        <fieldset className="space-y-1">
          <legend className="text-xs font-semibold">{t('Quem desistiu')}</legend>
          {candidatos.map((c) => (
            <label key={c.id} className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                className="h-4 w-4"
                checked={!fora.has(c.id)}
                onChange={(e) => setFora((atual) => {
                  const nova = new Set(atual);
                  if (e.target.checked) nova.delete(c.id); else nova.add(c.id);
                  return nova;
                })}
              />
              <span>
                <strong>{labelOf(c.id)}</strong>
                {' · '}
                {t('{p} jogo(s) por jogar, {j} disputado(s)', { p: c.pending, j: c.played })}
              </span>
            </label>
          ))}
        </fieldset>
        <WithdrawalModeField valor={modo} onChange={setModo} disabled={salvar.isPending} />
        <p className="text-xs text-gray-600">
          {t('Os {n} jogo(s) que faltavam viram W.O. para o adversário. Quem desistiu sai da classificação e não avança.', { n: pendentes })}
        </p>
        <V2Button
          type="button"
          size="sm"
          disabled={salvar.isPending || escolhidos.length === 0}
          onClick={() => aplicar(escolhidos.map((c) => c.id), modo)}
        >
          {t('Aplicar a exceção')}
        </V2Button>
      </div>
    );
  }

  // 2. AVISO — sempre que a exceção estiver gravada, para todos.
  const d = describeWithdrawal(excecao, labelOf);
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
        <div className="space-y-2 border-t border-amber-200 pt-2">
          <WithdrawalModeField
            valor={excecao.mode}
            onChange={(m) => aplicar(excecao.entrants, m)}
            disabled={salvar.isPending}
          />
          {novos.map((c) => (
            <V2Button
              key={c.id}
              type="button"
              size="sm"
              variant="secondary"
              disabled={salvar.isPending}
              onClick={() => aplicar([...excecao.entrants, c.id], excecao.mode)}
            >
              {t('Incluir {nome} (também desistiu)', { nome: labelOf(c.id) })}
            </V2Button>
          ))}
          <V2Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={salvar.isPending}
            onClick={() => aplicar([], null)}
          >
            {t('Voltar à regra normal')}
          </V2Button>
        </div>
      )}
    </div>
  );
}

function WithdrawalModeField({ valor, onChange, disabled }) {
  return (
    <div className="space-y-1">
      <Label className="text-xs" htmlFor="desistencia-modo">{t('Os jogos de quem desistiu')}</Label>
      <V2Select
        id="desistencia-modo"
        className="h-10 bg-white px-2 text-sm"
        value={valor}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      >
        {Object.entries(WITHDRAWAL_MODE_LABELS).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}
      </V2Select>
    </div>
  );
}
