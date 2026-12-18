/**
 * Peças da aba de sorteio para a modalidade MONTADA POR ETAPAS (docs/26 §32, parte 3).
 *
 * - `StageBuiltPicksPanel`: quem entra A DEDO nas vagas do mata-mata.
 * - `StageBuiltAdvancePanel`: a prévia de quem joga cada jogo do mata-mata e
 *   o botão "Gerar o mata-mata" — o que se mostra é o que o servidor grava
 *   (`previewStageBuilt` e `syncStageBuiltGames` saem da MESMA conta).
 */
import React, { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { ArrowDownToLine, Hand } from 'lucide-react';
import { V2Button, V2ErrorState, V2Select } from '@/v2/ui/primitives';
import { normalizePhases } from '@/modules/tournament/domain/phases';
import { KNOCKOUT_ROUND, SOURCE_KIND } from '@/modules/tournament/domain/stageBuilderConfig';
import { gameNumbers } from '@/modules/tournament/domain/stageBuilder';
import { useStageBuiltPreview, useSyncStageBuilt } from '@/modules/tournament/hooks/useStageBuilt';
import { t } from '@/core/i18n';

const isKo = (s) => s?.type === KNOCKOUT_ROUND;

function jogoTexto(stages, numeros, stage, game) {
  const nome = stages[stage]?.name || t('Etapa {n}', { n: stage + 1 });
  return t('{etapa} · Jogo {n}', { etapa: nome, n: numeros.get(`${stage}:${game}`) ?? game });
}

/** As vagas "a dedo" do mata-mata, com a inscrição escolhida em cada uma. */
export function StageBuiltPicksPanel({ modality, registrations, isAdmin, locked, saving, onSave }) {
  const stages = useMemo(() => normalizePhases(modality.stages), [modality.stages]);
  const numeros = useMemo(() => gameNumbers(stages), [stages]);
  const vagas = useMemo(() => {
    const out = [];
    stages.forEach((s, si) => (isKo(s) ? s.slots || [] : []).forEach((slot, pi) => ['a', 'b'].forEach((lado) => {
      if (slot?.[lado]?.kind === SOURCE_KIND.PICK) out.push({ si, pi, lado, id: slot[lado].id || '' });
    })));
    return out;
  }, [stages]);
  if (vagas.length === 0) return null;
  const usados = new Set(vagas.map((v) => v.id).filter(Boolean));

  const escolher = (v, id) => {
    const novas = stages.map((s, si) => (si !== v.si ? s : {
      ...s,
      slots: s.slots.map((slot, pi) => (pi !== v.pi ? slot : { ...slot, [v.lado]: { kind: SOURCE_KIND.PICK, id: id || null } })),
    }));
    onSave(novas);
  };

  return (
    <div className="space-y-2 rounded-xl border border-gray-200 bg-white p-3">
      <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
        <Hand aria-hidden="true" className="h-3.5 w-3.5" /> {t('Quem entra a dedo no mata-mata')}
      </div>
      <p className="text-2xs leading-snug text-gray-500">
        {t('Escolha antes de sortear a 1ª etapa: quem entra a dedo não joga as etapas anteriores.')}
      </p>
      <ul className="space-y-1.5">
        {vagas.map((v) => (
          <li key={`${v.si}-${v.pi}-${v.lado}`} className="flex flex-wrap items-center gap-2 text-xs">
            <span className="min-w-[10rem] text-gray-600">
              {jogoTexto(stages, numeros, v.si, v.pi + 1)} · {v.lado === 'a' ? t('lado A') : t('lado B')}
            </span>
            <V2Select
              className="h-9 min-w-[12rem] bg-white px-2"
              aria-label={t('Inscrição escolhida')}
              value={v.id}
              disabled={!isAdmin || locked || saving}
              onChange={(e) => escolher(v, e.target.value)}
            >
              <option value="">{t('A escolher')}</option>
              {registrations.map((r) => (
                <option key={r.id} value={r.id} disabled={usados.has(r.id) && r.id !== v.id}>
                  {r.label || r.player_a_name || r.id}
                </option>
              ))}
            </V2Select>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Entre a última etapa de grupos e o mata-mata: quem vai jogar cada jogo,
 * antes do clique. Depois de criado, o mata-mata anda sozinho a cada
 * resultado; o botão serve para conferir e corrigir de uma vez.
 */
export function StageBuiltAdvancePanel({ tournament, modality, labelById, version, closed }) {
  const stages = useMemo(() => normalizePhases(modality.stages), [modality.stages]);
  const numeros = useMemo(() => gameNumbers(stages), [stages]);
  const preview = useStageBuiltPreview(tournament.id, modality.id, { enabled: closed, version });
  const sync = useSyncStageBuilt();
  const [rodando, setRodando] = useState(false);
  const nome = (ids) => (ids || []).map((id) => labelById.get(id) || id).join(' + ');

  if (!closed) {
    return (
      <p className="rounded-md border border-gray-200 bg-white px-2.5 py-2 text-xs text-gray-600" data-dica="etapas-previa-matamata">
        {t('Quando todos os jogos desta etapa terminarem, o mata-mata é montado sozinho e aparece aqui quem vai para cada jogo.')}
      </p>
    );
  }
  if (preview.isError) {
    return <V2ErrorState inline title={t('Não foi possível montar a prévia do mata-mata')} onRetry={preview.refetch} />;
  }
  if (preview.isLoading || !preview.data) {
    return <p className="text-xs text-gray-500">{t('Montando a prévia do mata-mata…')}</p>;
  }
  const { plan, missingPicks, started } = preview.data;
  const mudancas = plan.create.length + plan.update.length + plan.remove.length;

  async function gerar() {
    setRodando(true);
    try {
      const res = await sync.mutateAsync({ tournamentId: tournament.id, modalityId: modality.id });
      toast.success(t('Mata-mata em dia: {c} jogo(s) novo(s), {u} corrigido(s).', { c: res.created, u: res.updated }));
      (res.scheduleWarnings || []).length > 0
        && toast.warning(t('{n} jogo(s) sem horário — ajuste quadras/horário.', { n: res.scheduleWarnings.length }));
    } catch (err) {
      toast.error(err?.message || t('Não foi possível gerar o mata-mata.'));
    } finally {
      setRodando(false);
    }
  }

  const linhas = [...plan.create, ...plan.update];
  return (
    <div className="space-y-2 rounded-xl border border-gray-200 bg-white p-3" role="region" aria-label={t('Prévia do mata-mata')} data-dica="etapas-previa-matamata">
      <div className="text-xs font-semibold text-ink">{t('Quem vai para o mata-mata')}</div>
      {linhas.length > 0 ? (
        <ul className="space-y-1 text-xs text-gray-700">
          {linhas.map((j) => (
            <li key={`${j.stage}:${j.game}`}>
              <span className="font-medium">{jogoTexto(stages, numeros, j.stage, j.game)}:</span>{' '}
              {j.bye
                ? t('{nome} avança direto (sem adversário)', { nome: nome(j.a.length ? j.a : j.b) })
                : `${nome(j.a)} × ${nome(j.b)}`}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-gray-500">
          {started ? t('O mata-mata já está em dia com os resultados.') : t('Nenhum jogo do mata-mata tem os dois lados definidos ainda.')}
        </p>
      )}
      {plan.remove.length > 0 && (
        <p className="text-2xs text-amber-800">
          {t('{n} jogo(s) sem placar sai(em) porque a origem voltou a ficar indefinida.', { n: plan.remove.length })}
        </p>
      )}
      {plan.waiting > 0 && (
        <p className="text-2xs text-gray-500">
          {t('{n} jogo(s) nascem quando os jogos que os alimentam terminarem.', { n: plan.waiting })}
        </p>
      )}
      {missingPicks > 0 && (
        <p className="text-2xs font-medium text-red-700">
          {t('Escolha quem entra a dedo nas vagas do mata-mata ({n} vaga(s) sem nome ou com inscrição que não está mais ativa).', { n: missingPicks })}
        </p>
      )}
      {mudancas > 0 && (
        <p className="text-2xs text-gray-500">
          {t('Isso acontece sozinho a cada resultado. O botão serve para o que ficou para trás (quem entra a dedo, torneio bloqueado).')}
        </p>
      )}
      <V2Button size="sm" onClick={gerar} disabled={rodando || mudancas === 0 || missingPicks > 0 || tournament?.results_locked}>
        <ArrowDownToLine aria-hidden="true" className="mr-1 h-4 w-4" />
        {started ? t('Atualizar o mata-mata agora') : t('Gerar o mata-mata agora')}
      </V2Button>
    </div>
  );
}
