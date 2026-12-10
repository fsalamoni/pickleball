/**
 * EXCEÇÃO DO AMERICANO na aba de sorteio (docs/61).
 *
 * Com N ≡ 2 ou 3 (mod 4) inscritos o Americano não fecha: sempre sobra uma
 * dupla que não joga junta. A organização pode escolher a exceção — a escala
 * joga todas as duplas menos uma, e essa dupla faz um JOGO DE COMPLEMENTO
 * contra os dois últimos (ou dois sorteados, ou escolhidos).
 *
 * Três momentos, um painel:
 *  1. antes do sorteio, com a flag ligada: OFERECE a exceção (quem organiza);
 *  2. configurada: o AVISO "Exceção à regra" aparece SEMPRE, para todos;
 *  3. sorteada: mostra a dupla que faltou e gera o jogo de complemento.
 *
 * Montado nos DOIS ramos da aba de sorteio (guarda `torneioRegras.test.js`).
 */
import React, { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, Check, Sparkles } from 'lucide-react';

import { V2Badge, V2Button, V2Select } from '@/v2/ui/primitives';
import { Label } from '@/components/ui/label';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { normalizePhases } from '@/modules/tournament/domain/phases';
import { TOURNAMENT_STAGE_TYPE } from '@/modules/tournament/domain/constants';
import {
  COMPLEMENT_COUNT,
  COMPLEMENT_COUNT_LABELS,
  COMPLEMENT_OPPONENTS,
  COMPLEMENT_OPPONENTS_LABELS,
  EXCEPTION_KIND,
  americanoComplementOf,
  americanoMissingPairs,
  americanoNeedsComplement,
  describeAmericanoComplement,
  nearestAmericanoSizes,
  normalizeExceptions,
  stagesWithComplement,
} from '@/modules/tournament/domain/americanoExceptions';
import { withdrawalOf } from '@/modules/tournament/domain/phaseExceptions';
import { etapaNeedsComplement, numerosQueFecham } from '@/modules/tournament/domain/americanoEtapas';
import { useCreateAmericanoComplement } from '@/modules/tournament/hooks/useTournament';
import { t } from '@/core/i18n';

const PADRAO = normalizeExceptions([{ kind: EXCEPTION_KIND.AMERICANO_COMPLEMENT }])[0];

