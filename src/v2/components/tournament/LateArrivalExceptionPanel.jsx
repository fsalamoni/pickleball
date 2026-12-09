/**
 * EXCEÇÃO DE CHEGADA ATRASADA no Americano, na aba de sorteio (docs/61 §7.2).
 *
 * Alguém só chega no turno da tarde: nas rodadas antes da chegada entra um
 * substituto (que não pontua) e a fase passa a classificar por média por
 * jogo. Montado nos DOIS ramos da aba de sorteio (guarda
 * `torneioRegras.test.js`). O AVISO aparece sempre que a exceção existe;
 * oferecer e mudar, só com a flag `format_exceptions` ligada.
 */
import React, { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, Clock, Plus, X } from 'lucide-react';

import { V2Badge, V2Button, V2Select } from '@/v2/ui/primitives';
import { Label } from '@/components/ui/label';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { normalizePhases } from '@/modules/tournament/domain/phases';
import { COMPLEMENT_STAGE_TYPES, idsDoLado, lateArrivalOf } from '@/modules/tournament/domain/americanoExceptions';
import { describeLateArrival, planLateArrival, reserveIds } from '@/modules/tournament/domain/phaseExceptions';
import { useSetLateArrivalException } from '@/modules/tournament/hooks/useTournament';
import { SubstitutesField } from '@/v2/components/tournament/WithdrawalExceptionPanel';
import { t } from '@/core/i18n';

export default function LateArrivalExceptionPanel({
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
  const excecao = lateArrivalOf(fase);
  const [aberto, setAberto] = useState(false);
  const [lista, setLista] = useState(null);
  const [escolhas, setEscolhas] = useState({});
  const [novo, setNovo] = useState({ id: '', from_round: 2 });
  const salvar = useSetLateArrivalException(modality?.id, modality?.tournament_id);

  const atual = lista ?? excecao?.entrants ?? [];
  const jogadores = useMemo(
    () => [...new Set(matches.flatMap((m) => [...idsDoLado(m, 'a'), ...idsDoLado(m, 'b')]))],
    [matches],
  );
  const ultimaRodada = useMemo(() => Math.max(0, ...matches.map((m) => Number(m.round) || 0)), [matches]);
  const plano = useMemo(
    () => (matchesKnown ? planLateArrival(matches, atual, escolhas, reserveIds(matches, registrations)) : { trocas: [], updates: [] }),
    [matchesKnown, matches, atual, escolhas, registrations],
  );

  if (!fase || !COMPLEMENT_STAGE_TYPES.includes(fase.type)) return null;
  const podeEditar = flagOn && isAdmin && !locked && matchesKnown && matches.length > 0;
  if (!excecao && !podeEditar) return null;

  async function aplicar(entrants) {
    try {
      const res = await salvar.mutateAsync({ stageIndex, entrants, substitutes: escolhas });
      toast.success(entrants.length === 0
        ? t('Exceção retirada. Os jogos ainda não jogados voltaram para quem chegou atrasado.')
        : t('Chegada atrasada registrada: {n} substituição(ões) antes da chegada.', { n: res.substituted || 0 }));
      setLista(null);
      setEscolhas({});
      setAberto(false);
    } catch (err) {
      toast.error(err?.message || t('Não foi possível registrar a chegada atrasada.'));
    }
  }

  const editor = podeEditar && (excecao || aberto) && (
    <div className="space-y-3 border-t border-amber-200 pt-2">
      {atual.length > 0 && (
        <ul className="space-y-1 text-xs">
          {atual.map((e) => (
            <li key={e.id} className="flex items-center gap-2">
              <span>{t('{nome} chega na rodada {r}', { nome: labelOf(e.id), r: e.from_round })}</span>
              <V2Button
                type="button"
                size="sm"
                variant="ghost"
                aria-label={t('Tirar {nome} da lista', { nome: labelOf(e.id) })}
                disabled={salvar.isPending}
                onClick={() => setLista(atual.filter((x) => x.id !== e.id))}
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </V2Button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <div className="space-y-1">
          <Label className="text-xs" htmlFor="atraso-quem">{t('Quem chega depois')}</Label>
          <V2Select
            id="atraso-quem"
            className="h-10 bg-white px-2 text-sm"
            value={novo.id}
            disabled={salvar.isPending}
            onChange={(e) => setNovo((n) => ({ ...n, id: e.target.value }))}
          >
            <option value="">{t('Escolha')}</option>
            {jogadores.filter((id) => !atual.some((e) => e.id === id)).map((id) => (
              <option key={id} value={id}>{labelOf(id)}</option>
            ))}
          </V2Select>
        </div>
        <div className="space-y-1">
          <Label className="text-xs" htmlFor="atraso-rodada">{t('Chega na rodada')}</Label>
          <V2Select
            id="atraso-rodada"
            className="h-10 bg-white px-2 text-sm"
            value={novo.from_round}
            disabled={salvar.isPending}
            onChange={(e) => setNovo((n) => ({ ...n, from_round: Number(e.target.value) }))}
          >
            {Array.from({ length: Math.max(0, ultimaRodada - 1) }, (_, i) => i + 2).map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </V2Select>
        </div>
        <V2Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={salvar.isPending || !novo.id || ultimaRodada < 2}
          onClick={() => {
            setLista([...atual, { id: novo.id, from_round: novo.from_round }]);
            setNovo({ id: '', from_round: 2 });
          }}
        >
          <Plus aria-hidden="true" className="h-4 w-4" /> {t('Incluir')}
        </V2Button>
      </div>
      {atual.length > 0 && (
        <SubstitutesField
          trocas={plano.trocas}
          labelOf={labelOf}
          disabled={salvar.isPending}
          legend={t('Substituto em cada jogo antes da chegada')}
          emptyText={t('Não há jogos por jogar antes da chegada: nada a substituir.')}
          onChange={(key, id) => setEscolhas((a) => ({ ...a, [key]: id }))}
        />
      )}
      <div className="flex flex-wrap gap-2">
        <V2Button
          type="button"
          size="sm"
          disabled={salvar.isPending || atual.length === 0 || plano.trocas.some((s) => !s.in)}
          onClick={() => aplicar(atual)}
        >
          {excecao ? t('Salvar a chegada atrasada') : t('Aplicar a exceção')}
        </V2Button>
        {excecao && (
          <V2Button type="button" size="sm" variant="ghost" disabled={salvar.isPending} onClick={() => aplicar([])}>
            {t('Voltar à regra normal')}
          </V2Button>
        )}
      </div>
    </div>
  );

  // 1. OFERTA — com a flag, um botão discreto: atraso é a exceção, não a regra.
  if (!excecao) {
    return (
      <div className="mb-3 space-y-2 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-ink">
        <button
          type="button"
          className="flex w-full items-center gap-2 text-left font-semibold"
          aria-expanded={aberto}
          onClick={() => setAberto((a) => !a)}
        >
          <Clock aria-hidden="true" className="h-4 w-4 shrink-0 text-amber-700" />
          {t('Alguém vai chegar depois? Exceção à regra: chegada atrasada')}
        </button>
        {aberto && (
          <p className="text-xs text-gray-600">
            {t('Nas rodadas antes da chegada entra um substituto, que não pontua; o jogo vale para os outros três. A fase passa a classificar por média por jogo.')}
          </p>
        )}
        {editor}
      </div>
    );
  }

  // 2. AVISO — sempre que a exceção estiver gravada, para todos.
  const d = describeLateArrival(excecao, labelOf);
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
      {editor}
    </div>
  );
}
