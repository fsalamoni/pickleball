import React, { useState } from 'react';
import { FileText, Pencil, Plus, RotateCcw, Trash2, Upload } from 'lucide-react';
import { t, tk } from '@/core/i18n';
import { DAY_RULES_DEFAULTS, REFEREEING_LABELS } from '@/modules/tournament/domain/regulation';
import { DRAFT_LIMITS, sectionToText } from '@/modules/tournament/domain/regulationDraft';
import { MarkdownEditor } from '@/components/ui/markdown-editor';
import { V2Button, V2Badge, V2Field, V2Input, V2Select, V2Surface, V2Textarea, V2Toggle } from '@/v2/ui/primitives';
import { V2NumberInput } from '@/v2/ui/V2NumberInput';

const ORIGINS = [
  { id: 'generated', label: tk('Gerado pela plataforma'), hint: tk('Montado da configuração do torneio. Você ajusta o texto de cada seção e acrescenta as suas.') },
  { id: 'external_text', label: tk('Texto próprio'), hint: tk('Você cola ou escreve o regulamento inteiro, com formatação.') },
  { id: 'external_pdf', label: tk('Arquivo PDF'), hint: tk('Você envia o PDF do regulamento (até 10 MB).') },
];

// As regras do dia em número: [chave, rótulo, mínimo, máximo] (iguais ao servidor).
const NUMEROS = [
  ['wo_minutes', tk('Tolerância para o W.O. (minutos)'), 0, 120],
  ['warmup_minutes', tk('Aquecimento na quadra (minutos)'), 0, 30],
  ['timeouts', tk('Tempos técnicos por game'), 0, 5],
  ['protest_minutes', tk('Prazo para protesto depois da partida (minutos)'), 0, 240],
  ['reschedule_notice_hours', tk('Antecedência para pedir remarcação (horas)'), 0, 168],
];
const TEXTOS = [
  ['ball', tk('Bola oficial'), 120],
  ['dress', tk('Vestimenta'), 160],
  ['director', tk('Diretor do torneio'), 120],
  ['referee_director', tk('Diretor de arbitragem'), 120],
];

/**
 * O que quem organiza pode mudar no regulamento (docs/26 §28): a origem, as
 * regras do dia, o texto de cada seção gerada e as seções próprias, ou o
 * texto/PDF externo. Só mexe no rascunho LOCAL; salvar é da aba.
 */
export default function RegulationEditor({ draft, onChange, generated, onUploadPdf, uploading, disabled }) {
  const set = (patch) => onChange({ ...draft, ...patch });
  const dayRules = draft.day_rules || {};
  const setRule = (k, v) => set({ day_rules: { ...dayRules, [k]: v } });
  const valor = (k) => (k in dayRules ? dayRules[k] : DAY_RULES_DEFAULTS[k]);

  return (
    <div className="space-y-4">
      <V2Surface className="space-y-3 p-4 sm:p-5">
        <h3 className="text-sm font-bold text-ink">{t('De onde vem o regulamento')}</h3>
        <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label={t('De onde vem o regulamento')}>
          {ORIGINS.map((o) => (
            <button type="button"
              key={o.id}
              role="radio"
              aria-checked={draft.origin === o.id}
              disabled={disabled}
              onClick={() => set({ origin: o.id })}
              className={`rounded-2xl border p-3 text-left transition-colors ${draft.origin === o.id ? 'border-ink bg-ink/5' : 'border-gray-200 hover:border-gray-300'}`}
            >
              <span className="block text-sm font-semibold text-ink">{t(o.label)}</span>
              <span className="mt-1 block text-xs leading-5 text-gray-500">{t(o.hint)}</span>
            </button>
          ))}
        </div>
        <V2Toggle
          id="reg-segunda-aprovacao"
          checked={draft.require_second === true}
          onChange={(v) => set({ require_second: v })}
          disabled={disabled}
          label={t('Exigir a aprovação de outra pessoa da organização')}
          hint={t('Sem isso, quem criou o torneio aprova sozinho.')}
        />
      </V2Surface>

      {draft.origin === 'generated' && (
        <>
          <DayRules valor={valor} setRule={setRule} disabled={disabled} />
          <Sections draft={draft} set={set} generated={generated} disabled={disabled} />
        </>
      )}

      {draft.origin === 'external_text' && (
        <V2Surface className="space-y-2 p-4 sm:p-5">
          <label htmlFor="reg-texto" className="text-sm font-bold text-ink">{t('Texto do regulamento')}</label>
          <MarkdownEditor
            id="reg-texto"
            value={draft.external_text || ''}
            onChange={(v) => set({ external_text: v })}
            rows={14}
            maxLength={DRAFT_LIMITS.externalText}
            disabled={disabled}
          />
        </V2Surface>
      )}

      {draft.origin === 'external_pdf' && (
        <V2Surface className="space-y-3 p-4 sm:p-5">
          <h3 className="text-sm font-bold text-ink">{t('Arquivo do regulamento')}</h3>
          {draft.external_file ? (
            <p className="flex items-center gap-2 text-sm text-ink">
              <FileText className="h-4 w-4 text-gray-500" aria-hidden="true" /> {draft.external_file.name}
            </p>
          ) : (
            <p className="text-sm text-gray-500">{t('Nenhum arquivo enviado ainda.')}</p>
          )}
          <label className={`inline-flex cursor-pointer items-center gap-2 rounded-full border border-gray-200 px-4 py-2 text-sm font-semibold text-ink coarse:min-h-11 ${disabled || uploading ? 'pointer-events-none opacity-50' : 'hover:border-gray-300'}`}>
            <Upload className="h-4 w-4" aria-hidden="true" />
            {uploading ? t('Enviando…') : draft.external_file ? t('Trocar o PDF') : t('Enviar o PDF')}
            <input
              type="file"
              accept="application/pdf"
              className="sr-only"
              disabled={disabled || uploading}
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onUploadPdf(f); }}
            />
          </label>
          <p className="text-xs text-gray-500">{t('Só PDF, até 10 MB. Ao publicar, a plataforma guarda uma cópia oficial com o código de integridade (SHA-256).')}</p>
        </V2Surface>
      )}
    </div>
  );
}

