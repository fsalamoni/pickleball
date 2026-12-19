/**
 * "Padrão do torneio" na aba Padrões (docs/26 §21.8, flag
 * `tournament_format_patterns`): qual padrão vale para as modalidades deste
 * torneio (`tournaments.format_default`) e quais o seguem — todas, algumas ou
 * nenhuma. Quem segue (`format_rule.from_tournament`) não monta formato
 * próprio: as fases saem do número de inscritos. Quem não segue tem formato
 * específico (à mão ou outro padrão, no formulário da modalidade).
 *
 * Gravar usa as escritas de sempre (`updateTournament`, `updateModality`) com
 * a MESMA conta do formulário (`defaultFollowPatch`). Modalidade já sorteada
 * ou fechada não muda: o formato dela é o que foi sorteado.
 */
import React, { useState } from 'react';
import { toast } from 'sonner';
import {
  useMatchesByTournament, useModalities, useRegistrationsByTournament, useUpdateModality, useUpdateTournament,
} from '@/modules/tournament/hooks/useTournament';
import {
  defaultFollowPatch, defaultPatternOf, defaultRuleFor, followsTournamentDefault, normalizePatterns,
} from '@/modules/tournament/domain/formatPatterns';
import { isModalityClosed } from '@/modules/tournament/domain/modalityMinimum';
import { isActiveRegistration } from '@/modules/tournament/domain/checkin';
import { V2Button, V2ErrorState, V2Field, V2Select, V2Surface, V2Toggle } from '@/v2/ui/primitives';
import { t, tn } from '@/core/i18n';

const valorDe = (d) => (d?.pattern_id ? `${d.origin === 'platform' ? 'p' : 't'}:${d.pattern_id}` : '');
const defDe = (v) => {
  if (!v) return null;
  const [o, id] = v.split(':');
  return { origin: o === 'p' ? 'platform' : 'tournament', pattern_id: id };
};