export default function AmericanoExceptionPanel({
  modality,
  stageIndex = 0,
  playerCount = null,
  matches = [],
  matchesKnown = true,
  isAdmin = false,
  locked = false,
  saving = false,
  onSave,
  labelOf = (id) => id,
}) {
  const flagOn = useFeatureFlag(FEATURE_FLAG.FORMAT_EXCEPTIONS);
  const fase = useMemo(() => normalizePhases(modality?.stages)[stageIndex], [modality?.stages, stageIndex]);
  const excecao = americanoComplementOf(fase);
  const [rascunho, setRascunho] = useState(PADRAO);
  const [escolha, setEscolha] = useState(['', '']);
  const gerar = useCreateAmericanoComplement(modality?.id);

  const desistiram = useMemo(() => withdrawalOf(fase)?.entrants, [fase]);
  const faltas = useMemo(
    () => (excecao ? americanoMissingPairs(matches, { withdrawn: desistiram }) : []),
    [excecao, matches, desistiram],
  );

  const ehEtapas = fase?.type === TOURNAMENT_STAGE_TYPE.AMERICANO_ETAPAS;
  if (!fase || (fase.type !== TOURNAMENT_STAGE_TYPE.AMERICANO && !ehEtapas)) return null;
  const sorteado = matches.length > 0;
  const podeEditar = isAdmin && !locked && typeof onSave === 'function';
  // `playerCount`: um número (uma tabela) ou a lista dos tamanhos dos grupos;
  // `null` nas fases cujo número ainda não se sabe. No Americano em etapas
  // os grupos são do formato: vale o TOTAL de atletas.
  const lidos = (Array.isArray(playerCount) ? playerCount : [playerCount])
    .map(Number).filter((v) => Number.isFinite(v) && v > 0);
  const tamanhos = ehEtapas && lidos.length > 0 ? [lidos.reduce((s, v) => s + v, 0)] : lidos;
  const nConhecido = tamanhos.length > 0;
  const precisa = (v) => (ehEtapas ? etapaNeedsComplement(v, fase.max_per_group) : americanoNeedsComplement(v));
  const n = tamanhos.find(precisa) ?? tamanhos[0];
  const idaEVolta = Number(fase.round_robin_legs) === 2;

  const salvar = (nova) => onSave(stagesWithComplement(modality.stages || [], stageIndex, nova));

  // 1. OFERTA — só com a flag, antes do sorteio, quando o número não fecha (ou
  // não é conhecido ainda, nas fases seguintes).
  if (!excecao) {
    if (!flagOn || !podeEditar || sorteado) return null;
    if (nConhecido && !tamanhos.some(precisa)) return null;
    // No Americano em etapas sem o número conhecido não há o que oferecer.
    if (ehEtapas && !nConhecido) return null;
    const perto = !nConhecido ? null : ehEtapas
      ? (({ abaixo, acima }) => ({ below: abaixo, above: acima }))(numerosQueFecham(n, fase.max_per_group))
      : nearestAmericanoSizes(n);
    return (
      <div className="mb-3 space-y-3 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-ink">
        <div className="flex items-start gap-2">
          <Sparkles aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <div className="space-y-1">
            <p className="font-semibold">{t('Exceção à regra disponível: Americano com jogo de complemento')}</p>
            <p className="text-xs text-gray-600">
              {ehEtapas
                ? t('Com {n} atletas os grupos do Americano em etapas não fecham (fecham com {below} ou {above}). Com a exceção, entram grupos de 6 ou 7: neles sobra uma dupla em cada etapa, que faz um jogo de complemento antes da etapa seguinte.', { n, below: perto.below ?? '—', above: perto.above ?? '—' })
                : nConhecido
                ? t('Com {n} atletas o Americano não fecha (fecha com {below} ou {above}): uma dupla nunca jogaria junta e dois atletas fariam um jogo a menos.', { n, below: perto.below, above: perto.above })
                : t('Se o número de atletas desta fase não fechar o Americano, uma dupla nunca jogaria junta e dois atletas fariam um jogo a menos.')}
              {' '}
              {t('Com a exceção, essa dupla faz um jogo de complemento, e o aviso "Exceção à regra" aparece para todos.')}
            </p>
          </div>
        </div>
        {idaEVolta && (
          <p className="text-xs font-semibold text-amber-800">
            {t('A exceção vale para o Americano de um turno só. Troque "Turnos" para "Só ida" na fase antes de usar.')}
          </p>
        )}
        <ComplementRuleFields valor={rascunho} onChange={setRascunho} disabled={saving} />
        <V2Button size="sm" disabled={saving || idaEVolta} onClick={() => salvar(rascunho)}>
          {t('Usar esta exceção')}
        </V2Button>
      </div>
    );
  }

  // 2. AVISO — sempre que a exceção estiver configurada.
  const d = describeAmericanoComplement(excecao, { etapas: ehEtapas });
  const pendentes = faltas.filter((f) => !f.covered);
  const algumGerado = faltas.some((f) => f.covered);
  const editavel = podeEditar && !algumGerado;
  const manual = excecao.opponents === COMPLEMENT_OPPONENTS.MANUAL;
  // "Média por jogo": não há jogo a gerar; a dupla que sobrou só é mostrada.
  const temJogo = excecao.count !== COMPLEMENT_COUNT.PER_GAME;
  // Nas etapas cada etapa tem a sua dupla de fora: mostra só as que faltam.
  const visiveis = ehEtapas ? pendentes : faltas;

  async function gerarComplemento() {
    try {
      const res = await gerar.mutateAsync({
        tournamentId: modality.tournament_id,
        stageIndex,
        manualIds: manual ? escolha.filter(Boolean) : undefined,
      });
      toast.success(t('Jogo de complemento gerado.'));
      if ((res.scheduleWarnings || []).length > 0) {
        toast.warning(t('O jogo ficou sem horário dentro da janela — ajuste quadras ou o horário de término.'));
      }
      setEscolha(['', '']);
    } catch (err) {
      toast.error(err?.message || t('Não foi possível gerar o jogo de complemento.'));
    }
  }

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

      {editavel && (
        <div className="space-y-2 border-t border-amber-200 pt-2">
          <ComplementRuleFields
            valor={excecao}
            onChange={(nova) => salvar(nova)}
            disabled={saving}
          />
          {!sorteado && (
            <V2Button size="sm" variant="ghost" disabled={saving} onClick={() => salvar(null)}>
              {t('Voltar à regra normal')}
            </V2Button>
          )}
        </div>
      )}

      {sorteado && matchesKnown && visiveis.length > 0 && (
        <div className="space-y-2 border-t border-amber-200 pt-2 text-xs">
          {visiveis.map((f) => (
            <p key={`${f.group || ''}:${f.pair.join('|')}`} className="flex flex-wrap items-center gap-1">
              {f.group ? <strong>{f.group}:</strong> : null}
              {t('dupla que ficou de fora: {a} e {b}', { a: labelOf(f.pair[0]), b: labelOf(f.pair[1]) })}
              {f.covered && (
                <span className="inline-flex items-center gap-1 font-semibold text-green-700">
                  <Check aria-hidden="true" className="h-3 w-3" /> {t('jogo de complemento gerado')}
                </span>
              )}
            </p>
          ))}

          {temJogo && isAdmin && !locked && pendentes.length > 0 && (
            <ComplementGenerate
              pendentes={pendentes}
              manual={manual}
              worst={excecao.opponents === COMPLEMENT_OPPONENTS.WORST}
              escolha={escolha}
              setEscolha={setEscolha}
              labelOf={labelOf}
              busy={gerar.isPending}
              onGenerate={gerarComplemento}
            />
          )}
        </div>
      )}
    </div>
  );
}