export function DayRules({ valor, setRule, disabled }) {
  return (
    <V2Surface
      collapsible
      collapseId="regulamento-regras-do-dia"
      title={t('Regras do dia de jogo')}
      description={t('W.O., aquecimento, arbitragem, protestos e remarcação. Deixe em branco o que o regulamento não deve dizer.')}
      className="p-4 sm:p-5"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {NUMEROS.map(([k, rotulo, min, max]) => {
          const v = valor(k);
          return (
            <V2Field key={k} label={t(rotulo)} htmlFor={`reg-${k}`} hint={v == null ? t('O regulamento não diz nada sobre isso.') : undefined}>
              <V2NumberInput
                id={`reg-${k}`}
                value={v == null ? '' : v}
                min={min}
                max={max}
                disabled={disabled}
                onChange={(e) => { const s = e.target.value; setRule(k, s === '' ? null : Math.min(max, Math.max(min, Math.round(Number(s) || 0)))); }}
              />
            </V2Field>
          );
        })}
        <V2Field label={t('Arbitragem')} htmlFor="reg-refereeing">
          <V2Select
            id="reg-refereeing"
            value={valor('refereeing') || ''}
            disabled={disabled}
            onChange={(e) => setRule('refereeing', e.target.value || null)}
            options={[{ value: '', label: t('Não dizer nada') }, ...Object.entries(REFEREEING_LABELS).map(([value, label]) => ({ value, label: t(label) }))]}
          />
        </V2Field>
        <V2Field label={t('Remarcação de partidas')} htmlFor="reg-reschedule">
          <V2Select
            id="reg-reschedule"
            value={valor('reschedule') || ''}
            disabled={disabled}
            onChange={(e) => setRule('reschedule', e.target.value || null)}
            options={[
              { value: '', label: t('Não dizer nada') },
              { value: 'agreement', label: t('Com o acordo dos dois lados e da organização') },
              { value: 'never', label: t('Partidas não são remarcadas') },
            ]}
          />
        </V2Field>
        {TEXTOS.map(([k, rotulo, max]) => (
          <V2Field key={k} label={t(rotulo)} htmlFor={`reg-${k}`}>
            <V2Input id={`reg-${k}`} value={valor(k) || ''} maxLength={max} disabled={disabled} onChange={(e) => setRule(k, e.target.value)} />
          </V2Field>
        ))}
      </div>
    </V2Surface>
  );
}