export default function TournamentDefaultFormatCard({ tournament, platformPatterns, platformLoading = false }) {
  const modQ = useModalities(tournament.id);
  const regQ = useRegistrationsByTournament(tournament.id);
  const jogQ = useMatchesByTournament(tournament.id);
  const updT = useUpdateTournament(tournament.id);
  const updM = useUpdateModality(tournament.id);
  const salvo = valorDe(tournament.format_default);
  const [escolha, setEscolha] = useState(salvo);
  const [marcadas, setMarcadas] = useState({});
  const [salvando, setSalvando] = useState(false);

  const proprios = normalizePatterns(tournament.format_patterns);
  const plataforma = platformPatterns || [];
  const opcoes = [
    { value: '', label: t('Nenhum: cada modalidade define o seu formato') },
    ...proprios.map((p) => ({ value: `t:${p.id}`, label: t('Padrão do torneio: {nome}', { nome: p.name }) })),
    ...plataforma.map((p) => ({ value: `p:${p.id}`, label: t('Padrão da plataforma: {nome}', { nome: p.name }) })),
  ];
  const def = escolha ? defaultPatternOf({ ...tournament, format_default: defDe(escolha) }, platformPatterns) : null;
  // O escolhido não está na lista (apagado, ou os da plataforma não carregaram).
  const esperandoPlataforma = platformLoading && defDe(escolha)?.origin === 'platform';
  const perdido = Boolean(escolha) && !def && !esperandoPlataforma;
  if (perdido) opcoes.push({ value: escolha, label: t('Padrão que não está mais disponível') });

  const leituras = [modQ, regQ, jogQ];
  const falhou = leituras.some((q) => q.isError);
  const carregado = leituras.every((q) => q.isSuccess) && !esperandoPlataforma;
  const modalities = modQ.data || [];
  const sorteadas = new Set((jogQ.data || []).map((j) => j.modality_id).filter(Boolean));
  const ativas = (id) => (regQ.data || []).filter((r) => r.modality_id === id && isActiveRegistration(r)).length;

  const linhas = modalities.map((m) => {
    let bloqueio = null;
    if (isModalityClosed(m)) bloqueio = t('Fechada (juntada ou cancelada).');
    else if (sorteadas.has(m.id)) bloqueio = t('Já sorteada: o formato dela é o sorteado.');
    if (bloqueio) return { m, bloqueio, segue: followsTournamentDefault(m), patch: null };
    if (def && !defaultRuleFor(def, m)) {
      // Se ela seguia o padrão anterior, passa a formato específico ao salvar.
      return { m, bloqueio: t('O padrão não serve para esta modalidade (tipo ou esporte).'), segue: false, patch: defaultFollowPatch(m, def, true, 0) };
    }
    const segue = Boolean(def) && (marcadas[m.id] ?? followsTournamentDefault(m));
    return { m, bloqueio: null, segue, patch: defaultFollowPatch(m, def, segue, ativas(m.id)) };
  });
  const mudancas = linhas.filter((l) => l.patch);
  const mudouPadrao = escolha !== salvo;
  const podeSalvar = carregado && !perdido && !salvando && (mudouPadrao || mudancas.length > 0);
  const marcarTodas = (v) => setMarcadas(Object.fromEntries(linhas.filter((l) => !l.bloqueio).map((l) => [l.m.id, v])));

  async function salvar() {
    setSalvando(true);
    try {
      if (mudouPadrao) await updT.mutateAsync({ format_default: defDe(escolha) });
      for (const { m, patch } of mudancas) {
        // Uma por vez: a falha de uma diz qual foi, e as anteriores ficam gravadas.
        await updM.mutateAsync({ id: m.id, updates: patch });
      }
      setMarcadas({});
      toast.success(tn(mudancas.length, 'Padrão do torneio salvo. {n} modalidade atualizada.', 'Padrão do torneio salvo. {n} modalidades atualizadas.', { n: mudancas.length }));
    } catch (e) {
      toast.error(e?.message || t('Não deu certo agora. Tente de novo.'));
    } finally {
      setSalvando(false);
    }
  }

  return (
    <V2Surface className="space-y-4 p-5 sm:p-6" data-dica="torneio-padrao-do-torneio">
      <div>
        <h3 className="font-display text-base font-bold text-ink">{t('Padrão do torneio')}</h3>
        <p className="mt-1 text-xs leading-5 text-gray-500">
          {t('Escolha o padrão que vale para as modalidades deste torneio e quais o seguem. Quem segue não tem formato próprio: as fases saem do número de inscritos. Quem não segue tem formato específico, definido no formulário da modalidade.')}
        </p>
      </div>
      <V2Field label={t('Padrão do torneio')} htmlFor="torneio-padrao-padrao">
        <V2Select id="torneio-padrao-padrao" value={escolha} options={opcoes} onChange={(e) => { setEscolha(e.target.value); setMarcadas({}); }} />
      </V2Field>
      {perdido && (
        <p className="text-xs text-amber-700">{t('Este padrão não está disponível agora (apagado, ou os padrões da plataforma não carregaram). Escolha outro para salvar.')}</p>
      )}

      {falhou && <V2ErrorState inline onRetry={() => leituras.forEach((q) => q.isError && q.refetch())} />}
      {!falhou && !carregado && <p className="text-xs text-gray-500">{t('Carregando as modalidades…')}</p>}

      {carregado && def && (
        <div className="space-y-3" role="group" aria-labelledby="padrao-torneio-lista">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 id="padrao-torneio-lista" className="text-sm font-semibold text-ink">{t('Modalidades que seguem o padrão do torneio')}</h4>
            {linhas.some((l) => !l.bloqueio) && (
              <div className="flex gap-2">
                <V2Button type="button" size="sm" variant="ghost" onClick={() => marcarTodas(true)}>{t('Todas')}</V2Button>
                <V2Button type="button" size="sm" variant="ghost" onClick={() => marcarTodas(false)}>{t('Nenhuma')}</V2Button>
              </div>
            )}
          </div>
          {linhas.length === 0 && <p className="text-xs text-gray-500">{t('Este torneio ainda não tem modalidades. As que forem criadas já nascem seguindo o padrão do torneio.')}</p>}
          {linhas.map(({ m, bloqueio, segue }) => (
            <V2Toggle
              key={m.id}
              id={`padrao-torneio-${m.id}`}
              checked={segue}
              disabled={Boolean(bloqueio)}
              onChange={(v) => setMarcadas((x) => ({ ...x, [m.id]: v }))}
              label={m.name || t('Modalidade sem nome')}
              hint={bloqueio || (segue ? t('Segue o padrão do torneio.') : t('Formato específico.'))}
            />
          ))}
        </div>
      )}
      {carregado && !def && !perdido && modalities.some(followsTournamentDefault) && (
        <p className="text-xs text-gray-600">{t('Sem padrão do torneio, as modalidades que o seguiam passam a ter formato específico, com as fases que têm hoje.')}</p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <V2Button type="button" disabled={!podeSalvar} onClick={salvar}>{salvando ? t('Salvando…') : t('Salvar o padrão do torneio')}</V2Button>
        {mudancas.length > 0 && (
          <span className="text-xs text-gray-500">{tn(mudancas.length, '{n} modalidade muda ao salvar.', '{n} modalidades mudam ao salvar.', { n: mudancas.length })}</span>
        )}
      </div>
    </V2Surface>
  );
}