function ComplementRuleFields({ valor, onChange, disabled }) {
  const semJogo = valor.count === COMPLEMENT_COUNT.PER_GAME;
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <div className={semJogo ? 'hidden' : 'space-y-1'}>
        <Label className="text-xs">{t('Contra quem a dupla joga')}</Label>
        <V2Select
          className="h-10 bg-white px-2 text-sm"
          value={valor.opponents}
          disabled={disabled}
          onChange={(e) => onChange({ ...valor, opponents: e.target.value })}
        >
          {Object.entries(COMPLEMENT_OPPONENTS_LABELS).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}
        </V2Select>
      </div>
      <div className="space-y-1">
        <Label className="text-xs">{t('Como o jogo conta na classificação')}</Label>
        <V2Select
          className="h-10 bg-white px-2 text-sm"
          value={valor.count}
          disabled={disabled}
          onChange={(e) => onChange({ ...valor, count: e.target.value })}
        >
          {Object.entries(COMPLEMENT_COUNT_LABELS).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}
        </V2Select>
      </div>
    </div>
  );
}

function ComplementGenerate({
  pendentes, manual, worst, escolha, setEscolha, labelOf, busy, onGenerate,
}) {
  const esperando = worst && pendentes.some((f) => !f.regularDone);
  if (manual && pendentes.length > 1) {
    return <p className="text-amber-800">{t('A escolha manual vale para um jogo de complemento por vez.')}</p>;
  }
  const f = pendentes[0];
  const opcoes = manual ? f.players.filter((id) => !f.pair.includes(id)) : [];
  const escolhaOk = !manual || (escolha[0] && escolha[1] && escolha[0] !== escolha[1]);
  return (
    <div className="space-y-2">
      {manual && (
        <div className="grid gap-2 sm:grid-cols-2">
          {[0, 1].map((i) => (
            <V2Select
              key={i}
              aria-label={t('Adversário {n} do jogo de complemento', { n: i + 1 })}
              className="h-10 bg-white px-2 text-sm"
              value={escolha[i]}
              onChange={(e) => setEscolha(i === 0 ? [e.target.value, escolha[1]] : [escolha[0], e.target.value])}
            >
              <option value="">{t('Escolha um atleta')}</option>
              {opcoes.map((id) => <option key={id} value={id}>{labelOf(id)}</option>)}
            </V2Select>
          ))}
        </div>
      )}
      {esperando ? (
        <p className="text-gray-600">{t('Os dois últimos colocados só são conhecidos quando todos os jogos do grupo terminarem. O botão aparece nessa hora.')}</p>
      ) : (
        <V2Button size="sm" disabled={busy || !escolhaOk} onClick={onGenerate}>
          {busy ? t('Gerando…') : t('Gerar jogo de complemento')}
        </V2Button>
      )}
    </div>
  );
}
