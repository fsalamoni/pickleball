/**
 * Painel admin → Torneios → Modelo do regulamento (docs/26 §28.3): as regras
 * do dia e o texto das seções que a configuração não preenche (conduta,
 * imagem, casos omissos) com que TODO torneio novo começa o regulamento
 * (`platform_settings/tournament_regulation_model`). É ponto de partida,
 * copiado no primeiro "Salvar" de cada torneio: mudar aqui não reescreve
 * regulamento nenhum. Não depende da flag: o admin prepara antes de ligar.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { t } from '@/core/i18n';
import { buildRegulation, dayRulesOf, DAY_RULES_DEFAULTS } from '@/modules/tournament/domain/regulation';
import { DRAFT_LIMITS, sectionToText } from '@/modules/tournament/domain/regulationDraft';
import { MODEL_SECTIONS, hasRegulationModel } from '@/modules/tournament/domain/regulationModel';
import { useRegulationModel, useSaveRegulationModel } from '@/modules/tournament/hooks/useTournamentRegulation';
import { DayRules } from '@/v2/components/tournament/regulation/RegulationEditor';
import { V2Button, V2ErrorState, V2Field, V2Skeleton, V2Surface, V2Textarea } from '@/v2/ui/primitives';

export default function AdminRegulationModelTab() {
  const q = useRegulationModel();
  const save = useSaveRegulationModel();
  const [m, setM] = useState(null);
  const [sujo, setSujo] = useState(false);
  useEffect(() => { if (q.data && !sujo) setM(q.data); }, [q.data, sujo]);

  // O texto que a plataforma gera para cada seção livre, com as regras do dia escolhidas aqui.
  const gerado = useMemo(() => {
    if (!m) return {};
    const secoes = buildRegulation({ tournament: {}, modalities: [], dayRules: dayRulesOf(m.day_rules) }).sections;
    return Object.fromEntries(secoes.filter((s) => MODEL_SECTIONS.includes(s.id)).map((s) => [s.id, s]));
  }, [m]);

  if (q.isError) return <V2ErrorState inline title={t('O modelo do regulamento não carregou')} description="" onRetry={() => q.refetch()} />;
  if (!m) return <V2Skeleton className="h-40 rounded-3xl" />;

  const mudar = (patch) => { setM({ ...m, ...patch }); setSujo(true); };
  const valor = (k) => (k in m.day_rules ? m.day_rules[k] : DAY_RULES_DEFAULTS[k]);
  const gravar = (model, ok) => save.mutateAsync(model)
    .then(() => { setSujo(false); toast.success(ok); })
    .catch((e) => toast.error(e?.message || t('Não foi possível salvar o modelo.')));
  const restaurar = () => {
    if (!window.confirm(t('Voltar ao texto gerado pela plataforma? O modelo atual é apagado (os torneios que já salvaram o regulamento não mudam).'))) return;
    gravar(null, t('Voltou o texto gerado pela plataforma.'));
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-display text-base font-bold text-ink">{t('Modelo do regulamento')}</h2>
        <p className="mt-1 text-xs text-gray-500">
          {t('O ponto de partida do regulamento de todo torneio: as regras do dia de jogo e o texto das seções que a configuração não preenche. Cada torneio copia o modelo quando salva o regulamento pela primeira vez; mudar aqui não reescreve o regulamento de torneio nenhum.')}
        </p>
        {!hasRegulationModel(q.data) && <p className="mt-2 text-xs text-gray-500">{t('Valendo agora: o texto gerado pela plataforma.')}</p>}
      </div>

      <DayRules valor={valor} setRule={(k, v) => mudar({ day_rules: { ...m.day_rules, [k]: v } })} disabled={save.isPending} />

      <V2Surface className="space-y-4 p-4 sm:p-5">
        <div>
          <h3 className="text-sm font-bold text-ink">{t('Seções de texto livre')}</h3>
          <p className="text-xs leading-5 text-gray-500">{t('Em branco, vale o texto gerado (mostrado no campo). Parágrafos separados por linha em branco; linhas começando com "•" viram lista.')}</p>
        </div>
        {MODEL_SECTIONS.map((id) => {
          const sec = gerado[id];
          const texto = m.edits[id] || '';
          return (
            <V2Field key={id} label={sec?.title || id} htmlFor={`modelo-${id}`}>
              <V2Textarea
                id={`modelo-${id}`}
                rows={6}
                maxLength={DRAFT_LIMITS.sectionText}
                value={texto}
                placeholder={sec ? sectionToText(sec) : ''}
                disabled={save.isPending}
                onChange={(e) => {
                  const { [id]: _x, ...resto } = m.edits;
                  mudar({ edits: e.target.value ? { ...resto, [id]: e.target.value } : resto });
                }}
              />
              {!texto && sec && (
                <button type="button" className="mt-1 text-xs font-semibold text-ink underline underline-offset-2 coarse:min-h-11" onClick={() => mudar({ edits: { ...m.edits, [id]: sectionToText(sec) } })}>
                  {t('Começar do texto gerado')}
                </button>
              )}
            </V2Field>
          );
        })}
      </V2Surface>

      <div className="flex flex-wrap gap-2">
        <V2Button type="button" disabled={!sujo || save.isPending} onClick={() => gravar(m, t('Modelo do regulamento salvo.'))}>{t('Salvar o modelo')}</V2Button>
        {hasRegulationModel(q.data) && <V2Button type="button" variant="secondary" disabled={save.isPending} onClick={restaurar}>{t('Voltar ao texto gerado')}</V2Button>}
      </div>
    </div>
  );
}
