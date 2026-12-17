/**
 * "Se não atingir o mínimo de inscritos" no formulário da modalidade (docs/26
 * §21, Parte 4): quantos bastam, o que fazer abaixo disso (perguntar, juntar,
 * cancelar ou manter), com QUAIS modalidades juntar e em que condições. A
 * conferência e a junção são do servidor, no encerramento das inscrições ou
 * pelo Painel do torneio; aqui só se escreve o plano (`minimum_plan`).
 */
import React from 'react';
import { mergeBlockers, normalizeMinimumPlan, MAX_MERGE_TARGETS } from '@/modules/tournament/domain/modalityMinimum';
import { V2Field, V2Select, V2Toggle } from '@/v2/ui/primitives';
import { V2NumberInput } from '@/v2/ui/V2NumberInput';
import { t, tk } from '@/core/i18n';

const ACAO_DO_PADRAO = {
  ask: tk('perguntar à organização'),
  cancel: tk('cancelar a modalidade'),
  merge: tk('juntar com outra modalidade'),
  keep: tk('manter assim mesmo'),
};

/**
 * `modality`: o que o formulário tem agora (com `id` ao editar). `modalities`:
 * as do torneio. `patternMinimum`: o mínimo do padrão seguido (ou nada).
 * `onChange(plano)`: `null` = sem plano próprio.
 */
export default function MinimumPlanField({ modality, modalities = [], value, patternMinimum, onChange }) {
  const plano = normalizeMinimumPlan(value);
  const set = (patch) => onChange(normalizeMinimumPlan({ ...(plano || { count: patternMinimum?.count || 4 }), ...patch }));
  const destinos = modalities.filter((m) => m.id !== modality.id && mergeBlockers({ ...modality, id: modality.id || '__nova' }, m).length === 0);
  const naoServem = modalities.filter((m) => m.id !== modality.id).length - destinos.length;
  const alvo = (id) => plano?.targets.includes(id);
  const marcar = (id) => {
    const atual = plano?.targets || [];
    set({ targets: atual.includes(id) ? atual.filter((x) => x !== id) : [...atual, id].slice(0, MAX_MERGE_TARGETS) });
  };

  const semPlano = patternMinimum
    ? t('Seguir o padrão: mínimo de {n}, {acao}', { n: patternMinimum.count, acao: t(ACAO_DO_PADRAO[patternMinimum.action] || ACAO_DO_PADRAO.ask) })
    : t('Sem mínimo');
  const opcoes = [
    { value: '', label: semPlano },
    { value: 'ask', label: t('Avisar e eu decido') },
    { value: 'merge', label: t('Juntar com outra modalidade') },
    { value: 'cancel', label: t('Cancelar a modalidade (com devolução)') },
    { value: 'keep', label: t('Manter assim mesmo') },
  ];

  return (
    <div className="space-y-4 rounded-2xl border border-gray-100 bg-paper p-4" data-dica="modalidade-minimo">
      <V2Field
        label={t('Se não atingir o mínimo de inscritos')}
        htmlFor="modalidade-minimo-acao"
        hint={t('Confere-se no encerramento das inscrições. A decisão aparece no Painel do torneio, e junção e cancelamento podem ser desfeitos.')}
      >
        <V2Select id="modalidade-minimo-acao" value={plano?.action || ''} options={opcoes} onChange={(e) => (e.target.value ? set({ action: e.target.value }) : onChange(null))} />
      </V2Field>

      {plano && plano.action !== 'keep' && (
        <V2Field label={t('Mínimo de inscrições')} htmlFor="modalidade-minimo-n" hint={t('Contam as inscrições confirmadas e as que aguardam pagamento.')}>
          <V2NumberInput id="modalidade-minimo-n" min={2} max={256} value={plano.count || ''} onChange={(e) => set({ count: e.target.value })} rotulo={t('Mínimo de inscrições')} />
        </V2Field>
      )}

      {plano?.action === 'merge' && (
        <div className="space-y-3">
          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold text-ink">{t('Juntar com (em ordem de preferência)')}</legend>
            {destinos.length === 0 ? (
              <p className="text-xs text-amber-700">{t('Nenhuma outra modalidade deste torneio recebe estas inscrições (mesmo esporte e tipo, gênero e idade que aceitem quem vem). Crie a modalidade de destino primeiro.')}</p>
            ) : destinos.map((m) => (
              <label key={m.id} className="flex cursor-pointer items-center gap-2 text-sm text-ink">
                <input type="checkbox" className="h-4 w-4" checked={alvo(m.id)} onChange={() => marcar(m.id)} disabled={!alvo(m.id) && (plano.targets.length >= MAX_MERGE_TARGETS)} />
                <span>{m.name}</span>
                {alvo(m.id) && <span className="text-xs text-gray-500">{t('{n}ª opção', { n: plano.targets.indexOf(m.id) + 1 })}</span>}
              </label>
            ))}
            {naoServem > 0 && <p className="text-xs text-gray-500">{t('{n} modalidade(s) não aparecem: não aceitam este gênero, idade, esporte ou tipo.', { n: naoServem })}</p>}
            {plano.targets.length === 0 && destinos.length > 0 && (
              <p className="text-xs text-gray-500">{t('Sem nenhuma marcada, a plataforma sugere a mais abrangente e você confirma no Painel.')}</p>
            )}
          </fieldset>
          <V2Toggle id="minimo-so-se-abaixo" checked={plano.only_if_target_below} onChange={(v) => set({ only_if_target_below: v })} label={t('Só se a outra também ficar abaixo do mínimo')} hint={t('Junta duas categorias fracas numa só, sem mexer numa que já fechou.')} />
          <V2Toggle id="minimo-vagas" checked={plano.respect_capacity} onChange={(v) => set({ respect_capacity: v })} label={t('Respeitar as vagas do destino')} hint={t('Não junta se a soma passar do número de vagas da outra modalidade.')} />
          <V2Field label={t('Se nenhuma servir')} htmlFor="minimo-alternativa">
            <V2Select id="minimo-alternativa" value={plano.fallback} options={[{ value: 'ask', label: t('Avisar e eu decido') }, { value: 'cancel', label: t('Cancelar a modalidade (com devolução)') }]} onChange={(e) => set({ fallback: e.target.value })} />
          </V2Field>
        </div>
      )}

      {plano && (plano.action === 'merge' || plano.action === 'cancel') && (
        <V2Toggle
          id="minimo-sozinho"
          checked={plano.auto}
          onChange={(v) => set({ auto: v })}
          label={t('Fazer sozinho quando as inscrições encerrarem')}
          hint={t('Desligado, a plataforma só avisa e você aprova no Painel do torneio. Ligado, faz e avisa quem se inscreveu; dá para desfazer.')}
        />
      )}
    </div>
  );
}
