/**
 * "De onde vem o formato" no formulário da modalidade (docs/26 §21, flag
 * `tournament_format_patterns`): configurar à mão (como sempre), seguir um
 * padrão do torneio ou um da plataforma. Seguindo um padrão, a modalidade
 * guarda a fotografia dele (`format_rule`) e as fases acompanham o número de
 * inscrições confirmadas até o sorteio — quem troca é o servidor
 * (`tournamentFormatFollow`); aqui só se escolhe e se mostra o que vale.
 */
import React from 'react';
import { Layers } from 'lucide-react';
import { usePlatformFormatPatterns } from '@/modules/tournament/hooks/useFormatPatterns';
import {
  buildFormatRule, defaultRuleFor, normalizePattern, normalizePatterns, outcomeLine, patternsFor,
} from '@/modules/tournament/domain/formatPatterns';
import { PatternSummary } from './PatternSummary';
import { V2Button, V2Field, V2Select } from '@/v2/ui/primitives';
import { t, tn } from '@/core/i18n';

const MANUAL = '';
const DO_TORNEIO = 'default';
const valorDe = (rule) => {
  if (!rule) return MANUAL;
  if (rule.from_tournament) return DO_TORNEIO;
  return `${rule.origin === 'platform' ? 'p' : 't'}:${rule.pattern_id}`;
};

/**
 * `modality`: o que o formulário tem agora (`format`, `team_config`, `sport`)
 * — só aparecem os padrões que servem para ela. `activeCount`: inscrições
 * confirmadas (0 numa modalidade nova; `null` = a lista não carregou e a
 * linha "Agora, com N" some). `tournamentDefault`: o padrão do torneio
 * (`defaultPatternOf`), primeira opção quando serve; as outras são o formato
 * específico da modalidade (docs/26 §21.8). `onChoose(rule)`: `null` = à mão.
 */
export default function FormatRuleField({ tournament, modality, value, activeCount, tournamentDefault = null, onChoose }) {
  const plataforma = usePlatformFormatPatterns();
  const doTorneio = patternsFor(normalizePatterns(tournament.format_patterns), modality);
  const daPlataforma = patternsFor(plataforma.data?.patterns || [], modality);
  const regraDoTorneio = defaultRuleFor(tournamentDefault, modality);
  const achar = (v) => {
    if (v === DO_TORNEIO) return regraDoTorneio;
    const [origem, id] = String(v).split(':');
    const lista = origem === 'p' ? daPlataforma : doTorneio;
    const pattern = lista.find((p) => p.id === id);
    return pattern ? buildFormatRule({ origin: origem === 'p' ? 'platform' : 'tournament', pattern }) : null;
  };
  const atual = value ? achar(valorDe(value)) : null;
  const foto = value?.snapshot ? normalizePattern(value.snapshot) : null;
  // O padrão foi editado depois que a modalidade o escolheu: a cópia dela vale
  // até alguém escolher de novo.
  const versaoNova = atual && value && atual.version > value.version;

  // Com padrão do torneio, as demais opções são o formato ESPECÍFICO desta modalidade.
  const especifico = (rotulo) => (regraDoTorneio ? t('Formato específico: {opcao}', { opcao: rotulo }) : rotulo);
  const opcoes = [
    ...(regraDoTorneio ? [{ value: DO_TORNEIO, label: t('Seguir o padrão do torneio: {nome}', { nome: regraDoTorneio.name }) }] : []),
    { value: MANUAL, label: especifico(t('Configurar aqui, à mão')) },
    ...doTorneio.map((p) => ({ value: `t:${p.id}`, label: especifico(t('Padrão do torneio: {nome}', { nome: p.name })) })),
    ...daPlataforma.map((p) => ({ value: `p:${p.id}`, label: especifico(t('Padrão da plataforma: {nome}', { nome: p.name })) })),
  ];
  // O padrão gravado sumiu da lista (removido ou não serve mais): segue valendo a cópia.
  if (value && !atual) opcoes.push({ value: valorDe(value), label: t('{nome} (cópia guardada na modalidade)', { nome: value.name || t('Padrão') }) });

  return (
    <div className="mb-5 space-y-3 rounded-2xl border border-gray-100 bg-paper p-4" data-dica="modalidade-padrao-formato">
      <V2Field label={t('De onde vem o formato')} htmlFor="modalidade-padrao" hint={t('Um padrão monta as fases pelo número de inscritos. O que ele não diz, você completa aqui.')}>
        <V2Select id="modalidade-padrao" value={valorDe(value)} options={opcoes} onChange={(e) => onChoose(e.target.value === MANUAL ? null : (achar(e.target.value) || value))} />
      </V2Field>
      {tournamentDefault && !regraDoTorneio && (
        <p className="text-xs text-amber-700">{t('O padrão do torneio “{nome}” não serve para esta modalidade (tipo ou esporte): ela precisa de um formato específico.', { nome: tournamentDefault.pattern.name })}</p>
      )}
      {value?.from_tournament && (
        <p className="text-xs text-gray-600">{t('Esta modalidade segue o padrão do torneio e não tem formato próprio. Para ela jogar de outro jeito, escolha um formato específico acima.')}</p>
      )}
      {plataforma.isError && (
        <p className="text-xs text-amber-700">{t('Os padrões da plataforma não carregaram agora; os do torneio seguem na lista.')}</p>
      )}
      {foto && (
        <>
          {versaoNova && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">
              <span>{t('O padrão mudou depois que esta modalidade o escolheu. Ela segue a cópia que guardou.')}</span>
              <V2Button type="button" size="sm" variant="secondary" onClick={() => onChoose(atual)}>{t('Usar a versão nova')}</V2Button>
            </div>
          )}
          <PatternSummary pattern={foto} />
          {activeCount != null && <p className="flex items-start gap-2 text-xs text-ink">
            <Layers className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              <strong>{tn(activeCount, 'Agora, com {n} inscrição confirmada:', 'Agora, com {n} inscrições confirmadas:', { n: activeCount })}</strong>
              {' '}{outcomeLine(foto, activeCount)}
            </span>
          </p>}
          <p className="text-xs text-gray-500">
            {t('Até o sorteio, as fases acompanham o número de inscrições confirmadas. Depois do sorteio, o formato é o sorteado e não muda mais.')}
          </p>
          <V2Button type="button" size="sm" variant="ghost" onClick={() => onChoose(null)}>{t('Editar as fases à mão a partir daqui')}</V2Button>
        </>
      )}
    </div>
  );
}