function Sections({ draft, set, generated, disabled }) {
  const [aberta, setAberta] = useState(null);
  const edits = draft.edits || {};
  const custom = draft.custom || [];
  const editar = (id, texto) => set({ edits: { ...edits, [id]: texto } });
  const restaurar = (id) => { const { [id]: _x, ...resto } = edits; set({ edits: resto }); };
  const mudarPropria = (i, patch) => set({ custom: custom.map((c, j) => (j === i ? { ...c, ...patch } : c)) });

  return (
    <V2Surface className="space-y-3 p-4 sm:p-5">
      <div>
        <h3 className="text-sm font-bold text-ink">{t('Seções')}</h3>
        <p className="text-xs leading-5 text-gray-500">{t('O texto de cada seção sai da configuração. Editar troca só o texto; a seção editada deixa de acompanhar a configuração até você voltar ao gerado.')}</p>
      </div>
      <ul className="divide-y divide-gray-100">
        {generated.map((s) => {
          const editada = s.id in edits;
          return (
            <li key={s.id} className="py-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-sm font-semibold text-ink">
                  {s.title}
                  {editada && <V2Badge tone="amber">{t('Editada')}</V2Badge>}
                </span>
                <span className="flex gap-1">
                  <V2Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => { if (!editada) editar(s.id, sectionToText(s)); setAberta(aberta === s.id ? null : s.id); }}>
                    <Pencil className="mr-1 h-4 w-4" aria-hidden="true" /> {aberta === s.id ? t('Fechar') : t('Editar o texto')}
                  </V2Button>
                  {editada && (
                    <V2Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => { restaurar(s.id); setAberta(null); }}>
                      <RotateCcw className="mr-1 h-4 w-4" aria-hidden="true" /> {t('Voltar ao gerado')}
                    </V2Button>
                  )}
                </span>
              </div>
              {aberta === s.id && editada && (
                <div className="mt-2 space-y-1">
                  <V2Textarea
                    aria-label={t('Texto da seção {secao}', { secao: s.title })}
                    rows={8}
                    maxLength={DRAFT_LIMITS.sectionText}
                    value={edits[s.id]}
                    disabled={disabled}
                    onChange={(e) => editar(s.id, e.target.value)}
                  />
                  <p className="text-xs text-gray-500">{t('Parágrafos separados por uma linha em branco. Linhas começando com • ou - viram lista.')}</p>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <div className="space-y-3 border-t border-gray-100 pt-3">
        <h4 className="text-sm font-bold text-ink">{t('Seções próprias')}</h4>
        {custom.length === 0 && <p className="text-sm text-gray-500">{t('Acrescente regras que a configuração não cobre (hidratação, estacionamento, transmissão…).')}</p>}
        {custom.map((c, i) => (
          <div key={c.id || i} className="space-y-2 rounded-2xl border border-gray-200 p-3">
            <div className="grid gap-2 sm:grid-cols-2">
              <V2Field label={t('Título')} htmlFor={`reg-c-t-${i}`}>
                <V2Input id={`reg-c-t-${i}`} value={c.title} maxLength={DRAFT_LIMITS.title} disabled={disabled} onChange={(e) => mudarPropria(i, { title: e.target.value })} />
              </V2Field>
              <V2Field label={t('Depois da seção')} htmlFor={`reg-c-a-${i}`}>
                <V2Select
                  id={`reg-c-a-${i}`}
                  value={c.after || ''}
                  disabled={disabled}
                  onChange={(e) => mudarPropria(i, { after: e.target.value })}
                  options={[{ value: '', label: t('No fim') }, ...generated.map((s) => ({ value: s.id, label: s.title }))]}
                />
              </V2Field>
            </div>
            <V2Field label={t('Texto')} htmlFor={`reg-c-x-${i}`}>
              <V2Textarea id={`reg-c-x-${i}`} rows={5} value={c.text} maxLength={DRAFT_LIMITS.sectionText} disabled={disabled} onChange={(e) => mudarPropria(i, { text: e.target.value })} />
            </V2Field>
            <V2Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => set({ custom: custom.filter((_, j) => j !== i) })}>
              <Trash2 className="mr-1 h-4 w-4" aria-hidden="true" /> {t('Tirar esta seção')}
            </V2Button>
          </div>
        ))}
        {custom.length < DRAFT_LIMITS.customSections && (
          <V2Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled}
            onClick={() => set({ custom: [...custom, { id: `c${Date.now().toString(36)}`, title: '', text: '', after: '' }] })}
          >
            <Plus className="mr-1 h-4 w-4" aria-hidden="true" /> {t('Acrescentar seção')}
          </V2Button>
        )}
      </div>
    </V2Surface>
  );
}
